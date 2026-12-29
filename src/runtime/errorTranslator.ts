import type { CodeSpan, DifficultyMode, RuntimeError } from '../types'

type Raw = Pick<RuntimeError, 'phase' | 'name' | 'line' | 'column'> & { message: string }

function explain({ phase, name }: Raw) {
  if (phase === 'bootstrap')
    return [
      'ゲームをひらけないよ',
      'ゲームのじゅんびができなかったよ。',
      'もういちど実行してみよう。',
    ]
  if (phase === 'timeout' || name === 'TimeoutError')
    return [
      '時間がかかりすぎたよ',
      'くりかえしが終わらないかもしれないよ。',
      'くりかえす回数をへらしたり、終わる条件をたしかめよう。',
    ]
  if (phase === 'syntax' || name === 'SyntaxError')
    return [
      '書き方を見なおそう',
      'コードの読み方がわからないところがあるよ。',
      'かっこや引用符を閉じたかな？ 前の行も見てみよう。',
    ]
  if (name === 'ReferenceError')
    return [
      '名前が見つからないよ',
      'まだ作っていない名前を使ったかもしれないよ。',
      '名前のつづりや大文字と小文字、作る順番をたしかめよう。',
    ]
  if (name === 'TypeError')
    return [
      '値の使い方を見なおそう',
      'この値ではその操作ができないよ。',
      '数や文字を入れる場所と、キャラを作る順番をたしかめよう。',
    ]
  return [
    'ゲームが止まったよ',
    '命令をうまく実行できなかったよ。',
    'さいごに変えたところを見なおそう。',
  ]
}

export function translateRuntimeError(
  raw: Raw,
  spans: readonly CodeSpan[] = [],
  mode: DifficultyMode = 'easy',
): RuntimeError {
  const { phase, name, message: rawMessage, line, column } = raw
  const [title, friendlyMessage, hint] = explain(raw)
  let inner: CodeSpan | undefined
  if (line && column) {
    for (const span of spans) {
      const { startLine: l, startCol: c, endLine: r, endCol: d } = span
      if (line < l || (line === l && column < c) || line > r || (line === r && column >= d))
        continue
      if (
        !inner ||
        l > inner.startLine ||
        (l === inner.startLine &&
          (c > inner.startCol ||
            (c === inner.startCol &&
              (r < inner.endLine || (r === inner.endLine && d < inner.endCol)))))
      )
        inner = span
    }
  }
  return {
    phase,
    name,
    rawMessage,
    line,
    column,
    blockId: inner?.blockId,
    friendlyTitle: mode === 'easy' ? title : title + '（' + name + '）',
    friendlyMessage,
    hint,
  }
}
