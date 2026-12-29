export const SCORE_KEY_PREFIX = 'basecraft:v1:score:'
export const MAX_SCORE_KEYS = 50
export const MAX_SCORE_BYTES = 16 * 1024

const BLOCKED_SCORE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isValidScoreKey(key: string): boolean {
  return key.length >= 1 && key.length <= 64 && !BLOCKED_SCORE_KEYS.has(key)
}

export function loadHighScores(
  storage: Storage | null | undefined,
  projectId: string,
): Record<string, number> {
  if (!storage || projectId.length === 0) return {}

  try {
    const raw = storage.getItem(SCORE_KEY_PREFIX + projectId)
    if (raw === null) return {}
    if (new TextEncoder().encode(raw).length > MAX_SCORE_BYTES) return {}

    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}

    const scores: Record<string, number> = {}
    let count = 0
    for (const [key, value] of Object.entries(parsed)) {
      if (
        count < MAX_SCORE_KEYS &&
        isValidScoreKey(key) &&
        typeof value === 'number' &&
        Number.isFinite(value)
      ) {
        Object.defineProperty(scores, key, {
          value,
          enumerable: true,
          configurable: true,
          writable: true,
        })
        count++
      }
    }
    return scores
  } catch {
    return {}
  }
}

export function saveHighScore(
  storage: Storage | null | undefined,
  projectId: string,
  key: string,
  value: number,
): Record<string, number> {
  if (!storage || projectId.length === 0) return {}

  const normalizedKey = key.trim()
  if (!isValidScoreKey(normalizedKey) || !Number.isFinite(value)) {
    return loadHighScores(storage, projectId)
  }

  const next = loadHighScores(storage, projectId)
  const current = Object.prototype.hasOwnProperty.call(next, normalizedKey)
    ? next[normalizedKey]
    : undefined
  if (current !== undefined && value <= current) return next

  if (current === undefined && Object.keys(next).length >= MAX_SCORE_KEYS) return next

  Object.defineProperty(next, normalizedKey, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
  if (new TextEncoder().encode(JSON.stringify(next)).length > MAX_SCORE_BYTES) {
    return loadHighScores(storage, projectId)
  }

  try {
    storage.setItem(SCORE_KEY_PREFIX + projectId, JSON.stringify(next))
  } catch {
    // The returned dictionary is still the in-memory result of the update.
  }
  return next
}
