import { SAMPLE_GAMES } from './samples'
import { encodeCodeBase64, P5_CDN_URL } from './exporter'
import * as runtime from './runtime'
import * as Blockly from 'blockly'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createProjectData, loadLastProjectFromStorage } from './ui/project'
import { getStarterWorkspaceState } from './blocks'
import { mountBaseCraft } from './main'

let root: HTMLElement
let app: ReturnType<typeof mountBaseCraft>

beforeEach(() => {
  // jsdom には Blockly のラベル幅計測に必要な Canvas がない。
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (text: string) => ({
      width: text.length * 8,
      fontBoundingBoxAscent: 12,
      fontBoundingBoxDescent: 4,
    }),
  } as CanvasRenderingContext2D)
  root = document.createElement('div')
  document.body.append(root)
  vi.spyOn(runtime, 'createPreviewController')
  localStorage.clear()
  app = mountBaseCraft(root)
})

afterEach(() => {
  app?.dispose()
  root.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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

it('手編集 JS を実行し、下書きの再開と最新ブロックからの再生成ができる', async () => {
  const preview = vi.mocked(runtime.createPreviewController).mock.results[0].value
  const run = vi.spyOn(preview, 'run')
  const editor = root.querySelector<HTMLTextAreaElement>('.bc-js-editor')!
  click('[data-source-tab="js"]')
  expect(Blockly.getMainWorkspace().options.readOnly).toBe(true)
  const draft = 'function setup() { createCanvas(123, 123) }'
  editor.value = draft
  editor.dispatchEvent(new Event('input'))
  click('.bc-btn--run')
  expect(run).toHaveBeenCalledWith(draft, undefined)
  click('.bc-btn--stop')
  click('.bc-btn--restart')
  expect(run).toHaveBeenNthCalledWith(2, draft, undefined)
  click('.bc-btn--stop')
  click('.bc-btn--js-back')
  expect(root.querySelector<HTMLElement>('.bc-confirm-banner')!.hidden).toBe(false)
  click('.bc-btn--keep-draft')
  expect(Blockly.getMainWorkspace().options.readOnly).toBe(false)
  const [block] = Blockly.getMainWorkspace().getBlocksByType('bc_draw_text', false)
  block.setFieldValue('最新', 'TEXT')
  await vi.waitFor(() => expect(code()).toContain('最新'))
  click('[data-source-tab="js"]')
  expect(editor.value).toBe(draft)
  click('.bc-btn--js-reset')
  expect(editor.value).toContain('最新')
  expect(editor.value).not.toBe(draft)
})

it('かんたんに戻す前に確認し、確定後も専用ブロックを保持する', () => {
  click('.bc-mode-toggle')
  const workspace = Blockly.getMainWorkspace()
  const block = workspace.newBlock('bc_sprite_set_velocity')
  const id = block.id
  click('.bc-mode-toggle')
  const notice = root.querySelector<HTMLElement>('.bc-stepup-notice')!
  expect(notice.hidden).toBe(false)
  expect(root.querySelector('.bc-mode-toggle')?.textContent).toBe('ステップアップ')
  click('.bc-btn--stepup-confirm')
  expect(notice.hidden).toBe(true)
  expect(root.querySelector('.bc-mode-toggle')?.textContent).toBe('かんたん')
  expect(workspace.getBlockById(id)?.type).toBe('bc_sprite_set_velocity')
})

function remount(storage: Storage = localStorage) {
  app.dispose()
  app = mountBaseCraft(root, { storage })
}

function editDraft(value: string) {
  click('[data-source-tab="js"]')
  const editor = root.querySelector<HTMLTextAreaElement>('.bc-js-editor')!
  editor.value = value
  editor.dispatchEvent(new Event('input'))
  return editor
}

const pagehide = () => window.dispatchEvent(new Event('pagehide'))

it('ブロック編集とJS下書きを保存し、両方の編集モードを復元する', async () => {
  const [block] = Blockly.getMainWorkspace().getBlocksByType('bc_draw_text', false)
  block.setFieldValue('保存した文字', 'TEXT')
  await vi.waitFor(() => expect(root.querySelector('.bc-save-status--saving')).toBeTruthy())
  await vi.waitFor(() => expect(loadLastProjectFromStorage(localStorage)).toBeTruthy(), {
    timeout: 2000,
  })
  remount()
  expect(code()).toContain('保存した文字')
  vi.useFakeTimers()
  editDraft('// 下書き')
  vi.advanceTimersByTime(499)
  expect(loadLastProjectFromStorage(localStorage)?.jsSource).toBeNull()
  vi.advanceTimersByTime(1)
  vi.useRealTimers()
  remount()
  expect(Blockly.getMainWorkspace().options.readOnly).toBe(true)
  expect(root.querySelector<HTMLTextAreaElement>('.bc-js-editor')?.value).toBe('// 下書き')
  click('.bc-btn--js-back')
  click('.bc-btn--keep-draft')
  pagehide()
  remount()
  expect(Blockly.getMainWorkspace().options.readOnly).toBe(false)
  expect(code()).toContain('保存した文字')
  click('[data-source-tab="js"]')
  expect(root.querySelector<HTMLTextAreaElement>('.bc-js-editor')?.value).toBe('// 下書き')
})

it('容量不足を表示してJSの編集内容を保持する', () => {
  remount({
    ...localStorage,
    getItem: () => null,
    setItem() {
      throw new DOMException('full', 'QuotaExceededError')
    },
  })
  const editor = editDraft('// 未保存')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(root.querySelector('.bc-save-status--error')?.textContent).toContain('保存容量')
  expect(editor.value).toBe('// 未保存')
})

it('まとあてでモードとブロックを切り替え、ハイスコアを作品ごとに分ける', () => {
  const scores = vi.mocked(runtime.createPreviewController).mock.calls[0][2]!
  scores.onHighScoreUpdate!('points', 42)
  expect(scores.getInitialHighScores!().points).toBe(42)
  click('.bc-btn--run')
  click('[data-action="samples"]')
  const cards = Array.from(root.querySelectorAll('.bc-sample-card'))
  expect(cards).toHaveLength(SAMPLE_GAMES.length)
  cards
    .find((card) => card.textContent?.includes('まとあて'))!
    .querySelector<HTMLButtonElement>('.bc-btn--sample-load')!
    .click()
  expect(root.querySelector('iframe')).toBeNull()
  expect(root.querySelector('.bc-mode-toggle')?.textContent).toBe('ステップアップ')
  expect(Blockly.getMainWorkspace().getBlocksByType('bc_speech_say', false).length).toBeGreaterThan(
    0,
  )
  for (const api of ['BaseCraft.sound.play', 'BaseCraft.highScore', 'BaseCraft.speech.say']) {
    expect(code()).toContain(api)
  }
  expect(scores.getInitialHighScores!().points).toBeUndefined()
  pagehide()
  expect(loadLastProjectFromStorage(localStorage)?.meta.title).toBe('まとあて')
})

async function importJson(raw: string) {
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => raw }] })
  input.dispatchEvent(new Event('change'))
  await Promise.resolve()
}

