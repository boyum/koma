export const STANDARD_RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 120]

export type GrabFormat = 'image/png' | 'image/jpeg'

export type VideoMeta = {
  duration: number
  width: number
  height: number
  fps: number
  fpsDetected: boolean
  frameCount: number
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: number, meta: { mediaTime: number }) => void,
  ) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

export function snapFrameRate(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 30
  let best = raw
  let bestDelta = Number.POSITIVE_INFINITY
  for (const rate of STANDARD_RATES) {
    const delta = Math.abs(raw - rate) / rate
    if (delta < bestDelta) {
      bestDelta = delta
      best = rate
    }
  }
  return bestDelta <= 0.02 ? best : Math.round(raw * 100) / 100
}

/**
 * Seek target for a frame. Aiming at the middle of the frame's interval keeps
 * rounding at the boundary from landing us on the neighbouring frame.
 */
export function frameToTime(frame: number, fps: number, duration: number): number {
  const target = (frame + 0.5) / fps
  const ceiling = Math.max(duration - 0.001, 0)
  return Math.min(Math.max(target, 0), ceiling)
}

export function timeToFrame(time: number, fps: number, frameCount: number): number {
  return Math.min(frameCount - 1, Math.max(0, Math.floor(time * fps)))
}

export function formatTimecode(frame: number, fps: number): string {
  const nominal = Math.max(1, Math.round(fps))
  const ff = frame % nominal
  const totalSeconds = Math.floor(frame / nominal)
  const ss = totalSeconds % 60
  const mm = Math.floor(totalSeconds / 60) % 60
  const hh = Math.floor(totalSeconds / 3600)
  return [hh, mm, ss, ff].map((n) => String(n).padStart(2, '0')).join(':')
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.00'
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`
}

export function frameDigits(frameCount: number): number {
  return Math.max(4, String(Math.max(0, frameCount - 1)).length)
}

export function padFrame(frame: number, frameCount: number): string {
  return String(frame).padStart(frameDigits(frameCount), '0')
}

export function waitForEvent(target: EventTarget, event: string, timeout = 8000): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      target.removeEventListener(event, finish)
      resolve()
    }
    target.addEventListener(event, finish)
    setTimeout(finish, timeout)
  })
}

export async function readVideoMeta(video: HTMLVideoElement) {
  if (video.readyState < 1) await waitForEvent(video, 'loadedmetadata')

  // Some containers report Infinity until the browser has probed the end.
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    await new Promise<void>((resolve) => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        video.removeEventListener('durationchange', onDuration)
        resolve()
      }
      const onDuration = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) finish()
      }
      video.addEventListener('durationchange', onDuration)
      try {
        video.currentTime = 1e6
      } catch {
        finish()
      }
      setTimeout(finish, 2000)
    })
    try {
      video.currentTime = 0
    } catch {
      /* ignore */
    }
  }

  return {
    duration: video.duration,
    width: video.videoWidth,
    height: video.videoHeight,
  }
}

/**
 * Measures the real frame interval by sampling presentation timestamps during a
 * short muted playback. Returns null when the browser cannot report them.
 */
export async function detectFrameRate(video: HTMLVideoElement): Promise<number | null> {
  const probe = video as FrameCallbackVideo
  if (typeof probe.requestVideoFrameCallback !== 'function') return null

  const resumeAt = video.currentTime
  const wasMuted = video.muted
  video.muted = true

  const stamps: number[] = []
  try {
    await video.play()
  } catch {
    video.muted = wasMuted
    return null
  }

  await new Promise<void>((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, 1400)
    const onFrame = (_now: number, meta: { mediaTime: number }) => {
      stamps.push(meta.mediaTime)
      if (stamps.length >= 48) {
        finish()
        return
      }
      probe.requestVideoFrameCallback?.(onFrame)
    }
    probe.requestVideoFrameCallback?.(onFrame)
  })

  video.pause()
  video.muted = wasMuted
  try {
    video.currentTime = resumeAt
  } catch {
    /* ignore */
  }

  if (stamps.length < 4) return null

  const deltas: number[] = []
  for (let i = 1; i < stamps.length; i += 1) {
    const delta = stamps[i] - stamps[i - 1]
    if (delta > 0.0005) deltas.push(delta)
  }
  if (deltas.length === 0) return null

  deltas.sort((a, b) => a - b)
  const median = deltas[Math.floor(deltas.length / 2)]
  if (!median) return null

  return snapFrameRate(1 / median)
}

export type FrameGrabber = ReturnType<typeof createFrameGrabber>

/**
 * Serialises seek-and-capture work against a single video element. Every grab
 * waits for the previous one so the decoder is never asked for two frames at
 * once, which is what makes batch export reliable.
 */
export function createFrameGrabber(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  let chain: Promise<unknown> = Promise.resolve()

  function seek(time: number): Promise<void> {
    return new Promise((resolve) => {
      const run = async () => {
        if (video.readyState < 1) await waitForEvent(video, 'loadedmetadata')
        if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.0005) {
          resolve()
          return
        }
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          video.removeEventListener('seeked', finish)
          resolve()
        }
        video.addEventListener('seeked', finish)
        try {
          video.currentTime = time
        } catch {
          finish()
          return
        }
        setTimeout(finish, 4000)
      }
      void run()
    })
  }

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task, task)
    chain = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  function paint(maxWidth?: number) {
    const sourceWidth = video.videoWidth || 1
    const sourceHeight = video.videoHeight || 1
    const scale = maxWidth && sourceWidth > maxWidth ? maxWidth / sourceWidth : 1
    const width = Math.max(1, Math.round(sourceWidth * scale))
    const height = Math.max(1, Math.round(sourceHeight * scale))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    if (!ctx) return canvas
    ctx.drawImage(video, 0, 0, width, height)
    return canvas
  }

  return {
    seek,
    enqueue,
    grabBlob(
      frame: number,
      fps: number,
      duration: number,
      options: { format: GrabFormat; quality?: number; maxWidth?: number },
    ): Promise<Blob> {
      return enqueue(async () => {
        await seek(frameToTime(frame, fps, duration))
        paint(options.maxWidth)
        return new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('Frame could not be encoded'))),
            options.format,
            options.quality,
          )
        })
      })
    },
    grabDataUrl(frame: number, fps: number, duration: number, maxWidth: number): Promise<string> {
      return enqueue(async () => {
        await seek(frameToTime(frame, fps, duration))
        paint(maxWidth)
        return canvas.toDataURL('image/jpeg', 0.72)
      })
    },
  }
}

/**
 * The strip only ever shows a window of frames, so a 600-frame clip never
 * becomes 600 thumbnails. The window is centred on the playhead and snapped to
 * the current step so the frame numbers stay round.
 */
export function computeWindow(frame: number, count: number, step: number, frameCount: number) {
  const span = (count - 1) * step
  const maxStart = Math.max(0, frameCount - 1 - span)
  const centred = frame - Math.floor((count - 1) / 2) * step
  const snapped = Math.floor(centred / step) * step
  const start = Math.min(Math.max(snapped, 0), maxStart)

  const frames: number[] = []
  for (let i = 0; i < count; i += 1) {
    const candidate = start + i * step
    if (candidate <= frameCount - 1) frames.push(candidate)
  }
  return { start, end: frames.length ? frames[frames.length - 1] : start, frames }
}

export function niceTickInterval(duration: number, targetTicks = 8): number {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800]
  const raw = duration / Math.max(1, targetTicks)
  for (const step of steps) {
    if (step >= raw) return step
  }
  return steps[steps.length - 1]
}
