import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as Blockly from 'blockly'
import { describe, expect, it } from 'vitest'
import { registerBaseCraftBlocks } from '../blocks'
import { generateProgram } from '../generators'
import { cloneSampleWorkspace, SAMPLE_GAMES } from '../samples'
import {
  P5_CDN_URL,
  P5_CDN_INTEGRITY,
  buildStandaloneHtml,
  buildStandaloneHtmlBlob,
  encodeCodeBase64,
  escapeHtml,
  P5_VERSION,
} from './buildHtml'

function decodeBase64(code: string): string {
  const binary = atob(code)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}

function sampleCode(sample: (typeof SAMPLE_GAMES)[number]): string {
  registerBaseCraftBlocks(sample.mode)
  const workspace = new Blockly.Workspace()
  try {
    const state = cloneSampleWorkspace(sample)
    Blockly.serialization.workspaces.load(state, workspace)
    return generateProgram(workspace, sample.mode).code
  } finally {
    workspace.dispose()
  }
}

describe('standalone HTML escaping', () => {
  it('escapes HTML text', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;')
  })

  it('round-trips Unicode and script-looking code through UTF-8 Base64', () => {
    const code = 'const s = "こんにちは⭐";\n</script><img src=x onerror=1>'
    const encoded = encodeCodeBase64(code)
    expect(decodeBase64(encoded)).toBe(code)
  })

  it('builds safe HTML for a malicious title and code', () => {
    const html = buildStandaloneHtml({
      variant: 'offline',
      touchPad: false,
      title: '<script>alert(1)</script>',
      code: '</script><img src=x onerror=1>',
      p5Source: 'window.p5 = function () {};',
    })
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<title><script>')
    expect(html).not.toContain('<h1><script>')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).not.toContain('gameScript.textContent = code;\\n</script>')
    expect(decodeBase64(html.match(/atob\('([^']+)'\)/)?.[1] ?? '')).toBe(
      '</script><img src=x onerror=1>',
    )
  })
})

