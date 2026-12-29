import type { DifficultyMode } from '../types'

// 各項目はブロック名、説明、試し方の順。{FIELD} は入力値に置き換える。
const easy = {
  categories: { event: 'イベント', sprite: 'キャラ', draw: 'えをかく', basic: 'きほん' },
  fields: { NAME: 'なまえ', PRESET: 'すがた', X: 'よこ', Y: 'たて', SIZE: 'おおきさ', DX: 'よこに', DY: 'たてに', COLOR: 'いろ', TEXT: 'もじ' },
  ui: { run: 'うごかす', stop: 'とめる', restart: 'もういちど', save: 'ほぞん', load: 'ひらく', code: 'コードをみる', blocks: 'ブロック', mode: 'かんたん' },
  blocks: {
    bc_event_setup: ['はじめに 1かい', 'スタートしたときに 1かいだけ うごくよ。', 'キャラを つくってみよう。'],
    bc_event_draw: ['ずっと', 'なかのブロックを なんども くりかえすよ。', 'キャラを すこしずつ うごかそう。'],
    bc_sprite_create: ['キャラをつくる', '「{NAME}」を よこ {X}、たて {Y} に おくよ。', 'おおきさを かえてみよう。'],
    bc_sprite_move: ['キャラをうごかす', '「{NAME}」を よこに {DX}、たてに {DY} うごかすよ。', 'マイナスにすると はんたいに すすむよ。'],
    bc_draw_background: ['はいけいのいろ', 'がめんを {COLOR} で ぬるよ。', 'ずっと の さいしょに おいてみよう。'],
    bc_draw_text: ['もじをかく', '「{TEXT}」を かくよ。', 'じぶんの なまえを かいてみよう。'],
    controls_repeat_ext: ['くりかえす', 'きめた かいすうだけ うごくよ。', 'かいすうを ふやそう。'],
    math_number: ['かず', 'かずを いれるよ。', 'べつの かずに しよう。'],
    text: ['もじ', 'もじを いれるよ。', 'すきな ことばを いれよう。'],
  },
}
const stepUp: typeof easy = {
  categories: { event: 'イベント', sprite: 'キャラクター', draw: '描画', basic: '基本' },
  fields: { NAME: '名前', PRESET: '見た目', X: 'X座標', Y: 'Y座標', SIZE: 'サイズ', DX: 'X移動量', DY: 'Y移動量', COLOR: '色', TEXT: '文字' },
  ui: { run: '実行', stop: '停止', restart: '再実行', save: '保存', load: '読込', code: 'コードを見る', blocks: 'ブロック', mode: 'ステップアップ' },
  blocks: {
    bc_event_setup: ['最初に1回', '開始時に setup を1回実行します。', 'キャラの初期位置を決めよう。'],
    bc_event_draw: ['毎フレーム', '画面を更新するたびに draw を実行します。', '移動命令を入れてみよう。'],
    bc_sprite_create: ['キャラを作る', '「{NAME}」を座標 ({X}, {Y}) に作ります。', 'サイズを倍にしてみよう。'],
    bc_sprite_move: ['キャラを動かす', '「{NAME}」を X方向に {DX}、Y方向に {DY} 動かします。', '負の数で逆方向に進もう。'],
    bc_draw_background: ['背景の色', '画面全体を {COLOR} で塗ります。', '毎フレームの先頭で前の絵を消そう。'],
    bc_draw_text: ['文字を書く', '「{TEXT}」を指定した座標に表示します。', '文字の色を変えてみよう。'],
    controls_repeat_ext: ['繰り返す', '指定した回数だけ実行します。', '回数を増やしてみよう。'],
    math_number: ['数値', '数値を指定します。', '数値を変えてみよう。'],
    text: ['文字列', '文字列を指定します。', '好きな言葉を入力しよう。'],
  },
}
export const messages: Record<DifficultyMode, typeof easy> = { easy, stepUp }
export const getMessages = (mode: DifficultyMode) => messages[mode]
