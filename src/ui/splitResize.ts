export interface SplitRatioState {
  leftRatio: number
  previewRatio: number
}

export interface AttachSplitResizersOptions {
  root: HTMLElement
  mainContainer: HTMLElement
  rightContainer: HTMLElement
  colHandle: HTMLElement
  rowHandle: HTMLElement
  storage?: Storage | null
  onResize?: () => void
}

export interface SplitResizerController {
  getState(): SplitRatioState
  setLeftRatio(ratio: number): void
  setPreviewRatio(ratio: number): void
  reset(): void
  dispose(): void
}

const STORAGE_KEY = 'basecraft:v1:layoutSplit'
const DEFAULT = 0.55
const MIN = 0.25

function clamp(value: number, max: number, min = MIN) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULT
}

export function attachSplitResizers(options: AttachSplitResizersOptions): SplitResizerController {
  const { root, mainContainer, rightContainer, colHandle, rowHandle, onResize } = options
  const lifetime = new AbortController()
  const { signal } = lifetime
  let storage = options.storage
  const state = { leftRatio: DEFAULT, previewRatio: DEFAULT }
  try {
    if (storage === undefined) storage = window.localStorage
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null')
    state.leftRatio = clamp(saved?.leftRatio, 0.75)
    state.previewRatio = clamp(saved?.previewRatio, 0.8)
  } catch {
    // Storage may be disabled or contain malformed JSON.
  }

  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Keep the current session usable when storage is full or blocked.
    }
  }

  let finishDrag: (() => void) | undefined

  function bind(axis: 'col' | 'row', container: HTMLElement, handle: HTMLElement) {
    const col = axis === 'col'
    const key = col ? 'leftRatio' : 'previewRatio'
    const property = col ? '--bc-left-ratio' : '--bc-preview-ratio'
    const max = col ? 0.75 : 0.8
    const first = col ? 240 : 180
    const second = col ? 240 : 140
    const resizing = `bc-resizing--${axis}`

    function render(value: number) {
      state[key] = clamp(value, max)
      const percent = (state[key] * 100).toFixed(2)
      container.style.setProperty(property, `${percent}%`)
      handle.setAttribute('aria-valuenow', String(Number(percent)))
    }

    function set(value: number) {
      render(value)
      save()
      onResize?.()
    }

    handle.setAttribute('aria-valuemin', String(MIN * 100))
    handle.setAttribute('aria-valuemax', String(max * 100))
    render(state[key])

    handle.addEventListener('dblclick', () => set(DEFAULT), { signal })
    handle.addEventListener(
      'keydown',
      (event) => {
        let value: number
        switch (event.key) {
          case col ? 'ArrowLeft' : 'ArrowUp':
            value = state[key] - 0.03
            break
          case col ? 'ArrowRight' : 'ArrowDown':
            value = state[key] + 0.03
            break
          case 'Home':
            value = MIN
            break
          case 'End':
            value = max
            break
          case 'Enter':
            value = DEFAULT
            break
          default:
            return
        }
        event.preventDefault()
        set(value)
      },
      { signal },
    )

    handle.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0 || finishDrag) return
        event.preventDefault()
        const { pointerId } = event
        try {
          handle.setPointerCapture?.(pointerId)
        } catch {
          // Window listeners still track the drag when capture is unavailable.
        }
        root.classList.add('bc-resizing', resizing)
        handle.classList.add('is-dragging')
        const drag = new AbortController()

        function move(e: PointerEvent) {
          if (e.pointerId !== pointerId) return
          const rect = container.getBoundingClientRect()
          const size = col ? rect.width : rect.height
          if (size <= 0) return
          const offset = col ? e.clientX - rect.left : e.clientY - rect.top
          // If both minima cannot fit, divide the available space proportionally.
          const span = Math.max(size, first + second)
          render(clamp(offset / size, 1 - second / span, first / span))
          onResize?.()
        }

        function finish(e?: PointerEvent) {
          if (e && e.pointerId !== pointerId) return
          drag.abort()
          finishDrag = undefined
          root.classList.remove('bc-resizing', resizing)
          handle.classList.remove('is-dragging')
          if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId)
          save()
        }

        finishDrag = finish
        const listeners = { signal: drag.signal }
        window.addEventListener('pointermove', move, listeners)
        window.addEventListener('pointerup', finish, listeners)
        window.addEventListener('pointercancel', finish, listeners)
        handle.addEventListener('lostpointercapture', finish, listeners)
        window.addEventListener('blur', () => finish(), listeners)
      },
      { signal },
    )
    return { render, set }
  }

  const left = bind('col', mainContainer, colHandle)
  const preview = bind('row', rightContainer, rowHandle)
  return {
    getState: () => ({ ...state }),
    setLeftRatio: left.set,
    setPreviewRatio: preview.set,
    reset() {
      left.render(DEFAULT)
      preview.set(DEFAULT)
    },
    dispose() {
      lifetime.abort()
      finishDrag?.()
    },
  }
}
