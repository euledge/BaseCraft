// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { buildGameApiScript } from '../runtime/gameApi'
import { buildTouchPadParts } from './touchPad'

afterEach(() => document.body.replaceChildren())

function setup() {
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const win = frame.contentWindow!
  const doc = win.document
  const { markup, style, script } = buildTouchPadParts()
  expect(script).not.toMatch(/<\/script/i)
  doc.body.innerHTML = `<style>${style}</style><canvas></canvas>${markup}`
  const input = new Function(
    'window',
    'document',
    buildGameApiScript([]) + script + 'return window.BaseCraft.input',
  )(win, doc)
  // Synthetic events do not register active pointers in jsdom.
  for (const button of doc.querySelectorAll('button')) button.setPointerCapture = vi.fn()
  function pointer(key: string, pointerId: number, type = 'pointerdown') {
    const button = doc.querySelector(`[data-bc-key="${key}"]`)!
    button.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: 50 }), { pointerId }),
    )
    return button
  }
  return { win, doc, input, pointer }
}

it('holds directions and Space independently across fingers', () => {
  const { input, pointer } = setup()
  const press = vi.fn()
  input.onKeyPressed(' ', press)
  pointer('ArrowRight', 1)
  const button = pointer('Space', 2)
  expect(button.setPointerCapture).toHaveBeenCalledWith(2)
  expect(input.down('ArrowRight')).toBe(true)
  expect(input.down('Space')).toBe(true)
  expect(input.pressed('Spacebar')).toBe(true)
  input.endFrame()
  pointer('Space', 3)
  expect(input.pressed('Space')).toBe(false)
  expect(press).toHaveBeenCalledTimes(1)
  pointer('Space', 2, 'pointerup')
  expect(button.classList.contains('is-pressed')).toBe(true)
  expect(input.down('Space')).toBe(true)
  pointer('Space', 3, 'pointerup')
  expect(input.down('Space')).toBe(false)
  expect(input.down('ArrowRight')).toBe(true)
})

it.each([true, false])('combines keyboard and pad holds (keyboard first %s)', (first) => {
  const { win, input, pointer } = setup()
  const key = 'ArrowLeft'
  const press = vi.fn()
  input.onKeyPressed(key, press)
  function change(keyboard: boolean, down: boolean) {
    if (keyboard) win.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key }))
    else pointer(key, 1, down ? 'pointerdown' : 'pointerup')
  }
  change(first, true)
  change(!first, true)
  expect(press).toHaveBeenCalledTimes(1)
  change(first, false)
  expect(input.down(key)).toBe(true)
  change(!first, false)
  expect(input.down(key)).toBe(false)
})

it.each(['pointercancel', 'lostpointercapture', 'blur', 'visibilitychange'])(
  'releases on %s',
  (type) => {
    const { win, doc, input, pointer } = setup()
    const button = pointer('ArrowUp', 4)
    expect(input.down('ArrowUp')).toBe(true)
    if (type === 'blur') win.dispatchEvent(new Event(type))
    else if (type === 'visibilitychange') {
      Object.defineProperty(doc, 'hidden', { value: true })
      doc.dispatchEvent(new Event(type))
    } else pointer('ArrowUp', 4, type)
    expect(input.down('ArrowUp')).toBe(false)
    expect(button.classList.contains('is-pressed')).toBe(false)
  },
)

it('ignores pad events for canvas coordinates and presses', () => {
  const { doc, input, pointer } = setup()
  const canvas = doc.querySelector('canvas')!
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
  const press = vi.fn()
  input.onPointerPressed(press)
  pointer('ArrowDown', 5)
  expect(press).not.toHaveBeenCalled()
  expect(input.pointerX()).toBe(0)
})

it('clears virtual sources on reset and blur', () => {
  const { win, input } = setup()
  input.setVirtualKey('A', true, 1)
  input.setVirtualKey(' ', true, 1)
  input.setVirtualKey('a', false, 1)
  expect(input.down('Space')).toBe(true)
  input.reset()
  expect(input.down('Space')).toBe(false)
  input.setVirtualKey('A', true)
  win.dispatchEvent(new Event('blur'))
  expect(input.down('a')).toBe(false)
})

it('matches the stage width on narrow and wide screens', () => {
  expect(buildTouchPadParts().style).toContain(
    '[data-bc-touchpad] {\n  width: min(400px, calc(100vw - 24px));',
  )
})
