import { expect, it, vi } from 'vitest'
import { createSensorPanel } from './sensorPanel'

const idle = {
  sensor: false,
  mic: false,
  camera: false,
  sensorPermissionPending: false,
  notice: null,
}
function setup() {
  const handlers = { onSimulatedInput: vi.fn(), onShake: vi.fn(), onReset: vi.fn() }
  const panel = createSensorPanel(handlers)
  return { panel, handlers, element: panel.element }
}

it('稼働中の入力だけを表示し、シェイクとリセットを通知する', () => {
  const { panel, handlers, element } = setup()
  expect(element.hidden).toBe(true)
  const inputs = [...element.querySelectorAll('input')]
  const shake = element.querySelector<HTMLButtonElement>('.bc-btn--shake')!
  panel.setActiveDevices({ ...idle, sensor: true })
  expect(element.hidden).toBe(false)
  expect(inputs.map((i) => i.parentElement!.hidden)).toEqual([false, false, true])
  shake.click()
  expect(handlers.onShake).toHaveBeenCalledOnce()
  inputs.forEach((input, index) => {
    if (index === 2) panel.setActiveDevices({ ...idle, mic: true })
    input.value = String([-72, 39, 100][index])
    input.dispatchEvent(new Event('input'))
  })
  expect(element.hidden).toBe(false)
  expect(shake.hidden).toBe(true)
  expect(inputs.map((i) => i.parentElement!.hidden)).toEqual([true, true, false])
  expect(handlers.onSimulatedInput.mock.calls).toEqual([
    [{ tiltLR: -72 }],
    [{ tiltFB: 39 }],
    [{ micVolume: 100 }],
  ])
  element.querySelector<HTMLButtonElement>('.bc-btn--sensor-reset')!.click()
  expect(inputs.map((i) => i.value)).toEqual(['0', '0', '0'])
  expect(handlers.onReset).toHaveBeenCalledOnce()
  panel.dispose()
  shake.click()
  expect(handlers.onShake).toHaveBeenCalledOnce()
})

it('カメラと通知を表示し、通知の HTML は文字として扱う', () => {
  const { panel, element } = setup()
  panel.setMode('stepUp')
  panel.setActiveDevices({ ...idle, camera: true })
  expect(element.hidden).toBe(false)
  expect(element.textContent).toContain('センサー・カメラ テスト')
  expect(element.querySelector('.bc-sensor-status')?.textContent).toContain('📷 カメラ')
  const notice = '<img src=x onerror=alert(1)>'
  panel.setActiveDevices({ ...idle, notice })
  expect(element.hidden).toBe(false)
  expect(element.querySelector('.bc-sensor-notice')?.textContent).toBe(notice)
  expect(element.querySelector('img')).toBeNull()
  panel.setActiveDevices(idle)
  expect(element.hidden).toBe(true)
  panel.dispose()
})

it('センサー許可とデバイス即時停止ボタンを表示して通知する', () => {
  const onRequestSensorPermission = vi.fn()
  const onStopDevices = vi.fn()
  const panel = createSensorPanel({
    onSimulatedInput: vi.fn(),
    onShake: vi.fn(),
    onReset: vi.fn(),
    onRequestSensorPermission,
    onStopDevices,
  })
  panel.setActiveDevices({ ...idle, sensorPermissionPending: true })
  const sensorButton = panel.element.querySelector<HTMLButtonElement>('.bc-btn--sensor-perm')!
  expect(sensorButton.hidden).toBe(false)
  sensorButton.click()
  expect(onRequestSensorPermission).toHaveBeenCalledOnce()

  panel.setActiveDevices({ ...idle, mic: true, camera: true })
  const stopButton = panel.element.querySelector<HTMLButtonElement>('.bc-btn--device-stop')!
  expect(stopButton.hidden).toBe(false)
  stopButton.click()
  expect(onStopDevices).toHaveBeenCalledOnce()
  panel.dispose()
})

it('同意バナーを安全に表示し、許可・拒否・解除を解決する', async () => {
  const { panel, element } = setup()
  const consent = panel.requestConsent('camera', '<script>x</script>')
  expect(element.querySelector<HTMLElement>('.bc-consent-banner')?.hidden).toBe(false)
  expect(element.querySelector('.bc-consent-text')?.textContent).toContain('<script>x</script>')
  expect(element.querySelector('script')).toBeNull()
  element.querySelector<HTMLButtonElement>('.bc-btn--consent-allow')!.click()
  await expect(consent).resolves.toBe(true)

  const denied = panel.requestConsent('mic', 'テスト作品')
  element.querySelector<HTMLButtonElement>('.bc-btn--consent-deny')!.click()
  await expect(denied).resolves.toBe(false)

  const cleared = panel.requestConsent('camera', '別作品')
  panel.clearConsent()
  await expect(cleared).resolves.toBe(false)
  expect(element.querySelector<HTMLElement>('.bc-consent-banner')?.hidden).toBe(true)
  panel.dispose()
})
