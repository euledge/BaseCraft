import { defaults, outputs } from '../blocks/catalog'
import { parse } from 'acorn'
import { countStepUpBlocksInState, getKnownBlockTypes, STEP_UP_ONLY_BLOCK_TYPES } from '../blocks'
import * as Blockly from 'blockly'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  createBlocklyWorkspace,
  buildToolbox,
  getStarterWorkspaceState,
  registerBaseCraftBlocks,
} from '../blocks'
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
  const span = spans.find((s) => s.blockId === block.id)!
  const rows = code.split('\n').slice(span.startLine - 1, span.endLine)
  rows[rows.length - 1] = rows[rows.length - 1].slice(0, span.endCol - 1)
  return rows.join('\n').slice(span.startCol - 1)
}
const find = (type: string) => workspace.getBlocksByType(type, false)[0]

it('generates the starter and maps commands and functions exactly', () => {
  const p = generateProgram(workspace, 'easy')
  expect(p.spans).toHaveLength(12)
  expect(fragment(p, find('bc_event_setup'))).toBe(
    [
      'function setup() {',
      '  createCanvas(400, 400);',
      '  background("#dff6ff");',
      '  BaseCraft.sprites.create("player", { kind: "preset", presetId: "cat" }, 200, 200, 64);',
      '}',
    ].join('\n'),
  )
  expect(fragment(p, find('bc_event_draw'))).toMatch(
    /^function draw\(\) \{[\s\S]*  BaseCraft.sprites.drawAll\(\);\n  BaseCraft.input.endFrame\(\);\n}$/,
  )
  expect(fragment(p, find('bc_draw_text'))).toBe(
    'fill("#24365e");\n  textSize(24);\n  text("こんにちは！BaseCraft", 70, 90);',
  )
  for (const block of workspace.getAllBlocks(false)) {
    expect(p.explanations[block.id].tryHint).toBeTruthy()
    if (block.type === 'bc_draw_background')
      expect(fragment(p, block)).toBe('background("#dff6ff");')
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
  expect(fragment(p, loop)).toBe(
    'for (let i = 0; i < 12; i++) {\n    BaseCraft.sprites.move("player", 2, 0);\n  }',
  )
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
    expect(
      (find('bc_sprite_create').getField('PRESET') as Blockly.FieldDropdown).getOptions(false),
    ).toHaveLength(10)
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

type State = Blockly.serialization.blocks.State
const input = (block: State) => ({ block })
const num = (NUM: number) => input({ type: 'math_number', fields: { NUM } })
const variableState = { id: 'id', name: 'class !' }
const fields = { VAR: { id: variableState.id } }
function project(...blocks: State[]) {
  return { variables: [variableState], blocks: { languageVersion: 0, blocks } }
}

it('generates a game with callbacks, variables and exact nested spans', () => {
  const move = {
    type: 'bc_sprite_move',
    inputs: {
      DX: input({ type: 'bc_math_random', inputs: { MIN: num(1), MAX: num(5) } }),
      DY: num(0),
    },
  }
  const branch = {
    type: 'controls_if',
    extraState: { hasElse: true },
    inputs: {
      IF0: input({ type: 'bc_collision_hit' }),
      DO0: input({
        type: 'bc_score_add',
        inputs: { DELTA: input({ type: 'variables_get', fields }) },
      }),
      ELSE: input({ type: 'bc_timer_draw' }),
    },
  }
  const state = project(
    {
      type: 'bc_event_setup',
      inputs: {
        DO: input({
          type: 'variables_set',
          fields,
          inputs: { VALUE: num(10) },
          next: input({ type: 'bc_timer_start' }),
        }),
      },
    },
    { type: 'bc_event_key_pressed', fields: { KEY: 'Space' }, inputs: { DO: input(move) } },
    {
      type: 'bc_event_pointer_pressed',
      inputs: { DO: input({ type: 'math_change', fields, inputs: { DELTA: num(1) } }) },
    },
    { type: 'bc_event_draw', inputs: { DO: input(branch) } },
  )
  Blockly.serialization.workspaces.load(state, workspace)
  const p = generateProgram(workspace, 'easy')
  parse(p.code, { ecmaVersion: 'latest' })
  expect(p.diagnostics).toEqual([])
  expect(p.code).toContain('let v0_class__ = 0;')
  expect(p.code).toContain('v0_class__ = 10;\n  BaseCraft.timer.start(30);')
  expect(p.code).toContain('BaseCraft.input.onKeyPressed("Space", () => {')
  expect(p.code).toContain('BaseCraft.input.onPointerPressed(() => {\n    v0_class__ += 1;')
  const hit = 'BaseCraft.collision.hit("player", "enemy")'
  const random = 'BaseCraft.math.randomInt(1, 5)'
  expect(fragment(p, find('bc_collision_hit'))).toBe(hit)
  expect(fragment(p, find('bc_math_random'))).toBe(random)
  expect(fragment(p, find('bc_sprite_move'))).toBe(
    `BaseCraft.sprites.move("player", ${random}, 0);`,
  )
  expect(fragment(p, find('controls_if'))).toBe(
    `if (${hit}) {\n    BaseCraft.score.add(v0_class__);\n  } else {\n    BaseCraft.timer.draw(280, 30);\n  }`,
  )
  for (const block of workspace.getAllBlocks(false)) {
    expect(p.explanations[block.id].summary).toBeTruthy()
    expect(fragment(p, block)).toBeTruthy()
  }
})

it('retains advanced controls and sprites including nested inputs and migrates legacy fields', () => {
  const container = document.body.appendChild(document.createElement('div'))
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: () => ({ width: 40 }),
  } as unknown as CanvasRenderingContext2D)
  const controller = createBlocklyWorkspace(container, 'stepUp')
  try {
    for (const type of STEP_UP_ONLY_BLOCK_TYPES) {
      expect(JSON.stringify(buildToolbox('easy'))).not.toContain(type)
      expect(JSON.stringify(buildToolbox('stepUp'))).toContain(type)
    }
    const velocity = {
      type: 'bc_sprite_set_velocity',
      inputs: { VX: input({ type: 'bc_collision_distance' }) },
      next: input({ type: 'bc_sprite_bounce_edge' }),
    }
    const loop = {
      type: 'controls_for',
      fields,
      inputs: { FROM: num(1), TO: num(3), BY: num(0), DO: input(velocity) },
    }
    const condition = {
      type: 'controls_whileUntil',
      inputs: { BOOL: input({ type: 'bc_collision_near' }), DO: input(loop) },
    }
    controller.load(
      project({
        type: 'bc_event_draw',
        inputs: {
          DO: input({
            type: 'bc_sprite_move',
            fields: { DX: -7, DY: 9 },
            next: input(condition),
          }),
        },
      }),
    )
    const saved = controller.save()
    expect(countStepUpBlocksInState(saved)).toBe(6)
    const code = controller.generate().code
    expect(code).toContain('BaseCraft.sprites.move("player", -7, 9);')
    expect(code).toContain('__bcStep = Number(0) || 1')
    parse(code, { ecmaVersion: 'latest' })
    controller.setMode('easy')
    expect(controller.save()).toEqual(saved)
    expect(controller.generate().code.replace(/^\/\/.*$/gm, '')).toBe(
      code.replace(/^\/\/.*$/gm, ''),
    )
    expect(container.textContent).toContain('[★]')
  } finally {
    controller.dispose()
    canvas.mockRestore()
    container.remove()
  }
})

it('generates every custom block with a mapped fragment and a Japanese explanation', () => {
  const events = Object.keys(defaults).map((type) => {
    if (type.startsWith('bc_event_')) return { type }
    const command: State =
      outputs[type] === 'Boolean'
        ? { type: 'controls_if', inputs: { IF0: input({ type }) } }
        : outputs[type] === 'Number'
          ? { type: 'bc_score_set', inputs: { VALUE: input({ type }) } }
          : { type }
    return { type: 'bc_event_draw', inputs: { DO: input(command) } }
  })
  expect(events).toHaveLength(38)
  Blockly.serialization.workspaces.load(project(...events), workspace)
  const p = generateProgram(workspace, 'stepUp')
  expect(p.diagnostics).toEqual([])
  parse(p.code, { ecmaVersion: 'latest' })
  for (const b of workspace.getAllBlocks(false)) {
    expect(fragment(p, b)).toBeTruthy()
    expect(p.explanations[b.id].summary).toMatch(/[ぁ-ん]/)
  }
})

it('uses a reassigned loop variable safely when FROM references it', () => {
  const state = project({
    type: 'bc_event_setup',
    inputs: {
      DO: input({
        type: 'controls_for',
        fields,
        inputs: {
          FROM: input({ type: 'variables_get', fields }),
          TO: num(3),
          BY: num(1),
          DO: input({
            type: 'bc_sprite_move',
            fields: { DX: 1, DY: 0 },
          }),
        },
      }),
    },
  })
  Blockly.serialization.workspaces.load(state, workspace)
  const code = generateProgram(workspace, 'stepUp').code
  expect(code).not.toContain('for (let v0_class__')
  expect(code).toContain('v0_class__ = v0_class__;')
  expect(() => parse(code, { ecmaVersion: 'latest' })).not.toThrow()
  expect(() => new Function(code)).not.toThrow()
})

it('counts step-up blocks in input and next block and shadow variants', () => {
  const state = {
    blocks: {
      blocks: [
        {
          type: 'bc_sprite_move',
          inputs: {
            DX: { block: { type: 'bc_collision_near' }, shadow: { type: 'controls_for' } },
          },
          next: {
            block: { type: 'controls_for' },
            shadow: { type: 'bc_speech_say' },
          },
        },
      ],
    },
  }
  expect(countStepUpBlocksInState(state)).toBe(4)
})

it('offers Web API templates only in stepUp and recognizes saved block types', () => {
  const name = '音・Web API'
  expect(JSON.stringify(buildToolbox('easy'))).not.toContain(name)
  const template = (type: string, key: string, NUM: number) => ({
    type,
    inputs: { [key]: { shadow: { type: 'math_number', fields: { NUM } } } },
  })
  const contents = [
    template('bc_sound_play', 'VOLUME', 60),
    template('bc_sound_melody', 'VOLUME', 60),
    template('bc_highscore_save', 'VALUE', 0),
    template('bc_highscore_get', 'DEFAULT', 0),
    template('bc_speech_say', 'RATE', 1),
  ]
  expect(buildToolbox('stepUp')).toMatchObject({
    contents: expect.arrayContaining([
      expect.objectContaining({
        name,
        colour: '310',
        contents: contents.map((t) => ({ ...t, kind: 'block' })),
      }),
    ]),
  })
  const known = getKnownBlockTypes()
  for (const type of [...contents.map((t) => t.type), 'text', 'variables_set', 'math_change']) {
    expect(known.has(type)).toBe(true)
  }
  expect(known.has('bc_unknown')).toBe(false)
})

it('preserves Web API fields, nested expressions and exact spans when returning to easy', () => {
  registerBaseCraftBlocks('stepUp')
  const read = { type: 'bc_highscore_get', inputs: { DEFAULT: num(0) } }
  const commands: State[] = [
    { type: 'bc_sound_play' },
    { type: 'bc_sound_melody' },
    { type: 'bc_highscore_save', inputs: { VALUE: input({ type: 'bc_score_get' }) } },
    { type: 'bc_score_set', inputs: { VALUE: input(read) } },
    { type: 'bc_speech_say' },
  ]
  commands.slice(1).forEach((command, i) => {
    commands[i].next = input(command)
  })
  Blockly.serialization.workspaces.load(
    project({
      type: 'bc_event_setup',
      inputs: { DO: input(commands[0]) },
    }),
    workspace,
  )
  for (const [type, field] of [
    ['bc_sound_melody', 'NOTES'],
    ['bc_speech_say', 'TEXT'],
    ['bc_highscore_save', 'KEY'],
    ['bc_highscore_get', 'KEY'],
  ]) {
    expect(find(type).getField(field)).toBeInstanceOf(Blockly.FieldTextInput)
  }
  const saved = Blockly.serialization.workspaces.save(workspace)
  expect(countStepUpBlocksInState(saved)).toBe(5)
  for (const mode of ['stepUp', 'easy'] as const) {
    registerBaseCraftBlocks(mode)
    Blockly.serialization.workspaces.load(saved, workspace)
    expect(Blockly.serialization.workspaces.save(workspace)).toEqual(saved)
    const p = generateProgram(workspace, mode)
    parse(p.code, { ecmaVersion: 'latest' })
    expect(p.diagnostics).toEqual([])
    for (const [type, code] of Object.entries({
      bc_sound_play: 'BaseCraft.sound.play("coin", 60);',
      bc_sound_melody: 'BaseCraft.sound.melody("C4:0.2 E4:0.2 G4:0.3", 60);',
      bc_highscore_save: 'BaseCraft.highScore.save("best", BaseCraft.score.get());',
      bc_score_get: 'BaseCraft.score.get()',
      bc_highscore_get: 'BaseCraft.highScore.get("best", 0)',
      math_number: '0',
      bc_speech_say: 'BaseCraft.speech.say("やったね！", 1);',
    })) {
      const block = find(type)
      expect(fragment(p, block)).toBe(code)
      const { title, summary, tryHint } = p.explanations[block.id]
      for (const text of [title, summary, tryHint]) expect(text).toBeTruthy()
      expect(summary).not.toMatch(/\{\w+\}/)
      if (STEP_UP_ONLY_BLOCK_TYPES.has(type)) {
        expect(block.toString().startsWith('[★]')).toBe(mode === 'easy')
      }
    }
  }
})
