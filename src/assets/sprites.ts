export interface SpritePreset {
  id: string
  labelEasy: string
  labelStepUp: string
  fallbackEmoji: string
  svg: string
  dataUri: string
}

interface RawSpritePreset {
  id: string
  labelEasy: string
  labelStepUp: string
  fallbackEmoji: string
  svg: string
}

function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`
}

const RAW_SPRITE_PRESETS: readonly RawSpritePreset[] = [
  {
    id: 'cat',
    labelEasy: 'ねこ',
    labelStepUp: 'ネコ',
    fallbackEmoji: '🐱',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M46 47 C56 46 58 34 52 29" fill="none" stroke="#ff9633" stroke-width="6" stroke-linecap="round"/>
  <path d="M46 47 C56 46 58 34 52 29" fill="none" stroke="#4a2c18" stroke-width="2.2" stroke-linecap="round"/>
  <ellipse cx="31" cy="46" rx="14" ry="11" fill="#ff9633" stroke="#4a2c18" stroke-width="2.4"/>
  <ellipse cx="31" cy="48" rx="8" ry="7" fill="#fff4dc"/>
  <ellipse cx="22" cy="54" rx="5.5" ry="3.5" fill="#fff4dc" stroke="#4a2c18" stroke-width="2.2"/>
  <ellipse cx="40" cy="54" rx="5.5" ry="3.5" fill="#fff4dc" stroke="#4a2c18" stroke-width="2.2"/>
  <polygon points="15,24 12,8 26,16" fill="#ff9633" stroke="#4a2c18" stroke-width="2.4" stroke-linejoin="round"/>
  <polygon points="16.5,21 15,12 23,16.5" fill="#ffb8c6"/>
  <polygon points="47,24 50,8 36,16" fill="#ff9633" stroke="#4a2c18" stroke-width="2.4" stroke-linejoin="round"/>
  <polygon points="45.5,21 47,12 39,16.5" fill="#ffb8c6"/>
  <ellipse cx="31" cy="28" rx="18" ry="15" fill="#ff9633" stroke="#4a2c18" stroke-width="2.4"/>
  <path d="M27 14 L29 19 M31 13 L31 19 M35 14 L33 19" stroke="#d96b14" stroke-width="2.2" stroke-linecap="round"/>
  <ellipse cx="31" cy="34" rx="11" ry="7.5" fill="#fff4dc"/>
  <ellipse cx="23.5" cy="26.5" rx="3.3" ry="4" fill="#ffffff" stroke="#4a2c18" stroke-width="1.8"/>
  <circle cx="24" cy="27" r="2.1" fill="#2d1b10"/>
  <circle cx="24.8" cy="25.8" r="0.9" fill="#ffffff"/>
  <ellipse cx="38.5" cy="26.5" rx="3.3" ry="4" fill="#ffffff" stroke="#4a2c18" stroke-width="1.8"/>
  <circle cx="38" cy="27" r="2.1" fill="#2d1b10"/>
  <circle cx="38.8" cy="25.8" r="0.9" fill="#ffffff"/>
  <ellipse cx="18.5" cy="31.5" rx="3" ry="1.8" fill="#ff8aa1" opacity="0.75"/>
  <ellipse cx="43.5" cy="31.5" rx="3" ry="1.8" fill="#ff8aa1" opacity="0.75"/>
  <polygon points="29,31 33,31 31,33.5" fill="#ff6b8b"/>
  <path d="M26.5 34.5 Q29 37.5 31 34.8 Q33 37.5 35.5 34.5" fill="none" stroke="#4a2c18" stroke-width="2" stroke-linecap="round"/>
  <path d="M10 29 L18 30 M10 33 L18 33 M52 29 L44 30 M52 33 L44 33" stroke="#4a2c18" stroke-width="1.8" stroke-linecap="round"/>
</svg>`,
  },
  {
    id: 'dog',
    labelEasy: 'いぬ',
    labelStepUp: 'イヌ',
    fallbackEmoji: '🐶',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <ellipse cx="32" cy="48" rx="13.5" ry="10.5" fill="#d99a5b" stroke="#4a2c18" stroke-width="2.4"/>
  <ellipse cx="32" cy="50" rx="7.5" ry="6.5" fill="#fff5e4"/>
  <path d="M21 40 Q32 45 43 40" fill="none" stroke="#ef476f" stroke-width="4.2" stroke-linecap="round"/>
  <circle cx="32" cy="44" r="3" fill="#ffd166" stroke="#4a2c18" stroke-width="1.6"/>
  <ellipse cx="14" cy="28" rx="6" ry="11" transform="rotate(14 14 28)" fill="#a86832" stroke="#4a2c18" stroke-width="2.4"/>
  <ellipse cx="50" cy="28" rx="6" ry="11" transform="rotate(-14 50 28)" fill="#a86832" stroke="#4a2c18" stroke-width="2.4"/>
  <ellipse cx="32" cy="27" rx="17" ry="14.5" fill="#d99a5b" stroke="#4a2c18" stroke-width="2.4"/>
  <ellipse cx="32" cy="32.5" rx="11.5" ry="8" fill="#fff5e4"/>
  <circle cx="24.5" cy="25" r="2.8" fill="#2d1b10"/>
  <circle cx="25.4" cy="24" r="1" fill="#ffffff"/>
  <circle cx="39.5" cy="25" r="2.8" fill="#2d1b10"/>
  <circle cx="40.4" cy="24" r="1" fill="#ffffff"/>
  <ellipse cx="19.5" cy="30" rx="2.8" ry="1.6" fill="#ff94a8" opacity="0.7"/>
  <ellipse cx="44.5" cy="30" rx="2.8" ry="1.6" fill="#ff94a8" opacity="0.7"/>
  <ellipse cx="32" cy="29.5" rx="3.8" ry="2.6" fill="#3a2314"/>
  <ellipse cx="31" cy="28.7" rx="1.2" ry="0.7" fill="#ffffff" opacity="0.65"/>
  <path d="M29.5 34 Q32 39 34.5 34 Z" fill="#ff6b8b" stroke="#4a2c18" stroke-width="1.5"/>
  <path d="M27.5 33 Q30 35.8 32 33.2 Q34 35.8 36.5 33" fill="none" stroke="#4a2c18" stroke-width="2" stroke-linecap="round"/>
</svg>`,
  },
  {
    id: 'robot',
    labelEasy: 'ロボット',
    labelStepUp: 'ロボット',
    fallbackEmoji: '🤖',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <line x1="32" y1="14" x2="32" y2="7" stroke="#263859" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="32" cy="6.5" r="3.6" fill="#ff595e" stroke="#263859" stroke-width="2"/>
  <rect x="20" y="40" width="24" height="16" rx="5" fill="#5bc0eb" stroke="#263859" stroke-width="2.4"/>
  <rect x="25" y="44" width="14" height="8" rx="2.5" fill="#e0f7ff" stroke="#263859" stroke-width="1.8"/>
  <circle cx="29" cy="48" r="1.8" fill="#ff595e"/>
  <circle cx="35" cy="48" r="1.8" fill="#8ac926"/>
  <rect x="11" y="42" width="7" height="11" rx="3.5" fill="#9bc9e8" stroke="#263859" stroke-width="2.2"/>
  <rect x="46" y="42" width="7" height="11" rx="3.5" fill="#9bc9e8" stroke="#263859" stroke-width="2.2"/>
  <rect x="23" y="55" width="6" height="5" rx="2" fill="#263859"/>
  <rect x="35" y="55" width="6" height="5" rx="2" fill="#263859"/>
  <rect x="11" y="21" width="5" height="10" rx="2" fill="#ffd166" stroke="#263859" stroke-width="2"/>
  <rect x="48" y="21" width="5" height="10" rx="2" fill="#ffd166" stroke="#263859" stroke-width="2"/>
  <rect x="15" y="13" width="34" height="26" rx="7" fill="#5bc0eb" stroke="#263859" stroke-width="2.4"/>
  <rect x="20" y="18" width="24" height="16" rx="4" fill="#1d2d44" stroke="#263859" stroke-width="1.8"/>
  <circle cx="26.5" cy="25" r="3" fill="#4ef3e3"/>
  <circle cx="37.5" cy="25" r="3" fill="#4ef3e3"/>
  <circle cx="27.5" cy="24" r="1" fill="#ffffff"/>
  <circle cx="38.5" cy="24" r="1" fill="#ffffff"/>
  <path d="M27 30.5 Q32 33.5 37 30.5" fill="none" stroke="#4ef3e3" stroke-width="2" stroke-linecap="round"/>
</svg>`,
  },
  {
    id: 'alien',
    labelEasy: 'うちゅうじん',
    labelStepUp: '宇宙人',
    fallbackEmoji: '👽',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M23 16 Q18 8 15 9" fill="none" stroke="#31572c" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="15" cy="9" r="3.4" fill="#a7f05c" stroke="#31572c" stroke-width="2"/>
  <path d="M41 16 Q46 8 49 9" fill="none" stroke="#31572c" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="49" cy="9" r="3.4" fill="#a7f05c" stroke="#31572c" stroke-width="2"/>
  <path d="M21 40 Q32 36 43 40 L46 55 Q32 59 18 55 Z" fill="#8338ec" stroke="#31572c" stroke-width="2.4" stroke-linejoin="round"/>
  <circle cx="32" cy="48" r="4" fill="#ffd166" stroke="#31572c" stroke-width="1.8"/>
  <ellipse cx="32" cy="27" rx="18" ry="14" fill="#9ef01a" stroke="#31572c" stroke-width="2.4"/>
  <ellipse cx="24" cy="26" rx="4.5" ry="5.5" fill="#1b263b"/>
  <ellipse cx="40" cy="26" rx="4.5" ry="5.5" fill="#1b263b"/>
  <circle cx="25.5" cy="24.2" r="1.7" fill="#ffffff"/>
  <circle cx="41.5" cy="24.2" r="1.7" fill="#ffffff"/>
  <circle cx="22.8" cy="28" r="0.8" fill="#ffffff"/>
  <circle cx="38.8" cy="28" r="0.8" fill="#ffffff"/>
  <path d="M27 34 Q32 38 37 34" fill="none" stroke="#31572c" stroke-width="2.2" stroke-linecap="round"/>
  <ellipse cx="18" cy="31" rx="2.5" ry="1.4" fill="#ff758f" opacity="0.65"/>
  <ellipse cx="46" cy="31" rx="2.5" ry="1.4" fill="#ff758f" opacity="0.65"/>
</svg>`,
  },
  {
    id: 'rocket',
    labelEasy: 'ロケット',
    labelStepUp: 'ロケット',
    fallbackEmoji: '🚀',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M26 48 Q32 62 38 48 Z" fill="#ff7b00" stroke="#4a2511" stroke-width="2" stroke-linejoin="round"/>
  <path d="M29 48 Q32 56 35 48 Z" fill="#ffe066"/>
  <path d="M21 36 L11 47 L22 45 Z" fill="#ef476f" stroke="#263859" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M43 36 L53 47 L42 45 Z" fill="#ef476f" stroke="#263859" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M32 7 C42 15 44 29 42 45 L22 45 C20 29 22 15 32 7 Z" fill="#f8f9fa" stroke="#263859" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M32 7 C37 11 40 16 41.5 21 L22.5 21 C24 16 27 11 32 7 Z" fill="#ef476f" stroke="#263859" stroke-width="2.2" stroke-linejoin="round"/>
  <rect x="23" y="43" width="18" height="5" rx="2" fill="#495057" stroke="#263859" stroke-width="2"/>
  <circle cx="32" cy="31" r="6.5" fill="#4cc9f0" stroke="#263859" stroke-width="2.4"/>
  <circle cx="30" cy="29" r="2" fill="#ffffff" opacity="0.85"/>
</svg>`,
  },
  {
    id: 'apple',
    labelEasy: 'りんご',
    labelStepUp: 'リンゴ',
    fallbackEmoji: '🍎',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M32 18 Q33 10 37 8" fill="none" stroke="#6f4518" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M34 14 C40 7 49 9 48 16 C43 19 37 18 34 14 Z" fill="#52b788" stroke="#2d4f3c" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 20 C24 14 12 20 13 35 C14 49 23 57 32 54 C41 57 50 49 51 35 C52 20 40 14 32 20 Z" fill="#e63946" stroke="#59121a" stroke-width="2.4" stroke-linejoin="round"/>
  <ellipse cx="21" cy="30" rx="3.2" ry="6.5" transform="rotate(-18 21 30)" fill="#ffffff" opacity="0.45"/>
  <circle cx="26" cy="36" r="2.2" fill="#2d1417"/>
  <circle cx="38" cy="36" r="2.2" fill="#2d1417"/>
  <circle cx="26.7" cy="35.3" r="0.8" fill="#ffffff"/>
  <circle cx="38.7" cy="35.3" r="0.8" fill="#ffffff"/>
  <path d="M29 40.5 Q32 43.5 35 40.5" fill="none" stroke="#2d1417" stroke-width="2" stroke-linecap="round"/>
</svg>`,
  },
  {
    id: 'star',
    labelEasy: 'ほし',
    labelStepUp: '星',
    fallbackEmoji: '⭐',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <polygon points="32,7 39.5,22.5 56.5,25 44,37 47,54 32,46 17,54 20,37 7.5,25 24.5,22.5" fill="#ffd166" stroke="#7f4f00" stroke-width="2.6" stroke-linejoin="round"/>
  <polygon points="32,13 37,23.5 48.5,25.2 40.2,33.2 42.2,44.5 32,39.2 21.8,44.5 23.8,33.2 15.5,25.2 27,23.5" fill="#ffe699" opacity="0.55"/>
  <circle cx="26.5" cy="31" r="2.3" fill="#4a2c00"/>
  <circle cx="37.5" cy="31" r="2.3" fill="#4a2c00"/>
  <circle cx="27.2" cy="30.2" r="0.8" fill="#ffffff"/>
  <circle cx="38.2" cy="30.2" r="0.8" fill="#ffffff"/>
  <ellipse cx="22.5" cy="34.5" rx="2.3" ry="1.3" fill="#ff8fa3" opacity="0.7"/>
  <ellipse cx="41.5" cy="34.5" rx="2.3" ry="1.3" fill="#ff8fa3" opacity="0.7"/>
  <path d="M29 35.5 Q32 38.5 35 35.5" fill="none" stroke="#4a2c00" stroke-width="2" stroke-linecap="round"/>
</svg>`,
  },
  {
    id: 'basket',
    labelEasy: 'かご',
    labelStepUp: 'かご',
    fallbackEmoji: '🧺',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M18 28 C18 11 46 11 46 28" fill="none" stroke="#8d5524" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M18 28 C18 11 46 11 46 28" fill="none" stroke="#4a2c14" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M11 30 L53 30 L47 53 C46 55 44 56 42 56 L22 56 C20 56 18 55 17 53 Z" fill="#d4a373" stroke="#4a2c14" stroke-width="2.4" stroke-linejoin="round"/>
  <line x1="15" y1="39" x2="49" y2="39" stroke="#8d5524" stroke-width="2.2"/>
  <line x1="17" y1="47" x2="47" y2="47" stroke="#8d5524" stroke-width="2.2"/>
  <line x1="24" y1="30" x2="26" y2="55" stroke="#8d5524" stroke-width="2.2"/>
  <line x1="32" y1="30" x2="32" y2="55" stroke="#8d5524" stroke-width="2.2"/>
  <line x1="40" y1="30" x2="38" y2="55" stroke="#8d5524" stroke-width="2.2"/>
  <rect x="8" y="26" width="48" height="7" rx="3.5" fill="#e9c46a" stroke="#4a2c14" stroke-width="2.4"/>
</svg>`,
  },
  {
    id: 'ball',
    labelEasy: 'ボール',
    labelStepUp: 'ボール',
    fallbackEmoji: '⚽',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <circle cx="32" cy="32" r="23" fill="#ffffff" stroke="#263859" stroke-width="2.6"/>
  <path d="M32 9 A23 23 0 0 1 55 32 L32 32 Z" fill="#ef476f"/>
  <path d="M32 55 A23 23 0 0 1 9 32 L32 32 Z" fill="#118ab2"/>
  <path d="M9 32 A23 23 0 0 1 32 9 L32 32 Z" fill="#ffd166"/>
  <path d="M55 32 A23 23 0 0 1 32 55 L32 32 Z" fill="#06d6a0"/>
  <circle cx="32" cy="32" r="23" fill="none" stroke="#263859" stroke-width="2.6"/>
  <circle cx="32" cy="32" r="6.5" fill="#ffffff" stroke="#263859" stroke-width="2.2"/>
  <ellipse cx="22" cy="20" rx="5" ry="2.8" transform="rotate(-32 22 20)" fill="#ffffff" opacity="0.6"/>
</svg>`,
  },
  {
    id: 'target',
    labelEasy: 'まと',
    labelStepUp: '的',
    fallbackEmoji: '🎯',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <circle cx="32" cy="32" r="24" fill="#e63946" stroke="#4a1620" stroke-width="2.6"/>
  <circle cx="32" cy="32" r="18" fill="#ffffff" stroke="#4a1620" stroke-width="1.8"/>
  <circle cx="32" cy="32" r="12" fill="#e63946" stroke="#4a1620" stroke-width="1.8"/>
  <circle cx="32" cy="32" r="6" fill="#ffd166" stroke="#4a1620" stroke-width="1.8"/>
  <circle cx="32" cy="32" r="2" fill="#4a1620"/>
</svg>`,
  },
] as const

export const DEFAULT_SPRITE_ID = 'cat'

export const DEFAULT_SPRITE_PRESETS: readonly SpritePreset[] = RAW_SPRITE_PRESETS.map((preset) => ({
  ...preset,
  dataUri: toSvgDataUri(preset.svg),
}))

const SPRITE_PRESET_MAP = new Map<string, SpritePreset>(
  DEFAULT_SPRITE_PRESETS.map((preset) => [preset.id, preset]),
)

export function getSpritePreset(id: string): SpritePreset | undefined {
  return SPRITE_PRESET_MAP.get(id)
}

export function getSpriteDataUri(id: string): string | undefined {
  return SPRITE_PRESET_MAP.get(id)?.dataUri
}
