import type { DifficultyMode, ProjectExportOptions, SourceMode } from '../types'

export interface ExportModalHandlers {
  onOptionsChange(options: ProjectExportOptions): void
  onDownload(options: ProjectExportOptions): void
}

export interface ExportModal {
  open(state: {
    mode: DifficultyMode
    sourceMode: SourceMode
    title: string
    options: ProjectExportOptions
  }): void
  close(): void
  setMode(mode: DifficultyMode): void
  showFeedback(kind: 'ok' | 'error', message: string): void
  clearFeedback(): void
  dispose(): void
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function createExportModal(root: HTMLElement, handlers: ExportModalHandlers): ExportModal {
  let disposed = false
  let currentMode: DifficultyMode = 'easy'
  let currentOptions: ProjectExportOptions = { variant: 'offline', touchPad: false }
  let feedback: HTMLElement | null = null

  const backdrop = el('div', 'bc-modal-backdrop')
  backdrop.hidden = true
  const modal = el('div', 'bc-modal')
  modal.setAttribute('role', 'dialog')
  modal.setAttribute('aria-modal', 'true')

  const header = el('div', 'bc-modal-header')
  const title = el('h2', 'bc-modal-title', 'HTMLで かきだす')
  title.id = 'bc-export-modal-title'
  modal.setAttribute('aria-labelledby', title.id)
  const closeButton = el('button', 'bc-modal-close', '×') as HTMLButtonElement
  closeButton.type = 'button'
  closeButton.setAttribute('aria-label', 'とじる')
  header.append(title, closeButton)

  const body = el('div', 'bc-modal-body')
  modal.append(header, body)
  backdrop.append(modal)
  root.append(backdrop)

  const close = () => {
    if (!disposed) backdrop.hidden = true
  }

  const onBackdropClick = (event: MouseEvent) => {
    if (event.target === backdrop) close()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!backdrop.hidden && event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  backdrop.addEventListener('click', onBackdropClick)
  closeButton.addEventListener('click', close)
  document.addEventListener('keydown', onKeyDown)

  const notifyOptions = () =>
    handlers.onOptionsChange({
      variant: currentOptions.variant,
      touchPad: currentOptions.touchPad,
    })

  const render = (sourceMode: SourceMode) => {
    body.replaceChildren()
    feedback = null

    const section = el('section', 'bc-export-section')

    const badge = el(
      'p',
      `bc-export-source-badge${sourceMode === 'js' ? ' bc-export-source-badge--js' : ' bc-export-source-badge--blocks'}`,
      sourceMode === 'blocks'
        ? 'ブロックのコードから かきだします'
        : 'JS へんしゅうのコードから かきだします',
    )
    section.append(badge)

    const options = el('div', 'bc-export-options')
    const cards: HTMLLabelElement[] = []
    for (const variant of ['offline', 'cdn'] as const) {
      const card = el('label', 'bc-export-option-card') as HTMLLabelElement
      card.classList.toggle('bc-export-option-card--selected', currentOptions.variant === variant)

      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'bc-export-variant'
      radio.className = 'bc-export-radio'
      radio.value = variant
      radio.checked = currentOptions.variant === variant
      radio.addEventListener('change', () => {
        if (!radio.checked) return
        currentOptions = { ...currentOptions, variant }
        for (const other of cards) other.classList.remove('bc-export-option-card--selected')
        card.classList.add('bc-export-option-card--selected')
        notifyOptions()
      })

      const copy = el('span', 'bc-export-option-copy')
      copy.append(
        el(
          'strong',
          'bc-export-option-title',
          variant === 'offline' ? 'オフライン完結版' : 'CDN 軽量版',
        ),
        el(
          'span',
          'bc-export-option-desc',
          variant === 'offline'
            ? 'ネットなしでも そのまま あそべる 1ファイル'
            : 'ファイルが かるい！あそぶときは ネットが ひつよう',
        ),
      )
      card.append(radio, copy)
      cards.push(card)
      options.append(card)
    }
    section.append(options)

    const toggle = el('label', 'bc-export-toggle-row')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.className = 'bc-export-checkbox'
    checkbox.checked = currentOptions.touchPad
    checkbox.addEventListener('change', () => {
      currentOptions = { ...currentOptions, touchPad: checkbox.checked }
      notifyOptions()
    })
    toggle.append(
      checkbox,
      el('span', 'bc-export-toggle-label', 'スマホ・タブレット用の タッチ操作パッドをつける'),
    )
    section.append(toggle)

    const actions = el('div', 'bc-export-actions')
    const download = el(
      'button',
      'bc-btn--export-html',
      currentMode === 'easy' ? 'HTMLファイルを ダウンロード' : 'HTML をダウンロード',
    ) as HTMLButtonElement
    download.type = 'button'
    download.addEventListener('click', () =>
      handlers.onDownload({
        variant: currentOptions.variant,
        touchPad: currentOptions.touchPad,
      }),
    )
    actions.append(download)
    section.append(actions)

    feedback = el('p', 'bc-project-feedback')
    feedback.hidden = true
    section.append(feedback)

    const note = el(
      'p',
      'bc-export-note',
      '手元で ファイルをひらいたり、GitHub Pagesなどに 公開して あそべます。',
    )
    section.append(note)
    body.append(section)
  }

  let currentSourceMode: SourceMode = 'blocks'

  const showFeedback = (kind: 'ok' | 'error', message: string) => {
    if (!feedback) return
    feedback.hidden = false
    feedback.className = `bc-project-feedback bc-project-feedback--${kind}`
    feedback.textContent = message
  }

  const clearFeedback = () => {
    if (!feedback) return
    feedback.hidden = true
    feedback.textContent = ''
    feedback.classList.remove('bc-project-feedback--ok', 'bc-project-feedback--error')
  }

  return {
    open(state) {
      if (disposed) return
      currentMode = state.mode
      currentOptions = {
        variant: state.options.variant,
        touchPad: state.options.touchPad,
      }
      currentSourceMode = state.sourceMode
      title.textContent = state.title ? `HTMLで かきだす: ${state.title}` : 'HTMLで かきだす'
      render(state.sourceMode)
      backdrop.hidden = false
    },
    close,
    setMode(mode) {
      if (disposed) return
      currentMode = mode
      if (!backdrop.hidden) render(currentSourceMode)
    },
    showFeedback,
    clearFeedback,
    dispose() {
      if (disposed) return
      disposed = true
      backdrop.removeEventListener('click', onBackdropClick)
      closeButton.removeEventListener('click', close)
      document.removeEventListener('keydown', onKeyDown)
      backdrop.remove()
      body.replaceChildren()
      feedback = null
    },
  }
}
