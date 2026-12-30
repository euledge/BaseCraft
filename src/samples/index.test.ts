import * as Blockly from 'blockly'
import { parse } from 'acorn'
import { expect, it, vi } from 'vitest'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import { countStepUpBlocksInState, getKnownBlockTypes, registerBaseCraftBlocks } from '../blocks'
import { generateProgram } from '../generators'
import { buildGameApiScript } from '../runtime/gameApi'
import { cloneSampleWorkspace, getSampleGame, SAMPLE_GAMES, type SampleGame } from './index'

function compile(sample: SampleGame) {
  registerBaseCraftBlocks(sample.mode)
  const ws = new Blockly.Workspace()
  try {
    const state = JSON.parse(JSON.stringify(sample.workspace))
    Blockly.serialization.workspaces.load(state, ws)
    const known = getKnownBlockTypes()
    for (const block of ws.getAllBlocks(false)) expect(known.has(block.type), block.type).toBe(true)
    const { code, diagnostics } = generateProgram(ws, sample.mode)
    expect(diagnostics).toEqual([])
    parse(code, { ecmaVersion: 'latest' })
    return code
  } finally {
    ws.dispose()
  }
}

function run(sample: SampleGame) {
  let now = 0
  const window = new EventTarget()
  const toast = {
    style: { cssText: '' },
    setAttribute() {},
    remove() {},
    textContent: '',
  }
  Object.assign(window, {
    document: {
      createElement: () => ({ ...toast, style: { cssText: '' } }),
      body: { append() {} },
      querySelector: () => null,
    },
    localStorage: {
      getItem: () => null,
      setItem: () => undefined,
    },
  })
  const text = vi.fn()
  const createCanvas = vi.fn()
  const p5 = {
    window,
    performance: { now: () => now },
    Image: class {},
    text,
    createCanvas,
    CENTER: 'center',
    LEFT: 'left',
    push() {},
    pop() {},
    textAlign() {},
    textSize() {},
    fill() {},
    noStroke() {},
    background() {},
  }
  const script =
    buildGameApiScript(DEFAULT_SPRITE_PRESETS) +
    '\nconst BaseCraft = window.BaseCraft;\n' +
    compile(sample) +
    '\nreturn {setup, draw, ...BaseCraft}'
  const game = new Function(...Object.keys(p5), script)(...Object.values(p5))
  game.sound.play = vi.fn()
  game.speech.say = vi.fn()
  game.setup()
  expect(createCanvas).toHaveBeenCalledWith(400, 400)
  function frames(count: number) {
    for (let i = 0; i < count; i++) {
      now += 16
      game.draw()
    }
  }
  function press(key: string) {
    for (const type of ['keydown', 'keyup'])
      window.dispatchEvent(Object.assign(new Event(type), { key }))
  }
  return {
    game,
    text,
    frames,
    press,
    expire() {
      now = 30000
      frames(1)
    },
  }
}

it.each(SAMPLE_GAMES)('$id loads, generates and runs in its advertised mode', (sample) => {
  expect(getSampleGame(sample.id)).toBe(sample)
  const copy = cloneSampleWorkspace(sample)
  expect(copy).toEqual(sample.workspace)
  expect(copy.blocks).not.toBe(sample.workspace.blocks)
  const advanced = sample.mode === 'stepUp'
  expect(sample.mode).toBe(advanced ? 'stepUp' : 'easy')
  expect(countStepUpBlocksInState(sample.workspace) > 0).toBe(advanced)
  const { game, frames } = run(sample)
  expect(game.timer.remaining()).toBe(sample.id === 'star-dodge' ? 20 : 30)
  frames(5)
})

it('catches apples, resets misses and stops at timeout', () => {
  const { game, frames, expire } = run(getSampleGame('apple-catch')!)
  frames(100)
  expect(game.score.get()).toBe(1)
  game.sprites.setPos('apple', 30, 380)
  frames(1)
  expect(game.sprites.getPos('apple', 'y')).toBe(18)
  expect(game.score.get()).toBe(1)
  expire()
  frames(3)
  expect(game.sprites.getPos('apple', 'y')).toBe(18)
})

