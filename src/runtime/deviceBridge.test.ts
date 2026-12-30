// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createDeviceBridge, type DeviceStateSnapshot } from './deviceBridge'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  const snapshots: DeviceStateSnapshot[] = []
  const bridge = createDeviceBridge({ onState: (state) => snapshots.push(state) })
  return { bridge, latest: () => snapshots.at(-1)! }
}

it('samples RMS and camera brightness changes and releases both devices', async () => {
  const { bridge, latest } = setup()
  const audio = vi.fn(),
    video = vi.fn()
  const getUserMedia = vi
    .fn()
    .mockResolvedValueOnce({ getTracks: () => [{ stop: audio }] })
    .mockResolvedValueOnce({ getTracks: () => [{ stop: video }] })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const close = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal(
    'AudioContext',
    class {
      close = close
      createAnalyser() {
        return { fftSize: 32, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.5) }
      }
      createMediaStreamSource() {
        return { connect: vi.fn() }
      }
    },
  )
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2)
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(160)
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const pixels = new Uint8ClampedArray(160 * 160 * 4)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,abc')
  bridge.handleRequest('mic', 'start')
  bridge.handleRequest('camera', 'start')
  await vi.advanceTimersByTimeAsync(120)
  expect(latest()).toMatchObject({
    micVolume: 50,
    cameraMotion: 0,
    cameraFrameDataUrl: 'data:image/jpeg;base64,abc',
  })
  pixels.fill(255)
  bridge.setSimulatedInput({ tiltLR: 5 })
  await vi.advanceTimersByTimeAsync(40)
  expect(latest()).not.toHaveProperty('cameraFrameDataUrl')
  await vi.advanceTimersByTimeAsync(80)
  expect(latest().cameraGrid).toHaveLength(256)
  expect(latest().cameraMotion).toBeCloseTo(100)
  bridge.stopAll()
  expect(pause).toHaveBeenCalledOnce()
  expect(audio).toHaveBeenCalledOnce()
  expect(video).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
  expect((play.mock.contexts[0] as HTMLMediaElement).srcObject).toBeNull()
  expect(latest()).toMatchObject({ micVolume: 0, cameraGrid: [], cameraFrameDataUrl: null })
  expect(vi.getTimerCount()).toBe(0)
})

it('releases a stream granted after disposal', async () => {
  const { bridge } = setup()
  const stop = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  })
  bridge.handleRequest('camera', 'start')
  bridge.dispose()
  await vi.advanceTimersByTimeAsync(0)
  expect(stop).toHaveBeenCalledOnce()
})

it('reports unavailable devices and denied permissions while simulation still works', async () => {
  const { bridge, latest } = setup()
  vi.stubGlobal('navigator', {})
  bridge.handleRequest('mic', 'start')
  await vi.advanceTimersByTimeAsync(0)
  expect(latest().notice).toContain('マイク')
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(Error()) } })
  bridge.handleRequest('camera', 'start')
  await vi.advanceTimersByTimeAsync(0)
  vi.advanceTimersByTime(40)
  expect(latest().notice).toContain('マイク')
  expect(latest().notice).toContain('カメラ')
  expect(bridge.getActiveState()).toMatchObject({ mic: true, camera: false })
  const requestPermission = vi.fn().mockResolvedValue('denied')
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
  vi.stubGlobal('DeviceMotionEvent', { requestPermission })
  bridge.handleRequest('sensor', 'start')
  await vi.advanceTimersByTimeAsync(0)
  expect(requestPermission).not.toHaveBeenCalled()
  expect(await bridge.requestSensorPermission()).toBe(false)
  vi.advanceTimersByTime(40)
  expect(requestPermission).toHaveBeenCalledTimes(2)
  expect(latest().notice).toContain('傾き')
  bridge.setSimulatedInput({ micVolume: 110, tiltLR: 32, tiltFB: -45 })
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ micVolume: 100, tiltLR: 32, tiltFB: -45 })
  expect(latest().notice).toBeUndefined()
  bridge.triggerSimulatedShake()
  vi.advanceTimersByTime(40)
  expect(latest().shaken).toBe(true)
  vi.advanceTimersByTime(350)
  expect(latest().shaken).toBe(false)
  bridge.dispose()
})

it('clamps orientation, restores readings after overrides and detects sudden acceleration', async () => {
  const { bridge, latest } = setup()
  vi.stubGlobal('DeviceOrientationEvent', Event)
  vi.stubGlobal('DeviceMotionEvent', Event)
  bridge.handleRequest('sensor', 'start')
  await vi.advanceTimersByTimeAsync(0)
  const tilt = () =>
    window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 95, beta: -170 }))
  tilt()
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ tiltLR: 90, tiltFB: -90 })
  bridge.setSimulatedInput({ tiltLR: -10 })
  tilt()
  vi.advanceTimersByTime(40)
  expect(latest().tiltLR).toBe(-10)
  bridge.setSimulatedInput({ tiltLR: null })
  vi.advanceTimersByTime(40)
  expect(latest().tiltLR).toBe(90)
  for (const z of [9, 30])
    window.dispatchEvent(
      Object.assign(new Event('devicemotion'), {
        accelerationIncludingGravity: { x: null, y: null, z: null },
        acceleration: { x: 1, y: 2, z },
      }),
    )
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ accelX: 1, accelY: 2, accelZ: 30, shaken: true })
  vi.advanceTimersByTime(350)
  expect(latest().shaken).toBe(false)
  bridge.stopAll()
  tilt()
  expect(latest().tiltLR).toBe(0)
})

