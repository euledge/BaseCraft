// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import {
  buildGameApiScript,
  createPreviewController,
  createDeviceBridge,
  instrumentUserCode,
  translateRuntimeError,
} from './index'

it('guards loops and functions without changing lines or directives', () => {
  const source =
    'function f(){ "use strict";\nfor(;;) while(true) break; do {} while(false); missing() }'
  const result = instrumentUserCode(source)
  if (!result.ok) throw Error(result.error.message)
  expect(result.code.match(/__bcLoopGuard/g)).toHaveLength(4)
  expect(result.code).toContain('"use strict";')
  expect(result.originalColumn(2, result.code.split('\n')[1].indexOf('missing') + 1)).toBe(
    source.split('\n')[1].indexOf('missing') + 1,
  )
  expect(() => new Function(result.code)).not.toThrow()
  const loop = instrumentUserCode('while(true);')
  expect(loop.code).toContain('while(true){__bcLoopGuard();')
})

it('locates a syntax error before creating a frame', () => {
  const host = document.createElement('div')
  const callbacks = { onError: vi.fn(), onPhaseChange: vi.fn() }
  const controller = createPreviewController(host, callbacks)
  controller.run('let a;\nlet = ;')
  expect(callbacks.onPhaseChange).toHaveBeenCalledWith('error')
  expect(callbacks.onError).toHaveBeenCalledWith(
    expect.objectContaining({
      phase: 'syntax',
      line: 2,
      column: 7,
      friendlyTitle: '書き方を見なおそう',
    }),
  )
  expect(host.childElementCount).toBe(0)
  controller.dispose()
})

it('translates errors and uses only known positions in half-open spans', () => {
  const spans = [
    { blockId: 'inner', startLine: 2, startCol: 2, endLine: 2, endCol: 6 },
    { blockId: 'outer', startLine: 1, startCol: 1, endLine: 3, endCol: 1 },
  ]
  const raw = { phase: 'runtime' as const, name: 'ReferenceError', message: 'missing', line: 2 }
  expect(translateRuntimeError({ ...raw, column: 2 }, spans)).toMatchObject({
    blockId: 'inner',
    friendlyTitle: '名前が見つからないよ',
  })
  expect(translateRuntimeError({ ...raw, column: 6 }, spans).blockId).toBe('outer')
  expect(translateRuntimeError(raw, spans).blockId).toBeUndefined()
  expect(translateRuntimeError({ ...raw, phase: 'timeout' }).hint).toContain('くりかえす')
})

it('embeds safe presets and supports circle collisions, score and countdown', () => {
  const script = buildGameApiScript([
    ...DEFAULT_SPRITE_PRESETS,
    { ...DEFAULT_SPRITE_PRESETS[0], id: '</script>' },
  ])
  expect(script).not.toMatch(/<\/script/i)
  expect(script).toContain('"cat"')
  let now = 0
  const api = new Function('window', 'performance', script + 'return window.BaseCraft')(
    new EventTarget(),
    { now: () => now },
  )
  api.sprites.create('a', 'cat', 0, 0, 10)
  api.sprites.create('b', { kind: 'emoji', text: '🍎' }, 10, 0, 10)
  expect(api.sprites.overlaps('a', 'b')).toBe(true)
  api.sprites.move('b', 1, 0)
  expect(api.sprites.overlaps('a', 'b')).toBe(false)
  api.score.set(5)
  api.score.add(2)
  expect(api.score.get()).toBe(7)
  expect(api.timer.remaining()).toBe(0)
  api.timer.start(3)
  now = 1500
  expect(api.timer.elapsed()).toBe(1.5)
  expect(api.timer.remaining()).toBe(2)
  now = 4000
  expect(api.timer.remaining()).toBe(0)
})

