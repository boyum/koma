'use client'

import { DropZone } from '@/components/drop-zone'
import { Filmstrip } from '@/components/filmstrip'
import { Inspector, type ExportState } from '@/components/inspector'
import { ActionButton } from '@/components/primitives'
import { Stage } from '@/components/stage'
import { Timeline } from '@/components/timeline'
import { Transport } from '@/components/transport'
import { ExportCancelled, exportFramesAsZip, saveBlob } from '@/lib/export'
import {
  computeWindow,
  createFrameGrabber,
  detectFrameRate,
  readVideoMeta,
  timeToFrame,
  type FrameGrabber,
  type GrabFormat,
  type VideoMeta,
} from '@/lib/frames'
import { cn } from '@/lib/utils'
import { Download, Loader2, Star } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Phase = 'idle' | 'loading' | 'ready' | 'error'

function useStripCount() {
  const [count, setCount] = useState(9)
  useEffect(() => {
    const update = () => {
      const width = window.innerWidth
      setCount(width < 480 ? 5 : width < 768 ? 7 : width < 1200 ? 9 : 11)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return count
}

function Mark() {
  return (
    <span
      className="grid size-9 shrink-0 grid-cols-2 gap-0.5 rounded-lg bg-ink p-1"
      aria-hidden="true"
    >
      <span className="rounded-[2px] bg-shu" />
      <span className="rounded-[2px] bg-yamabuki" />
      <span className="rounded-[2px] bg-wakatake" />
      <span className="rounded-[2px] bg-paper" />
    </span>
  )
}

export function Studio() {
  const [source, setSource] = useState<{ name: string; url: string } | null>(null)
  const [meta, setMeta] = useState<VideoMeta | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [step, setStep] = useState(1)
  const [picks, setPicks] = useState<number[]>([])
  const [format, setFormat] = useState<GrabFormat>('image/png')
  const [quality, setQuality] = useState(0.92)
  const [busyFrame, setBusyFrame] = useState(false)
  const [exportState, setExportState] = useState<ExportState>({
    running: false,
    done: 0,
    total: 0,
  })

  const viewerRef = useRef<HTMLVideoElement | null>(null)
  const workerRef = useRef<HTMLVideoElement | null>(null)
  const [viewerEl, setViewerEl] = useState<HTMLVideoElement | null>(null)
  const grabberRef = useRef<FrameGrabber | null>(null)
  const thumbCache = useRef(new Map<number, string>())
  const thumbPending = useRef(new Map<number, Promise<string>>())
  const cancelRef = useRef(false)

  const stripCount = useStripCount()

  const baseName = useMemo(
    () => (source ? source.name.replace(/\.[^.]+$/, '') || 'frame' : 'frame'),
    [source],
  )

  const attachViewer = useCallback((element: HTMLVideoElement | null) => {
    viewerRef.current = element
    setViewerEl(element)
  }, [])

  const loadFile = useCallback((file: File) => {
    const looksLikeVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(file.name)
    if (!looksLikeVideo) {
      setError('That file does not look like a video.')
      setPhase('error')
      return
    }
    setError(null)
    setNotice(null)
    setMeta(null)
    setFrame(0)
    setPicks([])
    setPlaying(false)
    setPhase('loading')
    thumbCache.current.clear()
    thumbPending.current.clear()
    grabberRef.current = null
    setSource({ name: file.name, url: URL.createObjectURL(file) })
  }, [])

  const loadSample = useCallback(async () => {
    setPhase('loading')
    setError(null)
    try {
      const response = await fetch('/sample.mp4')
      if (!response.ok) throw new Error('missing sample')
      const blob = await response.blob()
      loadFile(new File([blob], 'koma-sample.mp4', { type: blob.type || 'video/mp4' }))
    } catch {
      setError('The sample clip could not be loaded.')
      setPhase('error')
    }
  }, [loadFile])

  const reset = useCallback(() => {
    setPlaying(false)
    setPhase('idle')
    setMeta(null)
    setSource(null)
    setFrame(0)
    setPicks([])
    setError(null)
    setNotice(null)
    thumbCache.current.clear()
    thumbPending.current.clear()
    grabberRef.current = null
  }, [])

  useEffect(() => {
    return () => {
      if (source?.url) URL.revokeObjectURL(source.url)
    }
  }, [source])

  // Read the file once both decoders have it.
  useEffect(() => {
    if (!source) return
    const viewer = viewerRef.current
    const worker = workerRef.current
    if (!viewer || !worker) return
    let cancelled = false

    const run = async () => {
      try {
        const info = await readVideoMeta(viewer)
        if (cancelled) return
        if (!info.width || !info.height || !Number.isFinite(info.duration) || info.duration <= 0) {
          throw new Error('unreadable')
        }
        const detected = await detectFrameRate(viewer)
        if (cancelled) return
        const fps = detected ?? 30
        grabberRef.current = createFrameGrabber(worker)
        setMeta({
          duration: info.duration,
          width: info.width,
          height: info.height,
          fps,
          fpsDetected: detected !== null,
          frameCount: Math.max(1, Math.round(info.duration * fps)),
        })
        setFrame(0)
        setPhase('ready')
        try {
          viewer.currentTime = 0
        } catch {
          /* ignore */
        }
      } catch {
        if (cancelled) return
        setError('This video could not be decoded in your browser. Try an MP4 or WebM file.')
        setPhase('error')
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [source])

  useEffect(() => {
    const viewer = viewerRef.current
    if (viewer) viewer.muted = muted
  }, [muted, viewerEl])

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    if (playing) {
      void viewer.play().catch(() => setPlaying(false))
    } else {
      viewer.pause()
    }
  }, [playing, viewerEl])

  // Keep the frame readout in step with playback.
  useEffect(() => {
    if (!playing || !meta) return
    let handle = 0
    const tick = () => {
      const viewer = viewerRef.current
      if (viewer) {
        if (viewer.ended) {
          setPlaying(false)
          return
        }
        const next = timeToFrame(viewer.currentTime, meta.fps, meta.frameCount)
        setFrame((previous) => (previous === next ? previous : next))
      }
      handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [playing, meta])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const seekToFrame = useCallback(
    (next: number) => {
      if (!meta) return
      const clamped = Math.min(meta.frameCount - 1, Math.max(0, Math.round(next)))
      setFrame(clamped)
      if (playing) {
        const viewer = viewerRef.current
        if (viewer) {
          try {
            viewer.currentTime = (clamped + 0.5) / meta.fps
          } catch {
            /* ignore */
          }
        }
      }
    },
    [meta, playing],
  )

  const togglePick = useCallback((target: number) => {
    setPicks((previous) =>
      previous.includes(target)
        ? previous.filter((value) => value !== target)
        : [...previous, target].sort((a, b) => a - b),
    )
  }, [])

  const requestThumb = useCallback(
    (target: number) => {
      const cached = thumbCache.current.get(target)
      if (cached) return Promise.resolve(cached)
      const pending = thumbPending.current.get(target)
      if (pending) return pending
      const grabber = grabberRef.current
      if (!grabber || !meta) return Promise.resolve('')
      const promise = grabber
        .grabDataUrl(target, meta.fps, meta.duration, 280)
        .then((url) => {
          thumbCache.current.set(target, url)
          thumbPending.current.delete(target)
          return url
        })
        .catch(() => {
          thumbPending.current.delete(target)
          return ''
        })
      thumbPending.current.set(target, promise)
      return promise
    },
    [meta],
  )

  const downloadFrame = useCallback(
    async (target: number) => {
      const grabber = grabberRef.current
      if (!meta || !grabber) return
      setBusyFrame(true)
      try {
        const blob = await grabber.grabBlob(target, meta.fps, meta.duration, { format, quality })
        const extension = format === 'image/png' ? 'png' : 'jpg'
        await saveBlob(blob, `${baseName}_${String(target).padStart(6, '0')}.${extension}`)
      } catch {
        setNotice('That frame could not be encoded.')
      } finally {
        setBusyFrame(false)
      }
    },
    [meta, format, quality, baseName],
  )

  const runExport = useCallback(
    async (frames: number[]) => {
      const grabber = grabberRef.current
      if (!meta || !grabber || frames.length === 0) return
      cancelRef.current = false
      setExportState({ running: true, done: 0, total: frames.length })
      try {
        const blob = await exportFramesAsZip({
          frames,
          baseName,
          format,
          quality,
          grab: (target) => grabber.grabBlob(target, meta.fps, meta.duration, { format, quality }),
          onProgress: (done, total) => setExportState({ running: true, done, total }),
          shouldCancel: () => cancelRef.current,
        })
        await saveBlob(blob, `${baseName}_${frames.length}-frames.zip`)
      } catch (caught) {
        if (!(caught instanceof ExportCancelled)) {
          setNotice('The export could not be completed.')
        }
      } finally {
        setExportState({ running: false, done: 0, total: 0 })
      }
    },
    [meta, baseName, format, quality],
  )

  const changeFps = useCallback((fps: number) => {
    setMeta((previous) =>
      previous
        ? { ...previous, fps, frameCount: Math.max(1, Math.round(previous.duration * fps)) }
        : previous,
    )
    setFrame(0)
  }, [])

  useEffect(() => {
    if (phase !== 'ready' || !meta) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      const stride = event.shiftKey ? 10 : 1
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault()
          seekToFrame(frame - stride)
          break
        case 'ArrowRight':
          event.preventDefault()
          seekToFrame(frame + stride)
          break
        case 'Home':
          event.preventDefault()
          seekToFrame(0)
          break
        case 'End':
          event.preventDefault()
          seekToFrame(meta.frameCount - 1)
          break
        case ' ':
          if (target?.tagName === 'BUTTON') return
          event.preventDefault()
          setPlaying((previous) => !previous)
          break
        case 's':
        case 'S':
          togglePick(frame)
          break
        case 'd':
        case 'D':
          void downloadFrame(frame)
          break
        default:
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, meta, frame, seekToFrame, togglePick, downloadFrame])

  const stripWindow = useMemo(() => {
    if (!meta) return { start: 0, end: 0, frames: [] as number[] }
    return computeWindow(frame, stripCount, step, meta.frameCount)
  }, [frame, stripCount, step, meta])

  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-3 py-2.5 sm:px-6">
          <Mark />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold leading-none tracking-tight text-ink">Koma</p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.22em] text-ink-soft">
              frame extractor
            </p>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            {source ? (
              <span className="hidden max-w-[240px] truncate font-mono text-[11px] text-ink-soft sm:block">
                {source.name}
              </span>
            ) : null}
            {source ? (
              <ActionButton variant="outline" onClick={reset} className="h-9 px-3 text-xs">
                New video
              </ActionButton>
            ) : null}
          </div>
        </div>
      </header>

      {/* iOS Safari will not decode a video that is clipped to a pixel or fully
          transparent, so both decoders stay laid out at a real size off-screen. */}
      <div
        className="pointer-events-none fixed -left-[9999px] top-0 h-[180px] w-[320px] overflow-hidden"
        aria-hidden="true"
      >
        <video
          ref={attachViewer}
          src={source?.url}
          playsInline
          preload="auto"
          disablePictureInPicture
          onEnded={() => setPlaying(false)}
        />
        <video
          ref={workerRef}
          src={source?.url}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
        />
      </div>

      {phase === 'idle' || phase === 'error' ? (
        <DropZone
          onFile={loadFile}
          onSample={loadSample}
          busy={false}
          error={error}
        />
      ) : phase === 'loading' ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 px-4 py-24 text-center">
          <Loader2 className="size-6 animate-spin text-shu" aria-hidden="true" />
          <p className="text-sm font-medium text-ink">Reading {source?.name ?? 'video'}</p>
          <p className="font-mono text-[11px] text-ink-soft">measuring frame rate</p>
        </div>
      ) : meta ? (
        <main className="mx-auto grid max-w-[1440px] gap-3 px-3 py-3 sm:px-6 sm:py-4 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start lg:gap-5">
          <div className="flex min-w-0 flex-col gap-3">
            {notice ? (
              <div
                role="status"
                className="rounded-xl border border-[#f0c9a8] bg-[#fff4e8] px-3 py-2 text-xs font-medium text-[#8a3d00]"
              >
                {notice}
              </div>
            ) : null}

            <Stage
              video={viewerEl}
              frame={frame}
              fps={meta.fps}
              duration={meta.duration}
              playing={playing}
              width={meta.width}
              height={meta.height}
            />

            <Transport
              frame={frame}
              frameCount={meta.frameCount}
              fps={meta.fps}
              playing={playing}
              muted={muted}
              onSeek={seekToFrame}
              onTogglePlay={() => setPlaying((previous) => !previous)}
              onToggleMute={() => setMuted((previous) => !previous)}
            />

            <Timeline
              frame={frame}
              frameCount={meta.frameCount}
              duration={meta.duration}
              picks={picks}
              windowStart={stripWindow.start}
              windowEnd={stripWindow.end}
              onSeek={seekToFrame}
            />

            <div className="flex gap-2 sm:hidden">
              <ActionButton
                onClick={() => void downloadFrame(frame)}
                disabled={busyFrame || exportState.running}
                className="flex-1"
              >
                {busyFrame ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                Download frame
              </ActionButton>
              <ActionButton
                variant={picks.includes(frame) ? 'ink' : 'outline'}
                onClick={() => togglePick(frame)}
                aria-pressed={picks.includes(frame)}
                className="px-3"
              >
                <Star
                  className={cn('size-4', picks.includes(frame) && 'fill-yamabuki text-yamabuki')}
                  aria-hidden="true"
                />
                <span className="sr-only">
                  {picks.includes(frame) ? 'Remove pick' : 'Pick frame'}
                </span>
              </ActionButton>
            </div>

            <Filmstrip
              frames={stripWindow.frames}
              frame={frame}
              frameCount={meta.frameCount}
              step={step}
              onStep={setStep}
              onSelect={seekToFrame}
              picks={picks}
              onTogglePick={togglePick}
              thumbCache={thumbCache.current}
              requestThumb={requestThumb}
              windowStart={stripWindow.start}
              windowEnd={stripWindow.end}
            />

            <p className="hidden px-1 pb-2 text-[11px] leading-relaxed text-ink-soft sm:block">
              <span className="font-mono">←</span> <span className="font-mono">→</span> step a frame,
              hold <span className="font-mono">shift</span> for ten,{' '}
              <span className="font-mono">space</span> plays,{' '}
              <span className="font-mono">S</span> picks, <span className="font-mono">D</span>{' '}
              downloads. Shift-click a thumbnail to pick it.
            </p>
          </div>

          <aside className="min-w-0 lg:sticky lg:top-[68px]">
            <Inspector
              key={source?.url ?? 'none'}
              meta={meta}
              frame={frame}
              picks={picks}
              format={format}
              quality={quality}
              busyFrame={busyFrame}
              exportState={exportState}
              onFormat={setFormat}
              onQuality={setQuality}
              onFps={changeFps}
              onTogglePick={togglePick}
              onDownloadFrame={downloadFrame}
              onDownloadPicks={() => void runExport(picks)}
              onClearPicks={() => setPicks([])}
              onExportRange={(from, to, rangeStep) => {
                const frames: number[] = []
                const start = Math.min(from, to)
                const end = Math.max(from, to)
                for (let value = start; value <= end; value += Math.max(1, rangeStep)) {
                  frames.push(value)
                }
                void runExport(frames)
              }}
              onCancelExport={() => {
                cancelRef.current = true
              }}
            />
          </aside>
        </main>
      ) : null}
    </div>
  )
}
