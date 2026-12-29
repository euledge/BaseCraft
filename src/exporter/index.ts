export {
  P5_VERSION,
  P5_CDN_URL,
  P5_CDN_INTEGRITY,
  escapeHtml,
  encodeCodeBase64,
  buildStandaloneHtml,
  buildStandaloneHtmlBlob,
} from './buildHtml'
export type { BuildStandaloneHtmlOptions, TouchPadTemplateParts } from './buildHtml'

export {
  buildTouchPadParts,
  buildTouchPadMarkup,
  buildTouchPadStyle,
  buildTouchPadScript,
} from './touchPad'
export type { TouchPadParts } from './touchPad'

import { buildStandaloneHtml, buildStandaloneHtmlBlob } from './buildHtml'
import { buildTouchPadParts } from './touchPad'

export interface ExportStandaloneOptions {
  title: string
  code: string
  variant: 'cdn' | 'offline'
  touchPad: boolean
}

export function exportStandaloneHtmlText(options: ExportStandaloneOptions): string {
  return buildStandaloneHtml({
    ...options,
    touchPadParts: options.touchPad ? buildTouchPadParts() : undefined,
  })
}

export function exportStandaloneHtml(options: ExportStandaloneOptions): Blob {
  return buildStandaloneHtmlBlob({
    ...options,
    touchPadParts: options.touchPad ? buildTouchPadParts() : undefined,
  })
}
