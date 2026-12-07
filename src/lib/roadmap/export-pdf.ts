/**
 * Wrap a roadmap JPEG in a one-page PDF.
 *
 * The page is sized to the image in CSS pixels (`px_scaling` hotfix), so the
 * PDF matches the JPEG one-to-one with no margins or scaling artefacts. The
 * image is embedded as JPEG, not vector text — selectable text is out of scope.
 */
import { jsPDF } from 'jspdf'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read the exported image'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Build a single-page PDF containing `jpeg` at `width × height`.
 *
 * `width`/`height` are the same CSS-pixel dimensions used for the raster, so
 * the page aspect ratio matches the image and no edge is cropped.
 */
export async function jpegBlobToPdf(
  jpeg: Blob,
  width: number,
  height: number,
): Promise<Blob> {
  const dataUrl = await blobToDataUrl(jpeg)
  const doc = new jsPDF({
    orientation: width > height ? 'landscape' : 'portrait',
    unit: 'px',
    format: [width, height],
    hotfixes: ['px_scaling'],
    compress: true,
  })

  doc.addImage(dataUrl, 'JPEG', 0, 0, width, height)
  return doc.output('blob')
}
