export function isHeicFile(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

/**
 * Programvaredekoding av HEIC for nettlesere uten innebygd støtte (alle unntatt
 * Safari 17+). Dekoderen er ca. 3 MB wasm og hentes bare ved behov.
 */
export async function decodeHeic(file: File): Promise<ImageBitmap> {
  const { heicTo } = await import('heic-to/next')
  return heicTo({ blob: file, type: 'bitmap', options: { imageOrientation: 'from-image' } })
}
