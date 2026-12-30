// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { buildGameApiScript } from './gameApi'

function boot() {
  const script = buildGameApiScript([])
  expect(script).not.toMatch(/<\/script/i)
  window.eval(script)
  return (window as any).BaseCraft
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('hides the bridge and reads mirrored cells and device snapshots', async () => {
  let update!: (state: object) => void
  const request = vi.fn()
  vi.stubGlobal('__bcDeviceBridge', {
    request,
    onState(fn: typeof update) {
      update = fn
    },
  })
  const { mic, sensor, camera, devices } = boot()
  expect('__bcDeviceBridge' in window).toBe(false)
  await Promise.all([mic.start(), sensor.start(), camera.start()])
  const grid = Array(256).fill(0)
  grid[15] = 99
  grid[240] = 42
  update({
    micVolume: 35,
    tiltLR: -60,
    tiltFB: 55,
    accelX: 3,
    accelY: 4,
    accelZ: 12,
    shaken: true,
    cameraMotion: 32,
    cameraGrid: grid,
    notice: '<img src=x>',
  })
  expect(document.body.textContent).toBe('<img src=x>')
  expect(document.querySelector('img')).toBeNull()
  expect([mic.volume(), mic.isLoud(), mic.isLoud(36)]).toEqual([35, true, false])
  expect([sensor.tilt(), sensor.tilt('fb'), sensor.isShaken()]).toEqual([-60, 55, true])
  expect(['x', 'y', 'z', 'strength'].map(sensor.accel)).toEqual([3, 4, 12, 13])
  expect([camera.motion(), camera.motionAt(0, 0), camera.motionAt(400, 400)]).toEqual([32, 99, 42])
  devices.stopAll()
  for (const key of ['mic', 'sensor', 'camera']) {
    expect(request).toHaveBeenCalledWith(key, 'start')
    expect(request).toHaveBeenCalledWith(key, 'stop')
  }
  expect(mic.volume()).toBe(0)
})

function emit(name: string, values: object) {
  window.dispatchEvent(Object.assign(new Event(name), values))
}

it.each(['stopAll', 'pagehide'])('releases local devices on %s', async (mode) => {
  vi.useFakeTimers()
  const stop = vi.fn(),
    close = vi.fn()
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal(
    'AudioContext',
    class {
      close = close
      createAnalyser() {
        return { getByteTimeDomainData: (data: Uint8Array) => data.fill(192) }
      }
      createMediaStreamSource() {
        return { connect: vi.fn() }
      }
    },
  )
  vi.stubGlobal('DeviceOrientationEvent', class {})
  vi.stubGlobal('DeviceMotionEvent', class {})
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
  const data = new Uint8ClampedArray(1024)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data }),
  } as unknown as CanvasRenderingContext2D)
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    globalAlpha: 1,
  }
  vi.stubGlobal('drawingContext', ctx)
  const { mic, sensor, camera, devices } = boot()
  await Promise.all([mic.start(), sensor.start(), camera.start()])
  expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
  expect(mic.volume()).toBe(50)
  emit('deviceorientation', { gamma: -35, beta: 110 })
  emit('devicemotion', { acceleration: { x: 0, y: 0, z: 0 } })
  emit('devicemotion', { acceleration: { x: 20, y: 0, z: 0 } })
  expect([sensor.tilt(), sensor.tilt('fb'), sensor.accel(), sensor.isShaken()]).toEqual([
    -35,
    90,
    20,
    true,
  ])
  data.fill(255, 0, 4)
  vi.advanceTimersByTime(100)
  expect(camera.motionAt(399, 1)).toBe(100)
  expect(camera.motion()).toBe(100 / 256)
  camera.draw(45)
  expect(ctx.globalAlpha).toBe(0.45)
  expect(ctx.scale).toHaveBeenCalledWith(-1, 1)
  expect(ctx.drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 400, 400)
  const video = ctx.drawImage.mock.calls[0][0] as HTMLVideoElement
  expect(video.hasAttribute('playsinline')).toBe(true)
  expect(video.muted).toBe(true)
  expect(ctx.save).toHaveBeenCalledOnce()
  expect(ctx.restore).toHaveBeenCalledOnce()
  if (mode === 'pagehide') emit(mode, {})
  else devices.stopAll()
  expect(pause).toHaveBeenCalledOnce()
  expect(stop).toHaveBeenCalledTimes(2)
  expect(close).toHaveBeenCalledOnce()
  expect([mic.volume(), sensor.tilt(), sensor.isShaken(), camera.motion()]).toEqual([
    0,
    0,
    false,
    0,
  ])
})

it('requests permission from a tap', async () => {
  const requestPermission = vi.fn(async () => 'granted')
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
  const { sensor } = boot()
  await sensor.start()
  expect(requestPermission).not.toHaveBeenCalled()
  const button = document.querySelector('button')!
  expect(button.textContent).toBe('センサーをきょかする')
  button.click()
  await vi.waitFor(() => {
    emit('deviceorientation', { gamma: 22 })
    expect(sensor.tilt()).toBe(22)
  })
})

