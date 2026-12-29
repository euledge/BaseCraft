// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createExportModal } from './exportModal'

function setup() {
  const root = document.createElement('div')
  document.body.append(root)
  const handlers = {
    onOptionsChange: vi.fn(),
    onDownload: vi.fn(),
  }
  const modal = createExportModal(root, handlers)
  return { root, modal, handlers }
}

describe('HTML export modal', () => {
  it('opens with source, variant and touch-pad state', () => {
    const { root, modal } = setup()
    modal.open({
      mode: 'easy',
      sourceMode: 'blocks',
      title: 'りんごゲーム',
      options: { variant: 'cdn', touchPad: true },
    })

    const badge = root.querySelector('.bc-export-source-badge')!
    expect(badge.textContent).toBe('ブロックのコードから かきだします')
    expect(root.querySelector<HTMLInputElement>('input[value="cdn"]')!.checked).toBe(true)
    expect(root.querySelector<HTMLInputElement>('input[value="offline"]')!.checked).toBe(false)
    expect(root.querySelector('.bc-export-option-card--selected')?.textContent).toContain(
      'CDN 軽量版',
    )
    expect(root.querySelector<HTMLInputElement>('.bc-export-checkbox')!.checked).toBe(true)
    expect(root.querySelector('.bc-modal-backdrop')?.hasAttribute('hidden')).toBe(false)
  })

  it('opens JS source and reflects option changes and download choices', () => {
    const { root, modal, handlers } = setup()
    modal.open({
      mode: 'stepUp',
      sourceMode: 'js',
      title: 'JSゲーム',
      options: { variant: 'offline', touchPad: false },
    })

    expect(root.querySelector('.bc-export-source-badge')!.textContent).toBe(
      'JS へんしゅうのコードから かきだします',
    )
    const offline = root.querySelector<HTMLInputElement>('input[value="offline"]')!
    const cdn = root.querySelector<HTMLInputElement>('input[value="cdn"]')!
    const checkbox = root.querySelector<HTMLInputElement>('.bc-export-checkbox')!
    const download = root.querySelector<HTMLButtonElement>('.bc-btn--export-html')!

    cdn.checked = true
    cdn.dispatchEvent(new Event('change'))
    expect(handlers.onOptionsChange).toHaveBeenLastCalledWith({ variant: 'cdn', touchPad: false })

    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change'))
    expect(handlers.onOptionsChange).toHaveBeenLastCalledWith({ variant: 'cdn', touchPad: true })

    download.click()
    expect(handlers.onDownload).toHaveBeenCalledWith({ variant: 'cdn', touchPad: true })
    expect(download.textContent).toBe('HTML をダウンロード')
    expect(offline.checked).toBe(false)
  })

  it('renders feedback safely and closes with Escape, close button, and dispose', () => {
    const { root, modal } = setup()
    modal.open({
      mode: 'easy',
      sourceMode: 'blocks',
      title: '<img src=x onerror=1>',
      options: { variant: 'offline', touchPad: false },
    })

    modal.showFeedback('error', '<img src=x onerror=alert(1)>')
    const feedback = root.querySelector('.bc-project-feedback')!
    expect(feedback.textContent).toBe('<img src=x onerror=alert(1)>')
    expect(feedback.querySelector('img')).toBeNull()
    expect(feedback.classList.contains('bc-project-feedback--error')).toBe(true)

    modal.clearFeedback()
    expect((feedback as HTMLElement).hidden).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(root.querySelector<HTMLElement>('.bc-modal-backdrop')!.hidden).toBe(true)

    modal.open({
      mode: 'easy',
      sourceMode: 'blocks',
      title: 'Game',
      options: { variant: 'offline', touchPad: false },
    })
    root.querySelector<HTMLButtonElement>('.bc-modal-close')!.click()
    expect(root.querySelector<HTMLElement>('.bc-modal-backdrop')!.hidden).toBe(true)

    modal.open({
      mode: 'easy',
      sourceMode: 'blocks',
      title: 'Game',
      options: { variant: 'offline', touchPad: false },
    })
    modal.dispose()
    expect(root.querySelector('.bc-modal-backdrop')).toBeNull()
  })
})