it('不正JSONでは実行中の作品を保持し、正常JSONは別IDで実行せずに開く', async () => {
  const initial = code()
  click('.bc-btn--run')
  const frame = root.querySelector('iframe')
  click('[data-action="project"]')
  await importJson('{')
  expect(root.querySelector('.bc-project-feedback--error')).toBeTruthy()
  expect(code()).toBe(initial)
  expect(root.querySelector('iframe')).toBe(frame)
  const project = createProjectData({
    title: '読込作品',
    workspace: getStarterWorkspaceState(),
    mode: 'stepUp',
    sourceMode: 'js',
    jsSource: '// imported',
    exportOptions: { variant: 'offline', touchPad: false },
  })
  await importJson(JSON.stringify(project))
  expect(root.querySelector('.bc-project-feedback--ok')?.textContent).toContain('読み込みました')
  expect(root.querySelector('iframe')).toBeNull()
  expect(root.querySelector<HTMLTextAreaElement>('.bc-js-editor')?.value).toBe(project.jsSource)
  pagehide()
  const saved = loadLastProjectFromStorage(localStorage)!
  expect(saved.meta.id).not.toBe(project.meta.id)
  expect(saved.meta.title).toBe(project.meta.title)
  expect(saved.exportOptions).toEqual(project.exportOptions)
  expect(saved.mode).toBe('stepUp')
})

