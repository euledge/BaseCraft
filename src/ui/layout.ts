import { attachSplitResizers } from './splitResize.js'
import type { JsBridgeSnapshot, ReturnToBlocksDecision } from './jsBridgeState.js'
import type { DifficultyMode, GeneratedProgram, RuntimePhase, RuntimeError } from '../types.js'

export interface AppShellHandlers {
  onModeChange(mode: DifficultyMode): void
  onOpenSamples?(): void
  onOpenProject?(): void
  onOpenExport?(): void
  onEnterJsMode?(useExistingDraft?: boolean): void
  onJsDraftChange?(code: string): void
  onResetJsFromBlocks?(): void
  needsReturnConfirmation?(): boolean
  onReturnToBlocks?(decision: ReturnToBlocksDecision): void
  onConfirmStepUpToEasy?(): void
  onRun(): void
  onStop(): void
  onRestart(): void
  onErrorBlockSelect?(blockId: string): void
}

export interface AppShell {
  readonly blocklyContainer: HTMLElement
  readonly previewContainer: HTMLElement
  readonly sensorPanelSlot: HTMLElement
  setMode(mode: DifficultyMode): void
  setSaveStatus(status: 'idle' | 'saving' | 'saved' | 'error', message?: string): void
  setJsBridgeState(snapshot: JsBridgeSnapshot): void
  showReturnConfirm(show: boolean): void
  showStepUpConfirm(count: number | null): void
  setPhase(phase: RuntimePhase): void
  setDirty(dirty: boolean): void
  setCode(program: GeneratedProgram): void
  highlightBlock(blockId: string | null): void
  showError(error: RuntimeError | null): void
  dispose(): void
}

/* ── i18n labels ─────────────────────────────────────────── */

interface Labels {
  easyLabel: string
  stepUpLabel: string
  runLabel: string
  stopLabel: string
  restartLabel: string
  readyBadge: string
  runningBadge: string
  stoppedBadge: string
  errorBadge: string
  dirtyBanner: string
  loadMore: string
  viewSource: string
  explanationsTitle: string
  noCodeYet: string
}

const EASY_LABELS: Labels = {
  easyLabel: 'かんたん',
  stepUpLabel: 'ステップアップ',
  runLabel: 'じっこう',
  stopLabel: 'とめる',
  restartLabel: 'はじめから',
  readyBadge: 'たいきちゅう',
  runningBadge: 'じっこうちゅう',
  stoppedBadge: 'ていし',
  errorBadge: 'エラー',
  dirtyBanner: 'ブロックが かわったよ！もういちど じっこうしてね',
  loadMore: 'くわしくみる',
  viewSource: 'コードをみる',
  explanationsTitle: 'せつめい',
  noCodeYet: 'まだコードがありません',
}

const STEP_UP_LABELS: Labels = {
  easyLabel: 'かんたん',
  stepUpLabel: 'ステップアップ',
  runLabel: '実行',
  stopLabel: '停止',
  restartLabel: 'リスタート',
  readyBadge: '待機中',
  runningBadge: '実行中',
  stoppedBadge: '停止',
  errorBadge: 'エラー',
  dirtyBanner: 'ブロックが変更されました。もう一度「実行」を押してください',
  loadMore: '詳細を表示',
  viewSource: 'コードを表示',
  explanationsTitle: '解説',
  noCodeYet: 'まだコードがありません',
}

/* ── DOM helpers ─────────────────────────────────────────── */

function el(
  tag: string,
  attrs?: Record<string, string>,
  ...children: (Node | string)[]
): HTMLElement {
  const node = document.createElement(tag)
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  for (const c of children) node.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return node as HTMLElement
}

/* ── createAppShell ──────────────────────────────────────── */