it('isolates runs and releases the frame and listeners', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const callbacks = { onError: vi.fn(), onPhaseChange: vi.fn() }
  const controller = createPreviewController(host, callbacks)
  const current = () => host.querySelector('iframe')!
  const id = () => current().srcdoc.match(/const runId = "([^"]+)"/)![1]
  function send(type: string, runId: string, source = current().contentWindow) {
    window.dispatchEvent(new MessageEvent('message', { source, data: { version: 1, type, runId } }))
  }
  controller.run('function setup(){ const value = "</script>unique" }')
  expect(current().getAttribute('sandbox')).toBe('allow-scripts')
  expect(current().srcdoc).not.toContain('unique" }')
  const scripts = [...current().srcdoc.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)]
  expect(scripts).toHaveLength(3)
  for (const match of scripts) new Function(match[1])
  for (const part of [
    'const setTimeout = window.setTimeout.bind(window)',
    'Event.prototype.stopImmediatePropagation',
    'document.currentScript?.remove()',
    "script.removeAttribute('nonce')",
    'Object.defineProperty(window, guardId',
  ])
    expect(scripts[0][1]).toContain(part)
  const guard = current().srcdoc.match(/__bcLG_[a-f0-9]{32}/)![0]
  const stale = id()
  const old = current().contentWindow
  controller.restart()
  expect(current().srcdoc).not.toContain(guard)
  const active = id()
  send('READY', active)
  send('STARTED', stale)
  send('STARTED', active, old)
  expect(callbacks.onPhaseChange).not.toHaveBeenCalledWith('running')
  send('STARTED', active)
  expect(callbacks.onPhaseChange).toHaveBeenLastCalledWith('running')
  controller.stop()
  expect(current()).toBeNull()
  controller.restart()
  expect(current()).toBeTruthy()
  controller.dispose()
  controller.restart()
  expect(current()).toBeNull()
  host.remove()
})

function gameApi(initial = {}) {
  const target = Object.assign(new EventTarget(), { document, width: 300, height: 200 }, initial)
  const api = new Function(
    'window',
    buildGameApiScript(DEFAULT_SPRITE_PRESETS) + 'return window.BaseCraft',
  )(target)
  return { target, ...api }
}

it('updates sprite state, reuses images and resets velocity on replacement', () => {
  const { sprites: s } = gameApi()
  s.create('p', 'hello', 1, 2, 20)
  expect(s.get('p')).toMatchObject({ fallback: 'hello', vx: 0, vy: 0 })
  s.move('p', 2, -1)
  expect(s.getPos('p', 'x')).toBe(3)
  expect(s.getPos('p', 'y')).toBe(1)
  s.setPos('p', 10, 20)
  s.setVelocity('p', 3, -4)
  s.updateAll()
  expect(s.get('p')).toMatchObject({ x: 13, y: 16 })
  s.setAppearance('p', { kind: 'preset', presetId: 'cat' })
  const image = s.get('p').preset.image
  expect(image.src).toContain('data:image/svg')
  s.setAppearance('p', { kind: 'emoji', text: 'cat' })
  expect(s.get('p')).toMatchObject({ preset: undefined, fallback: 'cat' })
  s.setSize('p', 0)
  expect(s.getSize('p')).toBe(1)
  s.setSize('p', 5000)
  expect(s.getSize('p')).toBe(4096)
  s.create('p', 'cat')
  expect(s.get('p').preset.image).toBe(image)
  expect(s.get('p')).toMatchObject({ vx: 0, vy: 0 })
  for (let i = 1; i < 200; i++) s.create(String(i), 'x')
  expect(() => s.create('extra')).toThrow(RangeError)
  s.create('p', 'x')
  s.reset()
  expect(s.get('p')).toBeUndefined()
})