it('keeps a loss distinct from surviving the timer', () => {
  const sample = getSampleGame('star-dodge')!
  const { game, text, frames, expire } = run(sample)
  game.sprites.setPos('star3', 200, 340)
  frames(2)
  expire()
  expect(text).toHaveBeenCalledWith('ゲームオーバー', 120, 200)
  expect(text.mock.calls.flat()).not.toContain('クリア！')
  const win = run(sample)
  win.expire()
  expect(win.text.mock.calls.flat()).toContain('クリア！')
})

it('fires, saves and displays the best score, then announces once and stops', () => {
  const { game, text, frames, press, expire } = run(getSampleGame('target-shooter')!)
  game.sprites.setPos('target', 115, 100)
  press(' ')
  frames(30)
  expect(game.sound.play.mock.calls.map(([effect]: string[]) => effect)).toEqual(['jump', 'hit'])
  expect(game.score.get()).toBe(1)
  expect(game.highScore.get()).toBe(1)
  expect(text).toHaveBeenCalledWith('スコア 1', 160, 30)
  expire()
  const x = game.sprites.getPos('target', 'x')
  press(' ')
  frames(5)
  expect(game.sprites.getPos('target', 'x')).toBe(x)
  expect(game.sprites.get('ball')).toBeUndefined()
  expect(game.speech.say).toHaveBeenCalledTimes(1)
})

it('uses pointer/touch and variable-based high-score display in the target shooter', () => {
  const sample = getSampleGame('target-shooter')!
  const code = compile(sample)
  expect(code).toContain('BaseCraft.input.pointerDown()')
  expect(code).toContain('BaseCraft.input.pointerX()')
  expect(code).toContain('BaseCraft.input.onPointerPressed')
  expect(code).toContain('BaseCraft.highScore.get')
  expect(code).toContain('BaseCraft.highScore.save')
  expect(code).not.toContain('今回の点')
  expect(code).not.toMatch(/highScore\.get\(\)[\s\S]*score\.set/)
})

it('includes a sensor adventure as the fourth step-up sample', () => {
  expect(SAMPLE_GAMES).toHaveLength(4)
  const sample = getSampleGame('sensor-adventure')!
  expect(sample.title).toBe('声と傾きの宇宙キャッチ')
  expect(sample.titleEasy).toBe('こえとかたむきの うちゅうキャッチ')
  expect(sample.previewPresetId).toBe('alien')
  expect(sample.mode).toBe('stepUp')
  const code = compile(sample)
  expect(code).toContain('BaseCraft.sensor.start();')
  expect(code).toContain('BaseCraft.mic.start();')
  expect(code).toContain('BaseCraft.camera.start();')
  expect(code).toContain('BaseCraft.sensor.tilt("lr")')
  expect(code).toContain('BaseCraft.mic.isLoud(15)')
  expect(code).toContain('BaseCraft.camera.motion()')
  expect(code).toContain('BaseCraft.camera.motion()')
  expect(code).toContain('BaseCraft.sensor.isShaken()')
  expect(code).toContain('BaseCraft.camera.stop();')
  expect(code).toContain('fill("#ffe082");')
  expect(code).toContain('fill("#e0ecff");')
  expect(code).toContain('かたむき・←→でいどう／こえ・スペースでジャンプ')
})

it('moves, boosts, catches stars and stops the camera in sensor adventure', () => {
  const sample = getSampleGame('sensor-adventure')!
  const { game, frames, expire, text } = run(sample)
  game.sensor.tilt = vi.fn(() => 18)
  game.sensor.isShaken = vi.fn(() => false)
  game.mic.isLoud = vi.fn(() => true)
  game.camera.motion = vi.fn(() => 0)
  game.camera.stop = vi.fn()

  const startX = game.sprites.getPos('alien', 'x')
  const startY = game.sprites.getPos('alien', 'y')
  frames(1)
  expect(game.sprites.getPos('alien', 'x')).toBe(startX + 1.8)
  expect(game.sprites.getPos('alien', 'y')).toBe(startY - 5)

  game.sprites.setPos('star', game.sprites.getPos('alien', 'x'), game.sprites.getPos('alien', 'y'))
  frames(1)
  expect(game.score.get()).toBe(1)
  expect(game.sound.play.mock.calls.map(([effect]: string[]) => effect)).toContain('coin')

  expire()
  frames(5)
  expect(text).toHaveBeenCalledWith('タイムアップ！', 120, 200)
  expect(text).toHaveBeenCalledWith('かたむき・←→でいどう／こえ・スペースでジャンプ', 8, 380)
  expect(game.camera.stop).toHaveBeenCalledTimes(1)
})
