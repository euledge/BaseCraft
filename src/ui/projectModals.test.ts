// @vitest-environment jsdom
import { MAX_IMPORT_BYTES } from './project/validate.js'
import { describe, expect, it, vi } from 'vitest'
import { createProjectModals } from './projectModals.js'
import { SAMPLE_GAMES } from '../samples/index.js'

function setup() {
  const root = document.createElement('main')
  document.body.append(root)
  const handlers = {
    onSelectSample: vi.fn(),
    onTitleChange: vi.fn(),
    onExportJson: vi.fn(),
    onImportJsonText: vi.fn(),
  }
  const modals = createProjectModals(root, handlers)
  return { root, handlers, modals }
}

describe('BaseCraft project modals', () => {
  it('shows all sample cards and selects a sample then closes', () => {
    const { root, handlers, modals } = setup()
    modals.openSamples(SAMPLE_GAMES, 'easy')

    expect(root.querySelectorAll('.bc-sample-card')).toHaveLength(SAMPLE_GAMES.length)
    expect(root.querySelectorAll('.bc-sample-icon img')).toHaveLength(SAMPLE_GAMES.length)

    root.querySelector<HTMLButtonElement>('.bc-btn--sample-load')!.click()
    expect(handlers.onSelectSample).toHaveBeenCalledWith(SAMPLE_GAMES[0])
    expect(root.querySelector<HTMLElement>('.bc-modal-backdrop')!.hidden).toBe(true)
  })

  it('handles title changes, JSON export and JSON file import', async () => {
    const { root, handlers, modals } = setup()
    modals.openProject({ title: '最初の作品', mode: 'easy' })

    const input = root.querySelector<HTMLInputElement>('.bc-project-title-input')!
    expect(input.value).toBe('最初の作品')
    input.value = 'りんごゲーム'
    input.dispatchEvent(new Event('input'))
    expect(handlers.onTitleChange).toHaveBeenCalledWith('りんごゲーム')

    root.querySelector<HTMLButtonElement>('.bc-btn--export-json')!.click()
    expect(handlers.onExportJson).toHaveBeenCalledOnce()

    const fileInput = root.querySelector<HTMLInputElement>('input[type="file"]')!
    const file = new File(['{"title":"読込作品"}'], 'project.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', {
      value: vi.fn().mockResolvedValue('{"title":"読込作品"}'),
    })
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] })
    fileInput.dispatchEvent(new Event('change'))

    await Promise.resolve()
    expect(handlers.onImportJsonText).toHaveBeenCalledWith('{"title":"読込作品"}')
  })

  it('shows feedback as plain text without creating elements', () => {
    const { root, modals } = setup()
    modals.openProject({ title: '作品', mode: 'easy' })
    modals.showFeedback('error', '<img src=x onerror=alert(1)>')

    const feedback = root.querySelector<HTMLElement>('.bc-project-feedback')!
    expect(feedback.hidden).toBe(false)
    expect(feedback.textContent).toBe('<img src=x onerror=alert(1)>')
    expect(feedback.querySelector('img')).toBeNull()
    expect(feedback.classList.contains('bc-project-feedback--error')).toBe(true)

    modals.clearFeedback()
    expect(feedback.hidden).toBe(true)
  })

  it('closes with Escape or the close button and releases DOM and listeners on dispose', () => {
    const { root, modals } = setup()
    modals.openProject({ title: '作品', mode: 'easy' })
    const backdrop = root.querySelector<HTMLElement>('.bc-modal-backdrop')!

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(backdrop.hidden).toBe(true)

    modals.openSamples(SAMPLE_GAMES, 'easy')
    root.querySelector<HTMLButtonElement>('.bc-modal-close')!.click()
    expect(backdrop.hidden).toBe(true)

    modals.openProject({ title: '作品', mode: 'easy' })
    modals.dispose()
    expect(root.querySelector('.bc-modal-backdrop')).toBeNull()

    modals.openSamples(SAMPLE_GAMES, 'easy')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  })
})

it('上限超過ならファイルを読み込まずにエラーを表示する', () => {
  const { root, handlers, modals } = setup()
  modals.openProject({ title: '作品', mode: 'easy' })
  const input = root.querySelector('input[type="file"]')!
  const file = { size: MAX_IMPORT_BYTES + 1, text: vi.fn() }
  Object.defineProperty(input, 'files', { value: [file] })
  input.dispatchEvent(new Event('change'))
  expect(file.text).not.toHaveBeenCalled()
  expect(handlers.onImportJsonText).not.toHaveBeenCalled()
  expect(root.textContent).toContain('ファイルサイズが大きすぎます（2MB以下にしてください）')
  root.remove()
})
