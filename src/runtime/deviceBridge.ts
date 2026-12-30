export type DeviceKind = 'mic' | 'sensor' | 'camera'
export interface ActiveDevicesState {
  mic: boolean
  sensor: boolean
  camera: boolean
  sensorPermissionPending: boolean
  notice: string | null
}
export interface DeviceStateSnapshot {
  micVolume: number
  tiltLR: number
  tiltFB: number
  accelX: number
  accelY: number
  accelZ: number
  shaken: boolean
  cameraMotion: number
  cameraGrid: number[]
  active?: Record<DeviceKind, boolean>
  cameraFrameDataUrl?: string | null
  notice?: string
}
export interface DeviceBridgeCallbacks {
  onState(snapshot: DeviceStateSnapshot): void
  onActiveChange?(state: ActiveDevicesState): void
}
type Simulation = Partial<Record<'micVolume' | 'tiltLR' | 'tiltFB', number | null>>
export interface DeviceBridgeController {
  handleRequest(device: DeviceKind, action: 'start' | 'stop'): void
  setSimulatedInput(partial: Simulation): void
  triggerSimulatedShake(): void
  getActiveState(): ActiveDevicesState
  requestSensorPermission(): Promise<boolean>
  markDenied?(device: 'mic' | 'camera'): void
  stopAll(): void
  dispose(): void
  subscribe?(callbacks: DeviceBridgeCallbacks): () => void
}

const sensorDefaults = { tiltLR: 0, tiltFB: 0, accelX: 0, accelY: 0, accelZ: 0, shaken: false }
const cameraDefaults = { cameraMotion: 0, cameraGrid: [] }
const notices = {
  mic: 'マイクが使えません。テストスライダーで音量を試せます。',
  camera: 'カメラが使えません。カメラの許可を確認してね。',
  sensor: '傾きや加速度が使えないときは、テストスライダーやシェイクボタンを試してね。',
}
function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 0
}

async function openStream(signal: AbortSignal, constraints: MediaStreamConstraints) {
  const stream = await navigator.mediaDevices.getUserMedia(constraints)
  const release = () => stream.getTracks().forEach((track) => track.stop())
  // A permission prompt may outlive the preview.
  if (signal.aborted) {
    release()
    return
  }
  signal.addEventListener('abort', release)
  return stream
}

