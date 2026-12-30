import type { Block, Workspace } from 'blockly'
import type { DifficultyMode, GeneratedProgram } from '../types'
import { getMessages } from '../i18n/messages'
import { defaults } from '../blocks/catalog'

const calls: Record<string, string> = {
  bc_sprite_create: 'sprites.create',
  bc_sprite_move: 'sprites.move',
  bc_sprite_set_pos: 'sprites.setPos',
  bc_sprite_get_pos: 'sprites.getPos',
  bc_sprite_set_appearance: 'sprites.setAppearance',
  bc_sprite_set_size: 'sprites.setSize',
  bc_sprite_clamp_edge: 'sprites.clampEdge',
  bc_sprite_set_velocity: 'sprites.setVelocity',
  bc_sprite_bounce_edge: 'sprites.bounceEdge',
  bc_sprite_remove: 'sprites.remove',
  bc_collision_hit: 'collision.hit',
  bc_collision_edge: 'collision.touchesEdge',
  bc_collision_distance: 'collision.distance',
  bc_collision_near: 'collision.isNear',
  bc_input_key_down: 'input.down',
  bc_input_pointer_down: 'input.pointerDown',
  bc_sound_play: 'sound.play',
  bc_sound_melody: 'sound.melody',
  bc_highscore_save: 'highScore.save',
  bc_highscore_get: 'highScore.get',
  bc_speech_say: 'speech.say',
  bc_score_set: 'score.set',
  bc_score_add: 'score.add',
  bc_score_get: 'score.get',
  bc_score_draw: 'score.draw',
  bc_timer_start: 'timer.start',
  bc_timer_remaining: 'timer.remaining',
  bc_timer_draw: 'timer.draw',
  bc_math_random: 'math.randomInt',
  bc_mic_start: 'mic.start',
  bc_mic_volume: 'mic.volume',
  bc_mic_loud: 'mic.isLoud',
  bc_sensor_start: 'sensor.start',
  bc_sensor_tilt: 'sensor.tilt',
  bc_sensor_accel: 'sensor.accel',
  bc_sensor_shaken: 'sensor.isShaken',
  bc_camera_start: 'camera.start',
  bc_camera_draw: 'camera.draw',
  bc_camera_motion: 'camera.motion',
  bc_camera_motion_at: 'camera.motionAt',
  bc_camera_stop: 'camera.stop',
}
const operators: Record<string, string> = {
  ADD: '+',
  MINUS: '-',
  MULTIPLY: '*',
  DIVIDE: '/',
  POWER: '**',
  EQ: '===',
  NEQ: '!==',
  LT: '<',
  LTE: '<=',
  GT: '>',
  GTE: '>=',
  AND: '&&',
  OR: '||',
}
const quote = (value: string) =>
  JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

