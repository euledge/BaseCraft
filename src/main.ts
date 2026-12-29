import './styles/main.css'
import { createBlocklyWorkspace, getStarterWorkspaceState } from './blocks'
import { createPreviewController } from './runtime'
import { createAppShell } from './ui'

export function mountBaseCraft(root: HTMLElement) {
  let hasRun = false
  const shell = createAppShell(root, {
    onModeChange(mode) {
      workspace.setMode(mode)
      shell.setMode(mode)
      refreshCode()
    },
    onRun: run,
    onRestart: run,
    onStop: () => preview.stop(),
    onErrorBlockSelect(blockId) {
      workspace.highlightBlock(blockId)
      shell.highlightBlock(blockId)
    },
  })
  const workspace = createBlocklyWorkspace(shell.blocklyContainer)
  const preview = createPreviewController(shell.previewContainer, {
    onPhaseChange: shell.setPhase,
    onError: shell.showError,
  })

  function refreshCode() {
    const program = workspace.generate()
    shell.setCode(program)
    return program
  }

  function run() {
    const program = refreshCode()
    shell.showError(null)
    shell.setDirty(false)
    hasRun = true
    preview.run(program.code, program.spans)
  }

  workspace.load(getStarterWorkspaceState())
  refreshCode()
  shell.setPhase('idle')
  shell.setDirty(false)
  const unsubscribeChange = workspace.onChange(() => {
    refreshCode()
    if (hasRun) shell.setDirty(true)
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