export function createDeviceBridge(callbacks: DeviceBridgeCallbacks): DeviceBridgeController {
  const listeners = new Set([callbacks])
  const sessions = new Map<DeviceKind, AbortController>()
  const active: ActiveDevicesState = {
    mic: false,
    camera: false,
    sensor: false,
    sensorPermissionPending: false,
    notice: null,
  }
  const data: DeviceStateSnapshot = { micVolume: 0, ...sensorDefaults, ...cameraDefaults }
  let simulated: Simulation = {}
  let shakeTimer: number | undefined
  let disposed = false

  const messages = new Map<DeviceKind, string>()
  let timer: number | undefined
  let last = -Infinity
  let notify = false
  function emit() {
    if (timer !== undefined) return
    const delay = 40 - (performance.now() - last)
    if (delay <= 0) flush()
    else timer = window.setTimeout(flush, Math.ceil(delay))
  }
  function flush() {
    timer = undefined
    last = performance.now()
    const { mic, camera, sensor, notice } = active
    const snapshot = {
      ...data,
      // A camera waiting for getUserMedia still has a live child session.
      active: { mic, camera: camera || sessions.has('camera'), sensor },
      cameraGrid: data.cameraGrid.slice(),
      micVolume: simulated.micVolume ?? data.micVolume,
      tiltLR: simulated.tiltLR ?? data.tiltLR,
      tiltFB: simulated.tiltFB ?? data.tiltFB,
      ...(notify && notice ? { notice } : {}),
    }
    delete data.cameraFrameDataUrl
    notify = false
    listeners.forEach((listener) => listener.onState(snapshot))
  }
  function changed() {
    const notice = [...messages.values()].join('\n') || null
    if (notice !== active.notice) notify = true
    active.notice = notice
    listeners.forEach((listener) => listener.onActiveChange?.({ ...active }))
  }
  function shake() {
    if (disposed) return
    window.clearTimeout(shakeTimer)
    shakeTimer = window.setTimeout(() => {
      data.shaken = false
      emit()
    }, 350)
    data.shaken = true
    emit()
  }
  function stop(device: DeviceKind) {
    const hasInput =
      device === 'mic'
        ? simulated.micVolume != null
        : device === 'sensor' &&
          (simulated.tiltLR != null || simulated.tiltFB != null || data.shaken)
    if (!sessions.has(device) && !messages.has(device) && !hasInput && !active[device]) return false
    messages.delete(device)
    sessions.get(device)?.abort()
    sessions.delete(device)
    active[device] = false
    if (device === 'mic') {
      delete simulated.micVolume
      data.micVolume = 0
    }
    if (device === 'camera') Object.assign(data, cameraDefaults, { cameraFrameDataUrl: null })
    if (device === 'sensor') {
      active.sensorPermissionPending = false
      delete simulated.tiltLR
      delete simulated.tiltFB
      window.clearTimeout(shakeTimer)
      Object.assign(data, sensorDefaults)
    }
    return true
  }
  function unavailable(device: DeviceKind, signal: AbortSignal) {
    if (signal.aborted) return
    if (device === 'camera') stop(device)
    else {
      // Release hardware but keep the simulation session until an explicit stop.
      sessions.get(device)?.abort()
      if (device === 'mic') data.micVolume = 0
    }
    messages.set(device, notices[device])
    changed()
    emit()
  }
  function sample(device: DeviceKind, signal: AbortSignal, ms: number, read: () => void | false) {
    const timer = window.setInterval(() => {
      try {
        if (read() === false) return
      } catch {
        unavailable(device, signal)
        return
      }
      emit()
    }, ms)
    signal.addEventListener('abort', () => window.clearInterval(timer))
  }
  async function microphone(signal: AbortSignal) {
    const stream = await openStream(signal, { audio: true })
    if (!stream || signal.aborted) return
    const Audio =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Audio) throw Error('Audio unavailable')
    const context = new Audio()
    signal.addEventListener('abort', () => void context.close()?.catch(() => {}))
    const analyser = context.createAnalyser()
    context.createMediaStreamSource(stream).connect(analyser)
    if (signal.aborted) return
    const samples = new Float32Array(analyser.fftSize)
    sample('mic', signal, 60, () => {
      analyser.getFloatTimeDomainData(samples)
      let sum = 0
      for (const value of samples) sum += value * value
      data.micVolume = clamp(Math.sqrt(sum / samples.length) * 100, 0, 100)
    })
    if (context.state === 'suspended') {
      const resume = () => {
        try {
          if (context.state === 'suspended') context.resume()?.catch(() => {})
        } catch {
          // Retry during a user gesture.
        }
      }
      resume()
      if (context.state === 'suspended') {
        window.addEventListener('pointerdown', resume, { once: true, signal })
        window.addEventListener('keydown', resume, { once: true, signal })
      }
    }
  }
  async function camera(signal: AbortSignal) {
    const stream = await openStream(signal, {
      video: { facingMode: 'user', width: 160, height: 160 },
    })
    if (!stream || signal.aborted) return
    const video = document.createElement('video')
    video.setAttribute('playsinline', '')
    video.muted = video.playsInline = true
    signal.addEventListener('abort', () => {
      video.pause()
      video.srcObject = null
    })
    video.srcObject = stream
    await video.play()
    if (signal.aborted) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 160
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw Error('Canvas unavailable')
    let previous: Float64Array | undefined
    sample('camera', signal, 100, () => {
      if (video.readyState < 2 || !video.videoWidth) return false
      ctx.drawImage(video, 0, 0, 160, 160)
      const pixels = ctx.getImageData(0, 0, 160, 160).data
      const cells = new Float64Array(256)
      for (let y = 0; y < 160; y++) {
        for (let x = 0; x < 160; x++) {
          const i = (160 * y + x) * 4
          const brightness = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]
          // Each cell contains 100 pixels, so dividing the sum by 255 gives percent.
          cells[Math.floor(y / 10) * 16 + Math.floor(x / 10)] += brightness / 255
        }
      }
      data.cameraGrid = Array.from(cells, (v, i) =>
        Math.min(100, Math.abs(v - (previous?.[i] ?? v))),
      )
      previous = cells
      data.cameraMotion = data.cameraGrid.reduce((a, b) => a + b, 0) / 256
      data.cameraFrameDataUrl = canvas.toDataURL('image/jpeg', 0.65)
    })
  }
  type SensorEvent = { requestPermission?: () => Promise<string> } | undefined
  function sensorEvents() {
    return [window.DeviceOrientationEvent as SensorEvent, window.DeviceMotionEvent as SensorEvent]
  }
  async function sensor(signal: AbortSignal) {
    async function allowed(event: SensorEvent) {
      if (!event) return false
      try {
        return !event.requestPermission || (await event.requestPermission()) === 'granted'
      } catch {
        return false
      }
    }
    const [orientation, motion] = await Promise.all(sensorEvents().map(allowed))
    if (signal.aborted) return
    if (!orientation && !motion) throw Error('Sensors unavailable')
    if (orientation)
      window.addEventListener(
        'deviceorientation',
        (event) => {
          data.tiltLR = clamp(event.gamma ?? 0, -90, 90)
          data.tiltFB = clamp(event.beta ?? 0, -90, 90)
          emit()
        },
        { signal },
      )
    let previous: number | undefined
    if (motion)
      window.addEventListener(
        'devicemotion',
        (event) => {
          const a = [event.accelerationIncludingGravity, event.acceleration].find(
            (value) => value && [value.x, value.y, value.z].some(Number.isFinite),
          )
          if (!a) return
          data.accelX = Number.isFinite(a.x) ? a.x! : 0
          data.accelY = Number.isFinite(a.y) ? a.y! : 0
          data.accelZ = Number.isFinite(a.z) ? a.z! : 0
          const strength = Math.hypot(data.accelX, data.accelY, data.accelZ)
          const delta = Math.abs(strength - (previous ?? strength))
          previous = strength
          if (delta > 12) shake()
          else emit()
        },
        { signal },
      )
    if (!orientation || !motion) messages.set('sensor', notices.sensor)
  }
  async function start(device: DeviceKind, signal: AbortSignal) {
    try {
      await { mic: microphone, camera, sensor }[device](signal)
    } catch {
      unavailable(device, signal)
      return
    }
    if (signal.aborted) return
    active[device] = true
    changed()
    emit()
  }
  function stopAll() {
    if (disposed) return
    const stopped = [stop('mic'), stop('camera'), stop('sensor')].some(Boolean)
    if (!stopped && timer === undefined) return
    window.clearTimeout(timer)
    if (stopped) changed()
    flush()
    last = -Infinity
  }
  return {
    markDenied(device) {
      if (disposed) return
      stop(device)
      active[device] = device === 'mic'
      messages.set(device, notices[device])
      changed()
      emit()
    },
    async requestSensorPermission() {
      const signal = sessions.get('sensor')?.signal
      if (!signal || signal.aborted || !active.sensorPermissionPending) return false
      active.sensorPermissionPending = false
      messages.delete('sensor')
      await start('sensor', signal)
      return !signal.aborted
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    handleRequest(device, action) {
      if (disposed) return
      if (action === 'stop') {
        if (!stop(device)) return
        changed()
        emit()
      } else if (!sessions.has(device)) {
        const session = new AbortController()
        sessions.set(device, session)
        messages.delete(device)
        if (device !== 'camera') active[device] = true
        if (
          device === 'sensor' &&
          sensorEvents().some((event) => typeof event?.requestPermission === 'function')
        ) {
          active.sensorPermissionPending = true
          messages.set(device, 'センサーを許可するボタンを押してください')
          changed()
          emit()
          return
        }
        void start(device, session.signal)
        if (device !== 'camera') changed()
      }
    },
    setSimulatedInput(partial) {
      if (disposed) return
      for (const key of ['micVolume', 'tiltLR', 'tiltFB'] as const) {
        const value = partial[key]
        if (value === null) delete simulated[key]
        else if (value !== undefined)
          simulated[key] = key === 'micVolume' ? clamp(value, 0, 100) : clamp(value, -90, 90)
      }
      emit()
    },
    triggerSimulatedShake: shake,
    getActiveState: () => ({ ...active }),
    stopAll,
    dispose() {
      stopAll()
      disposed = true
      listeners.clear()
    },
  }
}
