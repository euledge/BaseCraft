// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import { buildGameApiScript, createPreviewController, instrumentUserCode, translateRuntimeError } from './index'

it('guards loops and functions without changing lines or directives', () => {
  const source = 'function f(){ "use strict";\nfor(;;) while(true) break; do {} while(false); missing() }'
  const result = instrumentUserCode(source)
  if (!result.ok) throw Error(result.error.message)
  expect(result.code.match(/__bcLoopGuard/g)).toHaveLength(4)
  expect(result.code).toContain('"use strict";')
  expect(result.originalColumn(2,result.code.split('\n')[1].indexOf('missing')+1))
    .toBe(source.split('\n')[1].indexOf('missing')+1)
  expect(() => new Function(result.code)).not.toThrow()
  const loop = instrumentUserCode('while(true);')
  expect(loop.code).toContain('while(true){window.__bcLoopGuard();')
})

it('locates a syntax error before creating a frame', () => {
  const host = document.createElement('div')
  const callbacks = {onError:vi.fn(),onPhaseChange:vi.fn()}
  const controller = createPreviewController(host,callbacks)
  controller.run('let a;\nlet = ;')
  expect(callbacks.onPhaseChange).toHaveBeenCalledWith('error')
  expect(callbacks.onError).toHaveBeenCalledWith(expect.objectContaining({
    phase:'syntax',line:2,column:7,friendlyTitle:'書き方を見なおそう'
  }))
  expect(host.childElementCount).toBe(0)
  controller.dispose()
})

it('translates errors and uses only known positions in half-open spans', () => {
  const spans = [
    {blockId:'inner', startLine:2,startCol:2,endLine:2,endCol:6},
    {blockId:'outer', startLine:1,startCol:1,endLine:3,endCol:1}
  ]
  const raw = {phase:'runtime' as const,name:'ReferenceError',message:'missing',line:2}
  expect(translateRuntimeError({...raw,column:2},spans)).toMatchObject({
    blockId:'inner',friendlyTitle:'名前が見つからないよ'
  })
  expect(translateRuntimeError({...raw,column:6},spans).blockId).toBe('outer')
  expect(translateRuntimeError(raw,spans).blockId).toBeUndefined()
  expect(translateRuntimeError({...raw,phase:'timeout'}).hint).toContain('くりかえす')
})

it('embeds safe presets and supports circle collisions, score and countdown', () => {
  const script = buildGameApiScript([...DEFAULT_SPRITE_PRESETS,
    {...DEFAULT_SPRITE_PRESETS[0],id:'</script>'}])
  expect(script).not.toMatch(/<\/script/i)
  expect(script).toContain('"cat"')
  let now = 0
  const api = new Function('window','performance',script+'return window.BaseCraft')({}, {now:()=>now})
  api.sprites.create('a','cat',0,0,10)
  api.sprites.create('b',{kind:'emoji',text:'🍎'},10,0,10)
  expect(api.sprites.overlaps('a','b')).toBe(true)
  api.sprites.move('b',1,0)
  expect(api.sprites.overlaps('a','b')).toBe(false)
  api.score.add(2)
  expect(api.score.get()).toBe(2)
  api.timer.start(3)
  now = 1500
  expect(api.timer.remaining()).toBe(2)
  now = 4000
  expect(api.timer.remaining()).toBe(0)
})

it('isolates runs and releases the frame and listeners', () => {
  const host = document.body.appendChild(document.createElement('div'))
  const callbacks = {onError:vi.fn(),onPhaseChange:vi.fn()}
  const controller = createPreviewController(host, callbacks)
  const current = () => host.querySelector('iframe')!
  const id = () => current().srcdoc.match(/const runId = "([^"]+)"/)![1]
  function send(type:string,runId:string,source = current().contentWindow) {
    window.dispatchEvent(new MessageEvent('message',{source,data:{version:1,type,runId}}))
  }
  controller.run('function setup(){ const value = "</script>unique" }')
  expect(current().getAttribute('sandbox')).toBe('allow-scripts')
  expect(current().srcdoc).not.toContain('unique" }')
  const scripts = [...current().srcdoc.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)]
  expect(scripts).toHaveLength(3)
  for (const match of scripts) new Function(match[1])
  const stale = id()
  const old = current().contentWindow
  controller.restart()
  const active = id()
  send('READY',active)
  send('STARTED',stale)
  send('STARTED',active,old)
  expect(callbacks.onPhaseChange).not.toHaveBeenCalledWith('running')
  send('STARTED',active)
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
