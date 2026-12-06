'use client'

import { formatTimecode, frameToTime } from '@/lib/frames'
import { useCallback, useEffect, useRef } from 'react'

export function Stage({
  video,
  frame,
  fps,
  duration,
  playing,
  width,
  height,
}: {
  video: HTMLVideoElement | null
  frame: number
  fps: number
  duration: number
  playing: boolean
  width: number
  height: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !video || video.readyState < 2) return
    const sourceWidth = video.videoWidth
    const sourceHeight = video.videoHeight
    if (!sourceWidth || !sourceHeight) return
    if (canvas.width !== sourceWidth || canvas.height !== sourceHeight) {
      canvas.width = sourceWidth
      canvas.height = sourceHeight
    }
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) return
    context.drawImage(video, 0, 0, sourceWidth, sourceHeight)
  }, [video])

  // Paused: seek to the frame, then paint it once the decoder settles.
  useEffect(() => {
    if (!video || playing) return
    let cancelled = false
    const target = frameToTime(frame, fps, duration)
    const probe = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number
      cancelVideoFrameCallback?: (handle: number) => void
    }

    if (video.readyState >= 2 && Math.abs(video.currentTime - target) < 0.0005) {
      draw()
      return
    }

    let frameHandle = 0
    const onSeeked = () => {
      if (cancelled) return
      // iOS Safari reports `seeked` before the frame is composited, so the
      // presentation callback is what guarantees we paint the right frame.
      if (typeof probe.requestVideoFrameCallback === 'function') {
        frameHandle = probe.requestVideoFrameCallback(() => {
          if (!cancelled) draw()
        })
        return
      }
      draw()
    }
    video.addEventListener('seeked', onSeeked)
    try {
      video.currentTime = target
    } catch {
      /* ignore */
    }
    return () => {
      cancelled = true
      video.removeEventListener('seeked', onSeeked)
      if (frameHandle && probe.cancelVideoFrameCallback) {
        probe.cancelVideoFrameCallback(frameHandle)
      }
    }
  }, [video, frame, fps, duration, playing, draw])

  // Playing: mirror the decoder to the canvas every animation frame.
  useEffect(() => {
    if (!video || !playing) return
    let handle = 0
    let stopped = false
    const loop = () => {
      if (stopped) return
      draw()
      handle = requestAnimationFrame(loop)
    }
    loop()
    return () => {
      stopped = true
      cancelAnimationFrame(handle)
    }
  }, [video, playing, draw])

  return (
    <div className="relative overflow-hidden rounded-2xl bg-stage">
      <div className="flex items-center justify-center p-2 sm:p-3">
        <canvas
          ref={canvasRef}
          width={width || 16}
          height={height || 9}
          aria-label="Current video frame"
          role="img"
          className="block max-h-[38vh] w-full rounded-lg object-contain sm:max-h-[48vh]"
          style={{ aspectRatio: width && height ? `${width} / ${height}` : '16 / 9' }}
        />
      </div>

      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-md bg-black/45 px-2 py-1 backdrop-blur-sm">
        <span className="font-mono text-[11px] font-medium tabular text-white/95">
          {formatTimecode(frame, fps)}
        </span>
      </div>

      <div className="pointer-events-none absolute right-3 top-3 rounded-md bg-black/45 px-2 py-1 backdrop-blur-sm">
        <span className="font-mono text-[11px] tabular text-white/70">
          {width}&times;{height}
        </span>
      </div>
    </div>
  )
}