it('includes tangency and reflects only outward motion at each edge', () => {
  const { sprites: s, collision: c, target } = gameApi()
  s.create('a', 'a', -1, 240, 20)
  s.create('b', 'b', 19, 178, 10)
  s.clampEdge('a')
  expect(s.get('a')).toMatchObject({ x: 10, y: 190 })
  expect(c.hit('a', 'b')).toBe(true)
  s.move('b', 1, 0)
  expect(c.hit('a', 'b')).toBe(false)
  expect(c.distance(10, 190, 19, 178)).toBe(15)
  expect(c.isNear(10, 190, 19, 178, '15')).toBe(true)
  expect(c.isNear(10, 190, 19, 178, 14)).toBe(false)
  expect(c.touchesEdge('a')).toBe(true)
  expect(c.touchesEdge('a', 'left')).toBe(true)
  expect(c.touchesEdge('a', 'bottom')).toBe(true)
  expect(c.touchesEdge('a', 'top')).toBe(false)
  s.setVelocity('a', -2, 3)
  s.bounceEdge('a')
  s.bounceEdge('a')
  expect(s.get('a')).toMatchObject({ vx: 2, vy: -3 })
  s.setPos('a', 301, -5)
  s.bounceEdge('a')
  expect(s.get('a')).toMatchObject({ x: 290, y: 10, vx: -2, vy: 3 })
  expect(c.touchesEdge('a', 'right')).toBe(true)
  expect(c.touchesEdge('a', 'top')).toBe(true)
  target.width = NaN
  s.setPos('a', 500, 100)
  s.clampEdge('a')
  expect(s.getPos('a', 'x')).toBe(390)
  s.remove('a')
  expect(s.getPos('a', 'x')).toBe(0)
  expect(c.hit('a', 'b')).toBe(false)
  expect(c.touchesEdge('a')).toBe(false)
})

it('tracks key transitions separately from held keys', () => {
  const { target, input } = gameApi()
  const handler = vi.fn(),
    any = vi.fn()
  input.onKeyPressed('Space', handler)
  input.onKeyPressed('any', any)
  const key = (type: string, key: string, repeat = false) =>
    target.dispatchEvent(new KeyboardEvent(type, { key, repeat, cancelable: true }))
  expect(key('keydown', ' ')).toBe(false)
  expect(input.down('Spacebar')).toBe(true)
  expect(input.pressed('Space')).toBe(true)
  input.endFrame()
  key('keydown', 'Space', true)
  expect(input.pressed('Space')).toBe(false)
  expect(input.down('Space')).toBe(true)
  expect(handler).toHaveBeenCalledTimes(1)
  key('keyup', 'Spacebar')
  expect(input.down('Space')).toBe(false)
  key('keydown', 'A')
  expect(input.down('a')).toBe(true)
  target.dispatchEvent(new Event('blur'))
  expect(input.down('a')).toBe(false)
  expect(input.pressed('A')).toBe(false)
  input.reset()
  expect(key('keydown', 'ArrowLeft')).toBe(false)
  expect(any).toHaveBeenCalledTimes(2)
})

it('scales pointer coordinates and fires once per press', () => {
  const frame = document.createElement('iframe')
  document.body.append(frame)
  try {
    const win = frame.contentWindow!
    const { input } = new Function(
      'window',
      buildGameApiScript(DEFAULT_SPRITE_PRESETS) + 'return window.BaseCraft',
    )(win)
    const canvas = win.document.createElement('canvas')
    win.document.body.append(canvas)
    canvas.getBoundingClientRect = () => new DOMRect(10, 20, 200, 100)
    const press = vi.fn()
    input.onPointerPressed(press)
    const fire = (type: string, x = 60, y = 70) =>
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }))
    fire('pointerdown')
    fire('mousedown')
    fire('pointerdown')
    expect(press).toHaveBeenCalledWith(100, 200)
    expect(input.pointerDown()).toBe(true)
    fire('pointermove', 210, 45)
    expect([input.pointerX(), input.pointerY()]).toEqual([400, 100])
    fire('pointerup')
    expect(input.pointerDown()).toBe(false)
    input.reset()
    fire('pointerdown')
    fire('pointercancel')
    expect(input.pointerDown()).toBe(false)
    expect(press).toHaveBeenCalledTimes(1)
  } finally {
    frame.remove()
  }
})

