/**
 * Rasterize a roadmap into a JPEG.
 *
 * `html-to-image` clones the capture root into an SVG foreignObject, so the
 * export is independent of the visible viewport: callers pass the full layout
 * size and the clone is rendered at that size. The background is painted
 * explicitly because a transparent JPEG renders black in some viewers, and the
 * pixel ratio is clamped so an oversized graph is downscaled instead of
 * exceeding the browser's canvas limits.
 */
import { toJpeg } from 'html-to-image'

/** Browser canvases cap out around 16k px per side. */
export const MAX_CANVAS_DIMENSION = 16384

/** JPEG quality used for both the image and the PDF embed. */
export const JPEG_QUALITY = 0.92

/** Attribute marking nodes (export controls, transient UI) to leave out. */
export const EXPORT_IGNORE_ATTRIBUTE = 'data-export-ignore'

export interface RoadmapJpegOptions {
  /** Full capture width in CSS pixels (never the scrolled viewport width). */
  width: number
  /** Full capture height in CSS pixels. */
  height: number
  /** Opaque background matching the rendered theme. */
  background: string
}

/**
 * Pixel ratio for a raster of `width × height`, clamped to `[1, 2]` and below
 * `MAX_CANVAS_DIMENSION` on the longest side.
 */
export function exportPixelRatio(width: number, height: number): number {
  const longest = Math.max(width, height)
  if (!Number.isFinite(longest) || longest <= 0) return 1
  return Math.max(1, Math.min(2, MAX_CANVAS_DIMENSION / longest))
}

/**
 * Opaque background from the active theme's `--surface-raised` token.
 *
 * The token is stored as space-separated RGB channels (`255 255 255`), which is
 * not a valid CSS color on its own, so the channels are wrapped in `rgb()`.
 */
export function resolveExportBackground(): string {
  if (typeof document === 'undefined') return '#ffffff'

  const channels = getComputedStyle(document.documentElement)
    .getPropertyValue('--surface-raised')
    .trim()
  const parts = channels.split(/\s+/)

  return parts.length === 3 && parts.every((part) => part.length > 0)
    ? `rgb(${parts.join(', ')})`
    : '#ffffff'
}

/** Decode a `data:` URL into a `Blob` without another network request. */
function dataUrlToBlob(dataUrl: string): Blob {
  const separator = dataUrl.indexOf(',')
  if (separator < 0) throw new Error('Unexpected image data from the capture')

  const header = dataUrl.slice(0, separator)
  const payload = dataUrl.slice(separator + 1)
  const mime = /^data:([^;]+)/.exec(header)?.[1] ?? 'image/jpeg'
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return new Blob([bytes], { type: mime })
}

/**
 * Rasterize `node` at the full roadmap size and return the JPEG bytes.
 *
 * `node` must already be laid out unclipped by the caller (the scroll wrapper
 * is released before capture), and nodes marked `data-export-ignore` are
 * dropped from the clone so the controls never appear in the image.
 */
export async function exportRoadmapJpeg(
  node: HTMLElement,
  { width, height, background }: RoadmapJpegOptions,
): Promise<Blob> {
  const dataUrl = await toJpeg(node, {
    width,
    height,
    canvasWidth: width,
    canvasHeight: height,
    pixelRatio: exportPixelRatio(width, height),
    backgroundColor: background,
    quality: JPEG_QUALITY,
    cacheBust: false,
    skipAutoScale: true,
    // The live root is as wide as the message bubble; force the clone to the
    // full export width so the header and canvas are not clipped.
    style: { width: `${width}px` },
    filter: (candidate) =>
      !(
        candidate instanceof Element &&
        candidate.hasAttribute(EXPORT_IGNORE_ATTRIBUTE)
      ),
  })

  return dataUrlToBlob(dataUrl)
}
