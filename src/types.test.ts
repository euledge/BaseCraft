import * as Blockly from 'blockly/core'
import { expect, expectTypeOf, test } from 'vitest'
import type { PreviewController, ProjectData, SpriteAppearance } from './types'

test('Blockly の保存データと独立した JS 下書きを JSON で復元できる', () => {
  const workspace = new Blockly.Workspace()
  try {
    workspace.getVariableMap().createVariable('score')
    const project: ProjectData = {
      schemaVersion: 1,
      meta: {
        id: 'game-001',
        title: 'りんごキャッチ',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      mode: 'easy',
      sourceMode: 'blocks',
      workspace: Blockly.serialization.workspaces.save(workspace),
      jsSource: 'let score = 1',
      exportOptions: { variant: 'offline', touchPad: true },
    }
    const restored: ProjectData = JSON.parse(JSON.stringify(project))
    workspace.clear()
    Blockly.serialization.workspaces.load(restored.workspace, workspace)
    expect(workspace.getVariableMap().getVariable('score')).toBeTruthy()
    expect(restored.jsSource).toBe(project.jsSource)
  } finally {
    workspace.dispose()
  }
})

test('プリセットと絵文字を使用でき、下書きはコード単体で実行できる', () => {
  expectTypeOf({ kind: 'preset', presetId: 'cat' } as const).toMatchTypeOf<SpriteAppearance>()
  expectTypeOf({ kind: 'emoji', text: '🍎' } as const).toMatchTypeOf<SpriteAppearance>()
  expectTypeOf<PreviewController['run']>().toBeCallableWith('let score = 1')
})
