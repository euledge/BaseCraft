import type { DifficultyMode } from '../types'
import { defaults } from '../blocks/catalog'

export interface SampleGame {
  id: string
  title: string
  titleEasy: string
  description: string
  descriptionEasy: string
  mode: DifficultyMode
  remixHint: string
  remixHintEasy: string
  previewPresetId: string
  workspace: Record<string, unknown>
}

type Block = {
  type: string
  fields?: Record<string, unknown>
  inputs?: Record<string, { block?: Block; shadow?: Block }>
  extraState?: { hasElse: boolean }
  next?: { block: Block }
}
type Value = number | Block

// Match toolbox shadows so learners can replace a number with an expression.
function input(value: Value) {
  return typeof value === 'number'
    ? { shadow: { type: 'math_number', fields: { NUM: value } } }
    : { block: value }
}

function bc(name: string, params: Record<string, string | Value> = {}): Block {
  const type = 'bc_' + name
  const fields: Record<string, string> = {}
  const inputs: NonNullable<Block['inputs']> = {}
  for (const [key, value] of Object.entries({ ...defaults[type], ...params })) {
    if (typeof value === 'string') fields[key] = value
    else if (type === 'bc_draw_text' && key === 'TEXT') inputs.TEXT_BLOCK = input(value)
    else inputs[key] = input(value)
  }
  return { type, fields, inputs }
}

function stack(commands: Block[]) {
  return { block: commands.reduceRight((next, command) => ({ ...command, next: { block: next } })) }
}

function when(test: Block, yes: Block[], no?: Block[]): Block {
  const result: Block = { type: 'controls_if', inputs: { IF0: input(test), DO0: stack(yes) } }
  if (no) {
    result.extraState = { hasElse: true }
    result.inputs!.ELSE = stack(no)
  }
  return result
}

function workspace(
  setup: Block[],
  draw: Block[],
  variables: string[] = [],
  fire?: Block[],
  pointerFire?: Block[],
  background = '#dff6ff',
) {
  return {
    variables: variables.map((name) => ({ id: name, name })),
    blocks: {
      languageVersion: 0,
      blocks: [
        { type: 'bc_event_setup', x: 24, y: 24, inputs: { DO: stack(setup) } },
        {
          type: 'bc_event_draw',
          x: 24,
          y: 440,
          inputs: { DO: stack([bc('draw_background', { COLOR: background }), ...draw]) },
        },
        ...(fire
          ? [
              {
                type: 'bc_event_key_pressed',
                fields: { KEY: 'Space' },
                x: 640,
                y: 24,
                inputs: { DO: stack(fire) },
              },
            ]
          : []),
        ...(pointerFire
          ? [
              {
                type: 'bc_event_pointer_pressed',
                x: 640,
                y: 120,
                inputs: { DO: stack(pointerFire) },
              },
            ]
          : []),
      ],
    },
  }
}

const get = (id: string): Block => ({ type: 'variables_get', fields: { VAR: { id } } })
const set = (id: string, value: Value): Block => ({
  type: 'variables_set',
  fields: { VAR: { id } },
  inputs: { VALUE: input(value) },
})
const compare = (a: Block, OP: string, b: Value): Block => ({
  type: 'logic_compare',
  fields: { OP },
  inputs: { A: input(a), B: input(b) },
})
const arithmetic = (A: Block, OP: string, B: Value): Block => ({
  type: 'math_arithmetic',
  fields: { OP },
  inputs: { A: input(A), B: input(B) },
})
const operation = (A: Block, OP: 'AND' | 'OR', B: Block): Block => ({
  type: 'logic_operation',
  fields: { OP },
  inputs: { A: input(A), B: input(B) },
})
const playing = () => compare(bc('timer_remaining'), 'GT', 0)
const create = (NAME: string, X: Value, Y: number, SIZE: number, PRESET = NAME) =>
  bc('sprite_create', { NAME, PRESET, X, Y, SIZE })
const label = (TEXT: string, X = 120, Y = 200, SIZE = 24, COLOR = '#24365e') =>
  bc('draw_text', { TEXT, X, Y, SIZE, COLOR })
const hit = (A: string, B: string) => bc('collision_hit', { A, B })
const edge = (NAME: string, EDGE = 'bottom') => bc('collision_edge', { NAME, EDGE })
const reset = (NAME: string) =>
  bc('sprite_set_pos', { NAME, X: bc('math_random', { MIN: 20, MAX: 380 }), Y: 18 })
const fall = (NAME: string, DY: number) => bc('sprite_move', { NAME, DX: 0, DY })

