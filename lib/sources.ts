import {
  createHiddenVideo,
  destroyHiddenVideo,
  detectFrameRate,
  readVideoMeta,
} from './frames'
import { decodeHeic, isHeicFile } from './heic'

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|ogv|avi)$/i
const IMAGE_EXT = /\.(heic|heif|jpe?g|png|webp)$/i

export type FileKind = 'video' | 'image' | null

export function classifyFile(file: File): FileKind {
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video'
  if (isHeicFile(file) || file.type.startsWith('image/') || IMAGE_EXT.test(file.name)) {
    return 'image'
  }
  return null
}

export const sourceIdOf = (file: File) => `${file.name}:${file.size}:${file.lastModified}`

/** Nettlesere (og iOS-deling) vil ha en ekte MIME-type; HEIC-filer mangler ofte en. */
export function mimeOf(file: File): string {
  if (file.type) return file.type
  const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase()
  switch (ext) {
    case 'heic': return 'image/heic'
    case 'heif': return 'image/heif'
    case 'jpg':
    case 'jpeg': return 'image/jpeg'
    case 'png': return 'image/png'
    case 'webp': return 'image/webp'
    default: return 'application/octet-stream'
  }
}

export function videoErrorReason(file: File): string {
  if (/\.(mkv|avi|ogv)$/i.test(file.name)) {
    return "Kan ikke spille av dette formatet her. Konverter til MP4 (H.264)."
  }
  if (/\.(mov|mp4|m4v)$/i.test(file.name) || /quicktime|mp4/.test(file.type)) {
    return "Kan ikke spille av videoen her (sannsynligvis HEVC). Åpne den i Safari eller eksporter som H.264."
  }
  return "Kan ikke spille av videoen her. Eksporter som H.264 MP4."
}

export type VideoProbe = {
  duration: number
  width: number
  height: number
  fps: number
  frameCount: number
}

/** Leser metadata og bildefrekvens med et midlertidig video-element. Avviser hvis videoen ikke kan dekodes. */
export async function probeVideo(file: File): Promise<VideoProbe> {
  const url = URL.createObjectURL(file)
  const video = createHiddenVideo(url)
  try {
    let onError: () => void = () => {}
    const failed = new Promise<never>((_, reject) => {
      onError = () => reject(new Error('decode'))
      video.addEventListener('error', onError)
    })
    // Avvisning på `failed` etter at racet er avgjort må ikke bli ubehandlet.
    failed.catch(() => {})
    const meta = await Promise.race([readVideoMeta(video), failed])
    video.removeEventListener('error', onError)
    if (
      !meta.width ||
      !meta.height ||
      !Number.isFinite(meta.duration) ||
      meta.duration <= 0 ||
      video.error
    ) {
      throw new Error('decode')
    }
    let fps: number | null = null
    try {
      fps = await detectFrameRate(video)
    } catch {
      fps = null
    }
    const rate = fps && fps > 0 ? fps : 30
    return {
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      fps: rate,
      frameCount: Math.max(1, Math.round(meta.duration * rate)),
    }
  } finally {
    destroyHiddenVideo(video)
    URL.revokeObjectURL(url)
  }
}

async function decodeViaImg(file: File): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return await createImageBitmap(img)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Dekoder et foto med EXIF-orientering anvendt. HEIC faller tilbake til en lazy-lastet wasm-dekoder. */
export async function decodeStill(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch (nativeError) {
    if (isHeicFile(file)) return decodeHeic(file)
    try {
      return await decodeViaImg(file)
    } catch {
      throw nativeError
    }
  }
}

export function stillErrorReason(file: File): string {
  return isHeicFile(file)
    ? "Kan ikke åpne HEIC-fotoet. Eksporter det som JPEG og legg det til på nytt."
    : "Kan ikke åpne bildet. Prøv JPEG eller PNG."
}
