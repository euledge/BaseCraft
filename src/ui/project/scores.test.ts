// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  loadHighScores,
  saveHighScore,
  SCORE_KEY_PREFIX,
  MAX_SCORE_KEYS,
  MAX_SCORE_BYTES,
} from './scores.js'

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

describe('high score storage', () => {
  it('returns an empty dictionary for missing data, broken JSON and storage exceptions', () => {
    const storage = new MemoryStorage()
    expect(loadHighScores(storage, 'missing')).toEqual({})
    expect(loadHighScores(null, 'missing')).toEqual({})
    expect(loadHighScores(undefined, 'missing')).toEqual({})
    expect(loadHighScores(storage, '')).toEqual({})

    storage.setItem(SCORE_KEY_PREFIX + 'broken', '{bad json')
    expect(loadHighScores(storage, 'broken')).toEqual({})

    const throwingStorage = {
      getItem: () => {
        throw new Error('read failed')
      },
    } as unknown as Storage
    expect(loadHighScores(throwingStorage, 'project')).toEqual({})
  })

  it('filters entries and only keeps larger finite score values', () => {
    const storage = new MemoryStorage()
    storage.setItem(
      SCORE_KEY_PREFIX + 'project',
      JSON.stringify({
        good: 12,
        badString: '100',
        badInfinity: Infinity,
        __proto__: 999,
        constructor: 999,
        prototype: 999,
      }),
    )

    expect(loadHighScores(storage, 'project')).toEqual({ good: 12 })

    expect(saveHighScore(storage, 'project', 'good', 10)).toEqual({ good: 12 })
    expect(saveHighScore(storage, 'project', 'good', 20)).toEqual({ good: 20 })
    expect(saveHighScore(storage, 'project', 'good', Number.NaN)).toEqual({ good: 20 })
    expect(saveHighScore(storage, 'project', 'good', Number.POSITIVE_INFINITY)).toEqual({
      good: 20,
    })
    expect(saveHighScore(storage, 'project', '   ', 30)).toEqual({ good: 20 })
    expect(saveHighScore(storage, 'project', 'x'.repeat(65), 30)).toEqual({ good: 20 })
    expect(saveHighScore(storage, 'project', '__proto__', 30)).toEqual({ good: 20 })
  })

  it('returns the in-memory update when setItem throws', () => {
    const storage = {
      getItem: () => JSON.stringify({ alpha: 5 }),
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    } as unknown as Storage

    expect(saveHighScore(storage, 'project', 'alpha', 8)).toEqual({ alpha: 8 })
  })

  it('limits a project to 50 keys and rejects new keys at the 16 KiB limit', () => {
    const storage = new MemoryStorage()
    for (let i = 0; i < MAX_SCORE_KEYS; i++) {
      saveHighScore(storage, 'project', `key${i}`, i + 1)
    }
    expect(Object.keys(loadHighScores(storage, 'project'))).toHaveLength(MAX_SCORE_KEYS)
    expect(saveHighScore(storage, 'project', 'extra', 100)).toEqual(
      loadHighScores(storage, 'project'),
    )
    expect(saveHighScore(storage, 'project', 'key49', 100)['key49']).toBe(100)

    const bytes = new MemoryStorage()
    bytes.setItem(
      SCORE_KEY_PREFIX + 'project',
      JSON.stringify(Object.fromEntries([['x'.repeat(64), '1'.repeat(MAX_SCORE_BYTES)]])),
    )
    expect(loadHighScores(bytes, 'project')).toEqual({})
    expect(new TextEncoder().encode(JSON.stringify({ a: 1 })).length).toBeLessThan(MAX_SCORE_BYTES)
  })
})