export function generateProgram(workspace: Workspace, mode: DifficultyMode): GeneratedProgram {
  const labels = getMessages(mode).blocks
  const program: GeneratedProgram = {
    code: '',
    spans: [],
    explanations: Object.create(null),
    diagnostics: [],
  }
  const roots = workspace.getTopBlocks(true).filter((b) => b.isEnabled())
  const names = new Map<string, string>()
  const lines = ['']
  const write = (s: string) => {
    lines[lines.length - 1] += s
  }
  const line = (s = '') => {
    write(s)
    lines.push('')
  }
  const indent = (depth: number) => '  '.repeat(depth)
  const position = () => ({ startLine: lines.length, startCol: lines.at(-1)!.length + 1 })

  function mark(block: Block, start: ReturnType<typeof position>) {
    const [title, template, tryHint] = labels[block.type as keyof typeof labels]
    const summary = template.replace(/\{(\w+)\}/g, (_, key) =>
      String(
        block.getInputTargetBlock(key)?.toString() ??
          block.getFieldValue(key) ??
          defaults[block.type]?.[key],
      ),
    )
    program.explanations[block.id] = { blockId: block.id, title, summary, tryHint }
    program.spans.push({
      blockId: block.id,
      ...start,
      endLine: lines.length,
      endCol: lines.at(-1)!.length + 1,
    })
  }

  for (const variable of workspace.getVariableMap().getAllVariables()) {
    const name = 'v' + names.size + '_' + variable.getName().replace(/[^\p{ID_Continue}]/gu, '_')
    names.set(variable.getId(), name)
    line('let ' + name + ' = 0;')
  }
  const variable = (b: Block) => names.get(b.getFieldValue('VAR'))!
  const field = (b: Block, key: string) => quote(b.getFieldValue(key))

  // Write directly into the current line so nested expressions retain their own columns.
  function value(parent: Block, key: string, fallback = '0') {
    const b = parent.getInputTargetBlock(key)
    if (!b?.isEnabled())
      return write(String(parent.getFieldValue(key) ?? defaults[parent.type]?.[key] ?? fallback))
    const start = position()
    switch (b.type) {
      case 'math_number':
        write(String(b.getFieldValue('NUM')))
        break
      case 'text':
        write(field(b, 'TEXT'))
        break
      case 'variables_get':
        write(variable(b))
        break
      case 'logic_boolean':
        write(String(b.getFieldValue('BOOL') === 'TRUE'))
        break
      case 'logic_negate':
        write('!(')
        value(b, 'BOOL', 'false')
        write(')')
        break
      case 'logic_compare':
      case 'logic_operation':
      case 'math_arithmetic': {
        const opName = b.getFieldValue('OP')
        const op = Object.hasOwn(operators, opName) ? operators[opName] : undefined
        const missing = b.type === 'logic_operation' ? 'false' : '0'
        if (!op) {
          program.diagnostics.push('未対応の演算子 ' + opName)
          write(missing)
          break
        }
        write(op === '**' ? '((' : '(')
        value(b, 'A', missing)
        if (op === '**') write(')')
        write(' ' + op + ' ')
        value(b, 'B', missing)
        write(')')
        break
      }
      case 'bc_input_pointer_pos':
        write(
          b.getFieldValue('AXIS') === 'x'
            ? 'BaseCraft.input.pointerX()'
            : 'BaseCraft.input.pointerY()',
        )
        break
      default:
        if (!calls[b.type]) {
          program.diagnostics.push('未対応の式 ' + b.type)
          return write(fallback)
        }
        runtimeCall(b)
    }
    mark(b, start)
  }

  function args(b: Block, keys: string[]) {
    keys.forEach((key, i) => {
      if (i) write(', ')
      if (key === 'TEXT' && b.getInputTargetBlock('TEXT_BLOCK')?.isEnabled()) {
        value(b, 'TEXT_BLOCK')
      } else if (key === 'PRESET') write('{ kind: "preset", presetId: ' + field(b, key) + ' }')
      else if (typeof defaults[b.type][key] === 'number') value(b, key)
      else write(field(b, key))
    })
  }
  function runtimeCall(b: Block) {
    write('BaseCraft.' + calls[b.type] + '(')
    args(b, Object.keys(defaults[b.type]))
    write(')')
  }

  function statements(parent: Block, depth: number, input = 'DO') {
    const pad = indent(depth)
    for (let b = parent.getInputTargetBlock(input); b; b = b.getNextBlock()) {
      if (!b.isEnabled()) continue
      write(pad)
      const start = position()
      switch (b.type) {
        case 'bc_draw_background':
          write('background(' + field(b, 'COLOR') + ');')
          break
        case 'bc_draw_circle':
        case 'bc_draw_rect':
        case 'bc_draw_text':
          line('fill(' + field(b, 'COLOR') + ');')
          if (b.type === 'bc_draw_text') {
            write(pad + 'textSize(')
            value(b, 'SIZE')
            line(');')
          }
          write(pad + b.type.slice(8) + '(')
          args(
            b,
            Object.keys(defaults[b.type]).filter((k) => k !== 'SIZE' && k !== 'COLOR'),
          )
          write(');')
          break
        case 'variables_set':
          write(variable(b) + ' = ')
          value(b, 'VALUE')
          write(';')
          break
        case 'math_change':
          write(variable(b) + ' += ')
          value(b, 'DELTA')
          write(';')
          break
        case 'controls_if':
          for (let i = 0; b.getInput('IF' + i); i++) {
            write(i ? ' else if (' : 'if (')
            value(b, 'IF' + i, 'false')
            line(') {')
            statements(b, depth + 1, 'DO' + i)
            write(pad + '}')
          }
          if (b.getInput('ELSE')) {
            line(' else {')
            statements(b, depth + 1, 'ELSE')
            write(pad + '}')
          }
          break
        case 'controls_repeat_ext':
        case 'controls_whileUntil':
        case 'controls_for': {
          if (b.type === 'controls_repeat_ext') {
            write('for (let i = 0; i < ')
            value(b, 'TIMES')
            line('; i++) {')
          } else if (b.type === 'controls_whileUntil') {
            const until = b.getFieldValue('MODE') === 'UNTIL'
            write(until ? 'while (!(' : 'while (')
            value(b, 'BOOL', until ? 'true' : 'false')
            line(until ? ')) {' : ') {')
          } else {
            const v = variable(b)
            line('{')
            write(pad + '  const __bcEnd = ')
            value(b, 'TO')
            line(';')
            write(pad + '  const __bcStep = Number(')
            value(b, 'BY')
            line(') || 1;')
            write(pad + '  ' + v + ' = ')
            value(b, 'FROM')
            line(';')
            write(
              pad +
                '  for (; __bcStep > 0 ? ' +
                v +
                ' <= __bcEnd : ' +
                v +
                ' >= __bcEnd; ' +
                v +
                ' += __bcStep) {',
            )
            line()
          }
          statements(b, b.type === 'controls_for' ? depth + 2 : depth + 1)
          if (b.type === 'controls_for') {
            write(pad + '  }')
            line()
            write(pad + '}')
          } else {
            write(pad + '}')
          }
          break
        }
        default:
          if (!calls[b.type]) {
            program.diagnostics.push('未対応のブロック ' + b.type)
            line()
            continue
          }
          runtimeCall(b)
          write(';')
      }
      mark(b, start)
      line()
    }
  }

  for (const name of ['setup', 'draw'] as const) {
    const type = `bc_event_${name}` as const
    const events = roots.filter((b) => b.type === type)
    if (lines.length > 1) line()
    line('// ' + labels[type][0])
    const start = position()
    line(`function ${name}() {`)
    line(name === 'setup' ? '  createCanvas(400, 400);' : '  BaseCraft.sprites.updateAll();')
    for (const event of events) statements(event, 1)
    if (name === 'setup') {
      for (const b of roots) {
        const key = b.type === 'bc_event_key_pressed'
        if (!key && b.type !== 'bc_event_pointer_pressed') continue
        write('  ')
        const callback = position()
        line(
          'BaseCraft.input.' +
            (key ? 'onKeyPressed(' + field(b, 'KEY') + ', ' : 'onPointerPressed(') +
            '() => {',
        )
        statements(b, 2)
        write('  });')
        mark(b, callback)
        line()
      }
    } else {
      line('  BaseCraft.sprites.drawAll();')
      line('  BaseCraft.input.endFrame();')
    }
    write('}')
    for (const event of events) mark(event, start)
    line()
  }
  program.code = lines.join('\n')
  return program
}
