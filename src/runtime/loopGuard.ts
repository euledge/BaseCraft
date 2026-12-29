import { parse, type Node } from 'acorn'

type Statement = Node & {
  body?: Statement | Statement[]
  directive?: string
  name?: string
  property?: Statement
  value?: unknown
  arguments?: Statement[]
  right?: Statement
}

export function instrumentUserCode(code: string, guardId = '__bcLoopGuard', guardEntry = false) {
  const edits: { offset: number; line: number; column: number; order: number; text: string }[] = []
  const guard = guardId + '();'
  function expression(node: Node) {
    insert(node, '(' + guardId + '(),')
    insert(node, ')', true)
  }
  function insert(node: Node, text: string, end = false, delta = 0) {
    const key = end ? 'end' : 'start'
    const loc = node.loc![key]
    edits.push({
      order: end ? -edits.length - 1 : edits.length,
      offset: node[key] + delta,
      line: loc.line,
      column: loc.column + delta + 1,
      text,
    })
  }
  function visit(node: Statement) {
    const body = node.body
    const property = node.property
    if (
      node.type === 'WithStatement' ||
      (node.type === 'Identifier' && node.name === guardId) ||
      property?.value === guardId ||
      (node.type === 'CallExpression' && node.arguments?.[1]?.value === guardId)
    ) {
      throw Object.assign(new SyntaxError('Reserved loop guard or dynamic scope'), {
        loc: node.loc?.start,
      })
    }
    if (node.type === 'AssignmentPattern' && node.right) expression(node.right)
    if (guardEntry && node.type === 'Program' && Array.isArray(body)) {
      const first = body.find((s) => s.directive === undefined)
      if (first) insert(first, guard)
    }
    if (body && !Array.isArray(body)) {
      if (/^(While|DoWhile|For|ForIn|ForOf)Statement$/.test(node.type)) {
        if (body.type === 'BlockStatement') insert(body, guard, false, 1)
        else {
          insert(body, '{' + guard)
          insert(body, '}', true)
        }
      } else if (
        /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type)
      ) {
        if (body.type === 'BlockStatement') {
          const first = Array.isArray(body.body) && body.body.find((s) => s.directive === undefined)
          if (first) insert(first, guard)
          else if (Array.isArray(body.body) && !body.body.length) insert(body, guard, false, 1)
          else insert(body, ';' + guard, true, -1)
        } else {
          expression(body)
        }
      }
    }
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child.type === 'string') visit(child)
      }
    }
  }
  try {
    visit(parse(code, { ecmaVersion: 'latest', locations: true, preserveParens: true }))
  } catch (cause) {
    const error = cause as Error & { loc?: { line: number; column: number } }
    return {
      ok: false as const,
      error: {
        phase: 'syntax' as const,
        name: error.name,
        message: error.message,
        line: error.loc?.line,
        column: error.loc && error.loc.column + 1,
      },
    }
  }
  // At a shared end offset close nested expressions before enclosing statements.
  edits.sort((a, b) => a.offset - b.offset || a.order - b.order)
  let cursor = 0
  let result = ''
  const byLine = new Map<number, typeof edits>()
  for (const edit of edits) {
    result += code.slice(cursor, edit.offset) + edit.text
    cursor = edit.offset
    if (!byLine.has(edit.line)) byLine.set(edit.line, [])
    byLine.get(edit.line)!.push(edit)
  }
  function originalColumn(line: number, column: number) {
    for (const edit of byLine.get(line) ?? []) {
      if (column <= edit.column) break
      column = Math.max(edit.column, column - edit.text.length)
    }
    return column
  }
  return { ok: true as const, code: result + code.slice(cursor), originalColumn }
}
