import * as Blockly from 'blockly'
import * as ja from 'blockly/msg/ja'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import { getMessages } from '../i18n/messages'
import { generateProgram } from '../generators'
import type { BlocklyWorkspaceController, DifficultyMode } from '../types'

import { defaults, outputs, STEP_UP_ONLY_BLOCK_TYPES } from './catalog'
export { STEP_UP_ONLY_BLOCK_TYPES }

const groups = {
  event: 35,
  sprite: 270,
  collision: 310,
  input: 195,
  draw: 170,
  score: 120,
  timer: 60,
  webapi: 310,
  sensor: 20,
  basic: 220,
}
const basic = [
  'controls_if',
  'controls_repeat_ext',
  'controls_whileUntil',
  'controls_for',
  'math_number',
  'text',
  'logic_boolean',
  'math_arithmetic',
  'logic_compare',
  'logic_operation',
  'logic_negate',
]

export function getKnownBlockTypes(): ReadonlySet<string> {
  return new Set([
    ...Object.keys(defaults),
    ...basic,
    'variables_get',
    'variables_set',
    'math_change',
  ])
}

let defaultMode: DifficultyMode = 'easy'
const modes = new WeakMap<Blockly.Workspace, DifficultyMode>()

function groupFor(type: string) {
  const group = type.split('_')[1]
  if (['sound', 'highscore', 'speech'].includes(group)) return 'webapi'
  if (['mic', 'sensor', 'camera'].includes(group)) return 'sensor'
  return (group === 'math' ? 'basic' : group) as keyof typeof groups
}

function fieldFor(type: string, name: string, value: string, mode: DifficultyMode) {
  const easy = mode === 'easy'
  switch (name) {
    case 'PRESET':
      return new Blockly.FieldDropdown(
        DEFAULT_SPRITE_PRESETS.map(
          (p) => [easy ? p.labelEasy : p.labelStepUp, p.id] as [string, string],
        ),
      )
    case 'EFFECT':
      return new Blockly.FieldDropdown([
        ['コイン', 'coin'],
        ['ジャンプ', 'jump'],
        ['ヒット', 'hit'],
        ['クリア', 'clear'],
        ['ゲームオーバー', 'gameover'],
        ['クリック', 'click'],
      ])
    case 'KEY':
      if (type.startsWith('bc_highscore_')) return new Blockly.FieldTextInput(value)
      return new Blockly.FieldDropdown([
        ['←', 'ArrowLeft'],
        ['→', 'ArrowRight'],
        ['↑', 'ArrowUp'],
        ['↓', 'ArrowDown'],
        ['スペース', 'Space'],
        ['A', 'a'],
        ['W', 'w'],
        ['S', 's'],
        ['D', 'd'],
      ])
    case 'AXIS':
      return new Blockly.FieldDropdown([
        [easy ? 'よこ' : 'X', 'x'],
        [easy ? 'たて' : 'Y', 'y'],
      ])
    case 'TILT_AXIS':
      return new Blockly.FieldDropdown([
        [easy ? 'ひだり・みぎ' : '左右', 'lr'],
        [easy ? 'まえ・うしろ' : '前後', 'fb'],
      ])
    case 'ACCEL_AXIS':
      return new Blockly.FieldDropdown([
        [easy ? 'つよさ' : '強さ', 'strength'],
        ['X', 'x'],
        ['Y', 'y'],
        ['Z', 'z'],
      ])
    case 'EDGE':
      return new Blockly.FieldDropdown([
        ['どこか', 'any'],
        ['ひだり', 'left'],
        ['みぎ', 'right'],
        ['うえ', 'top'],
        ['した', 'bottom'],
      ])
    default:
      return new Blockly.FieldTextInput(value)
  }
}

export function registerBaseCraftBlocks(mode: DifficultyMode) {
  defaultMode = mode
  const { default: _default, ...locale } = ja
  Blockly.setLocale(locale)
  for (const [type, params] of Object.entries(defaults)) {
    const group = groupFor(type)
    Blockly.Blocks[type] = {
      init(this: Blockly.Block) {
        const current =
          modes.get(this.workspace.getRootWorkspace() ?? this.workspace) ?? defaultMode
        const labels = getMessages(current)
        const star = current === 'easy' && STEP_UP_ONLY_BLOCK_TYPES.has(type) ? '[★] ' : ''
        this.setColour(groups[group])
        this.setInputsInline(true)
        let row = this.appendDummyInput().appendField(
          star + labels.blocks[type as keyof typeof labels.blocks][0],
        )
        for (const [name, value] of Object.entries(params)) {
          const title = labels.fields[name as keyof typeof labels.fields]
          if (typeof value === 'number') {
            this.appendValueInput(name).setCheck('Number').appendField(title)
          } else if (type === 'bc_draw_text' && name === 'TEXT') {
            row.appendField(title).appendField(fieldFor(type, name, value, current), name)
            this.appendValueInput('TEXT_BLOCK')
          } else {
            if (row !== this.inputList.at(-1)) row = this.appendDummyInput()
            row.appendField(title).appendField(fieldFor(type, name, value, current), name)
          }
        }
        if (group === 'event') this.appendStatementInput('DO')
        else if (outputs[type]) this.setOutput(true, outputs[type])
        else {
          this.setPreviousStatement(true)
          this.setNextStatement(true)
        }
      },
    }
  }
}

