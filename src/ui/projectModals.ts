import { MAX_IMPORT_BYTES } from './project/validate.js'
import type { DifficultyMode } from '../types.js'
import type { SampleGame } from '../samples/index.js'
import { getSpriteDataUri, getSpritePreset } from '../assets/sprites.js'

export interface ProjectModalsHandlers {
  onSelectSample(sample: SampleGame): void
  onTitleChange(title: string): void
  onExportJson(): void
  onImportJsonText(rawText: string): void
}

export interface ProjectModals {
  openSamples(samples: readonly SampleGame[], mode: DifficultyMode): void
  openProject(options: { title: string; mode: DifficultyMode }): void
  close(): void
  setMode(mode: DifficultyMode): void
  setTitle(title: string): void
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

export function createProjectModals(
  root: HTMLElement,
  handlers: ProjectModalsHandlers,
): ProjectModals {
  let disposed = false
  let currentMode: DifficultyMode = 'easy'
  let currentView: 'samples' | 'project' | null = null
  let currentSamples: readonly SampleGame[] = []
  let currentTitle = ''

  const backdrop = el('div', 'bc-modal-backdrop')
  backdrop.hidden = true

  const modal = el('div', 'bc-modal')
  modal.setAttribute('role', 'dialog')
  modal.setAttribute('aria-modal', 'true')

  const header = el('div', 'bc-modal-header')
  const title = el('h2', 'bc-modal-title')
  title.id = 'bc-modal-title'
  modal.setAttribute('aria-labelledby', title.id)

  const closeButton = el('button', 'bc-modal-close', '×') as HTMLButtonElement
  closeButton.type = 'button'
  closeButton.setAttribute('aria-label', 'とじる')
  header.append(title, closeButton)

  const body = el('div', 'bc-modal-body')
  modal.append(header, body)
  backdrop.append(modal)
  root.append(backdrop)

  let feedback: HTMLElement | null = null
  let titleInput: HTMLInputElement | null = null

  const clearBody = () => {
    body.replaceChildren()
  }

  const close = () => {
    if (disposed) return
    backdrop.hidden = true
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

  const showView = () => {
    if (currentView === 'samples') renderSamples()
    if (currentView === 'project') renderProject()
  }

  const renderSamples = () => {
    clearBody()
    title.textContent = 'サンプルをえらぶ'

    const notice = el('p', 'bc-sample-notice', 'いまの作品は、このサンプルで置きかえられます。')
    notice.style.marginTop = '0'
    body.append(notice)

    const grid = el('div', 'bc-sample-grid')
    for (const sample of currentSamples) {
      const card = el('article', 'bc-sample-card')

      const icon = el('div', 'bc-sample-icon')
      const dataUri = getSpriteDataUri(sample.previewPresetId)
      if (dataUri) {
        const image = document.createElement('img')
        image.alt = ''
        image.src = dataUri
        icon.append(image)
      } else {
        const fallback = getSpritePreset(sample.previewPresetId)?.fallbackEmoji ?? '🎮'
        icon.textContent = fallback
        icon.setAttribute('role', 'img')
        icon.setAttribute('aria-label', fallback)
      }

      const sampleTitle = el(
        'h3',
        'bc-sample-title',
        currentMode === 'easy' ? sample.titleEasy : sample.title,
      )

      const badge = el(
        'span',
        `bc-sample-mode-badge bc-sample-mode-badge--${sample.mode === 'easy' ? 'easy' : 'stepup'}`,
        sample.mode === 'easy' ? 'かんたん' : 'ステップアップ',
      )

      const description = el(
        'p',
        'bc-sample-desc',
        currentMode === 'easy' ? sample.descriptionEasy : sample.description,
      )

      const hint = el(
        'p',
        'bc-sample-hint',
        currentMode === 'easy' ? sample.remixHintEasy : sample.remixHint,
      )

      const loadButton = el(
        'button',
        'bc-btn--sample-load',
        'このゲームをひらく',
      ) as HTMLButtonElement
      loadButton.type = 'button'
      loadButton.addEventListener('click', () => {
        handlers.onSelectSample(sample)
        close()
      })

      card.append(icon, sampleTitle, badge, description, hint, loadButton)
      grid.append(card)
    }

    body.append(grid)
  }

  const readFileText = (file: File, onText: (rawText: string) => void) => {
    if (typeof file.text === 'function') {
      void file
        .text()
        .then(onText)
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          showFeedback('error', `ファイルをよめませんでした: ${message}`)
        })
      return
    }

    const reader = new FileReader()
    reader.onload = () => onText(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => showFeedback('error', 'ファイルをよめませんでした')
    reader.readAsText(file)
  }

  const renderProject = () => {
    clearBody()
    feedback = null
    titleInput = null
    title.textContent = '作品のほぞん・読込'

    const section = el('section', 'bc-project-section')

    titleInput = document.createElement('input')
    titleInput.type = 'text'
    titleInput.className = 'bc-project-title-input'
    titleInput.maxLength = 120
    titleInput.value = currentTitle
    titleInput.setAttribute('aria-label', '作品名')
    titleInput.addEventListener('input', () => handlers.onTitleChange(titleInput!.value))

    const actions = el('div', 'bc-project-actions')

    const exportButton = el('button', 'bc-btn--export-json', 'JSON でほぞん') as HTMLButtonElement
    exportButton.type = 'button'
    exportButton.addEventListener('click', () => handlers.onExportJson())

    const importButton = el('button', 'bc-btn--import-json', 'JSON をよみこむ') as HTMLButtonElement
    importButton.type = 'button'

    const fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = '.json,application/json'
    fileInput.hidden = true

    importButton.addEventListener('click', () => fileInput.click())
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0]
      if (file && file.size > MAX_IMPORT_BYTES) {
        showFeedback('error', 'ファイルサイズが大きすぎます（2MB以下にしてください）')
      } else if (file) {
        readFileText(file, (rawText) => handlers.onImportJsonText(rawText))
      }
      fileInput.value = ''
    })

    actions.append(exportButton, importButton)
    section.append(titleInput, actions, fileInput)

    feedback = el('p', 'bc-project-feedback')
    feedback.hidden = true
    section.append(feedback)
    body.append(section)
  }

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
    openSamples(samples, mode) {
      if (disposed) return
      currentSamples = samples
      currentMode = mode
      currentView = 'samples'
      renderSamples()
      backdrop.hidden = false
    },
    openProject(options) {
      if (disposed) return
      currentTitle = options.title
      currentMode = options.mode
      currentView = 'project'
      renderProject()
      backdrop.hidden = false
    },
    close,
    setMode(mode) {
      if (disposed) return
      currentMode = mode
      if (!backdrop.hidden) showView()
    },
    setTitle(value) {
      if (disposed) return
      currentTitle = value
      if (titleInput) titleInput.value = value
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
      clearBody()
      feedback = null
      titleInput = null
      currentView = null
    },
  }
}
