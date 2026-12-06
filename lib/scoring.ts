/** Pure scoring helpers. Gray images are row-major luma bytes. */

export type Gray = { data: Uint8Array; width: number; height: number }

/** Width of the grayscale image used for sharpness. */
export const SHARPNESS_WIDTH = 160
/** Width of the tiny grayscale image kept per cell for motion. */
export const MOTION_WIDTH = 64

export function toGray(rgba: ArrayLike<number>, width: number, height: number): Gray {
  const data = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < data.length; i += 1, p += 4) {
    data[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8
  }
  return { data, width, height }
}

/** Box-filter downscale to the given width (keeps aspect ratio). */
export function downsampleGray(src: Gray, targetWidth: number): Gray {
  const width = Math.max(1, Math.min(targetWidth, src.width))
  const height = Math.max(1, Math.round((src.height * width) / src.width))
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor((y * src.height) / height)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * src.height) / height))
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor((x * src.width) / width)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * src.width) / width))
      let sum = 0
      for (let yy = y0; yy < y1; yy += 1) {
        for (let xx = x0; xx < x1; xx += 1) sum += src.data[yy * src.width + xx]
      }
      data[y * width + x] = sum / ((y1 - y0) * (x1 - x0))
    }
  }
  return { data, width, height }
}

/** Variance of the 4-neighbour Laplacian. Higher is sharper. */
export function laplacianVariance(gray: Gray): number {
  const { data, width, height } = gray
  if (width < 3 || height < 3) return 0
  let sum = 0
  let sumSq = 0
  let n = 0
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x
      const l = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - width] - data[i + width]
      sum += l
      sumSq += l * l
      n += 1
    }
  }
  const mean = sum / n
  return sumSq / n - mean * mean
}

/** Mean absolute luma difference scaled to 0..1 (about 1 at a 64-level average change). */
export function motionBetween(a: Gray, b: Gray): number | null {
  if (a.width !== b.width || a.height !== b.height) return null
  let total = 0
  for (let i = 0; i < a.data.length; i += 1) total += Math.abs(a.data[i] - b.data[i])
  return Math.min(1, total / a.data.length / 64)
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((x, y) => x - y)
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p))
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

/** Divides by the 95th percentile and clamps to 0..1. null stays null. */
export function normaliseSharpness(raw: (number | null)[]): (number | null)[] {
  const known = raw.filter((v): v is number => v !== null)
  const ref = percentile(known, 0.95)
  return raw.map((v) => (v === null ? null : ref > 0 ? Math.min(1, Math.max(0, v / ref)) : 0))
}

/**
 * Suggested cells of one video: split into runs of consecutive low-motion
 * cells, take the sharpest cell of each run if it beats the median sharpness.
 * `sharp` and `motion` are per cell in time order; null = not known yet.
 */
export function suggestVideo(
  sharp: (number | null)[],
  motion: (number | null)[],
  maxRun = 8,
): boolean[] {
  const result = sharp.map(() => false)
  const known = sharp.filter((v): v is number => v !== null)
  if (known.length === 0) return result
  const median = percentile(known, 0.5)
  const moves = motion.filter((v): v is number => v !== null)
  const threshold = moves.length ? percentile(moves, 0.6) : Number.POSITIVE_INFINITY

  let best = -1
  let length = 0
  const close = () => {
    if (best >= 0 && (sharp[best] as number) > median) result[best] = true
    best = -1
    length = 0
  }
  for (let i = 0; i < sharp.length; i += 1) {
    const s = sharp[i]
    const m = motion[i]
    const calm = s !== null && (m === null ? i === 0 : m <= threshold)
    if (!calm || length >= maxRun) close()
    if (!calm) continue
    if (best < 0 || s > (sharp[best] as number)) best = i
    length += 1
  }
  close()
  return result
}

/** Stills: the sharpest third (rounded down, so one or two stills suggest nothing). */
export function suggestStills(sharp: (number | null)[]): boolean[] {
  const scored = sharp
    .map((value, index) => ({ value, index }))
    .filter((e): e is { value: number; index: number } => e.value !== null)
    .sort((a, b) => b.value - a.value)
  const result = sharp.map(() => false)
  const count = Math.floor(scored.length / 3)
  for (let i = 0; i < count; i += 1) result[scored[i].index] = true
  return result
}
