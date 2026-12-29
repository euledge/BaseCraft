export type DifficultyMode = 'easy' | 'stepUp'
export type SourceMode = 'blocks' | 'js'

/** 行・列ともに1始まり。終了位置は範囲に含めない。 */
export interface CodeSpan {
  blockId: string
  startLine: number
  startCol: number
  endLine: number
  endCol: number
}

export interface BlockExplanation {
  blockId: string
  title: string
  summary: string
  tryHint?: string
}

export interface GeneratedProgram {
  code: string
  spans: CodeSpan[]
  /** ブロックIDをキーにする。 */
  explanations: Record<string, BlockExplanation>
  diagnostics: string[]
}

export type RuntimePhase = 'idle' | 'loading' | 'running' | 'stopped' | 'error'

export interface RuntimeError {
  phase: 'syntax' | 'runtime' | 'timeout' | 'bootstrap'
  name: string
  rawMessage: string
  friendlyTitle: string
  friendlyMessage: string
  hint?: string
  /** 実行前のソース上の位置（1始まり）。 */
  line?: number
  column?: number
  blockId?: string
}

export type SpriteAppearance =
  | { kind: 'preset'; presetId: string }
  | { kind: 'emoji'; text: string }

export interface ProjectExportOptions {
  variant: 'cdn' | 'offline'
  touchPad: boolean
}

export interface ProjectData {
  schemaVersion: 1
  meta: {
    id: string
    title: string
    createdAt: string
    updatedAt: string
  }
  mode: DifficultyMode
  sourceMode: SourceMode
  workspace: Record<string, unknown>
  /** 未作成なら null。ブロックの再生成時にも下書きを保持する。 */
  jsSource: string | null
  exportOptions: ProjectExportOptions
}

export interface RuntimeHostCallbacks {
  onPhaseChange(phase: RuntimePhase): void
  onError(error: RuntimeError): void
}

export interface PreviewController {
  /** 明示操作でのみ実行する。手編集したJSには spans を渡さない。 */
  run(code: string, spans?: readonly CodeSpan[]): void
  stop(): void
  /** 最後に実行したコードを先頭から再実行する。 */
  restart(): void
  dispose(): void
}

export interface BlocklyWorkspaceController {
  generate(): GeneratedProgram
  save(): ProjectData['workspace']
  load(state: ProjectData['workspace']): void
  setMode(mode: DifficultyMode): void
  setReadOnly(readOnly: boolean): void
  highlightBlock(blockId: string | null): void
  /** 購読解除関数を返す。 */
  onChange(listener: () => void): () => void
  onSelectionChange(listener: (blockId: string | null) => void): () => void
  resize(): void
  dispose(): void
}