it('keeps the test panel active after mic denial and missing sensors until stopped', async () => {
  const { bridge, latest } = setup()
  const onActiveChange = vi.fn()
  bridge.subscribe?.({ onState: vi.fn(), onActiveChange })
  const getUserMedia = vi.fn().mockRejectedValue(Error('denied'))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('DeviceOrientationEvent', undefined)
  vi.stubGlobal('DeviceMotionEvent', undefined)

  bridge.handleRequest('mic', 'start')
  expect(bridge.getActiveState().mic).toBe(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(onActiveChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ mic: true, notice: expect.stringContaining('テストスライダー') }),
  )
  bridge.handleRequest('sensor', 'start')
  expect(bridge.getActiveState().sensor).toBe(true)
  await vi.advanceTimersByTimeAsync(0)
  expect(onActiveChange).toHaveBeenLastCalledWith({
    mic: true,
    sensor: true,
    camera: false,
    sensorPermissionPending: false,
    notice: expect.stringContaining('シェイク'),
  })
  bridge.handleRequest('mic', 'start')
  expect(getUserMedia).toHaveBeenCalledOnce()
  bridge.setSimulatedInput({ micVolume: 42, tiltLR: -20 })
  bridge.triggerSimulatedShake()
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ micVolume: 42, tiltLR: -20, shaken: true })
  bridge.handleRequest('mic', 'stop')
  expect(bridge.getActiveState()).toMatchObject({ mic: false, sensor: true })
  bridge.stopAll()
  expect(bridge.getActiveState()).toEqual({
    mic: false,
    sensor: false,
    camera: false,
    sensorPermissionPending: false,
    notice: null,
  })
  bridge.dispose()
})

it('requests permission only during the gesture and then listens for orientation', async () => {
  const { bridge, latest } = setup()
  const requestPermission = vi.fn().mockResolvedValue('granted')
  vi.stubGlobal('DeviceOrientationEvent', { requestPermission })
  bridge.handleRequest('sensor', 'start')
  expect(bridge.getActiveState()).toMatchObject({ sensor: true, sensorPermissionPending: true })
  expect(requestPermission).not.toHaveBeenCalled()
  const permission = bridge.requestSensorPermission()
  expect(requestPermission).toHaveBeenCalledOnce()
  expect(await permission).toBe(true)
  expect(bridge.getActiveState().sensorPermissionPending).toBe(false)
  window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 15 }))
  vi.advanceTimersByTime(40)
  expect(latest().tiltLR).toBe(15)
  bridge.dispose()
})

it('samples suspended WebKit audio and retries resume on gesture until stopped', async () => {
  const { bridge, latest } = setup()
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
  })
  const resume = vi.fn(() => new Promise<void>(() => {}))
  vi.stubGlobal('AudioContext', undefined)
  vi.stubGlobal(
    'webkitAudioContext',
    class {
      state = 'suspended'
      resume = resume
      close = vi.fn()
      createAnalyser() {
        return { fftSize: 32, getFloatTimeDomainData: (a: Float32Array) => a.fill(0.25) }
      }
      createMediaStreamSource() {
        return { connect: vi.fn() }
      }
    },
  )
  bridge.handleRequest('mic', 'start')
  await vi.advanceTimersByTimeAsync(60)
  expect(latest().micVolume).toBe(25)
  window.dispatchEvent(new Event('pointerdown'))
  expect(resume).toHaveBeenCalledTimes(2)
  bridge.dispose()
  window.dispatchEvent(new Event('keydown'))
  expect(resume).toHaveBeenCalledTimes(2)
})

it('coalesces input, resets individual devices and ignores repeated stops', () => {
  const { bridge, latest } = setup()
  const onState = vi.fn(),
    onActiveChange = vi.fn()
  bridge.subscribe?.({ onState, onActiveChange })
  for (let i = 1; i <= 50; i++) bridge.setSimulatedInput({ micVolume: i, tiltLR: i, tiltFB: i })
  vi.advanceTimersByTime(39)
  expect(onState).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(1)
  expect(latest().micVolume).toBe(50)
  bridge.handleRequest('mic', 'stop')
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ micVolume: 0, tiltLR: 50 })
  bridge.handleRequest('sensor', 'stop')
  vi.advanceTimersByTime(40)
  expect(latest()).toMatchObject({ tiltLR: 0, tiltFB: 0 })
  bridge.handleRequest('sensor', 'stop')
  vi.advanceTimersByTime(40)
  expect(onState).toHaveBeenCalledTimes(4)
  expect(onActiveChange).toHaveBeenCalledTimes(2)
  bridge.dispose()
})