function controls(NAME: string) {
  const arrow = (direction: string, DX: number, DY: number) =>
    when(bc('input_key_down', { KEY: 'Arrow' + direction }), [bc('sprite_move', { NAME, DX, DY })])
  const moves = [arrow('Left', -5, 0), arrow('Right', 5, 0)]
  if (NAME === 'cat') moves.push(arrow('Up', 0, -5), arrow('Down', 0, 5))
  moves.push(
    when(bc('input_pointer_down'), [
      bc('sprite_set_pos', {
        NAME,
        X: bc('input_pointer_pos'),
        Y: NAME === 'cat' ? bc('input_pointer_pos', { AXIS: 'y' }) : 360,
      }),
    ]),
  )
  return [...moves, bc('sprite_clamp_edge', { NAME })]
}

const apple = workspace(
  [
    create('basket', 200, 360, 68),
    create('apple', 200, 24, 36),
    bc('score_set'),
    bc('timer_start'),
  ],
  [
    bc('score_draw'),
    bc('timer_draw'),
    when(
      playing(),
      [
        label('← → か タッチで うごかそう', 96, 60, 15),
        ...controls('basket'),
        fall('apple', 3),
        when(hit('basket', 'apple'), [bc('score_add'), reset('apple')]),
        when(edge('apple'), [reset('apple')]),
      ],
      [label('おしまい！', 140, 200, 32)],
    ),
  ],
)

const stars = ['star1', 'star2', 'star3']
const dodge = workspace(
  [
    set('ゲームオーバー', 0),
    create('cat', 200, 340, 44),
    ...stars.map((name, i) => create(name, 70 + 130 * i, 20 + i * 65, 36, 'star')),
    bc('timer_start', { SECONDS: 20 }),
  ],
  [
    when(
      compare(get('ゲームオーバー'), 'EQ', 0),
      [
        when(
          playing(),
          [
            bc('timer_draw'),
            label('やじるしキー か タッチで にげよう', 8, 32, 14),
            ...controls('cat'),
            ...stars.flatMap((name, i) => [
              fall(name, 2 + i),
              when(hit('cat', name), [set('ゲームオーバー', 1)]),
              when(edge(name), [reset(name)]),
            ]),
          ],
          [label('クリア！', 150, 200, 32)],
        ),
      ],
      [label('ゲームオーバー', 120, 200, 32)],
    ),
  ],
  ['ゲームオーバー'],
)

const velocity = (VX: number) => bc('sprite_set_velocity', { NAME: 'target', VX, VY: 0 })
const removeBall = () => bc('sprite_remove', { NAME: 'ball' })
const shooter = workspace(
  [
    create('rocket', 200, 360, 56),
    create('target', 60, 100, 56),
    velocity(3),
    set('終了', 0),
    set('最高点', bc('highscore_get', { KEY: 'best', DEFAULT: 0 })),
    bc('score_set'),
    bc('timer_start'),
  ],
  [
    bc('score_draw', { X: 160, Y: 30 }),
    bc('timer_draw', { X: 280, Y: 50 }),
    label('最高', 10, 36, 16),
    bc('draw_text', { TEXT: get('最高点'), X: 58, Y: 36, SIZE: 16 }),
    when(
      playing(),
      [
        label('← → か タッチで移動　スペースで発射', 48, 300, 14),
        ...controls('rocket'),
        bc('sprite_bounce_edge', { NAME: 'target' }),
        when(hit('ball', 'target'), [
          removeBall(),
          bc('sound_play', { EFFECT: 'hit' }),
          bc('score_add'),
          bc('highscore_save', { KEY: 'best', VALUE: bc('score_get') }),
          set('最高点', bc('score_get')),
        ]),
        when(edge('ball', 'top'), [removeBall()]),
      ],
      [
        label('タイムアップ！', 120, 200, 32),
        when(compare(get('終了'), 'EQ', 0), [
          set('終了', 1),
          velocity(0),
          removeBall(),
          when(
            compare(bc('score_get'), 'GT', 0),
            [bc('speech_say', { TEXT: '終了！まとに当たったね！' })],
            [bc('speech_say', { TEXT: '終了！今回はゼロ点。もう一度挑戦しよう！' })],
          ),
        ]),
      ],
    ),
  ],
  ['終了', '最高点'],
  [
    when(playing(), [
      create('ball', bc('sprite_get_pos', { NAME: 'rocket' }), 330, 16),
      bc('sprite_set_velocity', { NAME: 'ball', VX: 0, VY: -8 }),
      bc('sound_play', { EFFECT: 'jump' }),
    ]),
  ],
  [
    when(playing(), [
      create('ball', bc('sprite_get_pos', { NAME: 'rocket' }), 330, 16),
      bc('sprite_set_velocity', { NAME: 'ball', VX: 0, VY: -8 }),
      bc('sound_play', { EFFECT: 'jump' }),
    ]),
  ],
)

const sensorBoost = operation(
  operation(
    operation(bc('mic_loud', { LEVEL: 15 }), 'OR', bc('input_key_down', { KEY: 'Space' })),
    'OR',
    compare(bc('camera_motion'), 'GT', 8),
  ),
  'OR',
  bc('sensor_shaken'),
)

