import './styles/main.css'
import './styles/splitter.css'
import './styles/sensorPanel.css'
import './styles/jsEditor.css'
import './styles/projectUi.css'
import './styles/exportModal.css'
import { exportStandaloneHtml } from './exporter'
import { createExportModal } from './ui/exportModal'
import * as Blockly from 'blockly'
import type { DifficultyMode, ProjectData, ProjectExportOptions } from './types'
import {
  countStepUpBlocksInState,
  createBlocklyWorkspace,
  getKnownBlockTypes,
  getStarterWorkspaceState,
} from './blocks'
import { createDeviceBridge, createPreviewController } from './runtime'
import { createAppShell, createSensorPanel, createJsBridgeState, type JsBridgeSnapshot } from './ui'

import { SAMPLE_GAMES, cloneSampleWorkspace } from './samples'
import { createProjectModals } from './ui/projectModals'
import {
  cloneProjectWithNewId,
  createProjectData,
  loadHighScores,
  loadLastProjectFromStorage,
  parseAndValidateProjectJson,
  saveHighScore,
  saveProjectToStorage,
  serializeProjectJson,
} from './ui/project'

function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function validateProject(raw: string) {
  const parsed = parseAndValidateProjectJson(raw, getKnownBlockTypes())
  if (!parsed.ok) return parsed
  const temporary = new Blockly.Workspace()
  try {
    Blockly.serialization.workspaces.load(structuredClone(parsed.project.workspace), temporary)
    return parsed
  } catch {
    return { ok: false as const, reason: 'ブロックを読み込めませんでした' }
  } finally {
    temporary.dispose()
  }
}

