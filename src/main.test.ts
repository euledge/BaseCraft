import * as Blockly from 'blockly'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountBaseCraft } from './main'

let root: HTMLElement
let app: ReturnType<typeof mountBaseCraft>

beforeEach(() => {
  // jsdom には Blockly のラベル幅計測に必要な Canvas がない。
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (text: string) => ({ width: text.length * 8, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 4 }),
  } as CanvasRenderingContext2D)
  root = document.createElement('div')
  document.body.append(root)
  app = mountBaseCraft(root)
})

afterEach(() => {
  app?.dispose()
  root.remove()
  vi.restoreAllMocks()
})

function click(selector: string) {
  root.querySelector<HTMLButtonElement>(selector)!.click()
}

const code = () => root.querySelector('.bc-code-lines')?.textContent

it('スターターのコードを表示し、実行と停止でサンドボックスを作成・破棄する', () => {
  expect(code()).toContain('createCanvas(400, 400)')
  expect(code()).toContain('こんにちは！BaseCraft')
  expect(root.querySelector('iframe')).toBeNull()
  click('.bc-btn--run')
  const frame = root.querySelector('iframe')
  expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
  click('.bc-btn--stop')
  expect(root.querySelector('iframe')).toBeNull()
  click('.bc-btn--restart')
  expect(root.querySelector('iframe')).toBeInstanceOf(HTMLIFrameElement)
  app.dispose()
  expect(root.childElementCount).toBe(0)
})

it('モード往復でブロックとコメントの表記を切り替え、作品を保持する', () => {
  const initial = code()
  click('.bc-mode-toggle')
  expect(root.querySelector('.bc-btn--run')?.textContent).toBe('実行')
  expect(root.querySelector('.bc-blockly-container')?.textContent).toContain('最初に1回')
  expect(code()).toContain('// 最初に1回')
  expect(code()).toContain('こんにちは！BaseCraft')
  click('.bc-mode-toggle')
  expect(root.querySelector('.bc-btn--run')?.textContent).toBe('じっこう')
  expect(code()).toBe(initial)
})

it('実行後の編集をコードに反映し、再実行で変更通知を消す', async () => {
  const workspace = Blockly.getMainWorkspace()
  const [block] = workspace.getBlocksByType('bc_draw_text', false)
  const banner = root.querySelector<HTMLElement>('.bc-banner--dirty')!
  click('.bc-btn--run')
  expect(banner.hidden).toBe(true)
  block.setFieldValue('編集後', 'TEXT')
  await vi.waitFor(() => expect(code()).toContain('編集後'))
  expect(banner.hidden).toBe(false)
  click('.bc-btn--stop')
  click('.bc-btn--restart')
  expect(banner.hidden).toBe(true)
})

it('ブロックの選択に合わせて解説を表示する', async () => {
  const workspace = Blockly.getMainWorkspace()
  const [block] = workspace.getBlocksByType('bc_event_setup', false)
  Blockly.Events.fire(new Blockly.Events.Selected(null, block.id, workspace.id))
  await vi.waitFor(() => {
    expect(root.querySelector('.bc-explain-summary')?.textContent).toContain('スタート')
  })
})
