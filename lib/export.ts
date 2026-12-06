import { Zip, ZipPassThrough } from 'fflate'
import type { GrabFormat } from './frames'
import { isAppleMobile } from './platform'

export type ExportOptions = {
  frames: number[]
  baseName: string
  format: GrabFormat
  quality: number
  grab: (frame: number) => Promise<Blob>
  onProgress?: (done: number, total: number) => void
  shouldCancel?: () => boolean
}

export class ExportCancelled extends Error {
  constructor() {
    super('cancelled')
    this.name = 'ExportCancelled'
  }
}

/**
 * Streams frames into a ZIP one at a time so a long range never holds every
 * encoded still in memory at once.
 */
export async function exportFramesAsZip(options: ExportOptions): Promise<Blob> {
  const { frames, baseName, format, grab, onProgress, shouldCancel } = options
  const extension = format === 'image/png' ? 'png' : 'jpg'
  const chunks: Uint8Array[] = []

  let settle: (blob: Blob) => void = () => {}
  let fail: (error: unknown) => void = () => {}
  const finished = new Promise<Blob>((resolve, reject) => {
    settle = resolve
    fail = reject
  })

  const zip = new Zip((error, chunk, final) => {
    if (error) {
      fail(error)
      return
    }
    if (chunk) chunks.push(chunk)
    if (final) settle(new Blob(chunks as BlobPart[], { type: 'application/zip' }))
  })

  for (let index = 0; index < frames.length; index += 1) {
    if (shouldCancel?.()) {
      zip.terminate()
      throw new ExportCancelled()
    }
    const frame = frames[index]
    const blob = await grab(frame)
    const name = `${baseName}_${String(frame).padStart(6, '0')}.${extension}`
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(new Uint8Array(await blob.arrayBuffer()), true)
    onProgress?.(index + 1, frames.length)
  }

  zip.end()
  return finished
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()

  // iOS Safari keeps reading the blob URL while its download manager writes the
  // file. Revoking the URL (or dropping the anchor) too early leaves the
  // download stuck at "downloading" forever, so both outlive the click.
  let released = false
  const release = () => {
    if (released) return
    released = true
    anchor.remove()
    URL.revokeObjectURL(url)
  }
  window.addEventListener('pagehide', release, { once: true })
  setTimeout(release, 5 * 60 * 1000)
}

/**
 * iOS Safari's download manager is unreliable for large blobs, so hand the file
 * to the share sheet ("Save to Files") when the platform offers it. Falls back
 * to a normal download whenever sharing is unavailable or not permitted.
 */
export async function saveBlob(blob: Blob, filename: string): Promise<void> {
  if (isAppleMobile() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (error) {
        if ((error as DOMException | undefined)?.name === 'AbortError') return
      }
    }
  }
  downloadBlob(blob, filename)
}

export function buildRange(from: number, to: number, step: number, frameCount: number): number[] {
  const start = Math.min(Math.max(0, Math.min(from, to)), frameCount - 1)
  const end = Math.min(Math.max(0, Math.max(from, to)), frameCount - 1)
  const stride = Math.max(1, Math.round(step))
  const frames: number[] = []
  for (let frame = start; frame <= end; frame += stride) frames.push(frame)
  return frames
}