function downloadFile(blob: Blob, title: string, extension: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  try {
    const safeTitle = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    link.download = safeTitle + extension
    link.href = url
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function mountBaseCraft(
  root: HTMLElement,
  { storage = browserStorage() }: { storage?: Storage | null } = {},
) {
  let disposed = false
  let timer: number | undefined
  const jsBridge = createJsBridgeState()
  let lastRunCode: string | null = null
  const shell = createAppShell(root, {
    onOpenExport() {
      exportModal.clearFeedback()
      exportModal.open({
        mode: currentProject.mode,
        sourceMode: jsBridge.getSnapshot().sourceMode,
        title: currentProject.meta.title,
        options: currentProject.exportOptions,
      })
    },
    onOpenSamples() {
      modals.openSamples(SAMPLE_GAMES, currentProject.mode)
    },
    onOpenProject() {
      modals.clearFeedback()
      modals.openProject({ title: currentProject.meta.title, mode: currentProject.mode })
    },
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
      consentedDevices.clear()
      sensorPanel.clearConsent()
      refreshCode()
      switchSource(jsBridge.enterJsMode(useExistingDraft))
      scheduleSave()
    },
    onJsDraftChange(code) {
      consentedDevices.clear()
      sensorPanel.clearConsent()
      syncSource(jsBridge.updateJsDraft(code))
      scheduleSave()
    },
    onResetJsFromBlocks() {
      consentedDevices.clear()
      sensorPanel.clearConsent()
      syncSource(jsBridge.resetDraftFromBlocks())
      scheduleSave()
    },
    needsReturnConfirmation: () => jsBridge.needsReturnConfirmation(),
    onReturnToBlocks(decision) {
      switchSource(jsBridge.returnToBlocks(decision))
      scheduleSave()
    },
    onRun: run,
    onRestart: run,
    onStop: () => stopPreview(),
    onErrorBlockSelect(blockId) {
      if (!jsBridge.getSnapshot().highlightEnabled) return
      workspace.highlightBlock(blockId)
      shell.highlightBlock(blockId)
    },
  })
  const workspace = createBlocklyWorkspace(shell.blocklyContainer)
  const stored = loadLastProjectFromStorage(storage)
  const restored = stored && validateProject(serializeProjectJson(stored))
  let currentProject = restored?.ok
    ? restored.project
    : createProjectData({
        title: 'わたしのゲーム',
        workspace: getStarterWorkspaceState(),
      })
  const consentedDevices = new Set<'mic' | 'camera'>()
  // The preview subscribes to the injected bridge and forwards snapshots to the current iframe.
  const deviceBridge = createDeviceBridge({ onState() {} })
  const sensorPanel = createSensorPanel({
    onSimulatedInput: (input) => deviceBridge.setSimulatedInput(input),
    onShake: () => deviceBridge.triggerSimulatedShake(),
    onReset: () => deviceBridge.setSimulatedInput({ tiltLR: null, tiltFB: null, micVolume: null }),
    onStopDevices: () => {
      deviceBridge.handleRequest('camera', 'stop')
      deviceBridge.handleRequest('mic', 'stop')
    },
    onRequestSensorPermission: () => {
      void deviceBridge.requestSensorPermission()
    },
  })
  shell.sensorPanelSlot.append(sensorPanel.element)
  const preview = createPreviewController(
    shell.previewContainer,
    {
      onPhaseChange(phase) {
        shell.setPhase(phase)
        if (phase !== 'running') sensorPanel.resetInputs()
      },
      onError: shell.showError,
    },
    {
      deviceBridge,
      confirmDeviceAccess: async (device) => {
        if (consentedDevices.has(device)) return true
        const allowed = await sensorPanel.requestConsent(device, currentProject.meta.title)
        if (allowed) consentedDevices.add(device)
        return allowed
      },
      onDeviceActiveChange: (state) => sensorPanel.setActiveDevices(state),
      getMode: () => currentProject.mode,
      getInitialHighScores: () => loadHighScores(storage, currentProject.meta.id),
      onHighScoreUpdate(key, value) {
        saveHighScore(storage, currentProject.meta.id, key, value)
      },
    },
  )
  const modals = createProjectModals(root, {
    onSelectSample(sample) {
      replaceProject(
        createProjectData({
          title: sample.title,
          mode: sample.mode,
          sourceMode: 'blocks',
          workspace: cloneSampleWorkspace(sample),
          jsSource: null,
        }),
      )
    },
    onTitleChange(title) {
      currentProject.meta.title = title.trim().slice(0, 120) || currentProject.meta.title
      scheduleSave()
    },
    onExportJson() {
      try {
        const project = snapshotProject()
        const blob = new Blob([serializeProjectJson(project)], { type: 'application/json' })
        downloadFile(blob, project.meta.title, '.basecraft.json')
        modals.showFeedback('ok', 'プロジェクトを書き出しました')
      } catch {
        modals.showFeedback('error', 'JSONを書き出せませんでした')
      }
    },
    onImportJsonText(raw) {
      if (disposed) return
      const parsed = validateProject(raw)
      if (!parsed.ok) {
        modals.showFeedback('error', parsed.reason)
        return
      }
      replaceProject(cloneProjectWithNewId(parsed.project))
      modals.setTitle(currentProject.meta.title)
      modals.setMode(currentProject.mode)
      modals.showFeedback('ok', 'プロジェクトを読み込みました')
    },
  })

  function saveExportOptions(options: ProjectExportOptions) {
    currentProject.exportOptions = { ...options }
    scheduleSave()
  }

  const exportModal = createExportModal(root, {
    onOptionsChange: saveExportOptions,
    onDownload(options) {
      try {
        saveExportOptions(options)
        flushSave()
        const { sourceMode, activeCode } = jsBridge.getSnapshot()
        const title = currentProject.meta.title
        const blob = exportStandaloneHtml({
          title,
          code: sourceMode === 'blocks' ? refreshCode().code : activeCode,
          variant: options.variant,
          touchPad: options.touchPad,
        })
        downloadFile(blob, title, '.html')
        exportModal.showFeedback('ok', 'HTMLファイルを書き出しました')
      } catch {
        exportModal.showFeedback('error', 'HTMLファイルを書き出せませんでした')
      }
    },
  })

  function snapshotProject(): ProjectData {
    const { sourceMode, jsDraft } = jsBridge.getSnapshot()
    return {
      ...currentProject,
      meta: { ...currentProject.meta, updatedAt: new Date().toISOString() },
      workspace: workspace.save(),
      sourceMode,
      jsSource: jsDraft,
    }
  }

  function flushSave() {
    if (timer === undefined) return
    window.clearTimeout(timer)
    timer = undefined
    currentProject = snapshotProject()
    const result = saveProjectToStorage(storage, currentProject)
    if (result.ok) shell.setSaveStatus('saved')
    else shell.setSaveStatus('error', result.message)
  }

  function scheduleSave() {
    shell.setSaveStatus('saving')
    window.clearTimeout(timer)
    timer = window.setTimeout(flushSave, 500)
  }

  function onVisibilityChange() {
    if (document.hidden) flushSave()
  }

  function stopPreview() {
    preview.stop()
    sensorPanel.clearConsent()
    deviceBridge.stopAll()
    sensorPanel.setActiveDevices({
      mic: false,
      sensor: false,
      camera: false,
      sensorPermissionPending: false,
      notice: null,
    })
  }

  function replaceProject(project: ProjectData) {
    flushSave()
    consentedDevices.clear()
    sensorPanel.clearConsent()
    stopPreview()
    deviceBridge.stopAll()
    currentProject = project
    restoreProject()
    scheduleSave()
  }

  function restoreProject() {
    lastRunCode = null
    shell.showStepUpConfirm(null)
    shell.showError(null)
    shell.setPhase('idle')
    workspace.setReadOnly(false)
    Blockly.Events.disable()
    try {
      workspace.setMode(currentProject.mode)
      workspace.load(currentProject.workspace)
    } finally {
      Blockly.Events.enable()
    }
    shell.setMode(currentProject.mode)
    sensorPanel.setMode(currentProject.mode)
    exportModal.setMode(currentProject.mode)
    jsBridge.returnToBlocks('discardDraft')
    refreshCode()
    if (currentProject.jsSource !== null) jsBridge.updateJsDraft(currentProject.jsSource)
    if (currentProject.sourceMode === 'blocks') jsBridge.returnToBlocks()
    switchSource(jsBridge.getSnapshot())
  }

  function applyMode(mode: DifficultyMode) {
    consentedDevices.clear()
    sensorPanel.clearConsent()
    shell.showStepUpConfirm(null)
    workspace.setMode(mode)
    shell.setMode(mode)
    sensorPanel.setMode(mode)
    exportModal.setMode(mode)
    currentProject.mode = mode
    refreshCode()
    scheduleSave()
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
    preview.run(
      snapshot.activeCode,
      snapshot.sourceMode === 'blocks' ? latestProgram.spans : undefined,
    )
  }

  restoreProject()
  document.addEventListener('visibilitychange', onVisibilityChange)
  function pagehide() {
    flushSave()
    preview.stop()
    sensorPanel.clearConsent()
    deviceBridge.stopAll()
  }
  window.addEventListener('pagehide', pagehide)
  const unsubscribeChange = workspace.onChange(() => {
    refreshCode()
    scheduleSave()
  })
  const unsubscribeSelection = workspace.onSelectionChange(shell.highlightBlock)
  const observer =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(workspace.resize)
  observer?.observe(shell.blocklyContainer)
  window.addEventListener('resize', workspace.resize)
  workspace.resize()

  return {
    dispose() {
      if (disposed) return
      disposed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', pagehide)
      exportModal.dispose()
      modals.dispose()
      observer?.disconnect()
      window.removeEventListener('resize', workspace.resize)
      unsubscribeChange()
      unsubscribeSelection()
      sensorPanel.clearConsent()
      preview.stop()
      preview.dispose()
      deviceBridge.dispose()
      sensorPanel.dispose()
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
