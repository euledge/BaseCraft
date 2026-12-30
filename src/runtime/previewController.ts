import p5Source from 'p5/lib/p5.min.js?raw'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import type { CodeSpan, DifficultyMode, PreviewController, RuntimeHostCallbacks } from '../types'
import { translateRuntimeError } from './errorTranslator'
import { instrumentUserCode } from './loopGuard'
import { buildGameApiScript } from './gameApi'
import {
  createDeviceBridge,
  type ActiveDevicesState,
  type DeviceBridgeController,
  type DeviceStateSnapshot,
} from './deviceBridge'

const api = buildGameApiScript(DEFAULT_SPRITE_PRESETS)

function documentFor(runId: string, guardId: string) {
  const nonce = crypto.randomUUID().replaceAll('-', '')
  const script = (source: string) =>
    `<script nonce="${nonce}">${source.replace(/<\/script/gi, '<\\/script')}</script>`
  const bootstrap = String.raw`(() => {
    const stopPropagation = Function.prototype.call.bind(Event.prototype.stopImmediatePropagation)
    const readData = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data').get)
    const readSource = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'source').get)
    const host = parent
    const setTimeout = window.setTimeout.bind(window)
    const clearTimeout = window.clearTimeout.bind(window)
    const setInterval = window.setInterval.bind(window)
    const clearInterval = window.clearInterval.bind(window)
    const post = parent.postMessage.bind(parent)
    document.currentScript?.remove()
    const guardId = "${guardId}"
    const runId = "${runId}"
    const send = (type,payload) => post({version:1,runId,type,payload}, '*')
    let deviceListener
    window.__bcDeviceBridge = {
      request(device, action) { send('DEVICE_REQUEST', {device, action}) },
      onState(listener) { deviceListener = listener }
    }
    window.__bcReportHighScore = (key,value) => send('HIGH_SCORE_SET',{key,value})
    let game, active = false, finished = false, ticks = 0, start = 0
    const now = performance.now.bind(performance)
    let reset
    const heartbeat = setInterval(() => send('HEARTBEAT'), 1000)
    function stop() {
      if (finished) return
      finished = true
      clearTimeout(reset)
      clearInterval(heartbeat)
      window.BaseCraft?.devices?.stopAll?.()
      window.BaseCraft?.sound?.stopAll?.()
      window.BaseCraft?.speech?.stop?.()
      document.querySelectorAll('audio,video').forEach(media => media.pause())
      game?.remove()
    }
    addEventListener('pagehide', () => { send('PAGEHIDE'); stop() }, true)
    function fail(error, event) {
      if (finished) return
      const stack = String(error?.stack ?? '').match(/basecraft-user\.js:(\d+):(\d+)/)
      const user = event?.filename?.endsWith('basecraft-user.js')
      const name = String(error?.name ?? 'Error').slice(0,100)
      send('ERROR', {
        phase: name === 'TimeoutError' ? 'timeout' : active ? 'runtime' : 'bootstrap',
        name, message:String(error?.message ?? error ?? event?.message).slice(0,2048),
        line:stack ? +stack[1] : user ? event.lineno : undefined,
        column:stack ? +stack[2] : user ? event.colno : undefined
      })
      stop()
    }
    addEventListener('error', e => fail(e.error,e))
    addEventListener('unhandledrejection', e => fail(e.reason))
    let userScript
    function removeScript(script) {
      script.removeAttribute('nonce')
      script.nonce = ''
      script.remove()
      userScript = undefined
    }
    Object.defineProperty(window, guardId, {writable:false, configurable:false, value() {
      // Inline scripts execute synchronously during append. Strip credentials before user statements.
      if (userScript) removeScript(userScript)
      if (!ticks) {
        start = now()
        reset = setTimeout(() => { ticks = 0 }, 0)
      }
      if (++ticks > 200000 || (!(ticks % 256) && now()-start > 250)) {
        const error = new Error('Loop budget exceeded')
        error.name = 'TimeoutError'
        fail(error)
        throw error
      }
    }})
    addEventListener('message', e => {
      if (finished || readSource(e) !== host) return
      const m = readData(e)
      if (m?.version !== 1) return
      stopPropagation(e)
      if (m.type === 'DEVICE_STATE') return deviceListener?.(m.payload)
      if (m.type === 'STOP') return stop()
      if (m.runId !== runId) return
      if (m.type !== 'RUN' || active || typeof m.payload?.code !== 'string') return
      active = true
      try {
        window.BaseCraft.highScore.__hydrate(m.payload.initialHighScores)
        const script = document.createElement('script')
        script.nonce = '${nonce}'
        script.textContent = m.payload.code + '\n//# sourceURL=basecraft-user.js'
        document.querySelectorAll('script,meta[http-equiv]').forEach(node => node.remove())
        userScript = script
        document.body.append(script)
        if (userScript) removeScript(script)
        if (finished) return
        game = p5.instance || new p5()
        if (!finished) { window.focus(); send('STARTED') }
      } catch (err) { fail(err) }
    })
    addEventListener('pointerdown', () => window.focus())
    // Wait for p5's automatic global-mode check before installing user callbacks.
    addEventListener('p5Ready', () => send('READY'), {once:true})
  })()`
  return `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <style>body{margin:0}canvas{touch-action:none;display:block;max-width:100%;height:auto!important}</style>
    <body>${script(bootstrap)}${script(p5Source)}${script(api)}</body>`
}

