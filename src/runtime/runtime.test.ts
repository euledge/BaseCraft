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
  const api = new Function('window','performance',script+'return window.BaseCraft')(new EventTarget(), {now:()=>now})
  api.sprites.create('a','cat',0,0,10)
  api.sprites.create('b',{kind:'emoji',text:'🍎'},10,0,10)
  expect(api.sprites.overlaps('a','b')).toBe(true)
  api.sprites.move('b',1,0)
  expect(api.sprites.overlaps('a','b')).toBe(false)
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

function gameApi() {
  const target = Object.assign(new EventTarget(), {document, width:300, height:200})
  const api = new Function('window', buildGameApiScript(DEFAULT_SPRITE_PRESETS) +
    'return window.BaseCraft')(target)
  return {target, ...api}
}

it('updates sprite state, reuses images and resets velocity on replacement', () => {
  const {sprites:s} = gameApi()
  s.create('p','hello',1,2,20)
  expect(s.get('p')).toMatchObject({fallback:'hello',vx:0,vy:0})
  s.move('p',2,-1)
  expect(s.getPos('p','x')).toBe(3)
  expect(s.getPos('p','y')).toBe(1)
  s.setPos('p',10,20)
  s.setVelocity('p',3,-4)
  s.updateAll()
  expect(s.get('p')).toMatchObject({x:13,y:16})
  s.setAppearance('p',{kind:'preset',presetId:'cat'})
  const image = s.get('p').preset.image
  expect(image.src).toContain('data:image/svg')
  s.setAppearance('p',{kind:'emoji',text:'cat'})
  expect(s.get('p')).toMatchObject({preset:undefined,fallback:'cat'})
  s.setSize('p',0)
  expect(s.getSize('p')).toBe(1)
  s.setSize('p',5000)
  expect(s.getSize('p')).toBe(4096)
  s.create('p','cat')
  expect(s.get('p').preset.image).toBe(image)
  expect(s.get('p')).toMatchObject({vx:0,vy:0})
  for (let i=1;i<200;i++) s.create(String(i),'x')
  expect(() => s.create('extra')).toThrow(RangeError)
  s.create('p','x')
  s.reset()
  expect(s.get('p')).toBeUndefined()
})

it('includes tangency and reflects only outward motion at each edge', () => {
  const {sprites:s,collision:c,target} = gameApi()
  s.create('a','a',-1,240,20)
  s.create('b','b',19,178,10)
  s.clampEdge('a')
  expect(s.get('a')).toMatchObject({x:10,y:190})
  expect(c.hit('a','b')).toBe(true)
  s.move('b',1,0)
  expect(c.hit('a','b')).toBe(false)
  expect(c.distance(10,190,19,178)).toBe(15)
  expect(c.isNear(10,190,19,178,'15')).toBe(true)
  expect(c.isNear(10,190,19,178,14)).toBe(false)
  expect(c.touchesEdge('a')).toBe(true)
  expect(c.touchesEdge('a','left')).toBe(true)
  expect(c.touchesEdge('a','bottom')).toBe(true)
  expect(c.touchesEdge('a','top')).toBe(false)
  s.setVelocity('a',-2,3)
  s.bounceEdge('a')
  s.bounceEdge('a')
  expect(s.get('a')).toMatchObject({vx:2,vy:-3})
  s.setPos('a',301,-5)
  s.bounceEdge('a')
  expect(s.get('a')).toMatchObject({x:290,y:10,vx:-2,vy:3})
  expect(c.touchesEdge('a','right')).toBe(true)
  expect(c.touchesEdge('a','top')).toBe(true)
  target.width = NaN
  s.setPos('a',500,100)
  s.clampEdge('a')
  expect(s.getPos('a','x')).toBe(390)
  s.remove('a')
  expect(s.getPos('a','x')).toBe(0)
  expect(c.hit('a','b')).toBe(false)
  expect(c.touchesEdge('a')).toBe(false)
})

it('tracks key transitions separately from held keys', () => {
  const {target,input} = gameApi()
  const handler = vi.fn(), any = vi.fn()
  input.onKeyPressed('Space',handler)
  input.onKeyPressed('any',any)
  const key = (type:string,key:string,repeat=false) =>
    target.dispatchEvent(new KeyboardEvent(type,{key,repeat,cancelable:true}))
  expect(key('keydown',' ')).toBe(false)
  expect(input.down('Spacebar')).toBe(true)
  expect(input.pressed('Space')).toBe(true)
  input.endFrame()
  key('keydown','Space',true)
  expect(input.pressed('Space')).toBe(false)
  expect(input.down('Space')).toBe(true)
  expect(handler).toHaveBeenCalledTimes(1)
  key('keyup','Spacebar')
  expect(input.down('Space')).toBe(false)
  key('keydown','A')
  expect(input.down('a')).toBe(true)
  target.dispatchEvent(new Event('blur'))
  expect(input.down('a')).toBe(false)
  expect(input.pressed('A')).toBe(false)
  input.reset()
  expect(key('keydown','ArrowLeft')).toBe(false)
  expect(any).toHaveBeenCalledTimes(2)
})

it('scales pointer coordinates and fires once per press', () => {
  const frame = document.createElement('iframe')
  document.body.append(frame)
  try {
    const win = frame.contentWindow!
    const {input} = new Function('window',buildGameApiScript(DEFAULT_SPRITE_PRESETS) +
      'return window.BaseCraft')(win)
    const canvas = win.document.createElement('canvas')
    win.document.body.append(canvas)
    canvas.getBoundingClientRect = () => new DOMRect(10,20,200,100)
    const press = vi.fn()
    input.onPointerPressed(press)
    const fire = (type:string,x=60,y=70) => canvas.dispatchEvent(
      new MouseEvent(type,{bubbles:true,clientX:x,clientY:y}))
    fire('pointerdown')
    fire('mousedown')
    fire('pointerdown')
    expect(press).toHaveBeenCalledWith(100,200)
    expect(input.pointerDown()).toBe(true)
    fire('pointermove',210,45)
    expect([input.pointerX(),input.pointerY()]).toEqual([400,100])
    fire('pointerup')
    expect(input.pointerDown()).toBe(false)
    input.reset()
    fire('pointerdown')
    fire('pointercancel')
    expect(input.pointerDown()).toBe(false)
    expect(press).toHaveBeenCalledTimes(1)
  } finally { frame.remove() }
})

it('samples inclusive integer bounds in either order', () => {
  const {math} = gameApi()
  const random = vi.spyOn(Math,'random')
  try {
    random.mockReturnValueOnce(0).mockReturnValueOnce(0.99999)
    expect(math.randomInt(-2,3)).toBe(-2)
    expect(math.randomInt(3,-2)).toBe(3)
    const n = math.randomInt(8,2)
    expect(Number.isInteger(n) && n >= 2 && n <= 8).toBe(true)
  } finally { random.mockRestore() }
})
