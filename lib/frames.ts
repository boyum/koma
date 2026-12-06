import { isAppleMobile } from './platform'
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
 * Søkemål for et bilde. Å sikte midt i bildets intervall hindrer at avrunding
 * ved grensen havner på nabobildet.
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

let presentationWait: boolean | null = null
function needsPresentationWait(): boolean {
  if (presentationWait === null) {
    const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
    presentationWait =
      isAppleMobile() || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua))
  }
  return presentationWait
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
  if (video.readyState < 1) {
    // iOS Safari ignorerer preload="auto" og kan bli stående på readyState 0 til
    // elementet dyttes til, så be om dataene eksplisitt før vi venter.
    try {
      video.load()
    } catch {
      /* ignorer */
    }
    await waitForEvent(video, 'loadedmetadata', 12000)
  }

  // Noen containere oppgir Infinity til nettleseren har undersøkt slutten.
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
    await new Promise<void>((resolve) => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        video.removeEventListener('seeked', finish)
        resolve()
      }
      video.addEventListener('seeked', finish)
      try {
        video.currentTime = 0
      } catch {
        finish()
      }
      setTimeout(finish, 2000)
    })
  }

  return {
    duration: video.duration,
    width: video.videoWidth,
    height: video.videoHeight,
  }
}

/**
 * Måler det faktiske bildeintervallet ved å lese presentasjonstidsstempler under en
 * kort avspilling uten lyd. Returnerer null når nettleseren ikke kan oppgi dem.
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
    /* ignorer */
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

function dataUrlToBlob(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return null
  const header = dataUrl.slice(0, comma)
  if (!header.includes(';base64')) return null
  const mime = header.slice(5, header.indexOf(';')) || 'image/png'
  try {
    const binary = atob(dataUrl.slice(comma + 1))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return new Blob([bytes], { type: mime })
  } catch {
    return null
  }
}

export function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: GrabFormat,
  quality?: number,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = (blob: Blob | null) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (blob) resolve(blob)
      else reject(new Error('Kunne ikke kode bildet'))
    }
    // iOS Safari kan la toBlob-callbacken henge på store canvas, og det stopper en
    // batch-eksport for alltid. Fall tilbake til en synkron data-URL.
    timer = setTimeout(() => {
      try {
        settle(dataUrlToBlob(canvas.toDataURL(format, quality)))
      } catch {
        settle(null)
      }
    }, 5000)
    try {
      canvas.toBlob((blob) => settle(blob), format, quality)
    } catch {
      settle(null)
    }
  })
}

let hiddenHost: HTMLDivElement | null = null

/**
 * iOS Safari dekoder bare video som er lagt ut i en reell størrelse, så verten er
 * fast og skjøvet utenfor skjermen i stedet for display:none / opacity:0.
 */
export function createHiddenVideo(url: string): HTMLVideoElement {
  if (!hiddenHost || !hiddenHost.isConnected) {
    hiddenHost = document.createElement('div')
    hiddenHost.setAttribute('aria-hidden', 'true')
    hiddenHost.style.cssText =
      'position:fixed;left:-9999px;top:0;width:320px;height:180px;overflow:hidden;pointer-events:none;'
    document.body.appendChild(hiddenHost)
  }
  const video = document.createElement('video')
  video.muted = true
  video.defaultMuted = true
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.setAttribute('webkit-playsinline', '')
  video.preload = 'auto'
  video.width = 320
  video.height = 180
  video.style.cssText = 'width:320px;height:180px;'
  video.src = url
  hiddenHost.appendChild(video)
  return video
}

export function destroyHiddenVideo(video: HTMLVideoElement) {
  try {
    video.pause()
    video.removeAttribute('src')
    video.load()
  } catch {
    /* ignorer */
  }
  video.remove()
}

/**
 * Setter hente-jobber i kø mot ett enkelt video-element. Hver henting venter på den
 * forrige, så dekoderen aldri bes om to bilder samtidig, og det gjør batch-eksport
 * pålitelig.
 */
