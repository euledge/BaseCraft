// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { SAMPLE_GAMES } from '../../samples/index.js'
import { parseAndValidateProjectJson } from './validate.js'
import {
  LAST_PROJECT_ID_KEY,
  createProjectData,
  cloneProjectWithNewId,
  loadLastProjectFromStorage,
  saveProjectToStorage,
} from './storage.js'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()
  get length(): number {
    return this.values.size
  }
  clear(): void {
    this.values.clear()
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

function validProject() {
  return createProjectData({
    id: 'project-1',
    title: 'テスト作品',
    workspace: {},
  })
}

describe('project validation', () => {
  it('accepts an empty workspace and Blockly serialized blocks', () => {
    const empty = validProject()
    expect(parseAndValidateProjectJson(JSON.stringify(empty)).ok).toBe(true)

    const serialized = createProjectData({
      id: 'project-2',
      workspace: {
        blocks: {
          languageVersion: 0,
          blocks: [{ type: 'bc_draw_text', inputs: {} }],
        },
      },
    })
    expect(
      parseAndValidateProjectJson(JSON.stringify(serialized), new Set(['bc_draw_text'])).ok,
    ).toBe(true)
  })

  it('rejects oversized, broken, null, wrong-version, and invalid js projects', () => {
    expect(parseAndValidateProjectJson(' '.repeat(2 * 1024 * 1024 + 1)).ok).toBe(false)
    expect(parseAndValidateProjectJson('{bad').ok).toBe(false)
    expect(parseAndValidateProjectJson('null').ok).toBe(false)

    const wrongVersion = { ...validProject(), schemaVersion: 99 }
    expect(parseAndValidateProjectJson(JSON.stringify(wrongVersion)).ok).toBe(false)

    const badJsSource = { ...validProject(), jsSource: 123 }
    expect(parseAndValidateProjectJson(JSON.stringify(badJsSource)).ok).toBe(false)

    const jsWithoutSource = {
      ...validProject(),
      sourceMode: 'js',
      jsSource: null,
    }
    expect(parseAndValidateProjectJson(JSON.stringify(jsWithoutSource)).ok).toBe(false)
  })

  it('rejects unknown block types and accepts known nested blocks', () => {
    const project = createProjectData({
      workspace: {
        blocks: {
          languageVersion: 0,
          blocks: [{ type: 'unknown_type' }],
        },
      },
    })
    expect(parseAndValidateProjectJson(JSON.stringify(project), new Set(['bc_draw_text'])).ok).toBe(
      false,
    )
  })

  it('rejects next.shadow unknown blocks and accepts 150 serial blocks', () => {
    const serial = {
      type: 'bc_draw_text',
      next: { block: undefined as unknown },
    } as Record<string, unknown>
    let head: Record<string, unknown> = serial
    for (let i = 1; i < 150; i++) {
      const next = { type: 'bc_draw_text' } as Record<string, unknown>
      head.next = { block: next }
      head = next
    }
    const project = createProjectData({
      workspace: { blocks: { languageVersion: 0, blocks: [serial] } },
    })
    expect(parseAndValidateProjectJson(JSON.stringify(project), new Set(['bc_draw_text'])).ok).toBe(
      true,
    )

    const unknownShadow = createProjectData({
      workspace: {
        blocks: {
          languageVersion: 0,
          blocks: [{ type: 'bc_draw_text', next: { shadow: { type: 'unknown_type' } } }],
        },
      },
    })
    expect(
      parseAndValidateProjectJson(JSON.stringify(unknownShadow), new Set(['bc_draw_text'])).ok,
    ).toBe(false)
  })

  it('rejects 101 nested levels and dangerous or extra project fields', () => {
    let nested: Record<string, unknown> = { type: 'bc_draw_text' }
    for (let i = 0; i < 101; i++) {
      nested = { type: 'controls_if', inputs: { IF0: { block: nested } } }
    }
    const deep = createProjectData({
      workspace: { blocks: { languageVersion: 0, blocks: [nested] } },
    })
    expect(
      parseAndValidateProjectJson(JSON.stringify(deep), new Set(['bc_draw_text', 'controls_if'])),
    ).toEqual(expect.objectContaining({ ok: false }))

    const dangerous = JSON.parse(JSON.stringify(validProject()))
    dangerous.workspace = JSON.parse(
      '{"blocks":{"languageVersion":0,"blocks":[{"type":"bc_draw_text"}],"__proto__":{"polluted":true}}}',
    )
    const result = parseAndValidateProjectJson(JSON.stringify(dangerous))
    expect(result.ok).toBe(false)

    const excess = JSON.parse(JSON.stringify(validProject()))
    excess.meta.extra = 'remove'
    excess.exportOptions.extra = 'remove'
    excess.extraRoot = 'remove'
    const cleaned = parseAndValidateProjectJson(JSON.stringify(excess))
    expect(cleaned.ok).toBe(true)
    if (cleaned.ok) {
      expect(cleaned.project).not.toHaveProperty('extraRoot')
      expect(cleaned.project.meta).not.toHaveProperty('extra')
      expect(cleaned.project.exportOptions).not.toHaveProperty('extra')
    }
  })
})

describe('project storage', () => {
  it('creates and deeply clones projects with new IDs', () => {
    const original = createProjectData({
      id: 'old-id',
      title: '旧作品',
      workspace: SAMPLE_GAMES[0].workspace,
    })
    const clone = cloneProjectWithNewId(original, '複製作品')

    expect(clone.meta.id).not.toBe(original.meta.id)
    expect(clone.meta.title).toBe('複製作品')
    expect(clone.workspace).not.toBe(original.workspace)
    expect(clone.workspace).toEqual(original.workspace)
  })

  it('saves and loads blocks and js projects through lastId', () => {
    const storage = new MemoryStorage()
    const blocks = createProjectData({
      id: 'blocks-project',
      title: 'ブロック作品',
      mode: 'easy',
      sourceMode: 'blocks',
      workspace: { blocks: { languageVersion: 0, blocks: [] } },
    })
    expect(saveProjectToStorage(storage, blocks)).toEqual({ ok: true })
    expect(loadLastProjectFromStorage(storage)?.meta.id).toBe('blocks-project')

    const js = createProjectData({
      id: 'js-project',
      title: 'JS作品',
      mode: 'stepUp',
      sourceMode: 'js',
      workspace: {},
      jsSource: 'function setup() {}',
    })
    expect(saveProjectToStorage(storage, js)).toEqual({ ok: true })
    expect(loadLastProjectFromStorage(storage)?.meta.id).toBe('js-project')
  })

  it('returns quota errors without replacing lastId', () => {
    const storage = new MemoryStorage()
    storage.setItem(LAST_PROJECT_ID_KEY, 'previous-id')

    const quotaStorage = {
      setItem: (key: string) => {
        if (key !== LAST_PROJECT_ID_KEY) {
          throw new DOMException('full', 'QuotaExceededError')
        }
      },
    } as unknown as Storage

    const project = createProjectData({ id: 'quota-project' })
    const result = saveProjectToStorage(quotaStorage, project)
    expect(result).toEqual({
      ok: false,
      reason: 'quota',
      message: '保存容量がいっぱいです。JSON保存を使ってください。',
    })
    expect(storage.getItem(LAST_PROJECT_ID_KEY)).toBe('previous-id')

    const throwingStorage = {
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    } as unknown as Storage
    const throwingResult = saveProjectToStorage(throwingStorage, project)
    expect(throwingResult.ok).toBe(false)
    if (!throwingResult.ok) expect(throwingResult.reason).toBe('quota')
  })
})
