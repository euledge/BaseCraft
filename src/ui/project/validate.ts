import type { DifficultyMode, ProjectData, ProjectExportOptions, SourceMode } from '../../types'

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export type ParseProjectResult = { ok: true; project: ProjectData } | { ok: false; reason: string }

export function serializeProjectJson(project: ProjectData): string {
  return JSON.stringify(project)
}

export function parseAndValidateProjectJson(
  raw: string,
  knownBlockTypes?: ReadonlySet<string>,
): ParseProjectResult {
  if (new TextEncoder().encode(raw).length > MAX_IMPORT_BYTES) {
    return { ok: false, reason: 'ファイルサイズが大きすぎます（2MB以下にしてください）' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'JSONの形式が正しくありません' }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'プロジェクトデータはオブジェクトである必要があります' }
  }
  if ((parsed as Record<string, unknown>).schemaVersion !== 1) {
    return { ok: false, reason: '対応していないバージョンのプロジェクトファイルです' }
  }
  const project = parsed as ProjectData
  const meta = project.meta as Record<string, unknown> | undefined
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return { ok: false, reason: 'メタデータが正しくありません' }
  }
  if (typeof meta.id !== 'string' || meta.id.length === 0) {
    return { ok: false, reason: 'プロジェクトIDは空ではない文字列である必要があります' }
  }
  if (typeof meta.title !== 'string' || meta.title.length < 1 || meta.title.length > 120) {
    return { ok: false, reason: 'プロジェクトタイトルは1〜120文字の文字列である必要があります' }
  }
  if (typeof meta.createdAt !== 'string' || !Number.isFinite(Date.parse(meta.createdAt))) {
    return { ok: false, reason: '作成日時が不正です' }
  }
  if (typeof meta.updatedAt !== 'string' || !Number.isFinite(Date.parse(meta.updatedAt))) {
    return { ok: false, reason: '更新日時が不正です' }
  }
  if (project.mode !== 'easy' && project.mode !== 'stepUp') {
    return { ok: false, reason: 'モードが正しくありません' }
  }
  if (project.sourceMode !== 'blocks' && project.sourceMode !== 'js') {
    return { ok: false, reason: 'ソースモードが正しくありません' }
  }
  if (
    typeof project.workspace !== 'object' ||
    project.workspace === null ||
    Array.isArray(project.workspace)
  ) {
    return { ok: false, reason: 'ワークスペースはオブジェクトである必要があります' }
  }
  if (typeof project.jsSource !== 'string' && project.jsSource !== null) {
    return { ok: false, reason: 'jsSourceは文字列またはnullである必要があります' }
  }
  if (project.sourceMode === 'js' && typeof project.jsSource !== 'string') {
    return { ok: false, reason: 'ソースモードがjsの場合、jsSourceは文字列である必要があります' }
  }
  const exportOptions = project.exportOptions as unknown as Record<string, unknown> | undefined
  if (!exportOptions || typeof exportOptions !== 'object' || Array.isArray(exportOptions)) {
    return { ok: false, reason: 'エクスポート設定が正しくありません' }
  }
  if (exportOptions.variant !== 'cdn' && exportOptions.variant !== 'offline') {
    return { ok: false, reason: 'エクスポート設定のvariantが正しくありません' }
  }
  if (typeof exportOptions.touchPad !== 'boolean') {
    return { ok: false, reason: 'エクスポート設定のtouchPadが正しくありません' }
  }
  const workspace = project.workspace as Record<string, unknown>
  if (workspace.blocks === undefined) {
    return { ok: true, project }
  }

  let blocks: unknown[]
  if (Array.isArray(workspace.blocks)) {
    blocks = workspace.blocks
  } else if (typeof workspace.blocks === 'object' && workspace.blocks !== null) {
    const serialized = workspace.blocks as Record<string, unknown>
    if (
      serialized.languageVersion !== undefined &&
      typeof serialized.languageVersion !== 'number'
    ) {
      return { ok: false, reason: 'ブロックが正しくありません' }
    }
    if (!Array.isArray(serialized.blocks)) {
      return { ok: false, reason: 'ブロックが正しくありません' }
    }
    blocks = serialized.blocks
  } else {
    return { ok: false, reason: 'ブロックが正しくありません' }
  }
  const seen = new Set<unknown>()
  let totalBlocks = 0
  function visitBlock(block: unknown, depth: number): string | null {
    if (typeof block !== 'object' || block === null) {
      return 'ブロックが正しくありません'
    }
    if (seen.has(block)) return null
    seen.add(block)
    totalBlocks++
    if (totalBlocks > 2000) return 'ブロック数が多すぎます'
    if (depth > 100) return 'ブロックの入れ子が深すぎます'
    const record = block as Record<string, unknown>
    if (typeof record.type !== 'string') return 'ブロックのタイプが正しくありません'
    if (knownBlockTypes && !knownBlockTypes.has(record.type)) {
      return '未対応のブロックが含まれています: ' + record.type
    }
    const inputs = record.inputs as Record<string, unknown> | undefined
    if (inputs) {
      for (const key of Object.keys(inputs)) {
        const inputValue = inputs[key]
        if (inputValue && typeof inputValue === 'object') {
          if ('block' in inputValue && inputValue.block) {
            const result = visitBlock(inputValue.block, depth + 1)
            if (result) return result
          }
          if ('shadow' in inputValue && inputValue.shadow) {
            const result = visitBlock(inputValue.shadow, depth + 1)
            if (result) return result
          }
        }
      }
    }
    if (record.next && typeof record.next === 'object') {
      const nextBlock = (record.next as Record<string, unknown>).block
      if (nextBlock) {
        const result = visitBlock(nextBlock, depth + 1)
        if (result) return result
      }
    }
    return null
  }
  for (const block of blocks) {
    const result = visitBlock(block, 0)
    if (result) return { ok: false, reason: result }
  }
  if (totalBlocks > 2000) return { ok: false, reason: 'ブロック数が多すぎます' }
  return { ok: true, project }
}