it('handles unavailable devices and denial once without rendering error markup', async () => {
  vi.stubGlobal('navigator', {})
  const { mic, camera, sensor } = boot()
  await Promise.all([mic.start(), sensor.start()])
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('<img>')) },
  })
  await camera.start()
  const toast = document.querySelector('[role=status]')!
  expect(toast.textContent).toContain('カメラ')
  expect(toast.childElementCount).toBe(0)
  await camera.start()
  expect(document.querySelector('[role=status]')).toBe(toast)
  expect([
    mic.volume(),
    mic.isLoud(),
    sensor.accel(),
    sensor.isShaken(),
    camera.motionAt(),
  ]).toEqual([0, false, 0, false, 0])
})

it('releases late streams after stop', async () => {
  const stop = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  })
  const { camera } = boot()
  const pending = camera.start()
  camera.stop()
  await pending
  expect(stop).toHaveBeenCalledOnce()
})

it('draws the preview frame only after decoding', async () => {
  let update!: (state: object) => void
  vi.stubGlobal('__bcDeviceBridge', {
    request: vi.fn(),
    onState(fn: typeof update) {
      update = fn
    },
  })
  const image = new Image()
  const next = new Image()
  const late = new Image()
  const latest = new Image()
  const images = [image, next, late, latest]
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        return images.shift()!
      }
    },
  )
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
  }
  vi.stubGlobal('drawingContext', ctx)
  const { camera } = boot()
  await camera.start()
  update({ cameraFrameDataUrl: 'data:image/jpeg;base64,AA==' })
  camera.draw()
  expect(ctx.drawImage).not.toHaveBeenCalled()
  update({ cameraFrameDataUrl: 'data:image/jpeg;base64,BB==' })
  image.dispatchEvent(new Event('load'))
  camera.draw()
  expect(ctx.drawImage).toHaveBeenCalledWith(image, 0, 0, 400, 400)
  update({ cameraFrameDataUrl: undefined })
  camera.draw()
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  update({ cameraFrameDataUrl: null })
  next.dispatchEvent(new Event('load'))
  camera.draw()
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  update({ cameraFrameDataUrl: 'data:image/jpeg;base64,CC==' })
  update({ cameraFrameDataUrl: 'data:image/jpeg;base64,DD==' })
  latest.dispatchEvent(new Event('load'))
  late.dispatchEvent(new Event('load'))
  camera.draw()
  expect(ctx.drawImage).toHaveBeenLastCalledWith(latest, 0, 0, 400, 400)
  camera.stop()
})

it('ignores inherited sessions, restarts after parent shutdown and stops only once', async () => {
  let update!: (state: object) => void
  const request = vi.fn()
  vi.stubGlobal('__bcDeviceBridge', {
    request,
    onState(fn: typeof update) {
      update = fn
    },
  })
  const { camera } = boot()
  Object.defineProperty(Object.prototype, 'camera', { configurable: true, value: {} })
  try {
    camera.stop()
    await camera.start()
    update({ active: { camera: false } })
    await camera.start()
    camera.stop()
    camera.stop()
    expect(request.mock.calls).toEqual([
      ['camera', 'start'],
      ['camera', 'start'],
      ['camera', 'stop'],
    ])
  } finally {
    Reflect.deleteProperty(Object.prototype, 'camera')
  }
})

it('samples while resume is pending and removes gesture listeners on stop', async () => {
  const resume = vi.fn(() => new Promise<void>(() => {}))
  const stop = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  })
  let sample = 192
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended'
      resume = resume
      close = vi.fn()
      createAnalyser() {
        return { getByteTimeDomainData: (data: Uint8Array) => data.fill(sample) }
      }
      createMediaStreamSource() {
        return { connect: vi.fn() }
      }
    },
  )
  const { mic } = boot()
  await mic.start()
  expect(mic.volume()).toBe(50)
  expect(resume).toHaveBeenCalledOnce()
  emit('pointerdown', {})
  emit('pointerdown', {})
  expect(resume).toHaveBeenCalledTimes(2)
  sample = 160
  expect(mic.volume()).toBe(25)
  expect(stop).not.toHaveBeenCalled()
  mic.stop()
  emit('keydown', {})
  expect(resume).toHaveBeenCalledTimes(2)
})

it('prefers finite gravity axes and detects strength changes strictly above 12', async () => {
  vi.stubGlobal('DeviceMotionEvent', class {})
  const { sensor } = boot()
  await sensor.start()
  const empty = { x: null, y: null, z: null }
  emit('devicemotion', { acceleration: empty, accelerationIncludingGravity: { x: 20 } })
  expect(sensor.accel('x')).toBe(20)
  expect(sensor.isShaken()).toBe(false)
  emit('devicemotion', { acceleration: { x: 30 }, accelerationIncludingGravity: { y: 8 } })
  expect(sensor.accel()).toBe(8)
  expect(sensor.isShaken()).toBe(false)
  emit('devicemotion', { acceleration: { z: 21 }, accelerationIncludingGravity: empty })
  expect(sensor.accel()).toBe(21)
  expect(sensor.isShaken()).toBe(true)
})