describe('standalone HTML variants', () => {
  it.each(SAMPLE_GAMES)(
    '$id generates structure for both variants and touch-pad states',
    (sample) => {
      const code = sampleCode(sample)
      for (const variant of ['cdn', 'offline'] as const) {
        for (const touchPad of [true, false]) {
          const html = buildStandaloneHtml({
            variant,
            touchPad,
            title: sample.title,
            code,
            p5Source: 'window.p5 = function () {}; /* test p5 */',
            touchPadParts: {
              markup: '<div id="test-touch-pad">pad</div>',
              style: '#test-touch-pad { display:block; }',
              script: 'window.touchPadReady = true;',
            },
          })
          expect(html).toMatch(/^<!doctype html><html lang="ja">/)
          expect(html).toContain('<meta charset="utf-8">')
          expect(html).toContain('width=device-width')
          expect(html).toContain('<div id="game"')
          expect(html).toContain('id="restart"')
          expect(html).toContain(decodeBase64(encodeCodeBase64(code)) ? 'atob(' : 'never')
          expect(html).toContain("new window.p5(undefined, document.getElementById('game'))")
          expect(html).toContain('BaseCraft')
          expect(html).toContain('window.BaseCraft?.devices?.stopAll?.()')
          expect(html).toContain("window.addEventListener('pagehide', stopAllMedia)")
          expect(html).toContain("window.addEventListener('error', stopAllMedia)")
          expect(html).toContain("window.addEventListener('unhandledrejection', stopAllMedia)")
          expect(html).toContain('window.BaseCraft?.devices?.stopAll?.()')
          expect(html).toContain('window.BaseCraft?.sound?.stopAll?.()')
          expect(html).toContain('window.BaseCraft?.speech?.stop?.()')
          expect(html).toContain("document.getElementById('restart')")
          expect(html).toContain('location.reload()')
          expect(html).toContain(touchPad ? 'id="test-touch-pad"' : 'BaseCraft')
          expect(html).not.toContain(
            touchPad ? 'NEVER_MATCH_THIS_SENTINEL' : 'NEVER_MATCH_THIS_SENTINEL',
          )
        }
      }
    },
  )

  it('includes the fixed CDN URL and connection guidance', () => {
    const html = buildStandaloneHtml({
      variant: 'cdn',
      touchPad: false,
      title: 'CDN game',
      code: 'function setup() {}',
    })
    expect(html).toContain(P5_CDN_URL)
    expect(P5_CDN_URL).toContain(`p5@${P5_VERSION}`)
    expect(html).toContain('インターネットにつないで ひらいてね')
  })

  it('embeds p5 offline and contains no external script or stylesheet URL', () => {
    const html = buildStandaloneHtml({
      variant: 'offline',
      touchPad: false,
      title: 'Offline game',
      code: 'function setup() {}',
      p5Source: 'window.p5 = function () {}; </script><script>bad',
    })
    expect(html).not.toMatch(/<script[^>]+src=["']http/i)
    expect(html).not.toMatch(/<link[^>]+href=["']http/i)
    expect(html).toContain('p5.js v1.11.13')
    expect(html).toContain('LGPL-2.1 License')
    expect(html).not.toContain('</script><script>bad')
  })

  it('returns a UTF-8 text/html Blob', () => {
    const blob = buildStandaloneHtmlBlob({
      variant: 'offline',
      touchPad: false,
      title: 'Blob',
      code: 'こんにちは',
      p5Source: 'window.p5 = function () {};',
    })
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('text/html;charset=utf-8')
  })
})

describe('standalone startup', () => {
  const options = {
    variant: 'cdn',
    touchPad: false,
    title: '作品',
    code: 'function setup() {}',
  } as const
  const html = buildStandaloneHtml(options)
  const startup = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find((match) =>
    match[1].includes('gameScript.textContent'),
  )![1]

  it('pins the CDN script to the installed bytes', () => {
    const bytes = readFileSync('node_modules/p5/lib/p5.min.js')
    expect(P5_CDN_INTEGRITY).toBe('sha384-' + createHash('sha384').update(bytes).digest('base64'))
    expect(html).toContain(
      `src="${P5_CDN_URL}" integrity="${P5_CDN_INTEGRITY}" crossorigin="anonymous"`,
    )
  })

  it('sizes the stage and keeps touch drags inside the canvas', () => {
    expect(html).toMatch(/\.app {[^}]*align-content: start; gap: 8px;/)
    expect(html).toContain('#game { width: 100%; height: 100%; }')
    expect(html).toMatch(
      /#game canvas {[^}]*touch-action: none; user-select: none; -webkit-user-select: none;/,
    )
  })

  it('scopes scores by both title and program across export variants', () => {
    const scope = (source: string) => source.match(/window\.__bcStandaloneScope = '(\w+)'/)?.[1]
    expect(scope(html)).toBeTruthy()
    expect(scope(html)).toBe(
      scope(buildStandaloneHtml({ ...options, variant: 'offline', p5Source: '' })),
    )
    expect(scope(html)).not.toBe(scope(buildStandaloneHtml({ ...options, title: '別作品' })))
    expect(scope(html)).not.toBe(scope(buildStandaloneHtml({ ...options, code: '' })))
  })

  function simulate(readyState: string, available = true) {
    const stage = { textContent: '', setAttribute() {} }
    const mounts: unknown[] = []
    const scripts: string[] = []
    class P5 {
      static instance?: P5
      constructor(sketch: unknown, target: unknown) {
        expect(sketch).toBeUndefined()
        expect(scripts).toEqual([options.code])
        mounts.push(target)
        P5.instance = this
      }
    }
    const window = Object.assign(new EventTarget(), { p5: available ? P5 : undefined })
    const document = {
      readyState,
      getElementById: (id: string) => (id === 'game' ? stage : null),
      createElement: () => ({}),
      head: { appendChild: (script: HTMLScriptElement) => scripts.push(script.textContent!) },
    }
    runInNewContext(startup, { window, document, atob, TextDecoder })
    return { window, document, stage, scripts, mounts, P5 }
  }

  it('registers the sketch after the duplicate check and before p5 auto-start', () => {
    const { window, document, stage, scripts, mounts, P5 } = simulate('loading')
    expect(scripts).toEqual([])
    document.readyState = 'complete'
    window.dispatchEvent(new Event('load'))
    // An earlier global instance would trigger the duplicate import warning here.
    expect(P5.instance).toBeUndefined()
    window.dispatchEvent(new Event('p5Ready'))
    expect(P5.instance).toBeDefined()
    window.dispatchEvent(new Event('p5Ready'))
    expect(mounts).toHaveLength(1)
    expect(mounts[0]).toBe(stage)
  })

  it('boots immediately in a complete document', () => {
    const { mounts, stage } = simulate('complete')
    expect(mounts).toEqual([stage])
  })

  it('shows connection help in the stage when the CDN fails', () => {
    const { window, stage, scripts } = simulate('loading', false)
    window.dispatchEvent(new Event('load'))
    expect(stage.textContent).toContain('インターネットにつないで')
    expect(scripts).toEqual([])
  })
})
