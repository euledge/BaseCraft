import * as Blockly from 'blockly'
import * as ja from 'blockly/msg/ja'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import { getMessages } from '../i18n/messages'
import { generateProgram } from '../generators'
import type { BlocklyWorkspaceController, DifficultyMode } from '../types'

const groups = [
  ['event', 35, ['bc_event_setup', 'bc_event_draw']],
  ['sprite', 270, ['bc_sprite_create', 'bc_sprite_move']],
  ['draw', 170, ['bc_draw_background', 'bc_draw_text']],
] as const

const defaults = {
  bc_event_setup: {},
  bc_event_draw: {},
  bc_sprite_create: { NAME: 'player', PRESET: 'cat', X: 200, Y: 200, SIZE: 64 },
  bc_sprite_move: { NAME: 'player', DX: 2, DY: 0 },
  bc_draw_background: { COLOR: '#dff6ff' },
  bc_draw_text: { TEXT: 'こんにちは！BaseCraft', X: 70, Y: 90, SIZE: 24, COLOR: '#24365e' },
}

let defaultMode: DifficultyMode = 'easy'
const modes = new WeakMap<Blockly.Workspace, DifficultyMode>()

export function registerBaseCraftBlocks(mode: DifficultyMode) {
  defaultMode = mode
  const { default: _default, ...locale } = ja
  Blockly.setLocale(locale)
  for (const [group, colour, types] of groups) {
    for (const type of types) {
      Blockly.Blocks[type] = {
        init(this: Blockly.Block) {
          const current = modes.get(this.workspace.getRootWorkspace() ?? this.workspace) ?? defaultMode
          const labels = getMessages(current)
          this.setColour(colour)
          this.appendDummyInput().appendField(labels.blocks[type][0])
          if (group === 'event') {
            this.appendStatementInput('DO')
            return
          }
          this.setPreviousStatement(true)
          this.setNextStatement(true)
          const row = this.appendDummyInput()
          for (const [name, value] of Object.entries(defaults[type])) {
            const field = name === 'PRESET'
              ? new Blockly.FieldDropdown(DEFAULT_SPRITE_PRESETS.map(p =>
                  [current === 'easy' ? p.labelEasy : p.labelStepUp, p.id] as [string, string]))
              : typeof value === 'number'
                ? new Blockly.FieldNumber(value, name === 'SIZE' ? 1 : undefined)
                : new Blockly.FieldTextInput(value)
            row.appendField(labels.fields[name as keyof typeof labels.fields]).appendField(field, name)
          }
        },
      }
    }
  }
}

export function buildToolbox(mode: DifficultyMode): Blockly.utils.toolbox.ToolboxDefinition {
  const names = getMessages(mode).categories
  return {
    kind: 'categoryToolbox',
    contents: [
      ...groups.map(([group, colour, types]) => ({
        kind: 'category', name: names[group], colour: String(colour),
        contents: types.map(type => ({ kind: 'block', type })),
      })),
      { kind: 'category', name: names.basic, colour: '220', contents: [
        { kind: 'block', type: 'controls_repeat_ext', inputs: {
          TIMES: { shadow: { type: 'math_number', fields: { NUM: 5 } } },
        } },
        { kind: 'block', type: 'math_number' },
        { kind: 'block', type: 'text' },
      ] },
    ],
  }
}

export function getStarterWorkspaceState(): Record<string, unknown> {
  function event(type: string, y: number, command: keyof typeof defaults) {
    return { type, x: 24, y, inputs: { DO: { block: {
      type: 'bc_draw_background', next: { block: { type: command, fields: { ...defaults[command] } } },
    } } } }
  }
  return { blocks: { languageVersion: 0, blocks: [
    event('bc_event_setup', 24, 'bc_sprite_create'),
    event('bc_event_draw', 260, 'bc_draw_text'),
  ] } }
}

export function createBlocklyWorkspace(container: HTMLElement, initialMode: DifficultyMode = 'easy'): BlocklyWorkspaceController {
  let mode = initialMode
  registerBaseCraftBlocks(mode)
  const workspace = Blockly.inject(container, { toolbox: buildToolbox(mode), scrollbars: true })
  modes.set(workspace, mode)
  workspace.addChangeListener(Blockly.Events.disableOrphans)
  const save = () => Blockly.serialization.workspaces.save(workspace)
  const load = (state: Record<string, unknown>) => Blockly.serialization.workspaces.load(state, workspace)
  function subscribe(handler: (event: Blockly.Events.Abstract) => void) {
    workspace.addChangeListener(handler)
    return () => workspace.removeChangeListener(handler)
  }
  return {
    save, load,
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
    highlightBlock: id => workspace.highlightBlock(id),
    onChange: listener => subscribe(event => {
      if (!event.isUiEvent) listener()
    }),
    onSelectionChange: listener => subscribe(event => {
      if (event.type === Blockly.Events.SELECTED) listener((event as Blockly.Events.Selected).newElementId ?? null)
    }),
    resize: () => Blockly.svgResize(workspace),
    dispose: () => workspace.dispose(),
  }
}