async function downloadHtml() {
  const create = vi.fn((_blob: Blob) => 'blob:game')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    },
  )
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.isConnected).toBe(true)
  })
  vi.useFakeTimers()
  click('.bc-btn--export-html')
  expect(link.mock.instances[0]).toMatchObject({
    isConnected: false,
    download: 'わたしのゲーム.html',
    href: 'blob:game',
  })
  expect(revoke).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1000)
  vi.useRealTimers()
  expect(revoke).toHaveBeenCalledWith('blob:game')
  expect(root.textContent).toContain('HTMLファイルを書き出しました')
  const blob = create.mock.calls[0][0]
  expect(blob).toBeInstanceOf(Blob)
  expect(blob.type).toContain('text/html')
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

it('HTML書出の設定を自動保存・復元し、最新ブロックをパッド付きオフライン版にする', async () => {
  click('[data-action="export"]')
  click('.bc-export-radio[value="offline"]')
  click('.bc-export-checkbox')
  await vi.waitFor(
    () =>
      expect(loadLastProjectFromStorage(localStorage)?.exportOptions).toEqual({
        variant: 'offline',
        touchPad: false,
      }),
    { timeout: 2000 },
  )
  remount()
  click('[data-action="export"]')
  expect(root.querySelector('.bc-export-radio:checked')).toHaveProperty('value', 'offline')
  expect(root.querySelector('.bc-export-checkbox')).toHaveProperty('checked', false)
  click('.bc-export-checkbox')
  Blockly.getMainWorkspace()
    .getBlocksByType('bc_draw_text', false)[0]
    .setFieldValue('書出直前', 'TEXT')
  const html = await downloadHtml()
  expect(html).not.toContain(P5_CDN_URL)
  expect(html).toContain('data-bc-touchpad="true"')
  const encoded = html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)![1]
  expect(
    new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))),
  ).toContain('書出直前')
  expect(loadLastProjectFromStorage(localStorage)?.exportOptions).toEqual({
    variant: 'offline',
    touchPad: true,
  })
})

it('JS編集中は下書きをパッドなしのCDN版に書き出す', async () => {
  const draft = 'function setup() { createCanvas(123, 456) }'
  editDraft(draft)
  click('[data-action="export"]')
  click('.bc-export-radio[value="offline"]')
  click('.bc-export-radio[value="cdn"]')
  click('.bc-export-checkbox')
  const html = await downloadHtml()
  expect(html).toContain(P5_CDN_URL)
  expect(html).not.toContain('data-bc-touchpad="true"')
  expect(html).toContain(encodeCodeBase64(draft))
  expect(loadLastProjectFromStorage(localStorage)?.exportOptions).toEqual({
    variant: 'cdn',
    touchPad: false,
  })
})

it.each(['restart', 'run'])('実行中に停止を挟まず %s で再実行する', (action) => {
  click('.bc-btn--run')
  const frame = root.querySelector('iframe')!
  const runId = frame.srcdoc.match(/const runId = "([^"]+)"/)![1]
  for (const type of ['READY', 'STARTED']) {
    window.dispatchEvent(
      new MessageEvent('message', {
        source: frame.contentWindow,
        data: { version: 1, runId, type },
      }),
    )
  }
  expect(root.querySelector('.bc-badge')?.textContent).toBe('じっこうちゅう')
  click('.bc-btn--' + action)
  expect(root.querySelector('iframe')).toBeTruthy()
  expect(root.querySelector('iframe')).not.toBe(frame)
})