const shadow = (NUM: number) => ({ shadow: { type: 'math_number', fields: { NUM } } })
function template(type: string) {
  const inputs: Record<string, ReturnType<typeof shadow>> = {}
  for (const [key, value] of Object.entries(defaults[type] ?? {})) {
    if (typeof value === 'number') inputs[key] = shadow(value)
  }
  if (type === 'controls_repeat_ext') inputs.TIMES = shadow(5)
  if (type === 'controls_for')
    Object.assign(inputs, { FROM: shadow(1), TO: shadow(10), BY: shadow(1) })
  return { kind: 'block', type, inputs }
}

export function buildToolbox(mode: DifficultyMode): Blockly.utils.toolbox.ToolboxDefinition {
  const names = getMessages(mode).categories
  return {
    kind: 'categoryToolbox',
    contents: [
      ...Object.entries(groups)
        .map(([group, colour]) => ({
          kind: 'category',
          name: names[group as keyof typeof groups],
          colour: String(colour),
          contents: [
            ...Object.keys(defaults).filter((type) => groupFor(type) === group),
            ...(group === 'basic' ? basic : []),
          ]
            .filter((type) => mode === 'stepUp' || !STEP_UP_ONLY_BLOCK_TYPES.has(type))
            .map(template),
        }))
        .filter((category) => category.contents.length > 0),
      { kind: 'category', name: names.variable, colour: '330', custom: 'VARIABLE' },
    ],
  }
}

type StateBlock = Blockly.serialization.blocks.State
function visit(state: Record<string, unknown>, fn: (block: StateBlock) => void) {
  function walk(block?: StateBlock) {
    if (!block) return
    fn(block)
    for (const input of Object.values(block.inputs ?? {})) {
      walk(input.block)
      walk(input.shadow)
    }
    walk(block.next?.block)
    walk(block.next?.shadow)
  }
  const roots = (state.blocks as { blocks?: StateBlock[] })?.blocks
  roots?.forEach(walk)
}

export function countStepUpBlocksInState(state: Record<string, unknown>) {
  let count = 0
  visit(state, (block) => {
    if (STEP_UP_ONLY_BLOCK_TYPES.has(block.type)) count++
  })
  return count
}

export function getStarterWorkspaceState(): Record<string, unknown> {
  function event(type: string, y: number, command: string) {
    const { inputs } = template(command)
    return {
      type,
      x: 24,
      y,
      inputs: {
        DO: {
          block: {
            type: 'bc_draw_background',
            next: { block: { type: command, inputs } },
          },
        },
      },
    }
  }
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        event('bc_event_setup', 24, 'bc_sprite_create'),
        event('bc_event_draw', 260, 'bc_draw_text'),
      ],
    },
  }
}

export function createBlocklyWorkspace(
  container: HTMLElement,
  initialMode: DifficultyMode = 'easy',
): BlocklyWorkspaceController {
  let mode = initialMode
  registerBaseCraftBlocks(mode)
  const workspace = Blockly.inject(container, { toolbox: buildToolbox(mode), scrollbars: true })
  modes.set(workspace, mode)
  workspace.addChangeListener(Blockly.Events.disableOrphans)
  const save = () => Blockly.serialization.workspaces.save(workspace)
  function load(state: Record<string, unknown>) {
    const copy = structuredClone(state)
    visit(copy, (block) => {
      if (!Object.hasOwn(defaults, block.type)) return
      if (block.type === 'bc_mic_loud') {
        if (block.fields?.THRESHOLD !== undefined) {
          block.fields.LEVEL = block.fields.THRESHOLD
          delete block.fields.THRESHOLD
        }
        if (block.inputs?.THRESHOLD !== undefined) {
          block.inputs.LEVEL = block.inputs.THRESHOLD
          delete block.inputs.THRESHOLD
        }
      }
      for (const [key, value] of Object.entries(block.fields ?? {})) {
        if (typeof defaults[block.type][key] !== 'number') continue
        block.inputs ??= {}
        block.inputs[key] ??= shadow(Number(value))
        delete block.fields![key]
      }
    })
    Blockly.serialization.workspaces.load(copy, workspace)
    if (mode === 'easy') {
      for (const block of workspace.getAllBlocks(false)) {
        if (STEP_UP_ONLY_BLOCK_TYPES.has(block.type)) {
          const first = block.inputList[0]
          if (!first.fieldRow.some((field) => field.getText().startsWith('[★]'))) {
            first.insertFieldAt(0, '[★]')
          }
        }
      }
    }
  }
  function subscribe(handler: (event: Blockly.Events.Abstract) => void) {
    workspace.addChangeListener(handler)
    return () => workspace.removeChangeListener(handler)
  }
  return {
    save,
    load,
    generate: () => generateProgram(workspace, mode),
    setMode(next) {
      if (mode === next) return
      const state = save()
      mode = next
      modes.set(workspace, mode)
      registerBaseCraftBlocks(mode)
      workspace.updateToolbox(buildToolbox(mode))
      load(state)
    },
    setReadOnly(value) {
      workspace.options.readOnly = value
      container.inert = value
    },
    highlightBlock: (id) => {
      workspace.highlightBlock(id)
      if (id) workspace.centerOnBlock?.(id)
    },
    onChange: (listener) =>
      subscribe((event) => {
        if (!event.isUiEvent) listener()
      }),
    onSelectionChange: (listener) =>
      subscribe((event) => {
        if (event.type === Blockly.Events.SELECTED)
          listener((event as Blockly.Events.Selected).newElementId ?? null)
      }),
    resize: () => Blockly.svgResize(workspace),
    dispose: () => workspace.dispose(),
  }
}