export function createFrameGrabber(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  let chain: Promise<unknown> = Promise.resolve()

  function seek(time: number): Promise<void> {
    return new Promise((resolve) => {
      const run = async () => {
        if (video.readyState < 1) await waitForEvent(video, 'loadedmetadata', 12000)
        if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.0005) {
          resolve()
          return
        }
        const probe = video as FrameCallbackVideo
        let settled = false
        let frameHandle = 0
        let timer: ReturnType<typeof setTimeout> | undefined
        const finish = () => {
          if (settled) return
          settled = true
          video.removeEventListener('seeked', onSeeked)
          video.removeEventListener('error', finish)
          if (timer) clearTimeout(timer)
          if (frameHandle && probe.cancelVideoFrameCallback) {
            probe.cancelVideoFrameCallback(frameHandle)
          }
          resolve()
        }
        const onSeeked = () => {
          // iOS Safari sender `seeked` før det nye bildet når compositoren, så å tegne straks
          // gir forrige bilde. Presentasjons-callbacken kommer når bildet faktisk er klart.
          // Bare WebKit trenger dette; Chromium kaller den aldri for en pauset video utenfor
          // skjermen, så å vente der bruker bare opp tidsavbruddet.
          if (needsPresentationWait() && typeof probe.requestVideoFrameCallback === 'function') {
            frameHandle = probe.requestVideoFrameCallback(() => finish())
            setTimeout(finish, 300)
            return
          }
          finish()
        }
        video.addEventListener('seeked', onSeeked)
        video.addEventListener('error', finish)
        timer = setTimeout(finish, 8000)
        try {
          video.currentTime = time
        } catch {
          finish()
        }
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

  /** Returnerer false når videoen ikke hadde noe bilde å tegne. */
  function paint(maxWidth?: number): boolean {
    const sourceWidth = video.videoWidth || 1
    const sourceHeight = video.videoHeight || 1
    const scale = maxWidth && sourceWidth > maxWidth ? maxWidth / sourceWidth : 1
    const width = Math.max(1, Math.round(sourceWidth * scale))
    const height = Math.max(1, Math.round(sourceHeight * scale))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    if (!ctx || video.readyState < 2 || !video.videoWidth) return false
    ctx.drawImage(video, 0, 0, width, height)
    return true
  }

  return {
    seek,
    enqueue,
    /**
     * Søker, tegner med maxWidth og gir det delte canvaset til `use`. Canvaset gjenbrukes
     * av neste henting, så `use` må være ferdig med det før den returnerer.
     */
    grab<T>(
      frame: number,
      fps: number,
      duration: number,
      maxWidth: number | undefined,
      use: (canvas: HTMLCanvasElement) => Promise<T> | T,
    ): Promise<T> {
      return enqueue(async () => {
        await seek(frameToTime(frame, fps, duration))
        if (!paint(maxWidth)) throw new Error('Ingen bilder tilgjengelig')
        return use(canvas)
      })
    },
    grabBlob(
      frame: number,
      fps: number,
      duration: number,
      options: { format: GrabFormat; quality?: number; maxWidth?: number },
    ): Promise<Blob> {
      return enqueue(async () => {
        await seek(frameToTime(frame, fps, duration))
        paint(options.maxWidth)
        return encodeCanvas(canvas, options.format, options.quality)
      })
    },
    grabDataUrl(frame: number, fps: number, duration: number, maxWidth: number): Promise<string> {
      return enqueue(async () => {
        await seek(frameToTime(frame, fps, duration))
        paint(maxWidth)
        if (video.readyState < 2) return ''
        return canvas.toDataURL('image/jpeg', 0.72)
      })
    },
    /** Frigjør canvasets minne (store canvas frigjøres ikke raskt på iOS). */
    release() {
      canvas.width = 0
      canvas.height = 0
    },
  }
}

/**
 * Stripen viser bare et vindu av bildene, så en klipp på 600 bilder aldri blir
 * 600 miniatyrer. Vinduet er sentrert på avspillingshodet og låst til gjeldende
 * steg, så bildenumrene forblir runde.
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
