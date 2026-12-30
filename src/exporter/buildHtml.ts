import p5Raw from 'p5/lib/p5.min.js?raw'
import { DEFAULT_SPRITE_PRESETS } from '../assets/sprites'
import { buildGameApiScript } from '../runtime/gameApi'
import type { ProjectExportOptions } from '../types'

export const P5_VERSION = '1.11.13'
export const P5_CDN_URL = `https://cdn.jsdelivr.net/npm/p5@${P5_VERSION}/lib/p5.min.js`

export const P5_CDN_INTEGRITY =
  'sha384-+4pFSzqrHIcjFoiZQ8s1jUHqNylTGybto+iELDyMA+UQ0UhpTH0B92zF4Bg0mawP'

function standaloneScope(title: string, code: string): string {
  const key = JSON.stringify([title, code])
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(36)
}

export interface TouchPadTemplateParts {
  markup: string
  style: string
  script: string
}

export interface BuildStandaloneHtmlOptions extends ProjectExportOptions {
  title: string
  code: string
  /** テスト差し替え用（省略時は同梱の p5/lib/p5.min.js?raw を使用） */
  p5Source?: string
  /** touchPad: true のときに組み込むパッド部品（省略時は最小フォールバックまたは空） */
  touchPadParts?: TouchPadTemplateParts
}

export function escapeHtml(text: string): string {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function encodeCodeBase64(code: string): string {
  const bytes = new TextEncoder().encode(code)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function safeInlineScript(source: string): string {
  return source.replace(/<\/script/gi, '<\\/script')
}

function safeStyle(source: string): string {
  return source.replace(/<\/style/gi, '<\\/style')
}

export function buildStandaloneHtml(options: BuildStandaloneHtmlOptions): string {
  const title = escapeHtml(options.title.trim() || 'BaseCraft Game')
  const encodedCode = encodeCodeBase64(options.code)
  const gameApi = safeInlineScript(buildGameApiScript(DEFAULT_SPRITE_PRESETS))
  const touchPad = options.touchPad
    ? (options.touchPadParts ?? { markup: '', style: '', script: '' })
    : { markup: '', style: '', script: '' }

  const p5Load =
    options.variant === 'cdn'
      ? `<script src="${P5_CDN_URL}" integrity="${P5_CDN_INTEGRITY}" crossorigin="anonymous"></script>`
      : `<script>\n/*! p5.js v1.11.13 | LGPL-2.1 License | https://p5js.org */\n${safeInlineScript(options.p5Source ?? p5Raw)}\n</script>`

  return `<!doctype html><html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    html, body { margin: 0; min-height: 100%; background: #eef6ff; color: #24365e; font-family: system-ui, sans-serif; }
    .app { min-height: 100vh; display: grid; place-items: start center; align-content: start; gap: 8px; }
    .bar { width: min(400px, calc(100vw - 24px)); margin: 12px auto 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .bar h1 { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 18px; }
    .bar button { border: 0; border-radius: 999px; padding: 8px 12px; background: #24365e; color: white; cursor: pointer; }
    .game-stage { width: min(400px, calc(100vw - 24px)); aspect-ratio: 1; margin: 0 auto; border-radius: 12px; overflow: hidden; background: white; box-shadow: 0 4px 18px rgba(36,54,94,.12); }
    #game { width: 100%; height: 100%; }
    #game[role="status"] { display: grid; place-items: center; padding: 24px; text-align: center; line-height: 1.8; }
    #game canvas { width: 100% !important; height: 100% !important; display: block; touch-action: none; user-select: none; -webkit-user-select: none; }
${safeStyle(touchPad.style)}
  </style>
</head>
<body>
  <main class="app">
    <header class="bar">
      <h1>${title}</h1>
      <button id="restart" type="button">リスタート</button>
    </header>
    <section class="game-stage" aria-label="ゲーム">
      <div id="game" aria-label="${title}"></div>
    </section>
${touchPad.markup}
  </main>
  ${p5Load}
  <script>
window.__bcStandaloneScope = '${standaloneScope(options.title, options.code)}';
${gameApi}
  </script>
  ${touchPad.script ? `<script>\n${safeInlineScript(touchPad.script)}\n</script>` : ''}
  <script>
(() => {
  function showConnectionHelp() {
    if (typeof window.p5 === 'function') return;
    const stage = document.getElementById('game');
    stage.setAttribute('role', 'status');
    stage.textContent = 'インターネットにつないで ひらいてね。オフラインで あそぶときは『オフライン完結版』で かきだしてね';
  }
  if (typeof window.p5 !== 'function') {
    if (document.readyState === 'complete') showConnectionHelp();
    else window.addEventListener('load', showConnectionHelp, { once: true });
    return;
  }
  function boot() {
    const bytes = Uint8Array.from(atob('${encodedCode}'), char => char.charCodeAt(0));
    const code = new TextDecoder('utf-8').decode(bytes);
    const gameScript = document.createElement('script');
    gameScript.textContent = code;
    document.head.appendChild(gameScript);
    window.__baseCraftP5Instance = new window.p5(undefined, document.getElementById('game'));
  }
  // p5 dispatches p5Ready just before deciding whether to start a global instance.
  if (document.readyState === 'complete') boot();
  else window.addEventListener('p5Ready', boot, { once: true });
})();
  </script>
  <script>
(() => {
  const stopAllMedia = () => {
    window.BaseCraft?.devices?.stopAll?.();
    window.BaseCraft?.sound?.stopAll?.();
    window.BaseCraft?.speech?.stop?.();
  };
  window.addEventListener('error', stopAllMedia);
  window.addEventListener('unhandledrejection', stopAllMedia);
  window.addEventListener('pagehide', stopAllMedia);
  document.getElementById('restart')?.addEventListener('click', () => {
    stopAllMedia();
    location.reload();
  });
})();
  </script>
</body>
</html>`
}

export function buildStandaloneHtmlBlob(options: BuildStandaloneHtmlOptions): Blob {
  return new Blob([buildStandaloneHtml(options)], { type: 'text/html;charset=utf-8' })
}
