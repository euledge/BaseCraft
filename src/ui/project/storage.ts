import type { DifficultyMode, ProjectData, ProjectExportOptions, SourceMode } from '../../types.js'
import { parseAndValidateProjectJson, serializeProjectJson } from './validate.js'

export const PROJECT_KEY_PREFIX = 'basecraft:v1:project:'
export const LAST_PROJECT_ID_KEY = 'basecraft:v1:lastId'

export type SaveStorageResult =
  { ok: true } | { ok: false; reason: 'quota' | 'unavailable'; message: string }

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function nowIso(): string {
  return new Date().toISOString()
}

export function createProjectData(
  options: {
    id?: string
    title?: string
    mode?: DifficultyMode
    sourceMode?: SourceMode
    workspace?: Record<string, unknown>
    jsSource?: string | null
    exportOptions?: ProjectExportOptions
  } = {},
): ProjectData {
  const now = nowIso()
  return {
    schemaVersion: 1,
    meta: {
      id: options.id ?? createId(),
      title: options.title ?? '新しい作品',
      createdAt: now,
      updatedAt: now,
    },
    mode: options.mode ?? 'easy',
    sourceMode: options.sourceMode ?? 'blocks',
    workspace: options.workspace === undefined ? {} : structuredClone(options.workspace),
    jsSource: options.jsSource ?? null,
    exportOptions: options.exportOptions
      ? structuredClone(options.exportOptions)
      : { variant: 'cdn', touchPad: true },
  }
}

export function cloneProjectWithNewId(project: ProjectData, titleOverride?: string): ProjectData {
  return {
    ...structuredClone(project),
    meta: {
      ...structuredClone(project.meta),
      id: createId(),
      title: titleOverride ?? project.meta.title,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
  }
}

function isQuotaError(error: unknown): boolean {
  if ((typeof error !== 'object' && typeof error !== 'function') || error === null) {
    return false
  }
  const record = error as { name?: unknown; code?: unknown }
  if (typeof record.name === 'string' && record.name.includes('Quota')) return true
  return record.code === 22 || record.code === 1014
}

export function saveProjectToStorage(
  storage: Storage | null | undefined,
  project: ProjectData,
): SaveStorageResult {
  if (!storage) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'ブラウザへの保存が利用できません。JSON保存を使ってください。',
    }
  }

  let serialized: string
  try {
    serialized = serializeProjectJson(project)
  } catch {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'ブラウザへの保存が利用できません。JSON保存を使ってください。',
    }
  }

  try {
    storage.setItem(PROJECT_KEY_PREFIX + project.meta.id, serialized)
  } catch (error) {
    if (isQuotaError(error)) {
      return {
        ok: false,
        reason: 'quota',
        message: '保存容量がいっぱいです。JSON保存を使ってください。',
      }
    }
    return {
      ok: false,
      reason: 'unavailable',
      message: 'ブラウザへの保存が利用できません。JSON保存を使ってください。',
    }
  }

  try {
    storage.setItem(LAST_PROJECT_ID_KEY, project.meta.id)
  } catch (error) {
    if (isQuotaError(error)) {
      return {
        ok: false,
        reason: 'quota',
        message: '保存容量がいっぱいです。JSON保存を使ってください。',
      }
    }
    return {
      ok: false,
      reason: 'unavailable',
      message: 'ブラウザへの保存が利用できません。JSON保存を使ってください。',
    }
  }
  return { ok: true }
}

export function loadProjectFromStorage(
  storage: Storage | null | undefined,
  projectId: string,
): ProjectData | null {
  if (!storage || projectId.length === 0) return null
  try {
    const raw = storage.getItem(PROJECT_KEY_PREFIX + projectId)
    if (raw === null) return null
    const result = parseAndValidateProjectJson(raw)
    return result.ok ? result.project : null
  } catch {
    return null
  }
}

export function loadLastProjectFromStorage(
  storage: Storage | null | undefined,
): ProjectData | null {
  if (!storage) return null
  try {
    const projectId = storage.getItem(LAST_PROJECT_ID_KEY)
    if (!projectId) return null
    return loadProjectFromStorage(storage, projectId)
  } catch {
    return null
  }
}
