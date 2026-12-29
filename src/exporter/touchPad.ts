export interface TouchPadParts {
  markup: string
  style: string
  script: string
}

export function buildTouchPadMarkup(): string {
  return `<div data-bc-touchpad="true" role="group" aria-label="ゲーム操作">
  <div>
    <button type="button" data-bc-key="ArrowUp" aria-label="上">▲</button>
    <button type="button" data-bc-key="ArrowLeft" aria-label="左">◀</button>
    <button type="button" data-bc-key="ArrowRight" aria-label="右">▶</button>
    <button type="button" data-bc-key="ArrowDown" aria-label="下">▼</button>
  </div>
  <button type="button" data-bc-key="Space" aria-label="スペース">Space</button>
</div>`
}

export function buildTouchPadStyle(): string {
  return `
[data-bc-touchpad], [data-bc-touchpad] * {
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
[data-bc-touchpad] {
  width: min(400px, calc(100vw - 24px));
  --bc-size: clamp(48px, 15vw, 68px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px;
}
[data-bc-touchpad] > div {
  display: grid;
  grid-template-areas: ". up ." "left . right" ". down .";
  gap: 3px;
}
[data-bc-touchpad] button {
  width: var(--bc-size);
  height: var(--bc-size);
  border: 0;
  border-radius: 25%;
  background: #334155;
  color: white;
  font: bold 18px sans-serif;
}
[data-bc-touchpad] [data-bc-key="ArrowUp"] { grid-area: up; }
[data-bc-touchpad] [data-bc-key="ArrowLeft"] { grid-area: left; }
[data-bc-touchpad] [data-bc-key="ArrowRight"] { grid-area: right; }
[data-bc-touchpad] [data-bc-key="ArrowDown"] { grid-area: down; }
[data-bc-touchpad] [data-bc-key="Space"] {
  width: calc(1.6 * var(--bc-size));
  height: calc(1.6 * var(--bc-size));
  border-radius: 50%;
  background: #4338ca;
}
[data-bc-touchpad] button.is-pressed {
  transform: scale(.92);
  background: #0e7490;
}`
}

export function buildTouchPadScript(): string {
  return `;(() => {
  const pad = document.querySelector('[data-bc-touchpad]')
  if (!pad) return
  const active = new Map()
  function release(id) {
    const button = active.get(id)
    if (!button) return
    active.delete(id)
    window.BaseCraft?.input?.setVirtualKey?.(button.dataset.bcKey, false, 'pad:' + id)
    if (![...active.values()].includes(button)) button.classList.remove('is-pressed')
  }
  function releaseAll() {
    for (const id of active.keys()) release(id)
  }
  for (const button of pad.querySelectorAll('[data-bc-key]')) {
    button.addEventListener('pointerdown', e => {
      e.preventDefault()
      release(e.pointerId)
      button.setPointerCapture?.(e.pointerId)
      active.set(e.pointerId, button)
      button.classList.add('is-pressed')
      const key = button.dataset.bcKey
      window.BaseCraft?.input?.setVirtualKey?.(key, true, 'pad:' + e.pointerId)
    })
    button.addEventListener('lostpointercapture', e => release(e.pointerId))
  }
  for (const type of ['pointerup', 'pointercancel'])
    window.addEventListener(type, e => release(e.pointerId), true)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll()
  })
})();`
}

export function buildTouchPadParts(): TouchPadParts {
  return {
    markup: buildTouchPadMarkup(),
    style: buildTouchPadStyle(),
    script: buildTouchPadScript(),
  }
}
