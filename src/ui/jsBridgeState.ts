import type { SourceMode } from '../types'

export interface JsBridgeSnapshot {
  readonly sourceMode: SourceMode
  /** 最新のブロック生成コード */
  readonly generatedCode: string
  /** 独立して保持される JS 下書き。未作成または破棄後は null */
  readonly jsDraft: string | null
  /** 実行・書き出しに使われる現在有効なコード */
  readonly activeCode: string
  /** jsDraft が存在し、generatedCode と差分があるか */
  readonly hasDraftDiff: boolean
  /** ブロックを閲覧専用にすべきか（sourceMode === 'js'） */
  readonly blocksReadOnly: boolean
  /** 選択ブロックのコード行ハイライトを有効にすべきか（sourceMode === 'blocks'） */
  readonly highlightEnabled: boolean
}

export type ReturnToBlocksDecision = 'keepDraft' | 'discardDraft'

export interface JsBridgeController {
  getSnapshot(): JsBridgeSnapshot
  /** ブロック再生成時に呼ぶ。jsDraft は上書きせず保持する。 */
  setGeneratedCode(code: string): JsBridgeSnapshot
  /**
   * JS 編集モードへ移行する。
   * - jsDraft が null なら generatedCode を複製して開始する。
   * - jsDraft が既存の場合、useExistingDraft === false なら generatedCode で上書き再生成、true（既定）なら既存下書きを再開する。
   */
  enterJsMode(useExistingDraft?: boolean): JsBridgeSnapshot
  /** JS 編集モード中にテキストエリアが編集されたときに呼ぶ。 */
  updateJsDraft(code: string): JsBridgeSnapshot
  /** 現在のブロック生成コードで JS 下書きを明示的に上書きリセットする。 */
  resetDraftFromBlocks(): JsBridgeSnapshot
  /** ブロックモードへ戻るとき確認ダイアログが必要か（sourceMode === 'js' かつ hasDraftDiff === true）。 */
  needsReturnConfirmation(): boolean
  /** ブロックモードへ戻る。'keepDraft' なら jsDraft を保持、'discardDraft' なら jsDraft を null にする。 */
  returnToBlocks(decision?: ReturnToBlocksDecision): JsBridgeSnapshot
}

export function createJsBridgeState(initialGeneratedCode?: string): JsBridgeController {
  let sourceMode: SourceMode = 'blocks'
  let generatedCode = initialGeneratedCode ?? ''
  let jsDraft: string | null = null

  function snapshot(): JsBridgeSnapshot {
    const hasDraftDiff = jsDraft !== null && jsDraft !== generatedCode
    return {
      sourceMode,
      generatedCode,
      jsDraft,
      activeCode: sourceMode === 'js' ? (jsDraft ?? generatedCode) : generatedCode,
      hasDraftDiff,
      blocksReadOnly: sourceMode === 'js',
      highlightEnabled: sourceMode === 'blocks',
    }
  }

  return {
    getSnapshot() {
      return snapshot()
    },
    setGeneratedCode(code: string) {
      generatedCode = code
      return snapshot()
    },
    enterJsMode(useExistingDraft = true) {
      if (jsDraft === null || useExistingDraft === false) {
        jsDraft = generatedCode
      }
      sourceMode = 'js'
      return snapshot()
    },
    updateJsDraft(code: string) {
      jsDraft = code
      sourceMode = 'js'
      return snapshot()
    },
    resetDraftFromBlocks() {
      jsDraft = generatedCode
      return snapshot()
    },
    needsReturnConfirmation() {
      return sourceMode === 'js' && jsDraft !== null && jsDraft !== generatedCode
    },
    returnToBlocks(decision: ReturnToBlocksDecision = 'keepDraft') {
      if (decision === 'discardDraft') {
        jsDraft = null
      }
      sourceMode = 'blocks'
      return snapshot()
    },
  }
}
