// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { attachSplitResizers } from './splitResize.js'

const key = 'basecraft:v1:layoutSplit'
afterEach(() => localStorage.removeItem(key))

function setup(width = 800, height = 500) {
  const element = () => document.createElement('div')
  const root = element()
  const main = element()
  const right = element()
  const col = element()
  const row = element()
  main.getBoundingClientRect = () => new DOMRect(20, 0, width, height)
  right.getBoundingClientRect = () => new DOMRect(0, 40, width, height)
  const onResize = vi.fn()
  const controller = attachSplitResizers({
    root,
    mainContainer: main,
    rightContainer: right,
    colHandle: col,
    rowHandle: row,
    onResize,
  })
  return { root, main, right, col, row, controller, onResize }
}

function pointer(target: EventTarget, type: string, x = 0, y = 0, id = 1, button = 0) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, button, cancelable: true })
  Object.defineProperty(event, 'pointerId', { value: id })
  target.dispatchEvent(event)
  return event
}

function press(target: HTMLElement, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key }))
}

it('clamps the column, tracks one pointer and restores its saved width', () => {
  const { root, main, col, controller, onResize } = setup()
  pointer(col, 'pointerdown', 0, 0, 1, 2)
  expect(root.className).toBe('')
  expect(pointer(col, 'pointerdown').defaultPrevented).toBe(true)
  expect(root.matches('.bc-resizing.bc-resizing--col')).toBe(true)
  expect(col.matches('.is-dragging')).toBe(true)
  pointer(window, 'pointermove', 420, 0, 2)
  expect(onResize).not.toHaveBeenCalled()
  for (const [x, percent] of [
    [20, 30],
    [900, 70],
    [420, 50],
  ] as const) {
    pointer(window, 'pointermove', x)
    expect(main.style.getPropertyValue('--bc-left-ratio')).toBe(`${percent}.00%`)
    expect(col.getAttribute('aria-valuenow')).toBe(String(percent))
  }
  expect(onResize).toHaveBeenCalledTimes(3)
  pointer(window, 'pointerup')
  expect(root.className).toBe('')
  expect(col.className).toBe('')
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ leftRatio: 0.5, previewRatio: 0.55 })
  controller.dispose()
  const restored = setup()
  expect(restored.controller.getState().leftRatio).toBe(0.5)
  restored.controller.dispose()
})

it.each(['pointercancel', 'lostpointercapture', 'blur'])(
  'limits both heights and ends on %s',
  (end) => {
    const { root, right, row, controller } = setup()
    pointer(row, 'pointerdown')
    expect(root.matches('.bc-resizing--row')).toBe(true)
    for (const [y, percent] of [
      [0, 36],
      [600, 72],
      [290, 50],
    ] as const) {
      pointer(window, 'pointermove', 0, y)
      expect(right.style.getPropertyValue('--bc-preview-ratio')).toBe(`${percent}.00%`)
      expect(row.getAttribute('aria-valuenow')).toBe(String(percent))
    }
    pointer(end === 'lostpointercapture' ? row : window, end)
    pointer(window, 'pointermove')
    expect(root.className).toBe('')
    expect(row.className).toBe('')
    expect(JSON.parse(localStorage.getItem(key)!).previewRatio).toBe(0.5)
    controller.dispose()
  },
)

it('supports keyboard limits, arrows and independent resets', () => {
  const { col, row, controller } = setup()
  press(col, 'ArrowLeft')
  press(row, 'ArrowDown')
  expect(controller.getState().leftRatio).toBeCloseTo(0.52)
  expect(controller.getState().previewRatio).toBeCloseTo(0.58)
  col.dispatchEvent(new MouseEvent('dblclick'))
  expect(controller.getState().leftRatio).toBe(0.55)
  expect(controller.getState().previewRatio).toBeCloseTo(0.58)
  row.dispatchEvent(new MouseEvent('dblclick'))
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ leftRatio: 0.55, previewRatio: 0.55 })
  press(col, 'Home')
  press(row, 'End')
  expect(controller.getState()).toEqual({ leftRatio: 0.25, previewRatio: 0.8 })
  press(row, 'Enter')
  expect(controller.getState().previewRatio).toBe(0.55)
  controller.dispose()
})

it('ignores empty bounds and detaches during a drag', () => {
  const { col, root, controller, onResize } = setup(0)
  controller.setLeftRatio(0.6)
  pointer(col, 'pointerdown')
  pointer(window, 'pointermove')
  controller.dispose()
  pointer(col, 'pointerdown')
  pointer(window, 'pointermove')
  press(col, 'ArrowRight')
  col.dispatchEvent(new MouseEvent('dblclick'))
  expect(root.className).toBe('')
  expect(col.className).toBe('')
  expect(onResize).toHaveBeenCalledOnce()
  expect(controller.getState().leftRatio).toBe(0.6)
})

it('uses percentage limits when both panes have ample space', () => {
  const { col, row, controller } = setup(1200, 1000)
  for (const handle of [col, row]) {
    pointer(handle, 'pointerdown')
    pointer(window, 'pointermove')
    expect(handle.getAttribute('aria-valuenow')).toBe('25')
    pointer(window, 'pointermove', 1500, 1500)
    pointer(window, 'pointerup')
  }
  expect(controller.getState()).toEqual({ leftRatio: 0.75, previewRatio: 0.8 })
  controller.reset()
  expect(controller.getState()).toEqual({ leftRatio: 0.55, previewRatio: 0.55 })
  controller.dispose()
})
