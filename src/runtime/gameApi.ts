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
    function look(appearance) {
      const id = appearance?.kind === 'preset' ? appearance.presetId : appearance
      const preset = presets.get(id)
      if (preset && !preset.image) {
        preset.image = new Image()
        preset.image.src = preset.dataUri
      }
      return {appearance, preset, fallback:String(preset?.fallbackEmoji ?? appearance?.text ?? id ?? '？')}
    }
    const dimension = v => Number.isFinite(v) && v > 0 ? v : 400
    const W = () => dimension(window.width)
    const H = () => dimension(window.height)
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v))
    function constrainSprite(s, bounce) {
      if (!s) return
      const r = s.size / 2
      function axis(pos, velocity, limit) {
        if (2*r >= limit) {
          s[pos] = limit / 2
          return
        }
        s[pos] = clamp(s[pos], r, limit-r)
        if (!bounce) return
        if ((s[pos] === r && s[velocity] < 0) ||
            (s[pos] === limit-r && s[velocity] > 0)) s[velocity] *= -1
      }
      axis('x', 'vx', W())
      axis('y', 'vy', H())
    }
    const sprites = {
      create(name, appearance = 'cat', x = 0, y = 0, size = 40) {
        if (typeof appearance === 'number') {
          [appearance, x, y] = [typeof y === 'string' || typeof y === 'object' ? y : 'cat', appearance, x]
        }
        if (items.size >= 200 && !items.has(name)) throw new RangeError('キャラは200体までです')
        items.set(name, {name, x:number(x), y:number(y), size:diameter(size),
          vx:0, vy:0, ...look(appearance)})
      },
      setAppearance(name, appearance) {
        const s = items.get(name)
        if (s) Object.assign(s, look(appearance))
      },
      getPos(name, axis) {
        const s = items.get(name)
        return s ? (axis === 'x' ? s.x : s.y) : 0
      },
      setVelocity(name, vx, vy) {
        const s = items.get(name)
        if (s) { s.vx = number(vx); s.vy = number(vy) }
      },
      updateAll() {
        for (const s of items.values()) { s.x += s.vx; s.y += s.vy }
      },
      clampEdge(name) { constrainSprite(items.get(name), false) },
      bounceEdge(name) { constrainSprite(items.get(name), true) },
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
    const distance = (x,y,u,v) => Math.hypot(u-x,v-y)
    function normalize(key) {
      if (key === ' ' || key === 'Spacebar') return 'Space'
      return /^[a-z]$/i.test(key) ? key.toLowerCase() : key
    }
    const held = new Set(), pressed = new Set()
    const keys = new Map(), pointers = new Set()
    let px = 0, py = 0, active = null
    function clearState() {
      held.clear()
      pressed.clear()
      active = null
    }
    const input = {
      down: key => held.has(normalize(key)),
      pressed: key => pressed.has(normalize(key)),
      onKeyPressed(key, handler) {
        key = normalize(key)
        if (!keys.has(key)) keys.set(key, new Set())
        keys.get(key).add(handler)
      },
      pointerX: () => px,
      pointerY: () => py,
      pointerDown: () => active !== null,
      onPointerPressed(handler) { pointers.add(handler) },
      endFrame() { pressed.clear() },
      reset() {
        clearState()
        keys.clear()
        pointers.clear()
        px = py = 0
      }
    }
    function keyboard(e) {
      const key = normalize(e.key)
      if (e.type === 'keyup') held.delete(key)
      if (e.target?.closest?.('input,textarea,select,button,[contenteditable]') ||
          e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return
      if (key === 'Space' || /^Arrow(Left|Right|Up|Down)$/.test(key)) e.preventDefault()
      if (e.type === 'keyup' || e.repeat || held.has(key)) return
      held.add(key)
      pressed.add(key)
      for (const handler of keys.get(key) ?? []) handler(key)
      for (const handler of keys.get('any') ?? []) handler(key)
    }
    window.addEventListener('keydown', keyboard)
    window.addEventListener('keyup', keyboard)
    window.addEventListener('blur', clearState)
    function pointer(e) {
      const id = e.pointerId ?? 0
      if (active !== null && active !== id) return
      if (e.type === 'pointercancel') { active = null; return }
      const canvas = window.document.querySelector('canvas')
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      if (e.type === 'pointerup') active = null
      if (!rect.width || !rect.height) return
      px = clamp((e.clientX-rect.left)/rect.width, 0, 1) * W()
      py = clamp((e.clientY-rect.top)/rect.height, 0, 1) * H()
      if (e.type !== 'pointerdown' || active !== null || e.target !== canvas) return
      active = id
      if (canvas.setPointerCapture && e.pointerId !== undefined) canvas.setPointerCapture(id)
      for (const handler of pointers) handler(px, py)
    }
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel'])
      window.addEventListener(type, pointer)
    let points = 0, started, duration = 0
    const elapsed = () => started === undefined ? 0 : Math.min(duration,(performance.now()-started)/1000)
    const remaining = () => Math.ceil(duration-elapsed())
    window.BaseCraft = {
      sprites, input,
      collision: {
        hit:sprites.overlaps, distance,
        isNear: (x,y,u,v,t) => distance(x,y,u,v) <= number(t),
        touchesEdge(name, edge = 'any') {
          const s = items.get(name)
          if (!s) return false
          const r = s.size/2
          return ((edge === 'any' || edge === 'left') && s.x <= r) ||
            ((edge === 'any' || edge === 'right') && s.x >= W()-r) ||
            ((edge === 'any' || edge === 'top') && s.y <= r) ||
            ((edge === 'any' || edge === 'bottom') && s.y >= H()-r)
        }
      },
      math: {
        randomInt(min, max) {
          const a = number(min), b = number(max)
          const low = Math.ceil(Math.min(a,b)), high = Math.floor(Math.max(a,b))
          return low + Math.floor(Math.random() * (high-low+1))
        }
      },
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