export function createAppShell(root: HTMLElement, handlers: AppShellHandlers): AppShell {
  /* -- state -- */
  let currentMode: DifficultyMode = 'easy'
  let currentPhase: RuntimePhase = 'idle'
  let activeBlockId: string | null = null
  let currentSaveStatus: 'idle' | 'saving' | 'saved' | 'error' = 'idle'
  let currentSaveMessage: string | undefined

  const labels = (): Labels => (currentMode === 'easy' ? EASY_LABELS : STEP_UP_LABELS)

  /* -- build DOM tree -- */

  // ── header ──
  const header = el('header', { class: 'bc-header' })
  const headerTitle = el('h1', { class: 'bc-title' }, 'BaseCraft')

  const modeToggle = el('button', { class: 'bc-mode-toggle', type: 'button' })
  modeToggle.textContent = labels().easyLabel

  const saveStatus = el('span', { class: 'bc-save-status' })
  saveStatus.hidden = true

  const headerActions = el('div', { class: 'bc-header-actions' })

  const samplesButton = el(
    'button',
    {
      type: 'button',
      class: 'bc-header-btn',
      'data-action': 'samples',
    },
    'サンプル',
  ) as HTMLButtonElement
  samplesButton.addEventListener('click', () => handlers.onOpenSamples?.())

  const projectButton = el(
    'button',
    {
      type: 'button',
      class: 'bc-header-btn',
      'data-action': 'project',
    },
    'ほぞん・よみこみ',
  ) as HTMLButtonElement
  projectButton.addEventListener('click', () => handlers.onOpenProject?.())

  const htmlButton = el(
    'button',
    {
      type: 'button',
      class: 'bc-header-btn',
      'data-action': 'export',
    },
    'HTMLかきだし',
  ) as HTMLButtonElement
  htmlButton.addEventListener('click', () => handlers.onOpenExport?.())

  headerActions.append(samplesButton, projectButton, htmlButton)
  header.append(headerTitle, saveStatus, modeToggle, headerActions)

  // ── main grid ──
  const main = el('div', { class: 'bc-main' })

  // left pane — Blockly workspace
  const blocklyPane = el('section', { class: 'bc-pane bc-blockly-pane' })
  const blocklyContainer = el('div', { class: 'bc-blockly-container', id: 'blockly-wrapper' })
  blocklyPane.append(blocklyContainer)

  // right pane — preview + code
  const rightPane = el('aside', { class: 'bc-right-pane' })

  // tab switcher (narrow screens)
  const tabsNav = el('nav', { class: 'bc-tabs-nav' })
  const TABS = [
    { label: 'つくる', key: 'blockly' as const },
    { label: 'あそぶ', key: 'preview' as const },
    { label: 'コード', key: 'code' as const },
  ]
  for (const t of TABS) {
    const tb = el('button', {
      type: 'button',
      class: `bc-tab-btn bc-tab-btn--${t.key}`,
      'data-tab': t.key,
    })
    tb.textContent = t.label
    tb.addEventListener('click', () => selectTab(t.key))
    tabsNav.append(tb)
  }

  function selectTab(key: (typeof TABS)[number]['key']) {
    const panes = { blockly: blocklyPane, preview: previewPane, code: codeSection }
    for (const tab of TABS) {
      const selected = tab.key === key
      tabsNav.querySelector(`[data-tab="${tab.key}"]`)!.classList.toggle('bc-active', selected)
      panes[tab.key].classList.toggle('bc-active', selected)
    }
    window.dispatchEvent(new Event('resize'))
  }

  function showPreview() {
    if (window.matchMedia?.('(max-width: 900px)').matches) selectTab('preview')
  }

  // ── preview pane ──
  const previewPane = el('section', { class: 'bc-pane bc-preview-pane' })

  // control bar
  const ctrlBar = el('div', { class: 'bc-ctrl-bar' })
  const runBtn = el(
    'button',
    { type: 'button', class: 'bc-btn bc-btn--run' },
    labels().runLabel,
  ) as HTMLButtonElement
  const stopBtn = el(
    'button',
    { type: 'button', class: 'bc-btn bc-btn--stop' },
    labels().stopLabel,
  ) as HTMLButtonElement
  const restartBtn = el(
    'button',
    { type: 'button', class: 'bc-btn bc-btn--restart' },
    labels().restartLabel,
  ) as HTMLButtonElement
  ctrlBar.append(runBtn, stopBtn, restartBtn)

  runBtn.addEventListener('click', () => {
    showPreview()
    handlers.onRun()
  })
  stopBtn.addEventListener('click', () => handlers.onStop())
  restartBtn.addEventListener('click', () => {
    showPreview()
    handlers.onRestart()
  })

  // phase badge
  const phaseBadge = el('span', { class: 'bc-badge' }, labels().readyBadge)

  // dirty banner
  const dirtyBanner = el('div', { class: 'bc-banner bc-banner--dirty', hidden: '' })
  dirtyBanner.textContent = labels().dirtyBanner

  // preview container (400×400 aspect ratio)
  const previewContainer = el('div', { class: 'bc-preview-container', id: 'preview-wrapper' })
  const previewInner = el('div', { class: 'bc-preview-inner' })
  previewContainer.append(previewInner)

  // error panel (hidden by default)
  const errorPanel = el('div', { class: 'bc-error-panel', hidden: '' })
  const errorFriendlyTitle = el('p', { class: 'bc-error-title' })
  const errorFriendlyMsg = el('p', { class: 'bc-error-message' })
  const errorHint = el('p', { class: 'bc-error-hint' })
  const errorLineInfo = el('p', { class: 'bc-error-line' })
  const errorBlockBtn = el('button', { type: 'button', class: 'bc-btn bc-btn--error-jump' })
  const errorSourceFold = el('details', { class: 'bc-error-source-fold' })
  const errorSourceLabel = el('summary', {}, labels().loadMore)
  const errorSourcePre = el('pre', { class: 'bc-error-source-code' })

  errorPanel.append(
    errorFriendlyTitle,
    errorFriendlyMsg,
    errorHint,
    errorLineInfo,
    errorBlockBtn,
    errorSourceFold,
  )
  errorSourceFold.append(errorSourceLabel, errorSourcePre)

  errorBlockBtn.addEventListener('click', () => {
    if (editing && activeError?.line) {
      const lines = editor.value.split('\n')
      const index = activeError.line - 1
      if (lines[index] === undefined) return
      const start = lines.slice(0, index).join('\n').length + Number(index > 0)
      selectTab('code')
      editor.focus()
      editor.setSelectionRange(start, start + lines[index].length)
    } else if (activeError?.blockId && handlers.onErrorBlockSelect) {
      selectTab('blockly')
      handlers.onErrorBlockSelect(activeError.blockId)
    }
  })

  ctrlBar.append(phaseBadge)
  const sensorPanelSlot = el('div', { class: 'bc-sensor-panel-slot' })
  previewPane.append(dirtyBanner, previewContainer, sensorPanelSlot, errorPanel)

  // ── code pane ──
  const codeSection = el('section', { class: 'bc-pane bc-code-pane' })
  const codeTitle = el('h2', { class: 'bc-code-title' }, labels().viewSource)

  const codeLinesContainer = el('div', { class: 'bc-code-lines', id: 'code-lines-container' })
  const noCodeMsg = el('p', { class: 'bc-no-code' }, labels().noCodeYet)

  // explanations card
  const explainCard = el('div', { class: 'bc-explain-card' })
  const explainTitle = el('h3', { class: 'bc-explain-title' })
  const explainSummary = el('p', { class: 'bc-explain-summary' })
  const explainTryHint = el('p', { class: 'bc-explain-try' })

  explainCard.hidden = true
  explainCard.append(explainTitle, explainSummary, explainTryHint)
  function action(name: string, label: string, click: () => void) {
    const button = el('button', { type: 'button', class: `bc-btn bc-btn--${name}` }, label)
    button.addEventListener('click', click)
    return button
  }

  let editing = false
  let draftDiff = false
  function requestReturn() {
    if (!editing) return
    if (handlers.needsReturnConfirmation?.() ?? draftDiff) showReturnConfirm(true)
    else finishReturn('discardDraft')
  }

  function finishReturn(decision: ReturnToBlocksDecision) {
    showReturnConfirm(false)
    handlers.onReturnToBlocks?.(decision)
  }

  const viewTab = el(
    'button',
    { type: 'button', class: 'bc-source-tab', 'data-source-tab': 'blocks' },
    'コードを見る',
  )
  const jsTab = el('button', { type: 'button', class: 'bc-source-tab', 'data-source-tab': 'js' })
  viewTab.addEventListener('click', requestReturn)
  jsTab.addEventListener('click', () => {
    if (!editing) handlers.onEnterJsMode?.()
  })
  const codeHeader = el(
    'div',
    { class: 'bc-code-header' },
    codeTitle,
    el('div', { class: 'bc-source-tabs' }, viewTab, jsTab),
  )
  const toolbar = el(
    'div',
    { class: 'bc-js-toolbar' },
    el('span', { class: 'bc-js-badge' }, 'JS へんしゅうちゅう'),
    action('js-reset', 'ブロックから作り直す', () => handlers.onResetJsFromBlocks?.()),
    action('js-back', 'ブロックへもどる', requestReturn),
  )
  const editor = el('textarea', {
    class: 'bc-js-editor',
    spellcheck: 'false',
    'aria-label': 'JS 編集',
  }) as HTMLTextAreaElement
  editor.addEventListener('input', () => handlers.onJsDraftChange?.(editor.value))
  const confirm = el(
    'div',
    { class: 'bc-confirm-banner', hidden: '' },
    el('p', { class: 'bc-confirm-text' }, 'JS の変更はブロックに反映されません'),
    el(
      'div',
      { class: 'bc-confirm-actions' },
      action('keep-draft', '下書きを残して戻る', () => finishReturn('keepDraft')),
      action('discard-draft', '下書きを捨てて戻る', () => finishReturn('discardDraft')),
      action('cancel-return', '編集を続ける', () => {
        showReturnConfirm(false)
        editor.focus()
      }),
    ),
  )
  codeSection.append(
    codeHeader,
    toolbar,
    confirm,
    editor,
    noCodeMsg,
    codeLinesContainer,
    explainCard,
  )

  function showReturnConfirm(show: boolean) {
    confirm.hidden = !show
  }

  function syncSource() {
    for (const tab of [viewTab, jsTab]) {
      const selected = tab === (editing ? jsTab : viewTab)
      tab.classList.toggle('bc-source-tab--active', selected)
      tab.setAttribute('aria-pressed', String(selected))
    }
    toolbar.hidden = editor.hidden = !editing
    codeLinesContainer.hidden = editing
    noCodeMsg.hidden = editing || Boolean(currentProgram?.code)
    dirtyBanner.textContent = editing
      ? currentMode === 'easy'
        ? 'JS が かわったよ！もういちど じっこうしてね'
        : 'JS が変わりました。もう一度実行してください'
      : labels().dirtyBanner
  }

  function setJsBridgeState(snapshot: JsBridgeSnapshot) {
    const entering = !editing && snapshot.sourceMode === 'js'
    editing = snapshot.sourceMode === 'js'
    draftDiff = snapshot.hasDraftDiff
    blocklyPane.classList.toggle('bc-blockly-pane--readonly', snapshot.blocksReadOnly)
    if (!snapshot.highlightEnabled && activeBlockId) highlightBlock(null)
    if (!editing || !draftDiff) showReturnConfirm(false)
    const value = snapshot.jsDraft ?? ''
    if (editor.value !== value) editor.value = value
    syncSource()
    if (entering) editor.focus()
  }

  const noticeText = el('p', { class: 'bc-stepup-notice-text' })
  const notice = el(
    'div',
    { class: 'bc-stepup-notice', hidden: '' },
    noticeText,
    el(
      'div',
      { class: 'bc-stepup-notice-actions' },
      action('stepup-confirm', 'このまま かんたん へもどす', () => {
        showStepUpConfirm(null)
        handlers.onConfirmStepUpToEasy?.()
      }),
      action('stepup-cancel', 'キャンセル', () => showStepUpConfirm(null)),
    ),
  )
  function showStepUpConfirm(count: number | null) {
    notice.hidden = !count
    noticeText.textContent = count
      ? `ステップアップ専用ブロックが ${count} 件あります。そのまま動作・保存されます`
      : ''
  }
  const colSplitter = el('div', {
    class: 'bc-splitter bc-splitter--col',
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'ブロックエリアと実行エリアの幅を変更',
    tabindex: '0',
    title: 'ドラッグで幅を変更（ダブルクリックで戻す）',
  })
  const rowSplitter = el('div', {
    class: 'bc-splitter bc-splitter--row',
    role: 'separator',
    'aria-orientation': 'horizontal',
    'aria-label': '実行エリアとコードエリアの高さを変更',
    tabindex: '0',
    title: 'ドラッグで高さを変更（ダブルクリックで戻す）',
  })
  rightPane.append(ctrlBar, previewPane, rowSplitter, codeSection)
  selectTab('blockly')

  // ── assemble main ──
  main.append(tabsNav, blocklyPane, colSplitter, rightPane)
  root.append(header, notice, main)
  const resizer = attachSplitResizers({
    root,
    mainContainer: main,
    rightContainer: rightPane,
    colHandle: colSplitter,
    rowHandle: rowSplitter,
    onResize: () => window.dispatchEvent(new Event('resize')),
  })

  /* -- state setters -- */

  function syncLabels(): void {
    const l = labels()
    modeToggle.textContent = currentMode === 'easy' ? l.easyLabel : l.stepUpLabel
    runBtn.textContent = l.runLabel
    stopBtn.textContent = l.stopLabel
    restartBtn.textContent = l.restartLabel
    projectButton.textContent = currentMode === 'easy' ? 'ほぞん・よみこみ' : '保存/読込'
    htmlButton.textContent = currentMode === 'easy' ? 'HTMLかきだし' : 'HTML書出'
    phaseBadge.textContent = phaseText(currentPhase)
    const easy = currentMode === 'easy'
    codeTitle.textContent = l.viewSource
    viewTab.textContent = easy ? 'コードをみる' : 'コードを見る'
    toolbar.querySelector('.bc-js-badge')!.textContent = easy ? 'JS へんしゅうちゅう' : 'JS 編集中'
    toolbar.querySelector('.bc-btn--js-reset')!.textContent = easy
      ? 'ブロックからつくりなおす'
      : 'ブロックから作り直す'
    toolbar.querySelector('.bc-btn--js-back')!.textContent = easy
      ? 'ブロックへもどる'
      : 'ブロックへ戻る'
    errorSourceLabel.textContent = l.loadMore
    jsTab.textContent = currentMode === 'easy' ? 'JS へんしゅう' : 'JS 編集'
    syncSource()
    updateSaveStatus(currentSaveStatus, currentSaveMessage)
  }

  function phaseText(phase: RuntimePhase): string {
    const l = labels()
    switch (phase) {
      case 'idle':
        return l.readyBadge
      case 'loading':
        return l.runningBadge
      case 'running':
        return l.runningBadge
      case 'stopped':
        return l.stoppedBadge
      case 'error':
        return l.errorBadge
      default:
        return ''
    }
  }

  /* -- public API -- */

  let activeError: RuntimeError | null = null

  function setMode(mode: DifficultyMode): void {
    currentMode = mode
    syncLabels()
    if (activeBlockId) highlightBlock(activeBlockId)
    modeToggle.setAttribute('aria-pressed', String(mode === 'stepUp'))
  }

  const setSaveStatus = (status: 'idle' | 'saving' | 'saved' | 'error', message?: string): void => {
    currentSaveStatus = status
    currentSaveMessage = message
    updateSaveStatus(status, message)
  }

  function updateSaveStatus(status: 'idle' | 'saving' | 'saved' | 'error', message?: string): void {
    saveStatus.classList.remove('bc-save-status--saving', 'bc-save-status--error')
    if (status === 'idle') {
      saveStatus.hidden = true
      saveStatus.textContent = ''
      return
    }

    saveStatus.hidden = false
    if (status === 'saving') {
      saveStatus.classList.add('bc-save-status--saving')
      saveStatus.textContent = currentMode === 'easy' ? 'ほぞんちゅう...' : '保存中...'
    } else if (status === 'saved') {
      saveStatus.textContent = currentMode === 'easy' ? 'ほぞんずみ' : '保存済み'
    } else {
      saveStatus.classList.add('bc-save-status--error')
      saveStatus.textContent = message ?? 'ほぞんできませんでした'
    }
  }

  let currentProgram: GeneratedProgram | null = null
  setMode('easy')
  modeToggle.addEventListener('click', () => {
    const next = currentMode === 'easy' ? 'stepUp' : 'easy'
    setMode(next)
    handlers.onModeChange(next)
  })

  const setPhase = (phase: RuntimePhase): void => {
    currentPhase = phase
    phaseBadge.textContent = phaseText(phase)
    const isActive = phase === 'running' || phase === 'loading'
    runBtn.disabled = phase === 'loading'
    stopBtn.disabled = !isActive
    restartBtn.disabled = phase === 'idle' || phase === 'loading'
  }
  setPhase('idle')

  const setDirty = (dirtyFlag: boolean): void => {
    dirtyBanner.hidden = !dirtyFlag
  }

  function setCode(program: GeneratedProgram): void {
    currentProgram = program
    noCodeMsg.hidden = editing || Boolean(program.code)
    const lines = program.code ? program.code.split(/\r?\n/) : []
    codeLinesContainer.replaceChildren(
      ...lines.map((text, index) => {
        const number = String(index + 1)
        const line = el('div', { class: 'bc-code-line', 'data-line': number })
        line.textContent = text
        return el(
          'div',
          { class: 'bc-code-line-wrapper' },
          el('span', { class: 'bc-line-no' }, number),
          line,
        )
      }),
    )
    highlightBlock(activeBlockId)
  }

  function highlightBlock(blockId: string | null): void {
    if (editing && blockId) return
    activeBlockId = blockId
    explainCard.hidden = true
    const lines = codeLinesContainer.querySelectorAll('.bc-code-line')
    for (const line of lines) line.classList.remove('bc-highlight')
    if (!blockId || !currentProgram) return

    for (const span of currentProgram.spans) {
      if (span.blockId !== blockId) continue
      // The exclusive end at column one belongs to the following line.
      const last = Math.min(lines.length, span.endLine - Number(span.endCol === 1))
      for (let n = span.startLine; n <= last; n++) {
        lines[n - 1]?.classList.add('bc-highlight')
      }
    }
    codeLinesContainer.querySelector('.bc-highlight')?.scrollIntoView?.({ block: 'nearest' })
    const explanation = currentProgram.explanations[blockId]
    if (explanation) showExplanation(explanation)
  }

  function showExplanation(explain: { title: string; summary: string; tryHint?: string }): void {
    explainTitle.textContent = ''
    explainSummary.textContent = ''
    explainTryHint.textContent = ''
    explainTitle.textContent = labels().explanationsTitle + ' — ' + explain.title
    explainSummary.textContent = explain.summary
    if (explain.tryHint) {
      explainTryHint.textContent = 'トライしてみよう：' + explain.tryHint
      explainTryHint.style.display = ''
    } else {
      explainTryHint.style.display = 'none'
    }
    explainCard.hidden = false
  }

  const showError = (error: RuntimeError | null): void => {
    activeError = error
    if (!error) {
      errorPanel.hidden = true
      phaseBadge.classList.remove('bc-badge--error')
      setPhase(currentPhase === 'error' ? 'stopped' : currentPhase)
      return
    }

    phaseBadge.classList.add('bc-badge--error')
    setPhase('error')
    errorPanel.hidden = false
    errorSourceFold.removeAttribute('open')
    errorFriendlyTitle.textContent = error.friendlyTitle
    errorFriendlyMsg.textContent = error.friendlyMessage
    if (error.hint) {
      errorHint.style.display = ''
      errorHint.textContent = '💡 ' + error.hint
    } else {
      errorHint.style.display = 'none'
    }
    if (typeof error.line === 'number') {
      errorLineInfo.style.display = ''
      errorLineInfo.textContent = `📍 ${error.line} 行目`
    } else {
      errorLineInfo.style.display = 'none'
    }
    if (editing && error.line && error.line > 0) {
      errorBlockBtn.style.display = ''
      errorBlockBtn.textContent = '該当行へ移動'
    } else if (error.blockId && handlers.onErrorBlockSelect) {
      errorBlockBtn.style.display = ''
      errorBlockBtn.textContent = '該当ブロックへ移動'
    } else {
      errorBlockBtn.style.display = 'none'
    }
    errorSourcePre.textContent = error.rawMessage || ''
  }

  const dispose = (): void => {
    resizer.dispose()
    header.remove()
    notice.remove()
    main.remove()
  }

  return {
    blocklyContainer,
    previewContainer: previewInner,
    sensorPanelSlot,
    setMode,
    setSaveStatus,
    setJsBridgeState,
    showReturnConfirm,
    showStepUpConfirm,
    setPhase,
    setDirty,
    setCode,
    highlightBlock,
    showError,
    dispose,
  }
}
