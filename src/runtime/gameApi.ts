import type { SpritePreset } from '../assets/sprites'

export function buildGameApiScript(spritePresets: readonly SpritePreset[]): string {
  const data = JSON.stringify(spritePresets.map(({id, dataUri, fallbackEmoji}) =>
    [id, {dataUri, fallbackEmoji}])).replaceAll('<', '\\u003c')
  return `(() => {
    const presets = new Map(${data})
    const items = new Map()
    const number = v => Number.isFinite(+v) ? +v : 0
    const diameter = v => Math.min(4096, Math.max(1, number(v)))
    function label(value, x, y, size = 20, centered = false) {
      push()
      textAlign(centered ? CENTER : LEFT, CENTER)
      textSize(size)
      fill(0)
      noStroke()
      text(value, x, y)
      pop()
    }
    const sprites = {
      create(name, appearance = 'cat', x = 0, y = 0, size = 40) {
        if (typeof appearance === 'number') {
          [appearance, x, y] = [typeof y === 'string' || typeof y === 'object' ? y : 'cat', appearance, x]
        }
        if (items.size >= 200 && !items.has(name)) throw new RangeError('キャラは200体までです')
        const id = appearance?.kind === 'preset' ? appearance.presetId : appearance
        const preset = presets.get(id)
        if (preset && !preset.image) {
          preset.image = new Image()
          preset.image.src = preset.dataUri
        }
        items.set(name, {name, appearance, x:number(x), y:number(y), size:diameter(size),
          preset, fallback:String(preset?.fallbackEmoji ?? appearance?.text ?? id ?? '？')})
      },
      move(name, dx, dy) {
        const s = items.get(name)
        if (s) { s.x += number(dx); s.y += number(dy) }
      },
      setPos(name, x, y) {
        const s = items.get(name)
        if (s) { s.x = number(x); s.y = number(y) }
      },
      getSize: name => items.get(name)?.size ?? 0,
      setSize(name, size) {
        const s = items.get(name)
        if (s) s.size = diameter(size)
      },
      get: name => items.get(name),
      remove: name => items.delete(name),
      reset: () => items.clear(),
      overlaps(a, b) {
        const p = items.get(a), q = items.get(b)
        return !!p && !!q && Math.hypot(p.x-q.x, p.y-q.y) <= (p.size+q.size)/2
      },
      drawAll() {
        for (const {x,y,size,preset,fallback} of items.values()) {
          const img = preset?.image
          if (img?.complete && img.naturalWidth) drawingContext.drawImage(img,x-size/2,y-size/2,size,size)
          else label(fallback,x,y,size,true)
        }
      }
    }
    let points = 0, started, duration = 0
    const elapsed = () => started === undefined ? 0 : Math.min(duration,(performance.now()-started)/1000)
    const remaining = () => Math.ceil(duration-elapsed())
    window.BaseCraft = {
      sprites, collision: {hit:sprites.overlaps},
      score: {
        set(v) { points = number(v) },
        add(v) { points += number(v) },
        get: () => points,
        draw: (x=10,y=20) => label('スコア ' + points,x,y)
      },
      timer: {
        start(seconds) { duration = Math.max(0,number(seconds)); started = performance.now() },
        remaining, elapsed,
        draw: (x=10,y=45) => label('残り' + remaining() + '秒',x,y)
      }
    }
  })();`
}
