// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createAppShell } from './index.js'

function setup() {
  const root = document.createElement('main')
  const handlers = {
    onModeChange: vi.fn(),
    onRun: vi.fn(),
    onStop: vi.fn(),
    onRestart: vi.fn(),
    onErrorBlockSelect: vi.fn(),
  }
  const shell = createAppShell(root, handlers)
  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!
  return { root, shell, handlers, button }
}

describe('BaseCraft shell', () => {
  it('mounts the workspace, preview and code viewer and removes them on disposal', () => {
    const { root, shell } = setup()
    expect(root.querySelector('header h1')?.textContent).toBe('BaseCraft')
    expect(root.querySelectorAll('header button:disabled')).toHaveLength(3)
    expect(root.querySelector('.bc-blockly-pane')?.contains(shell.blocklyContainer)).toBe(true)
    expect(root.querySelector('.bc-preview-pane')?.contains(shell.previewContainer)).toBe(true)
    expect(root.querySelector('.bc-code-lines')).toBeTruthy()
    shell.dispose()
    expect(root.childElementCount).toBe(0)
  })

  it('dispatches actions and only reports user-initiated mode changes', () => {
    const { shell, handlers, button } = setup()
    button('.bc-btn--run').click()
    button('.bc-btn--stop').click()
    button('.bc-btn--restart').click()
    expect(handlers.onRun).toHaveBeenCalledTimes(1)
    expect(handlers.onStop).toHaveBeenCalledTimes(1)
    expect(handlers.onRestart).toHaveBeenCalledTimes(1)
    button('.bc-mode-toggle').click()
    expect(handlers.onModeChange).toHaveBeenCalledWith('stepUp')
    expect(button('.bc-btn--run').textContent).toBe('実行')
    expect(button('.bc-btn--stop').textContent).toBe('停止')
    expect(button('.bc-btn--restart').textContent).toBe('リスタート')
    button('.bc-mode-toggle').click()
    expect(handlers.onModeChange).toHaveBeenLastCalledWith('easy')
    expect(button('.bc-btn--run').textContent).toBe('じっこう')
    shell.setMode('stepUp')
    expect(handlers.onModeChange).toHaveBeenCalledTimes(2)
  })

  it('highlights half-open spans and shows the selected explanation', () => {
    const { root, shell } = setup()
    const blockId = 'move'
    const program = {
      code: 'start()\nmove()\nstop()',
      diagnostics: [],
      spans: [{ blockId, startLine: 2, startCol: 1, endLine: 2, endCol: 7 }],
      explanations: { move: { blockId, title: '移動', summary: '進むよ', tryHint: '速くしよう' } },
    }
    shell.setCode(program)
    shell.highlightBlock(blockId)
    expect(root.querySelector('.bc-highlight')?.getAttribute('data-line')).toBe('2')
    const card = root.querySelector<HTMLElement>('.bc-explain-card')!
    expect(card.hidden).toBe(false)
    for (const text of ['せつめい', '移動', '進むよ', '速くしよう']) {
      expect(card.textContent).toContain(text)
    }
    shell.setCode({ ...program, spans: [{ blockId, startLine: 1, startCol: 1, endLine: 3, endCol: 1 }] })
    expect(root.querySelectorAll('.bc-highlight')).toHaveLength(2)
    shell.highlightBlock(null)
    expect(card.hidden).toBe(true)
    expect(root.querySelector('.bc-highlight')).toBeNull()
  })

  it('renders untrusted code and error fields as text and links to the block', () => {
    const { root, shell, button, handlers } = setup()
    const payload = '<img src=x onerror=alert(1)>'
    shell.setCode({ code: payload, spans: [], explanations: {}, diagnostics: [] })
    const panel = root.querySelector<HTMLElement>('.bc-error-panel')!
    expect(panel.hidden).toBe(true)
    shell.showError({
      phase: 'runtime', name: 'Error', rawMessage: payload, friendlyTitle: payload,
      friendlyMessage: payload, hint: payload, line: 1, blockId: 'bad',
    })
    expect(panel.hidden).toBe(false)
    expect(root.querySelector('img')).toBeNull()
    expect(root.querySelector('.bc-code-line')?.textContent).toBe(payload)
    expect(panel.querySelector('details pre')?.textContent).toBe(payload)
    button('.bc-btn--error-jump').click()
    expect(handlers.onErrorBlockSelect).toHaveBeenCalledWith('bad')
    shell.showError(null)
    expect(panel.hidden).toBe(true)
  })
})
