import type { DifficultyMode, GeneratedProgram, RuntimePhase, RuntimeError } from '../types.js'

export interface AppShellHandlers {
  onModeChange(mode: DifficultyMode): void
  onRun(): void
  onStop(): void
  onRestart(): void
  onErrorBlockSelect?(blockId: string): void
}

export interface AppShell {
  readonly blocklyContainer: HTMLElement
  readonly previewContainer: HTMLElement
  setMode(mode: DifficultyMode): void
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
  viewSource: 'コードを表示',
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
  dirtyBanner: 'ブロックが かわったよ！もういちど じっこうしてね',
  loadMore: 'くわしくみる',
  viewSource: 'コードを表示',
  explanationsTitle: '解説',
  noCodeYet: 'まだコードがありません',
}

/* ── DOM helpers ─────────────────────────────────────────── */

function el(tag: string, attrs?: Record<string, string>, ...children: (Node | string)[]): HTMLElement {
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

  const labels = (): Labels => (currentMode === 'easy' ? EASY_LABELS : STEP_UP_LABELS)

  /* -- build DOM tree -- */

  // ── header ──
  const header = el('header', { class: 'bc-header' })
  const headerTitle = el('h1', { class: 'bc-title' }, 'BaseCraft')

  const modeToggle = el('button', { class: 'bc-mode-toggle', type: 'button' })
  modeToggle.textContent = labels().easyLabel

  const phase2Placeholder = el('div', { class: 'bc-phase2-actions' })
  const PH2_BUTTONS = [
    { text: 'サンプル', title: 'Phase 2以降で追加予定' },
    { text: '保存/読込', title: 'Phase 2以降で追加予定' },
    { text: 'HTML書出', title: 'Phase 2以降で追加予定' },
  ]
  for (const btn of PH2_BUTTONS) {
    const b = el('button', { type: 'button', class: 'bc-phase2-btn', disabled: '', title: btn.title })
    b.textContent = btn.text
    phase2Placeholder.append(b)
  }

  header.append(headerTitle, modeToggle, phase2Placeholder)

  // ── main grid ──
  const main = el('div', { class: 'bc-main' })

  // left pane — Blockly workspace
  const blocklyPane = el('section', { class: 'bc-pane bc-blockly-pane' })
  const blocklyContainer = el('div', { class: 'bc-blockly-container', id: 'blockly-wrapper' })
  blocklyPane.append(blocklyContainer)

  // right pane — preview + code
  const rightPane = el('aside', { class: 'bc-pane bc-right-pane' })

  // tab switcher (narrow screens)
  const tabsNav = el('nav', { class: 'bc-tabs-nav' })
  const TABS = [
    { label: 'つくる', key: 'blockly' as const },
    { label: 'あそぶ', key: 'preview' as const },
    { label: 'コード', key: 'code' as const },
  ]
  for (const t of TABS) {
    const tb = el('button', { type: 'button', class: `bc-tab-btn bc-tab-btn--${t.key}`, 'data-tab': t.key })
    tb.textContent = t.label
    tabsNav.append(tb)
  }
  tabsNav.addEventListener('click', (e: Event) => {
    const btn = e.target as HTMLElement | null
    if (!btn || !btn.classList.contains('bc-tab-btn')) return
    for (const b of tabsNav.querySelectorAll('.bc-tab-btn')) b.classList.remove('bc-active')
    btn.classList.add('bc-active')
    const tabKey = btn.getAttribute('data-tab')
    blocklyPane.style.display = (tabKey === 'blockly' || !window.matchMedia('(min-width: 900px)').matches) ? '' : 'none'
    previewPane.style.display = (tabKey === 'preview' || !window.matchMedia('(min-width: 900px)').matches) ? '' : 'none'
    codeSection.style.display = (tabKey === 'code' || !window.matchMedia('(min-width: 900px)').matches) ? '' : 'none'
  })

  // ── preview pane ──
  const previewPane = el('section', { class: 'bc-pane bc-preview-pane' })

  // control bar
  const ctrlBar = el('div', { class: 'bc-ctrl-bar' })
  const runBtn = el('button', { type: 'button', class: 'bc-btn bc-btn--run' }, labels().runLabel) as HTMLButtonElement
  const stopBtn = el('button', { type: 'button', class: 'bc-btn bc-btn--stop' }, labels().stopLabel) as HTMLButtonElement
  const restartBtn = el('button', { type: 'button', class: 'bc-btn bc-btn--restart' }, labels().restartLabel) as HTMLButtonElement
  ctrlBar.append(runBtn, stopBtn, restartBtn)

  runBtn.addEventListener('click', () => handlers.onRun())
  stopBtn.addEventListener('click', () => handlers.onStop())
  restartBtn.addEventListener('click', () => handlers.onRestart())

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

  errorPanel.append(errorFriendlyTitle, errorFriendlyMsg, errorHint, errorLineInfo, errorBlockBtn, errorSourceFold)
  errorSourceFold.append(errorSourceLabel, errorSourcePre)

  errorBlockBtn.addEventListener('click', () => {
    if (activeError?.blockId && handlers.onErrorBlockSelect) {
      handlers.onErrorBlockSelect(activeError.blockId)
    }
  })

  previewPane.append(ctrlBar, phaseBadge, dirtyBanner, previewContainer, errorPanel)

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
  codeSection.append(codeTitle, noCodeMsg, codeLinesContainer, explainCard)
  rightPane.append(previewPane, codeSection)

  // ── assemble main ──
  main.append(tabsNav, blocklyPane, rightPane)
  root.append(header, main)

  /* -- state setters -- */

  function syncLabels(): void {
    const l = labels()
    modeToggle.textContent = currentMode === 'easy' ? l.easyLabel : l.stepUpLabel
    runBtn.textContent = l.runLabel
    stopBtn.textContent = l.stopLabel
    restartBtn.textContent = l.restartLabel
    phaseBadge.textContent = phaseText(currentPhase)
    dirtyBanner.textContent = l.dirtyBanner
  }

  function phaseText(phase: RuntimePhase): string {
    const l = labels()
    switch (phase) {
      case 'idle': return l.readyBadge
      case 'loading': return l.runningBadge
      case 'running': return l.runningBadge
      case 'stopped': return l.stoppedBadge
      case 'error': return l.errorBadge
      default: return ''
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
    runBtn.disabled = isActive
    stopBtn.disabled = !isActive && phase !== 'stopped'
    restartBtn.disabled = isActive
  }

  const setDirty = (dirtyFlag: boolean): void => {
    dirtyBanner.hidden = !dirtyFlag
  }

  let currentProgram: GeneratedProgram | null = null

  function setCode(program: GeneratedProgram): void {
    currentProgram = program
    noCodeMsg.hidden = Boolean(program.code)
    const lines = program.code ? program.code.split(/\r?\n/) : []
    codeLinesContainer.replaceChildren(...lines.map((text, index) => {
      const number = String(index + 1)
      const line = el('div', { class: 'bc-code-line', 'data-line': number })
      line.textContent = text
      return el('div', { class: 'bc-code-line-wrapper' },
        el('span', { class: 'bc-line-no' }, number), line)
    }))
    highlightBlock(activeBlockId)
  }

  function highlightBlock(blockId: string | null): void {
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
      if (currentPhase === 'error') currentPhase = 'stopped'
      phaseBadge.textContent = phaseText(currentPhase)
      const isActive = currentPhase === 'running' || currentPhase === 'loading'
      runBtn.disabled = isActive
      stopBtn.disabled = !isActive && currentPhase !== 'stopped'
      restartBtn.disabled = isActive
      return
    }

    phaseBadge.classList.add('bc-badge--error')
    phaseBadge.textContent = labels().errorBadge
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
    if (error.blockId && handlers.onErrorBlockSelect) {
      errorBlockBtn.style.display = ''
      errorBlockBtn.textContent = '該当ブロックへ移動'
    } else {
      errorBlockBtn.style.display = 'none'
    }
    errorSourcePre.textContent = error.rawMessage || ''
  }

  const dispose = (): void => { header.remove(); main.remove() }

  return {
    blocklyContainer,
    previewContainer: previewInner,
    setMode,
    setPhase,
    setDirty,
    setCode,
    highlightBlock,
    showError,
    dispose,
  }
}
