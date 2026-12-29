import type { Block, Workspace } from 'blockly'
import type { DifficultyMode, GeneratedProgram } from '../types'
import { getMessages } from '../i18n/messages'

export function generateProgram(workspace: Workspace, mode: DifficultyMode): GeneratedProgram {
  const labels = getMessages(mode).blocks
  const lines: string[] = []
  const program: GeneratedProgram = { code: '', spans: [], explanations: Object.create(null), diagnostics: [] }
  const roots = workspace.getTopBlocks(true).filter(b => b.isEnabled())
  const indent = (depth: number) => '  '.repeat(depth)

  function describe(block: Block) {
    const [title, template, tryHint] = labels[block.type as keyof typeof labels]
    const summary = template.replace(/\{(\w+)\}/g, (_, field) => String(block.getFieldValue(field)))
    program.explanations[block.id] = { blockId: block.id, title, summary, tryHint }
    return title
  }

  function mark(block: Block, startLine: number, depth: number) {
    program.spans.push({
      blockId: block.id, startLine, startCol: depth * 2 + 1,
      endLine: lines.length, endCol: lines[lines.length - 1].length + 1,
    })
  }

  function statements(first: Block | null, depth: number) {
    const pad = indent(depth)
    for (let b = first; b; b = b.getNextBlock()) {
      if (!b.isEnabled()) continue
      const block = b
      const field = (key: string) => JSON.stringify(block.getFieldValue(key))
      const start = lines.length + 1
      switch (block.type) {
        case 'bc_sprite_create':
          lines.push(`${pad}BaseCraft.sprites.create(${field('NAME')}, { kind: "preset", presetId: ${field('PRESET')} }, ${field('X')}, ${field('Y')}, ${field('SIZE')});`)
          break
        case 'bc_sprite_move':
          lines.push(`${pad}BaseCraft.sprites.move(${field('NAME')}, ${field('DX')}, ${field('DY')});`)
          break
        case 'bc_draw_background':
          lines.push(`${pad}background(${field('COLOR')});`)
          break
        case 'bc_draw_text':
          lines.push(`${pad}fill(${field('COLOR')});`, `${pad}textSize(${field('SIZE')});`,
            `${pad}text(${field('TEXT')}, ${field('X')}, ${field('Y')});`)
          break
        case 'controls_repeat_ext': {
          const count = block.getInputTargetBlock('TIMES')
          const prefix = `${pad}for (let i = 0; i < `
          const times = count?.isEnabled() && count.type === 'math_number' ? String(count.getFieldValue('NUM')) : '0'
          lines.push(`${prefix}${times}; i++) {`)
          if (count?.isEnabled() && count.type === 'math_number') {
            describe(count)
            program.spans.push({ blockId: count.id, startLine: start, endLine: start,
              startCol: prefix.length + 1, endCol: prefix.length + times.length + 1 })
          }
          statements(block.getInputTargetBlock('DO'), depth + 1)
          lines.push(pad + '}')
          break
        }
        default:
          program.diagnostics.push('未対応のブロック ' + block.type)
          continue
      }
      describe(block)
      mark(block, start, depth)
    }
  }

  for (const name of ['setup', 'draw'] as const) {
    const type = `bc_event_${name}` as const
    const events = roots.filter(b => b.type === type)
    if (lines.length) lines.push('')
    lines.push('// ' + labels[type][0], `function ${name}() {`)
    const start = lines.length
    if (name === 'setup') lines.push('  createCanvas(400, 400);')
    for (const event of events) {
      describe(event)
      statements(event.getInputTargetBlock('DO'), 1)
    }
    if (name === 'draw') lines.push('  BaseCraft.sprites.drawAll();')
    lines.push('}')
    for (const event of events) mark(event, start, 0)
  }
  program.code = lines.join('\n') + '\n'
  return program
}