it('samples inclusive integer bounds in either order', () => {
  const { math } = gameApi()
  const random = vi.spyOn(Math, 'random')
  try {
    random.mockReturnValueOnce(0).mockReturnValueOnce(0.99999)
    expect(math.randomInt(-2, 3)).toBe(-2)
    expect(math.randomInt(3, -2)).toBe(3)
    const n = math.randomInt(8, 2)
    expect(Number.isInteger(n) && n >= 2 && n <= 8).toBe(true)
  } finally {
    random.mockRestore()
  }
})

it('schedules bounded voices and rests, closes audio and tolerates unavailable audio', () => {
  const { target, sound } = gameApi()
  sound.play()
  sound.melody()
  sound.stopAll()
  const frequency = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }
  const gain = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }
  const stop = vi.fn(),
    start = vi.fn(),
    close = vi.fn()
  Object.assign(target, {
    AudioContext: class {
      currentTime = 0
      createOscillator() {
        return { frequency, start, stop, connect: vi.fn() }
      }
      createGain() {
        return { gain, connect: vi.fn() }
      }
      close = close
    },
  })
  sound.melody('ド, R:0.25 A4:0.3', 150)
  expect(frequency.setValueAtTime).toHaveBeenLastCalledWith(440, 0.5)
  expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.5, 0.005)
  expect(stop).toHaveBeenCalledWith(0.8)
  for (const name of ['coin', 'jump', 'hit', 'clear', 'gameover', 'click', 'unknown', 'extra'])
    sound.play(name)
  expect(start).toHaveBeenCalledTimes(8)
  sound.stopAll()
  expect(stop).toHaveBeenCalledTimes(16)
  expect(close).toHaveBeenCalledOnce()
})

it('hydrates scores and reports only improvements to the parent', () => {
  const report = vi.fn()
  const { target, highScore } = gameApi({ __bcReportHighScore: report })
  expect(target).not.toHaveProperty('__bcReportHighScore')
  highScore.__hydrate({ best: 9 })
  expect(highScore.save('best', 7)).toBe(9)
  expect(highScore.save('best', 10)).toBe(10)
  expect(highScore.get()).toBe(10)
  expect(report).toHaveBeenCalledExactlyOnceWith('best', 10)
  highScore.__hydrate({})
  expect(highScore.get('best', '4')).toBe(4)
  highScore.save('x'.repeat(70), Infinity)
  expect(report).toHaveBeenLastCalledWith('x'.repeat(64), 0)
})

it('keeps standalone scores when storage becomes inaccessible', () => {
  const { target, highScore } = gameApi({ __bcStandaloneScope: 'one' })
  const storage = { getItem: vi.fn(() => '-5'), setItem: vi.fn() }
  Object.assign(target, { localStorage: storage })
  expect(highScore.save('best', -7)).toBe(-5)
  highScore.save('best', -2)
  expect(storage.setItem).toHaveBeenCalledWith('basecraft:standalone:score:one:best', '-2')
  Object.defineProperty(target, 'localStorage', {
    get() {
      throw new DOMException('Denied', 'SecurityError')
    },
  })
  expect(highScore.get()).toBe(-2)
  highScore.save('best', 5)
  expect(highScore.get()).toBe(5)
  const toast = document.querySelector('[role=status]')!
  expect(toast.textContent).toBe(
    'ハイスコアは ほぞんできないため、このページを ひらいている あいだだけ きろくします',
  )
  toast.remove()
  highScore.get()
  expect(document.querySelector('[role=status]')).toBeNull()
})