export interface PreviewControllerOptions {
  confirmDeviceAccess?: (device: 'mic' | 'camera') => Promise<boolean> | boolean
  deviceBridge?: DeviceBridgeController
  onDeviceActiveChange?: (state: ActiveDevicesState) => void
  getMode?: () => DifficultyMode
  getInitialHighScores?: () => Record<string, number>
  onHighScoreUpdate?: (key: string, value: number) => void
}

export function createPreviewController(
  container: HTMLElement,
  callbacks: RuntimeHostCallbacks,
  options?: PreviewControllerOptions,
): PreviewController {
  let last: [string, readonly CodeSpan[]] | undefined
  let disposeRun: (() => void) | undefined
  let disposed = false
  let forward: ((snapshot: DeviceStateSnapshot) => void) | undefined
  const deviceCallbacks = {
    onState: (snapshot: DeviceStateSnapshot) => forward?.(snapshot),
    onActiveChange: options?.onDeviceActiveChange,
  }
  const bridge = options?.deviceBridge ?? createDeviceBridge(deviceCallbacks)
  const unsubscribe = options?.deviceBridge?.subscribe?.(deviceCallbacks)
  function run(code: string, spans: readonly CodeSpan[] = []) {
    if (disposed) return
    disposeRun?.()
    last = [code, spans]
    const guardId = '__bcLG_' + crypto.randomUUID().replaceAll('-', '')
    const result = instrumentUserCode(code, guardId, true)
    function fail(raw: Parameters<typeof translateRuntimeError>[0]) {
      disposeRun?.()
      callbacks.onPhaseChange('error')
      callbacks.onError(translateRuntimeError(raw, spans, options?.getMode?.()))
    }
    if (!result.ok) return fail(result.error)
    const program = result
    const frame = document.createElement('iframe')
    frame.title = 'ゲームプレビュー'
    frame.tabIndex = 0
    frame.setAttribute('sandbox', 'allow-scripts')
    function focusFrame(force: boolean) {
      if (state === 'stopped' || !frame.isConnected) return
      if (!force) {
        const ae = document.activeElement
        if (
          ae &&
          ae !== document.body &&
          ae !== frame &&
          ae.closest('input,textarea,select,[contenteditable]')
        ) {
          return
        }
      }
      try {
        frame.focus({ preventScroll: true })
      } catch {
        frame.focus()
      }
      try {
        frame.contentWindow?.focus()
      } catch {
        // Ignore cross-origin/jsdom focus restrictions.
      }
    }
    const runId = crypto.randomUUID()
    frame.srcdoc = documentFor(runId, guardId)
    let state = 'loading'
    let lastBeat = performance.now()
    const watchdog = window.setInterval(() => {
      if (document.hidden) lastBeat = performance.now()
      if (performance.now() - lastBeat > 10000) {
        const loading = state === 'loading'
        fail({
          phase: loading ? 'bootstrap' : 'timeout',
          name: 'TimeoutError',
          message: 'Preview unresponsive',
        })
      }
    }, 1000)
    const updates: number[] = []
    let loaded = false
    function onLoad() {
      if (loaded || state !== 'loading') {
        fail({ phase: 'runtime', name: 'Error', message: 'Preview navigation blocked' })
      }
      loaded = true
    }
    frame.addEventListener('load', onLoad)
    const requests: number[] = []
    let starts = 0
    const lastStart = new Map<string, number>()
    const granted = new Set<string>()
    const pending = new Map<string, symbol>()
    async function confirm(device: 'mic' | 'camera') {
      const token = Symbol()
      pending.set(device, token)
      let allowed = false
      try {
        allowed = (await options?.confirmDeviceAccess?.(device)) === true
      } catch {
        // A failed prompt cannot authorize hardware access.
      }
      if (pending.get(device) !== token || state === 'stopped') return
      pending.delete(device)
      if (!allowed) return bridge.markDenied?.(device)
      granted.add(device)
      bridge.handleRequest(device, 'start')
      focusFrame(false)
    }
    forward = (payload) => {
      if (state === 'sent' || state === 'running') {
        // The child removes sessions marked inactive. Preserve requests awaiting consent.
        if (payload.active && pending.size) {
          const active = { ...payload.active }
          if (pending.has('mic')) active.mic = true
          if (pending.has('camera')) active.camera = true
          payload = { ...payload, active }
        }
        frame.contentWindow?.postMessage({ version: 1, type: 'DEVICE_STATE', payload }, '*')
      }
    }
    let count = 0
    function receive(event: MessageEvent) {
      const m = event.data
      if (
        state === 'stopped' ||
        !event.source ||
        event.source !== frame.contentWindow ||
        m?.version !== 1 ||
        m.runId !== runId
      )
        return
      if (m.type === 'PAGEHIDE') {
        disposeRun?.()
        callbacks.onPhaseChange('stopped')
        return
      }
      if (m.type === 'READY' && state === 'loading') {
        state = 'sent'
        const initialHighScores = options?.getInitialHighScores?.() ?? {}
        frame.contentWindow?.postMessage(
          { version: 1, runId, type: 'RUN', payload: { code: program.code, initialHighScores } },
          '*',
        )
      } else if (m.type === 'DEVICE_REQUEST' && (state === 'sent' || state === 'running')) {
        const { device, action } = m.payload ?? {}
        if (device !== 'mic' && device !== 'camera' && device !== 'sensor') return
        if (action === 'stop') {
          pending.delete(device)
          return bridge.handleRequest(device, 'stop')
        }
        if (action !== 'start' || starts >= 30 || pending.has(device)) return
        const now = performance.now()
        while (requests.length && now - requests[0] >= 1000) requests.shift()
        if (requests.length >= 10 || now - (lastStart.get(device) ?? -Infinity) < 500) return
        starts++
        lastStart.set(device, now)
        requests.push(now)
        if (device !== 'sensor' && options?.confirmDeviceAccess && !granted.has(device)) {
          void confirm(device)
          return
        }
        bridge.handleRequest(device, action)
      } else if (m.type === 'HIGH_SCORE_SET' && (state === 'sent' || state === 'running')) {
        const { key, value } = m.payload ?? {}
        if (
          typeof key === 'string' &&
          key.length > 0 &&
          key.length <= 64 &&
          Number.isFinite(value)
        ) {
          const now = performance.now()
          while (updates.length && now - updates[0] >= 1000) updates.shift()
          if (count >= 100 || updates.length >= 10) return
          updates.push(now)
          count++
          options?.onHighScoreUpdate?.(key, value)
        }
      } else if (m.type === 'STARTED' && state === 'sent') {
        state = 'running'
        lastBeat = performance.now()
        callbacks.onPhaseChange('running')
        focusFrame(false)
      } else if (m.type === 'HEARTBEAT' && state === 'running') {
        const now = performance.now()
        if (now - lastBeat >= 250) lastBeat = now
      } else if (m.type === 'ERROR') {
        const p = m.payload
        if (
          !['runtime', 'bootstrap', 'syntax', 'timeout'].includes(p?.phase) ||
          typeof p.name !== 'string' ||
          p.name.length > 100 ||
          typeof p.message !== 'string' ||
          p.message.length > 2048
        )
          return
        const line = Number.isSafeInteger(p.line) && p.line > 0 ? p.line : undefined
        const column =
          line && Number.isSafeInteger(p.column) && p.column > 0
            ? program.originalColumn(line, p.column)
            : undefined
        fail({ phase: p.phase, name: p.name, message: p.message, line, column })
      }
    }
    disposeRun = () => {
      state = 'stopped'
      frame.removeEventListener('load', onLoad)
      pending.clear()
      forward = undefined
      bridge.stopAll()
      disposeRun = undefined
      window.removeEventListener('message', receive)
      window.clearInterval(watchdog)
      frame.contentWindow?.postMessage({ version: 1, type: 'STOP' }, '*')
      frame.remove()
    }
    window.addEventListener('message', receive)
    container.append(frame)
    focusFrame(true)
    callbacks.onPhaseChange('loading')
  }
  return {
    run,
    restart() {
      if (last) run(...last)
    },
    stop() {
      if (disposed) return
      if (disposeRun) disposeRun()
      else bridge.stopAll()
      callbacks.onPhaseChange('stopped')
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (disposeRun) disposeRun()
      else bridge.stopAll()
      unsubscribe?.()
      if (!options?.deviceBridge) bridge.dispose()
      last = undefined
    },
  }
}
