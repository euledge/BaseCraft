// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createAppShell, createJsBridgeState } from './index.js'

function setup() {
  const root = document.createElement('main')
  const handlers = {
    onModeChange: vi.fn(),
    onOpenSamples: vi.fn(),
    onOpenProject: vi.fn(),
    onOpenExport: vi.fn(),
    onEnterJsMode: vi.fn(),
    onJsDraftChange: vi.fn(),
    onResetJsFromBlocks: vi.fn(),
    onReturnToBlocks: vi.fn(),
    onConfirmStepUpToEasy: vi.fn(),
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
    expect(root.querySelectorAll('header button:disabled')).toHaveLength(0)
    expect(root.querySelector('.bc-blockly-pane')?.contains(shell.blocklyContainer)).toBe(true)
    expect(root.querySelector('.bc-preview-pane')?.contains(shell.previewContainer)).toBe(true)
    expect(root.querySelector('.bc-code-lines')).toBeTruthy()
    shell.dispose()
    expect(root.childElementCount).toBe(0)
  })

  it('opens phase 3 actions, updates save status safely, and switches header labels', () => {
    const { root, shell, handlers, button } = setup()

    button('[data-action="samples"]').click()
    button('[data-action="project"]').click()
    expect(handlers.onOpenSamples).toHaveBeenCalledOnce()
    expect(handlers.onOpenProject).toHaveBeenCalledOnce()
    expect(button('[data-action="project"]').textContent).toBe('ほぞん・よみこみ')

    const status = root.querySelector<HTMLElement>('.bc-save-status')!
    shell.setSaveStatus('saving')
    expect(status.hidden).toBe(false)
    expect(status.textContent).toBe('ほぞんちゅう...')
    expect(status.classList.contains('bc-save-status--saving')).toBe(true)

    shell.setSaveStatus('saved')
    expect(status.textContent).toBe('ほぞんずみ')
    shell.setSaveStatus('error', '<img src=x onerror=alert(1)>')
    expect(status.textContent).toBe('<img src=x onerror=alert(1)>')
    expect(status.querySelector('img')).toBeNull()
    expect(status.classList.contains('bc-save-status--error')).toBe(true)

    shell.setMode('stepUp')
    expect(button('[data-action="project"]').textContent).toBe('保存/読込')
    expect(status.textContent).toBe('<img src=x onerror=alert(1)>')
  })

  it('opens the HTML export modal and switches the export button label by mode', () => {
    const { root, shell, handlers, button } = setup()
    expect(button('[data-action="export"]').textContent).toBe('HTMLかきだし')
    button('[data-action="export"]').click()
    expect(handlers.onOpenExport).toHaveBeenCalledOnce()

    shell.setMode('stepUp')
    expect(button('[data-action="export"]').textContent).toBe('HTML書出')
    button('[data-action="export"]').click()
    expect(handlers.onOpenExport).toHaveBeenCalledTimes(2)

    shell.setMode('easy')
    expect(button('[data-action="export"]').textContent).toBe('HTMLかきだし')
  })

  it('dispatches actions and only reports user-initiated mode changes', () => {
    const { shell, handlers, button } = setup()
    button('.bc-btn--run').click()
    shell.setPhase('running')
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
    shell.setCode({
      ...program,
      spans: [{ blockId, startLine: 1, startCol: 1, endLine: 3, endCol: 1 }],
    })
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
      phase: 'runtime',
      name: 'Error',
      rawMessage: payload,
      friendlyTitle: payload,
      friendlyMessage: payload,
      hint: payload,
      line: 1,
      blockId: 'bad',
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

it('JS タブと編集通知、差分がないときの即時復帰', () => {
  const { root, shell, handlers, button } = setup()
  const bridge = createJsBridgeState('start()')
  const editor = root.querySelector<HTMLTextAreaElement>('.bc-js-editor')!
  expect(editor.hidden).toBe(true)
  button('[data-source-tab="js"]').click()
  expect(handlers.onEnterJsMode).toHaveBeenCalledOnce()
  shell.setJsBridgeState(bridge.enterJsMode())
  expect(editor.hidden).toBe(false)
  expect(editor.value).toBe('start()')
  expect(root.querySelector('.bc-blockly-pane--readonly')).toBeTruthy()
  expect(button('.bc-code-lines').hidden).toBe(true)
  editor.value = '<img src=x>'
  editor.dispatchEvent(new Event('input'))
  expect(handlers.onJsDraftChange).toHaveBeenCalledWith(editor.value)
  shell.setJsBridgeState(bridge.updateJsDraft(editor.value))
  expect(root.querySelector('img')).toBeNull()
  button('.bc-btn--js-reset').click()
  expect(handlers.onResetJsFromBlocks).toHaveBeenCalledOnce()
  shell.setJsBridgeState(bridge.resetDraftFromBlocks())
  button('[data-source-tab="blocks"]').click()
  expect(handlers.onReturnToBlocks).toHaveBeenCalledWith('discardDraft')
  expect(button('.bc-confirm-banner').hidden).toBe(true)
})

it.each([
  ['keep', 'keepDraft'],
  ['discard', 'discardDraft'],
])('差分確認で編集を続けた後に %s を選べる', (name, decision) => {
  const { shell, handlers, button } = setup()
  shell.setJsBridgeState(createJsBridgeState().updateJsDraft('draw()'))
  button('.bc-btn--js-back').click()
  expect(button('.bc-confirm-banner').hidden).toBe(false)
  button('.bc-btn--cancel-return').click()
  expect(button('.bc-confirm-banner').hidden).toBe(true)
  expect(handlers.onReturnToBlocks).not.toHaveBeenCalled()
  button('[data-source-tab="blocks"]').click()
  button(`.bc-btn--${name}-draft`).click()
  expect(handlers.onReturnToBlocks).toHaveBeenCalledWith(decision)
})

it('専用ブロックの件数を表示し、キャンセルと確定を区別する', () => {
  const { shell, handlers, button } = setup()
  const notice = button('.bc-stepup-notice')
  shell.showStepUpConfirm(3)
  expect(notice.hidden).toBe(false)
  expect(notice.textContent).toContain('3 件')
  button('.bc-btn--stepup-cancel').click()
  expect(notice.hidden).toBe(true)
  expect(handlers.onConfirmStepUpToEasy).not.toHaveBeenCalled()
  shell.showStepUpConfirm(2)
  button('.bc-btn--stepup-confirm').click()
  expect(handlers.onConfirmStepUpToEasy).toHaveBeenCalledOnce()
  shell.showStepUpConfirm(0)
  expect(notice.hidden).toBe(true)
})

it('初期タブとペインを同期し、狭幅の実行でプレビューへ移る', () => {
  const { root, button } = setup()
  const check = (key: string) => {
    expect(root.querySelector('.bc-tab-btn.bc-active')).toBe(button(`[data-tab="${key}"]`))
    expect([...root.querySelectorAll('.bc-pane.bc-active')]).toEqual([button(`.bc-${key}-pane`)])
    for (const pane of root.querySelectorAll<HTMLElement>('.bc-pane'))
      expect(pane.style.display).toBe('')
  }
  check('blockly')
  expect(root.querySelector('.bc-ctrl-bar .bc-badge')).toBeTruthy()
  expect(button('.bc-ctrl-bar').closest('.bc-pane')).toBeNull()
  button('[data-tab="code"]').click()
  check('code')
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  try {
    button('.bc-btn--run').click()
    check('preview')
    button('[data-tab="blockly"]').click()
    check('blockly')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('各状態とエラー解除時に操作ボタンの有効状態を同期する', () => {
  const { shell, button } = setup()
  const disabled = () => ['run', 'stop', 'restart'].map((key) => button('.bc-btn--' + key).disabled)
  expect(disabled()).toEqual([false, true, true])
  shell.setPhase('loading')
  expect(disabled()).toEqual([true, false, true])
  shell.setPhase('running')
  shell.showError(null)
  expect(disabled()).toEqual([false, false, false])
  shell.setPhase('stopped')
  expect(disabled()).toEqual([false, true, false])
  shell.setPhase('error')
  expect(disabled()).toEqual([false, true, false])
  shell.showError(null)
  expect(disabled()).toEqual([false, true, false])
})

it('モードに合わせて通知とコード欄の表記を切り替える', () => {
  const { shell, button } = setup()
  const labels = () =>
    [
      '.bc-banner--dirty',
      '.bc-code-title',
      '[data-source-tab="blocks"]',
      '.bc-js-badge',
      '.bc-btn--js-reset',
      '.bc-btn--js-back',
    ].map((selector) => button(selector).textContent)
  const easy = labels()
  shell.setMode('stepUp')
  expect(labels()).toEqual([
    'ブロックが変更されました。もう一度「実行」を押してください',
    'コードを表示',
    'コードを見る',
    'JS 編集中',
    'ブロックから作り直す',
    'ブロックへ戻る',
  ])
  shell.setMode('easy')
  expect(labels()).toEqual(easy)
})

it('JS エラーからコードタブの該当行へ移動する', () => {
  const { root, shell, button } = setup()
  document.body.append(root)
  try {
    shell.setJsBridgeState(createJsBridgeState('first\nsecond\nthird').enterJsMode())
    shell.showError({
      phase: 'runtime',
      name: 'Error',
      rawMessage: 'bad',
      friendlyTitle: 'error',
      friendlyMessage: 'bad',
      line: 2,
    })
    button('.bc-btn--error-jump').click()
    const editor = root.querySelector('textarea')!
    expect(document.activeElement).toBe(editor)
    expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe('second')
    expect(root.querySelector('.bc-code-pane.bc-active')).toBeTruthy()
  } finally {
    root.remove()
  }
})

it('places focusable separators between the panes and notifies resize until disposal', () => {
  const { root, shell } = setup()
  const col = root.querySelector('.bc-blockly-pane + .bc-splitter--col')!
  const row = root.querySelector('.bc-preview-pane + .bc-splitter--row')!
  expect(col.nextElementSibling?.matches('.bc-right-pane')).toBe(true)
  expect(row.nextElementSibling?.matches('.bc-code-pane')).toBe(true)
  for (const handle of [col, row]) {
    expect(handle.getAttribute('role')).toBe('separator')
    expect(handle.getAttribute('tabindex')).toBe('0')
  }
  expect(col.getAttribute('aria-orientation')).toBe('vertical')
  expect(row.getAttribute('aria-orientation')).toBe('horizontal')
  const resize = vi.fn()
  window.addEventListener('resize', resize)
  col.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
  shell.dispose()
  row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
  window.removeEventListener('resize', resize)
  localStorage.removeItem('basecraft:v1:layoutSplit')
  expect(resize).toHaveBeenCalledOnce()
})