it('shows speech as plain text when unavailable and cancels Japanese speech', () => {
  const { target, speech } = gameApi()
  const text = '<img src=x onerror=alert(1)>'
  speech.say(text)
  const toast = document.querySelector('[role=status]')!
  expect(toast.textContent).toContain(text)
  expect(toast.childElementCount).toBe(0)
  const speak = vi.fn(),
    cancel = vi.fn()
  Object.assign(target, {
    speechSynthesis: { speak, cancel },
    SpeechSynthesisUtterance: class {
      text: string
      constructor(value: string) {
        this.text = value
      }
    },
  })
  speech.say('あ'.repeat(400), 10)
  expect(toast.isConnected).toBe(false)
  expect(speak).toHaveBeenCalledWith(
    expect.objectContaining({ lang: 'ja-JP', rate: 2, text: 'あ'.repeat(300) }),
  )
  speech.stop()
  expect(cancel).toHaveBeenCalledTimes(2)
})

it('sends initial scores and accepts only valid updates from the active frame', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const update = vi.fn()
  const controller = createPreviewController(
    host,
    { onPhaseChange: vi.fn(), onError: vi.fn() },
    { getInitialHighScores: () => ({ best: 7 }), onHighScoreUpdate: update },
  )
  try {
    controller.run('let x = 1')
    const frame = host.querySelector('iframe')!
    const runId = frame.srcdoc.match(/const runId = "([^"]+)"/)![1]
    const child = frame.contentWindow!
    const post = vi.spyOn(child, 'postMessage')
    function send(type: string, payload?: unknown, id = runId, source: Window = child) {
      window.dispatchEvent(
        new MessageEvent('message', { source, data: { version: 1, runId: id, type, payload } }),
      )
    }
    send('READY')
    expect(post.mock.calls[0][0]).toMatchObject({
      type: 'RUN',
      payload: { initialHighScores: { best: 7 } },
    })
    const valid = { key: 'best', value: 8 }
    send('HIGH_SCORE_SET', valid, 'stale')
    send('HIGH_SCORE_SET', valid, runId, window)
    for (const key of ['', null, 4, 'x'.repeat(65)]) send('HIGH_SCORE_SET', { key, value: 8 })
    for (const value of [NaN, Infinity, '8', null]) send('HIGH_SCORE_SET', { key: 'best', value })
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    send('HIGH_SCORE_SET', valid)
    expect(update).toHaveBeenCalledExactlyOnceWith('best', 8)
    for (let i = 0; i <= 10; i++) {
      clock.mockReturnValue(i * 1000)
      for (let j = 0; j < 12; j++) send('HIGH_SCORE_SET', valid)
      expect(update).toHaveBeenCalledTimes(Math.min(100, (i + 1) * 10))
    }
    clock.mockRestore()
  } finally {
    controller.dispose()
    host.remove()
  }
})

it('handles autoplay rejection without leaving active sounds', async () => {
  const { target, sound } = gameApi()
  const resume = vi.fn().mockRejectedValue(new Error('blocked'))
  Object.assign(target, {
    AudioContext: class {
      state = 'suspended'
      resume = resume
      close = vi.fn()
    },
  })
  sound.play()
  sound.melody()
  await Promise.resolve()
  expect(resume).toHaveBeenCalledOnce()
  sound.stopAll()
})

it('guards shadowed window, defaults and expression bodies and maps columns', () => {
  const source = 'function f(a = f()) {} const g = window => (missing(), 2)'
  const result = instrumentUserCode(source, 'guard')
  if (!result.ok) throw Error(result.error.message)
  expect(result.code).toContain('a = (guard(),f())')
  expect(result.code).toContain('{guard();}')
  expect(result.code).toContain('window => (guard(),(missing(), 2))')
  expect(result.originalColumn(1, result.code.indexOf('missing') + 1)).toBe(
    source.indexOf('missing') + 1,
  )
  const guard = vi.fn()
  const loop = instrumentUserCode('((window)=>{for(let i=0;i<2;i++) {}})({})', 'guard')
  new Function('guard', loop.code!)(guard)
  expect(guard).toHaveBeenCalledTimes(3)
  for (const code of [
    'let guard',
    'function guard(){}',
    'function f(guard){}',
    'guard=0',
    'delete guard',
    'window.guard=0',
    'window["guard"]=0',
    'Object.defineProperty(window,"guard",{})',
    'with({}){}',
  ])
    expect(instrumentUserCode(code, 'guard').ok).toBe(false)
})

