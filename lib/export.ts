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
 * Skriver bildene til ZIP-en ett om gangen, slik at et langt utvalg ikke
 * holder alle kodede bilder i minnet samtidig.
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

  // iOS Safari leser blob-URL-en mens nedlastingsbehandleren skriver filen. Trekkes
  // URL-en tilbake (eller lenken fjernes) for tidlig, blir nedlastingen hengende på
  // «laster ned», så begge må leve lenger enn klikket.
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
 * iOS Safari sin nedlastingsbehandler er upålitelig for store blobber, så filen
 * går til delingsarket («Lagre i Filer») når plattformen tilbyr det. Faller tilbake
 * til vanlig nedlasting når deling ikke er tilgjengelig eller tillatt.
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

/** Lagrer filene (bildene er allerede komprimert) i en ZIP, én om gangen. */
export async function zipFiles(files: File[]): Promise<Blob> {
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
  try {
    for (const file of files) {
      const entry = new ZipPassThrough(file.name)
      zip.add(entry)
      entry.push(new Uint8Array(await file.arrayBuffer()), true)
    }
    zip.end()
  } catch (error) {
    zip.terminate()
    fail(error)
  }
  return finished
}

/** `navn_mm-ss-ff.jpg`, med timefelt når bildet ligger etter én time. */
export function frameFileName(base: string, frame: number, fps: number, ext: string): string {
  const nominal = Math.max(1, Math.round(fps))
  const ff = frame % nominal
  const total = Math.floor(frame / nominal)
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60, ff].map((n) =>
    String(n).padStart(2, '0'),
  )
  if (parts[0] === '00') parts.shift()
  return `${base}_${parts.join('-')}.${ext}`
}

/** Gjør navn unike (uavhengig av store og små bokstaver) ved å legge til « (2)», « (3)» … */
export function uniqueName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let candidate = name
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) candidate = `${stem} (${n})${ext}`
  taken.add(candidate.toLowerCase())
  return candidate
}
