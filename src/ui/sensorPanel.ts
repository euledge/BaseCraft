import type { ActiveDevicesState } from '../runtime'
import type { DifficultyMode } from '../types'

export interface SensorPanelHandlers {
  onSimulatedInput(partial: {
    micVolume?: number | null
    tiltLR?: number | null
    tiltFB?: number | null
  }): void
  onShake(): void
  onReset(): void
  onStopDevices?(): void
  onRequestSensorPermission?(): void
}

export interface SensorPanel {
  readonly element: HTMLElement
  setMode(mode: DifficultyMode): void
  setActiveDevices(state: ActiveDevicesState): void
  requestConsent(device: 'mic' | 'camera', projectTitle: string): Promise<boolean>
  clearConsent(): void
  resetInputs(): void
  dispose(): void
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

export function createSensorPanel(handlers: SensorPanelHandlers): SensorPanel {
  const events = new AbortController()
  const { signal } = events
  const element = node('section', 'bc-sensor-panel')
  const header = node('div', 'bc-sensor-panel-header')
  const title = node('h3', 'bc-sensor-panel-title')
  const status = node('div', 'bc-sensor-status')
  header.append(title, status)
  const controls = node('div', 'bc-sensor-controls')
  const actions = node('div', 'bc-sensor-actions')
  const shake = node('button', 'bc-btn bc-btn--shake', '端末をふるテスト')
  const reset = node('button', 'bc-btn bc-btn--sensor-reset', 'リセット')
  shake.type = reset.type = 'button'
  const sensorPermission = node('button', 'bc-btn bc-btn--sensor-perm', 'センサーをきょかする')
  const stopDevices = node('button', 'bc-btn bc-btn--device-stop', 'カメラ・マイクをとめる')
  sensorPermission.type = stopDevices.type = 'button'
  actions.append(shake, reset, sensorPermission, stopDevices)
  const notice = node('p', 'bc-sensor-notice')
  const consentBanner = node('div', 'bc-consent-banner')
  const consentText = node('p', 'bc-consent-text')
  const consentActions = node('div', 'bc-consent-actions')
  const allow = node('button', 'bc-btn bc-btn--consent-allow', 'つかう')
  const deny = node('button', 'bc-btn bc-btn--consent-deny', 'やめる')
  allow.type = deny.type = 'button'
  consentActions.append(allow, deny)
  consentBanner.append(consentText, consentActions)
  element.append(header, consentBanner, controls, actions, notice)
  consentBanner.hidden = true

  let consentResolve: ((allowed: boolean) => void) | null = null
  let consentPending = false
  function clearConsent() {
    consentResolve?.(false)
    consentResolve = null
    consentPending = false
    consentBanner.hidden = true
  }
  function requestConsent(device: 'mic' | 'camera', projectTitle: string): Promise<boolean> {
    clearConsent()
    consentPending = true
    consentBanner.hidden = false
    consentText.textContent = `「${projectTitle}」が${device === 'camera' ? 'カメラ' : 'マイク'}をつかおうとしています。つかってもいい？`
    return new Promise((resolve) => {
      consentResolve = (allowed) => {
        consentResolve = null
        consentPending = false
        consentBanner.hidden = true
        resolve(allowed)
        updateVisibility()
      }
    })
  }

  function slider(key: 'tiltLR' | 'tiltFB' | 'micVolume', label: string) {
    const row = node('label', 'bc-sensor-row')
    const input = node('input', 'bc-sensor-slider')
    const value = node('span', 'bc-sensor-value')
    input.type = 'range'
    input.min = key === 'micVolume' ? '0' : '-90'
    input.max = key === 'micVolume' ? '100' : '90'
    input.setAttribute('aria-label', label)
    input.addEventListener(
      'input',
      () => {
        value.textContent = input.value
        handlers.onSimulatedInput({ [key]: input.valueAsNumber })
      },
      { signal },
    )
    row.append(node('span', 'bc-sensor-label', label), input, value)
    controls.append(row)
    return { row, input, value }
  }

  const lr = slider('tiltLR', '左右のかたむき')
  const fb = slider('tiltFB', '前後のかたむき')
  const micLevel = slider('micVolume', 'マイク音量')

  function resetInputs() {
    for (const { input, value } of [lr, fb, micLevel]) {
      input.value = value.textContent = '0'
    }
  }

  shake.addEventListener('click', () => handlers.onShake(), { signal })
  sensorPermission.addEventListener('click', () => handlers.onRequestSensorPermission?.(), {
    signal,
  })
  stopDevices.addEventListener('click', () => handlers.onStopDevices?.(), { signal })
  allow.addEventListener('click', () => consentResolve?.(true), { signal })
  deny.addEventListener('click', () => consentResolve?.(false), { signal })
  reset.addEventListener(
    'click',
    () => {
      resetInputs()
      handlers.onReset()
    },
    { signal },
  )

  function setMode(mode: DifficultyMode) {
    title.textContent = mode === 'easy' ? 'センサー・マイク テスト' : 'センサー・カメラ テスト'
  }

  function setActiveDevices(state: ActiveDevicesState) {
    const { mic, sensor, camera } = state
    sensorPermission.hidden = !state.sensorPermissionPending
    stopDevices.hidden = !(mic || camera)
    element.hidden = !(
      mic ||
      sensor ||
      camera ||
      state.sensorPermissionPending ||
      !!state.notice ||
      consentPending
    )
    status.replaceChildren()
    for (const [active, label] of [
      [mic, '🎤 マイク'],
      [sensor, '📱 かたむき'],
      [camera, '📷 カメラ'],
    ] as const) {
      if (active) status.append(node('span', 'status-badge is-active', label))
    }
    lr.row.hidden = fb.row.hidden = shake.hidden = !sensor
    micLevel.row.hidden = !mic
    controls.hidden = actions.hidden = !(sensor || mic)
    notice.hidden = !state.notice
    notice.textContent = state.notice ?? ''
  }

  function updateVisibility() {
    element.hidden = !(
      stopDevices.hidden === false ||
      sensorPermission.hidden === false ||
      !notice.hidden ||
      consentPending
    )
  }

  setMode('easy')
  resetInputs()
  setActiveDevices({
    mic: false,
    sensor: false,
    camera: false,
    sensorPermissionPending: false,
    notice: null,
  })
  return {
    element,
    setMode,
    setActiveDevices,
    requestConsent,
    clearConsent,
    resetInputs,
    dispose() {
      events.abort()
      element.remove()
    },
  }
}
