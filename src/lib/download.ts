/**
 * Save a `Blob` through the browser's normal download flow.
 *
 * A temporary anchor with a `download` attribute is clicked and removed; the
 * object URL is revoked on the next tick so the download starts before the URL
 * disappears. There is no server round-trip.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'

  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
