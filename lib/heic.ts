export function isHeicFile(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

/**
 * Software HEIC decode for browsers without native support (everything but
 * Safari 17+). The decoder is ~3 MB of wasm, so it is only fetched on demand.
 */
export async function decodeHeic(file: File): Promise<ImageBitmap> {
  const { heicTo } = await import('heic-to/next')
  return heicTo({ blob: file, type: 'bitmap', options: { imageOrientation: 'from-image' } })
}
