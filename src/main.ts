import './styles/main.css'
import './styles/jsEditor.css'
import type { DifficultyMode } from './types'
import { countStepUpBlocksInState, createBlocklyWorkspace, getStarterWorkspaceState } from './blocks'
import { createPreviewController } from './runtime'
import { createAppShell, createJsBridgeState, type JsBridgeSnapshot } from './ui'

export function mountBaseCraft(root: HTMLElement) {
  const jsBridge = createJsBridgeState()
  let lastRunCode: string | null = null
  const shell = createAppShell(root, {
    onModeChange(mode) {
      if (mode === 'easy') {
        const count = countStepUpBlocksInState(workspace.save())
        if (count > 0) {
          shell.setMode('stepUp')
          shell.showStepUpConfirm(count)
          return
        }
      }
      applyMode(mode)
    },
    onConfirmStepUpToEasy: () => applyMode('easy'),
    onEnterJsMode(useExistingDraft) {
      refreshCode()
      switchSource(jsBridge.enterJsMode(useExistingDraft))
    },
    onJsDraftChange(code) {
      syncSource(jsBridge.updateJsDraft(code))
    },
    onResetJsFromBlocks() {
      syncSource(jsBridge.resetDraftFromBlocks())
    },
    needsReturnConfirmation: () => jsBridge.needsReturnConfirmation(),
    onReturnToBlocks(decision) {
      switchSource(jsBridge.returnToBlocks(decision))
    },
    onRun: run,
    onRestart: run,
    onStop: () => preview.stop(),
    onErrorBlockSelect(blockId) {
      if (!jsBridge.getSnapshot().highlightEnabled) return
      workspace.highlightBlock(blockId)
      shell.highlightBlock(blockId)
    },
  })
  const workspace = createBlocklyWorkspace(shell.blocklyContainer)
  const preview = createPreviewController(shell.previewContainer, {
    onPhaseChange: shell.setPhase,
    onError: shell.showError,
  })

  function applyMode(mode: DifficultyMode) {
    shell.showStepUpConfirm(null)
    workspace.setMode(mode)
    shell.setMode(mode)
    refreshCode()
  }

  function syncSource(snapshot: JsBridgeSnapshot) {
    shell.setJsBridgeState(snapshot)
    shell.setDirty(lastRunCode !== null && lastRunCode !== snapshot.activeCode)
  }

  function switchSource(snapshot: JsBridgeSnapshot) {
    workspace.setReadOnly(snapshot.blocksReadOnly)
    workspace.highlightBlock(null)
    shell.highlightBlock(null)
    syncSource(snapshot)
  }

  function refreshCode() {
    const program = workspace.generate()
    shell.setCode(program)
    syncSource(jsBridge.setGeneratedCode(program.code))
    return program
  }

  function run() {
    const latestProgram = refreshCode()
    const snapshot = jsBridge.getSnapshot()
    shell.showError(null)
    shell.setDirty(false)
    lastRunCode = snapshot.activeCode
    preview.run(snapshot.activeCode, snapshot.sourceMode === 'blocks' ? latestProgram.spans : undefined)
  }

  workspace.load(getStarterWorkspaceState())
  refreshCode()
  shell.setPhase('idle')
  shell.setDirty(false)
  const unsubscribeChange = workspace.onChange(() => {
    refreshCode()
  })
  const unsubscribeSelection = workspace.onSelectionChange(shell.highlightBlock)
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(workspace.resize)
  observer?.observe(shell.blocklyContainer)
  window.addEventListener('resize', workspace.resize)
  workspace.resize()

  let disposed = false
  return {
    dispose() {
      if (disposed) return
      disposed = true
      observer?.disconnect()
      window.removeEventListener('resize', workspace.resize)
      unsubscribeChange()
      unsubscribeSelection()
      preview.dispose()
      workspace.dispose()
      shell.dispose()
    },
  }
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('app')
  if (root) {
    const app = mountBaseCraft(root)
    import.meta.hot?.dispose(() => app.dispose())
  }
}
