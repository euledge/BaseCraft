import * as Blockly from 'blockly'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createBlocklyWorkspace, buildToolbox, getStarterWorkspaceState, registerBaseCraftBlocks } from '../blocks'
import { generateProgram } from './index'
import type { GeneratedProgram } from '../types'

let workspace: Blockly.Workspace
beforeEach(() => {
  registerBaseCraftBlocks('easy')
  workspace = new Blockly.Workspace()
  Blockly.serialization.workspaces.load(getStarterWorkspaceState(), workspace)
})
afterEach(() => workspace.dispose())

function fragment({ code, spans }: GeneratedProgram, block: Blockly.Block) {
  const span = spans.find(s => s.blockId === block.id)!
  const rows = code.split('\n').slice(span.startLine - 1, span.endLine)
  rows[rows.length - 1] = rows[rows.length - 1].slice(0, span.endCol - 1)
  return rows.join('\n').slice(span.startCol - 1)
}
const find = (type: string) => workspace.getBlocksByType(type, false)[0]

it('generates the starter and maps commands and functions exactly', () => {
  const p = generateProgram(workspace, 'easy')
  expect(p.spans).toHaveLength(6)
  expect(fragment(p, find('bc_event_setup'))).toBe([
    'function setup() {', '  createCanvas(400, 400);', '  background("#dff6ff");',
    '  BaseCraft.sprites.create("player", { kind: "preset", presetId: "cat" }, 200, 200, 64);', '}',
  ].join('\n'))
  expect(fragment(p, find('bc_event_draw'))).toMatch(/^function draw\(\) \{[\s\S]*  BaseCraft.sprites.drawAll\(\);\n}$/)
  expect(fragment(p, find('bc_draw_text'))).toBe('fill("#24365e");\n  textSize(24);\n  text("こんにちは！BaseCraft", 70, 90);')
  for (const block of workspace.getAllBlocks(false)) {
    expect(p.explanations[block.id].tryHint).toBeTruthy()
    if (block.type === 'bc_draw_background') expect(fragment(p, block)).toBe('background("#dff6ff");')
  }
})

it('maps repeat counts and nested moves and skips disconnected blocks', () => {
  const loop = workspace.newBlock('controls_repeat_ext')
  const number = workspace.newBlock('math_number')
  number.setFieldValue(12, 'NUM')
  loop.getInput('TIMES')!.connection!.connect(number.outputConnection!)
  find('bc_draw_text').nextConnection!.connect(loop.previousConnection!)
  const move = workspace.newBlock('bc_sprite_move')
  loop.getInput('DO')!.connection!.connect(move.previousConnection!)
  workspace.newBlock('bc_sprite_move')
  const p = generateProgram(workspace, 'easy')
  expect(fragment(p, number)).toBe('12')
  expect(fragment(p, move)).toBe('BaseCraft.sprites.move("player", 2, 0);')
  expect(fragment(p, loop)).toBe('for (let i = 0; i < 12; i++) {\n    BaseCraft.sprites.move("player", 2, 0);\n  }')
  expect(p.code.match(/sprites.move/g)).toHaveLength(1)
})

it('preserves IDs and quoted fields across mode changes', () => {
  const value = 'ねこ"\\⭐'
  find('bc_draw_text').setFieldValue(value, 'TEXT')
  const state = Blockly.serialization.workspaces.save(workspace)
  expect(buildToolbox('easy')).not.toEqual(buildToolbox('stepUp'))
  for (const mode of ['stepUp', 'easy'] as const) {
    registerBaseCraftBlocks(mode)
    Blockly.serialization.workspaces.load(state, workspace)
    expect(Blockly.serialization.workspaces.save(workspace)).toEqual(state)
    const p = generateProgram(workspace, mode)
    const setup = find('bc_event_setup')
    const label = mode === 'easy' ? 'はじめに 1かい' : '最初に1回'
    expect(setup.toString()).toContain(label)
    expect(p.explanations[setup.id].title).toBe(label)
    expect(p.code).toContain(JSON.stringify(value))
    expect((find('bc_sprite_create').getField('PRESET') as Blockly.FieldDropdown).getOptions(false)).toHaveLength(10)
  }
})

it('changes the injected workspace mode without losing the project', () => {
  const container = document.body.appendChild(document.createElement('div'))
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: () => ({ width: 40 }),
  } as unknown as CanvasRenderingContext2D)
  const controller = createBlocklyWorkspace(container)
  try {
    controller.load(getStarterWorkspaceState())
    const saved = controller.save()
    controller.setMode('stepUp')
    expect(controller.save()).toEqual(saved)
    expect(controller.generate().code).toContain('// 毎フレーム')
    controller.setMode('easy')
    expect(controller.save()).toEqual(saved)
    expect(controller.generate().code).toContain('// ずっと')
  } finally {
    controller.dispose()
    canvas.mockRestore()
    container.remove()
  }
})