it('draws UI over sprites and flushes remaining labels without sprites', async () => {
  const text = vi.fn()
  for (const key of ['push', 'pop', 'textSize', 'fill', 'noStroke', 'textAlign', 'LEFT', 'CENTER'])
    vi.stubGlobal(key, vi.fn())
  vi.stubGlobal('text', text)
  try {
    const { sprites, score, timer, input } = gameApi()
    sprites.create('p', 'player', 1, 2, 20)
    score.draw()
    timer.draw()
    expect(text).not.toHaveBeenCalled()
    sprites.drawAll()
    expect(text.mock.calls.map((call) => call[0])).toEqual([
      'player',
      'スコア 0',
      expect.stringContaining('残り'),
    ])
    score.draw()
    input.endFrame()
    expect(text).toHaveBeenCalledTimes(4)
    timer.draw()
    await Promise.resolve()
    expect(text).toHaveBeenCalledTimes(5)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('uses the path and warns once on standalone write failure', () => {
  const setItem = vi.fn(() => {
    throw Error()
  })
  const { highScore } = gameApi({ localStorage: { getItem: () => null, setItem } })
  highScore.save('best', 1)
  expect(setItem).toHaveBeenCalledWith(
    'basecraft:standalone:score:' + location.pathname + ':best',
    '1',
  )
  const toast = document.querySelector('[role=status]')!
  expect(toast.textContent).toContain('ほぞんできない')
  toast.remove()
  highScore.save('best', 2)
  expect(document.querySelector('[role=status]')).toBeNull()
})

it('includes exception names in stepUp mode', () => {
  const onError = vi.fn()
  const controller = createPreviewController(
    document.createElement('div'),
    { onError, onPhaseChange: vi.fn() },
    { getMode: () => 'stepUp' },
  )
  controller.run('let = ;')
  expect(onError.mock.calls[0][0].friendlyTitle).toContain('SyntaxError')
  controller.dispose()
})

it('validates and limits device requests per run and stops an injected bridge', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const bridge = createDeviceBridge({ onState: vi.fn() })
  const request = vi.spyOn(bridge, 'handleRequest').mockImplementation(() => {})
  const stop = vi.spyOn(bridge, 'stopAll')
  const controller = createPreviewController(
    host,
    { onError: vi.fn(), onPhaseChange: vi.fn() },
    { deviceBridge: bridge },
  )
  controller.run('')
  const frame = host.querySelector('iframe')!
  const runId = frame.srcdoc.match(/const runId = "([^"]+)"/)![1]
  const source = frame.contentWindow!
  const post = vi.spyOn(source, 'postMessage')
  function send(payload?: unknown, type = 'DEVICE_REQUEST') {
    window.dispatchEvent(
      new MessageEvent('message', { source, data: { version: 1, runId, type, payload } }),
    )
  }
  const valid = { device: 'mic', action: 'start' }
  send(valid)
  send(undefined, 'READY')
  send({ ...valid, device: '__proto__' })
  send({ ...valid, action: ['start'] })
  send(null)
  expect(request).not.toHaveBeenCalled()
  const now = vi.spyOn(performance, 'now').mockReturnValue(10)
  for (let i = 0; i < 11; i++) send(valid)
  expect(request).toHaveBeenCalledOnce()
  for (let i = 1; i <= 31; i++) {
    now.mockReturnValue(10 + i * 500)
    send(valid)
  }
  expect(request).toHaveBeenCalledTimes(30)
  send({ device: 'camera', action: 'stop' })
  now.mockRestore()
  expect(request).toHaveBeenLastCalledWith('camera', 'stop')
  bridge.setSimulatedInput({ tiltFB: 30 })
  expect(post).toHaveBeenCalledWith(
    { version: 1, type: 'DEVICE_STATE', payload: expect.objectContaining({ tiltFB: 30 }) },
    '*',
  )
  controller.stop()
  expect(stop).toHaveBeenCalledOnce()
  controller.dispose()
  expect(stop).toHaveBeenCalledTimes(2)
  bridge.dispose()
  host.remove()
})

it.each(['load', 'PAGEHIDE'])(
  'releases hardware on %s and ignores late consent',
  async (reason) => {
    vi.useFakeTimers()
    const host = document.body.appendChild(document.createElement('div'))
    const bridge = createDeviceBridge({ onState: vi.fn() })
    const stop = vi.spyOn(bridge, 'stopAll')
    const getUserMedia = vi.fn()
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    let grant!: (value: boolean) => void
    const permission = new Promise<boolean>((resolve) => {
      grant = resolve
    })
    const controller = createPreviewController(
      host,
      { onError: vi.fn(), onPhaseChange: vi.fn() },
      {
        deviceBridge: bridge,
        confirmDeviceAccess: (device) => (device === 'mic' ? false : permission),
      },
    )
    try {
      controller.run('')
      const frame = host.querySelector('iframe')!
      const runId = frame.srcdoc.match(/const runId = "([^"]+)"/)![1]
      const send = (type: string, device?: string) =>
        window.dispatchEvent(
          new MessageEvent('message', {
            source: frame.contentWindow,
            data: { version: 1, runId, type, payload: { device, action: 'start' } },
          }),
        )
      send('READY')
      send('DEVICE_REQUEST', 'mic')
      await Promise.resolve()
      expect(bridge.getActiveState().notice).toContain('マイク')
      const post = vi.spyOn(frame.contentWindow!, 'postMessage')
      send('DEVICE_REQUEST', 'camera')
      bridge.handleRequest('mic', 'stop')
      vi.advanceTimersByTime(40)
      expect(post).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'DEVICE_STATE',
          payload: expect.objectContaining({ active: expect.objectContaining({ camera: true }) }),
        }),
        '*',
      )
      expect(stop).not.toHaveBeenCalled()
      if (reason === 'load') frame.dispatchEvent(new Event('load'))
      else send(reason)
      expect(stop).toHaveBeenCalledOnce()
      expect(frame.isConnected).toBe(false)
      grant(true)
      await Promise.resolve()
      expect(getUserMedia).not.toHaveBeenCalled()
    } finally {
      controller.dispose()
      bridge.dispose()
      host.remove()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  },
)

it('moves keyboard focus into the preview iframe on run and start', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const runBtn = document.body.appendChild(document.createElement('button'))
  runBtn.focus()
  const controller = createPreviewController(host, { onPhaseChange: vi.fn(), onError: vi.fn() })
  try {
    controller.run('let x = 1')
    const frame = host.querySelector('iframe')!
    expect(frame.tabIndex).toBe(0)
    expect(document.activeElement).toBe(frame)
    expect(frame.srcdoc).toContain("addEventListener('pointerdown', () => window.focus())")

    const winFocus = vi.spyOn(frame.contentWindow!, 'focus')
    const runId = frame.srcdoc.match(/const runId = "([^"]+)"/)![1]
    window.dispatchEvent(
      new MessageEvent('message', {
        source: frame.contentWindow,
        data: { version: 1, runId, type: 'READY' },
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        source: frame.contentWindow,
        data: { version: 1, runId, type: 'STARTED' },
      }),
    )
    expect(winFocus).toHaveBeenCalled()
    expect(document.activeElement).toBe(frame)
  } finally {
    controller.dispose()
    host.remove()
    runBtn.remove()
  }
})