const sensorAdventure = workspace(
  [
    bc('sensor_start'),
    bc('mic_start'),
    bc('camera_start'),
    create('alien', 200, 330, 64, 'alien'),
    create('star', 200, 100, 36, 'star'),
    set('終了', 0),
    bc('score_set'),
    bc('timer_start', { SECONDS: 30 }),
  ],
  [
    bc('camera_draw', { ALPHA: 35 }),
    bc('score_draw', { X: 10, Y: 30 }),
    bc('timer_draw', { X: 280, Y: 30 }),
    when(
      playing(),
      [
        bc('sprite_move', {
          NAME: 'alien',
          DX: arithmetic(bc('sensor_tilt', { TILT_AXIS: 'lr' }), 'DIVIDE', 10),
          DY: 0,
        }),
        when(bc('input_key_down', { KEY: 'ArrowLeft' }), [
          bc('sprite_move', { NAME: 'alien', DX: -5, DY: 0 }),
        ]),
        when(bc('input_key_down', { KEY: 'ArrowRight' }), [
          bc('sprite_move', { NAME: 'alien', DX: 5, DY: 0 }),
        ]),
        when(
          sensorBoost,
          [bc('sprite_move', { NAME: 'alien', DX: 0, DY: -5 })],
          [bc('sprite_move', { NAME: 'alien', DX: 0, DY: 2 })],
        ),
        bc('sprite_clamp_edge', { NAME: 'alien' }),
        when(hit('alien', 'star'), [
          bc('sound_play', { EFFECT: 'coin' }),
          bc('score_add'),
          bc('sprite_set_pos', {
            NAME: 'star',
            X: bc('math_random', { MIN: 20, MAX: 380 }),
            Y: bc('math_random', { MIN: 20, MAX: 380 }),
          }),
        ]),
      ],
      [
        label('タイムアップ！', 120, 200, 32, '#ffe082'),
        label('かたむき・←→でいどう／こえ・スペースでジャンプ', 8, 380, 12, '#e0ecff'),
        when(compare(get('終了'), 'EQ', 0), [set('終了', 1), bc('camera_stop')]),
      ],
    ),
  ],
  ['終了'],
  undefined,
  undefined,
  '#141b3a',
)

export const SAMPLE_GAMES: readonly SampleGame[] = [
  {
    id: 'apple-catch',
    title: 'りんごキャッチ',
    titleEasy: 'りんごキャッチ',
    mode: 'easy',
    description: '左右キーかタッチでかごを動かし、30秒でりんごを集めよう。',
    descriptionEasy: '← → か タッチで かごを うごかそう。30びょうで いくつ とれるかな？',
    remixHint: 'りんごの落ちる速さやかごの大きさを変えてみよう。',
    remixHintEasy: 'かごを おおきくすると とりやすくなるかな？',
    previewPresetId: 'apple',
    workspace: apple,
  },
  {
    id: 'star-dodge',
    title: '星よけ',
    titleEasy: 'ほしよけ',
    mode: 'easy',
    description: '矢印キーかタッチでねこを動かし、20秒間、3個の星をよけよう。',
    descriptionEasy: 'やじるしキー か タッチで ねこを うごかして、20びょう ほしを よけよう。',
    remixHint: '星ごとに落ちる速さを変えてみよう。',
    remixHintEasy: 'ほしの はやさを ひとつずつ かえてみよう。',
    previewPresetId: 'star',
    workspace: dodge,
  },
  {
    id: 'target-shooter',
    title: 'まとあて',
    titleEasy: 'まとあて',
    mode: 'stepUp',
    description: '左右キーで移動し、スペースで発射。30秒で最高点を目指そう。',
    descriptionEasy: '← → で うごいて スペースで はっしゃ！30びょうで なんてん とれるかな？',
    remixHint: '的を小さくしたり、弾の速さを変えたりしてみよう。',
    remixHintEasy: 'まとを ちいさくして ちょうせんしよう。',
    previewPresetId: 'target',
    workspace: shooter,
  },
  {
    id: 'sensor-adventure',
    title: '声と傾きの宇宙キャッチ',
    titleEasy: 'こえとかたむきの うちゅうキャッチ',
    mode: 'stepUp',
    description: '傾き・声・カメラの動き・振りで宇宙人を動かし、星をキャッチして得点を競ぼう。',
    descriptionEasy:
      'かたむきやこえ、カメラのうごきで うちゅうじんをうごかし、ほしをキャッチしよう。',
    remixHint: 'しきい値やブースト量、星の動き方を変えてみよう。',
    remixHintEasy: 'こえのしきい値や ブーストのはやさを かえてみよう。',
    previewPresetId: 'alien',
    workspace: sensorAdventure,
  },
]

export function getSampleGame(id: string): SampleGame | undefined {
  return SAMPLE_GAMES.find((game) => game.id === id)
}

export function cloneSampleWorkspace(sample: SampleGame): Record<string, unknown> {
  return structuredClone(sample.workspace)
}
