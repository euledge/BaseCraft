import { describe, expect, it } from 'vitest'
import { createJsBridgeState } from './jsBridgeState'

describe('createJsBridgeState', () => {
  it('初期状態は blocks モードで下書きなし', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    const s = ctrl.getSnapshot()
    expect(s.sourceMode).toBe('blocks')
    expect(s.generatedCode).toBe('const a = 1;')
    expect(s.jsDraft).toBeNull()
    expect(s.activeCode).toBe('const a = 1;')
    expect(s.hasDraftDiff).toBe(false)
    expect(s.blocksReadOnly).toBe(false)
    expect(s.highlightEnabled).toBe(true)
  })

  it('enterJsMode() 初回は generatedCode を複製し JS モードになる', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    const s = ctrl.enterJsMode()
    expect(s.sourceMode).toBe('js')
    expect(s.jsDraft).toBe('const a = 1;')
    expect(s.activeCode).toBe('const a = 1;')
    expect(s.blocksReadOnly).toBe(true)
    expect(s.highlightEnabled).toBe(false)
    expect(s.hasDraftDiff).toBe(false)
  })

  it('updateJsDraft() で activeCode が下書きになり差分ありになる', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    ctrl.enterJsMode()
    const s = ctrl.updateJsDraft('const a = 2;')
    expect(s.activeCode).toBe('const a = 2;')
    expect(s.hasDraftDiff).toBe(true)
    expect(ctrl.needsReturnConfirmation()).toBe(true)
  })

  it('returnToBlocks(keepDraft) 後も setGeneratedCode() で下書きが消えない', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    ctrl.enterJsMode()
    ctrl.updateJsDraft('const a = 2;')
    const s = ctrl.returnToBlocks('keepDraft')
    expect(s.sourceMode).toBe('blocks')
    expect(s.jsDraft).toBe('const a = 2;')
    const s2 = ctrl.setGeneratedCode('const a = 1; // regenerated')
    expect(s2.jsDraft).toBe('const a = 2;')
    expect(s2.generatedCode).toBe('const a = 1; // regenerated')
  })

  it('enterJsMode(true) で既存下書きを再開し、false/resetDraftFromBlocks で再生成する', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    ctrl.enterJsMode()
    ctrl.updateJsDraft('const a = 2;')
    ctrl.returnToBlocks('keepDraft')
    ctrl.setGeneratedCode('const a = 9;')

    const resumed = ctrl.enterJsMode(true)
    expect(resumed.jsDraft).toBe('const a = 2;')
    expect(resumed.sourceMode).toBe('js')

    ctrl.returnToBlocks('keepDraft')
    const regenerated = ctrl.enterJsMode(false)
    expect(regenerated.jsDraft).toBe('const a = 9;')

    ctrl.returnToBlocks('keepDraft')
    ctrl.enterJsMode()
    ctrl.updateJsDraft('const a = 100;')
    ctrl.returnToBlocks('keepDraft')
    const reset = ctrl.resetDraftFromBlocks()
    expect(reset.jsDraft).toBe('const a = 9;')
  })

  it('returnToBlocks(discardDraft) で下書きが null になる', () => {
    const ctrl = createJsBridgeState('const a = 1;')
    ctrl.enterJsMode()
    ctrl.updateJsDraft('const a = 2;')
    const s = ctrl.returnToBlocks('discardDraft')
    expect(s.jsDraft).toBeNull()
    expect(s.sourceMode).toBe('blocks')
    expect(ctrl.needsReturnConfirmation()).toBe(false)
  })
})