it('ステップアップでは構文エラーに例外名を表示する', () => {
  click('.bc-mode-toggle')
  click('[data-source-tab="js"]')
  const editor = root.querySelector<HTMLTextAreaElement>('.bc-js-editor')!
  editor.value = 'const ='
  editor.dispatchEvent(new Event('input'))
  click('.bc-btn--run')
  expect(root.querySelector('.bc-error-title')?.textContent).toContain('（SyntaxError）')
})

it('センサー稼働時にテストパネルを表示し、停止時に入力を消す', async () => {
  vi.stubGlobal('DeviceOrientationEvent', class {})
  vi.stubGlobal('DeviceMotionEvent', class {})
  const options = vi.mocked(runtime.createPreviewController).mock.calls[0][2]!
  const panel = root.querySelector<HTMLElement>('.bc-sensor-panel')!
  expect(panel.hidden).toBe(true)
  click('.bc-mode-toggle')
  expect(panel.textContent).toContain('センサー・カメラ テスト')
  click('.bc-btn--run')
  options.deviceBridge!.handleRequest('sensor', 'start')
  await vi.waitFor(() => expect(panel.hidden).toBe(false))
  const slider = panel.querySelector('input')!
  const simulate = vi.spyOn(options.deviceBridge!, 'setSimulatedInput')
  slider.value = '45'
  slider.dispatchEvent(new Event('input'))
  expect(simulate).toHaveBeenCalledWith({ tiltLR: 45 })
  click('.bc-btn--stop')
  expect(panel.hidden).toBe(true)
  expect(slider.value).toBe('0')
})

it('マイク稼働時に音量だけを表示し、停止時にパネルを閉じる', () => {
  const options = vi.mocked(runtime.createPreviewController).mock.calls[0][2]!
  click('.bc-btn--run')
  options.onDeviceActiveChange!({
    mic: true,
    camera: false,
    sensor: false,
    sensorPermissionPending: false,
    notice: null,
  })
  const panel = root.querySelector<HTMLElement>('.bc-sensor-panel')!
  expect(panel.hidden).toBe(false)
  expect(panel.querySelectorAll('.bc-sensor-row:not([hidden])')).toHaveLength(1)
  expect(panel.querySelector('.bc-sensor-row:not([hidden])')?.textContent).toContain('マイク音量')
  click('.bc-btn--stop')
  expect(panel.hidden).toBe(true)
})

it('カメラ同意ゲートを表示し、拒否・許可・作品切替を扱う', async () => {
  const options = vi.mocked(runtime.createPreviewController).mock.calls[0][2]!
  const denied = options.confirmDeviceAccess!('camera')
  const banner = root.querySelector<HTMLElement>('.bc-consent-banner')!
  expect(banner.hidden).toBe(false)
  click('.bc-btn--consent-deny')
  await expect(denied).resolves.toBe(false)

  const allowed = options.confirmDeviceAccess!('mic')
  expect(root.querySelector<HTMLElement>('.bc-consent-banner')!.hidden).toBe(false)
  click('.bc-btn--consent-allow')
  await expect(allowed).resolves.toBe(true)
  await expect(options.confirmDeviceAccess!('mic')).resolves.toBe(true)

  click('[data-action="samples"]')
  const cards = root.querySelectorAll<HTMLButtonElement>('.bc-sample-card')
  cards[0].querySelector<HTMLButtonElement>('.bc-btn--sample-load')!.click()
  const afterSwitch = options.confirmDeviceAccess!('mic')
  await vi.waitFor(() =>
    expect(root.querySelector<HTMLElement>('.bc-consent-banner')!.hidden).toBe(false),
  )
  click('.bc-btn--consent-deny')
  await expect(afterSwitch).resolves.toBe(false)
})

it('pagehideでプレビューと全デバイスを停止する', () => {
  const preview = vi.mocked(runtime.createPreviewController).mock.results[0].value
  const options = vi.mocked(runtime.createPreviewController).mock.calls[0][2]!
  const stopPreview = vi.spyOn(preview, 'stop')
  const stopDevices = vi.spyOn(options.deviceBridge!, 'stopAll')
  pagehide()
  expect(stopPreview).toHaveBeenCalled()
  expect(stopDevices).toHaveBeenCalled()
})
