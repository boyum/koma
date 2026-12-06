'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronLeft, ChevronRight, Focus, LoaderCircle, Star, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { frameKey } from '@/lib/types'
import type { FrameRef, KomaEngine } from '@/lib/types'
import { useGestures } from './viewer/use-gestures'
import { ScrubStrip } from './viewer/scrub-strip'

type Shown = { url: string; key: string; /** 0 thumb, 1 preview, 2 full */ rank: number }

const noop = () => {}

function formatTime(frame: number, fps: number): string {
  const f = fps > 0 ? fps : 30
  const t = frame / f
  const whole = Math.floor(t + 1e-9)
  const ff = Math.min(Math.round((t - whole) * f), Math.max(1, Math.ceil(f)) - 1)
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${m}:${String(s).padStart(2, '0')}.${String(Math.max(0, ff)).padStart(2, '0')}`
}

export function Viewer({
  engine,
  items,
  index,
  onIndexChange,
  onClose,
}: {
  engine: KomaEngine
  items: FrameRef[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const state = useSyncExternalStore(
    useCallback((l: () => void) => engine.subscribe(l), [engine]),
    () => engine.getSnapshot(),
    () => engine.getSnapshot(),
  )

  const item: FrameRef | undefined = items[index]
  const source = item ? state.sources.find((s) => s.id === item.sourceId) : undefined
  const isVideo = source?.kind === 'video'
  const fps = source?.fps && source.fps > 0 ? source.fps : 30
  const maxFrame = isVideo ? Math.max(0, (source?.frameCount ?? (item?.frame ?? 0) + 1) - 1) : 0

  // Fine-tune override, tied to the cell it was made on so it resets when the index changes.
  const itemKey = item ? `${index}:${frameKey(item)}` : ''
  const [override, setOverride] = useState<{ key: string; frame: number } | null>(null)
  const frame = item
    ? Math.min(maxFrame, Math.max(0, override && override.key === itemKey ? override.frame : item.frame))
    : 0
  const currentRef = useMemo<FrameRef>(
    () => ({ sourceId: item?.sourceId ?? '', frame: item ? frame : 0 }),
    [item, frame],
  )
  const currentKey = frameKey(currentRef)
  const picked = item ? engine.isPicked(currentRef) : false

  const itemKeyRef = useRef(itemKey)
  const frameRef = useRef(frame)
  itemKeyRef.current = itemKey
  frameRef.current = frame

  // ---------- chrome ----------
  const [chromeVisible, setChromeVisible] = useState(true)
  const [scrubbing, setScrubbing] = useState(false)
  const [finding, setFinding] = useState(false)
  const findingRef = useRef(false)
  const chromeShown = chromeVisible || scrubbing || finding

  // ---------- refs / gestures ----------
  const dialogRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const slideRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const [wantFull, setWantFull] = useState(false)

  const indexRef = useRef(index)
  const countRef = useRef(items.length)
  indexRef.current = index
  countRef.current = items.length

  // Slide-in handling after navigation: new item stays invisible until its first image is shown.
  const enterRef = useRef<{ dir: 1 | -1; timer: number } | null>(null)
  const playEnter = useCallback(() => {
    const e = enterRef.current
    const slide = slideRef.current
    if (!e) return
    enterRef.current = null
    window.clearTimeout(e.timer)
    if (!slide) return
    slide.style.opacity = ''
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    slide.animate(
      [
        { transform: `translate3d(${e.dir * 56}px,0,0)`, opacity: 0 },
        { transform: 'translate3d(0,0,0)', opacity: 1 },
      ],
      { duration: 180, easing: 'ease-out' },
    )
  }, [])

  const goItem = useCallback(
    (dir: 1 | -1) => {
      const next = indexRef.current + dir
      if (next < 0 || next >= countRef.current) return
      if (enterRef.current) window.clearTimeout(enterRef.current.timer)
      const slide = slideRef.current
      if (slide) slide.style.opacity = '0'
      enterRef.current = { dir, timer: window.setTimeout(playEnter, 350) }
      onIndexChange(next)
    },
    [onIndexChange, playEnter],
  )
  useEffect(
    () => () => {
      if (enterRef.current) window.clearTimeout(enterRef.current.timer)
    },
    [],
  )

  const gestures = useGestures({
    stageRef,
    slideRef,
    zoomRef,
    getAspect: () => {
      const img = imgRef.current
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) return img.naturalWidth / img.naturalHeight
      return source && source.height > 0 ? source.width / source.height : 16 / 9
    },
    canNavigate: (dir) => {
      const n = indexRef.current + dir
      return n >= 0 && n < countRef.current
    },
    onNavigate: goItem,
    onClose,
    onTap: () => setChromeVisible((v) => !v),
    onZoomedChange: setWantFull,
  })

  const resetZoom = gestures.reset
  useLayoutEffect(() => {
    resetZoom()
  }, [index, resetZoom])

  // ---------- image loading ----------
  const [shown, setShown] = useState<Shown | null>(null)
  const shownRef = useRef<Shown | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const prefetched = useRef(new Set<string>())
  const wantedRank = wantFull ? 2 : 1

  useEffect(() => {
    if (!currentRef.sourceId) return
    let cancelled = false
    const timers: number[] = []
    const cur = shownRef.current
    let rank = cur && cur.key === currentKey ? cur.rank : -1

    const apply = (url: string, r: number) => {
      if (cancelled || r <= rank) return
      rank = r
      const next = { url, key: currentKey, rank: r }
      shownRef.current = next
      setShown(next)
    }

    if (rank < 0) {
      engine
        .getThumb(currentRef)
        .then((url) => apply(url, 0))
        .catch(noop)
    }

    if (rank < wantedRank) {
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
      const width = Math.round(Math.min(window.innerWidth * dpr, 2560))
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return
          engine
            .grabPreview(currentRef, wantedRank === 2 ? undefined : width)
            .then((url) => {
              apply(url, wantedRank)
              if (cancelled) return
              setFailed(null)
              // Prefetch neighbours at screen size once this one is on screen.
              for (const d of [1, -1]) {
                const n = items[index + d]
                if (!n) continue
                const k = `${frameKey(n)}@${width}`
                if (prefetched.current.has(k)) continue
                prefetched.current.add(k)
                engine.grabPreview(n, width).catch(() => prefetched.current.delete(k))
              }
            })
            .catch(() => {
              if (!cancelled) setFailed(`${currentKey}@${wantedRank}`)
            })
        }, 50),
      )
    }

    return () => {
      cancelled = true
      timers.forEach((t) => window.clearTimeout(t))
    }
    // items/index only matter for prefetch; currentKey covers the frame itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, currentKey, wantedRank, index])

  // First image for a new item: let it slide in.
  useEffect(() => {
    if (shown && shown.key === currentKey) playEnter()
  }, [shown, currentKey, playEnter])

  const failure = failed === `${currentKey}@${wantedRank}` ? failed : null
  const loading = !failure && (!shown || shown.key !== currentKey || shown.rank < wantedRank)

  // ---------- engine pause, scroll lock, focus ----------
  useEffect(() => {
    engine.setBackgroundPaused(true)
    return () => engine.setBackgroundPaused(false)
  }, [engine])

  useEffect(() => {
    const body = document.body
    const prev = { overflow: body.style.overflow, overscroll: body.style.overscrollBehavior }
    body.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    return () => {
      body.style.overflow = prev.overflow
      body.style.overscrollBehavior = prev.overscroll
    }
  }, [])

  useEffect(() => {
    const el = dialogRef.current
    const previous = document.activeElement as HTMLElement | null
    el?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return
      setChromeVisible(true)
      const list = [...el.querySelectorAll<HTMLElement>('button, [tabindex="0"]')].filter(
        (n) => !n.closest('[inert]') && !(n instanceof HTMLButtonElement && n.disabled),
      )
      if (list.length === 0) {
        e.preventDefault()
        el.focus()
        return
      }
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      if (!el.contains(active) || active === el) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [])

  // ---------- actions ----------
  const setFrame = useCallback(
    (f: number) => {
      if (!isVideo) return
      const next = Math.min(maxFrame, Math.max(0, Math.round(f)))
      frameRef.current = next
      setOverride({ key: itemKeyRef.current, frame: next })
    },
    [isVideo, maxFrame],
  )
  const stepFrame = useCallback((d: number) => setFrame(frameRef.current + d), [setFrame])

  const togglePick = useCallback(() => {
    if (!item) return
    engine.togglePick({ sourceId: item.sourceId, frame: frameRef.current })
    navigator.vibrate?.(10)
  }, [engine, item])

  const sharpest = useCallback(() => {
    if (!isVideo || findingRef.current || !item) return
    findingRef.current = true
    setFinding(true)
    const k = itemKeyRef.current
    engine
      .findSharpestNear({ sourceId: item.sourceId, frame: frameRef.current })
      .then((f) => {
        if (itemKeyRef.current === k) setFrame(f)
      })
      .catch(noop)
      .finally(() => {
        findingRef.current = false
        setFinding(false)
      })
  }, [engine, isVideo, item, setFrame])

  const actions = useRef({ goItem, stepFrame, togglePick, sharpest, onClose, gestures })
  useEffect(() => {
    actions.current = { goItem, stepFrame, togglePick, sharpest, onClose, gestures }
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const a = actions.current
      switch (e.key) {
        case 'ArrowLeft':
          e.shiftKey ? a.stepFrame(-1) : a.goItem(-1)
          break
        case 'ArrowRight':
          e.shiftKey ? a.stepFrame(1) : a.goItem(1)
          break
        case ',':
        case '<':
          a.stepFrame(-1)
          break
        case '.':
        case '>':
          a.stepFrame(1)
          break
        case 's':
        case 'S':
          a.togglePick()
          break
        case 'f':
        case 'F':
          a.sharpest()
          break
        case 'Escape':
          a.onClose()
          break
        case '+':
        case '=':
          a.gestures.zoomBy(1.5)
          break
        case '-':
        case '_':
          a.gestures.zoomBy(1 / 1.5)
          break
        case '0':
          a.gestures.zoomReset()
          break
        default:
          return
      }
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const offset = item ? frame - item.frame : 0
  const offsetLabel = offset > 0 ? `+${offset}` : String(offset)
  const chromeCls = cn(
    'absolute inset-x-0 transition-opacity duration-200',
    chromeShown ? 'opacity-100' : 'pointer-events-none opacity-0',
  )
  const round = 'inline-flex shrink-0 items-center justify-center transition-[background-color,transform] active:scale-95'

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Frame viewer"
      tabIndex={-1}
      className="fixed inset-0 z-50 select-none overflow-hidden overscroll-none bg-[#07090d] text-white outline-none"
    >
      <div ref={stageRef} className="absolute inset-0 touch-none" style={{ touchAction: 'none' }}>
        <div ref={slideRef} className="absolute inset-0 will-change-transform">
          <div ref={zoomRef} className="absolute inset-0 will-change-transform">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={shown.url}
                alt=""
                draggable={false}
                className={cn(
                  'pointer-events-none absolute inset-0 size-full object-contain',
                  shown.rank === 0 && 'blur-[3px]',
                )}
              />
            ) : null}
          </div>
        </div>
      </div>

      {loading ? (
        <div
          aria-hidden
          className="pointer-events-none absolute right-4 top-[calc(env(safe-area-inset-top)+4.5rem)] rounded-full bg-black/50 p-1.5"
        >
          <LoaderCircle className="size-4 animate-spin" />
        </div>
      ) : null}
      {failure ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-mono text-sm text-white/80"
        >
          Can&apos;t load frame
        </p>
      ) : null}

      {/* Top bar */}
      <div
        inert={!chromeShown}
        className={cn(
          chromeCls,
          'top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pb-6 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))]',
        )}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className={cn(round, 'size-11 rounded-full hover:bg-white/15')}
        >
          <X className="size-6" />
        </button>
        <span className="font-mono text-sm tabular-nums">
          {index + 1} / {items.length}
        </span>
        <span className="min-w-0 flex-1 truncate text-right font-mono text-xs text-white/70">
          {source?.name ?? ''}
        </span>
      </div>

      {/* Bottom controls */}
      <div
        inert={!chromeShown}
        className={cn(
          chromeCls,
          'bottom-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-10',
        )}
      >
        {isVideo ? (
          <div className="mb-2 flex items-baseline justify-between px-1 font-mono text-sm tabular-nums">
            <span>{formatTime(frame, fps)}</span>
            {offset !== 0 ? (
              <span className="text-yamabuki" aria-label="Frames from cell">
                {offsetLabel}
              </span>
            ) : null}
          </div>
        ) : null}
        {isVideo ? (
          <ScrubStrip frame={frame} min={0} max={maxFrame} onFrame={setFrame} onScrubbing={setScrubbing} />
        ) : null}
        <div className={cn('flex items-center gap-2', isVideo && 'mt-2')}>
          {isVideo ? (
            <>
              <button
                type="button"
                aria-label="Previous frame"
                disabled={frame <= 0}
                onClick={() => stepFrame(-1)}
                className={cn(round, 'size-11 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30')}
              >
                <ChevronLeft className="size-6" />
              </button>
              <button
                type="button"
                aria-label="Next frame"
                disabled={frame >= maxFrame}
                onClick={() => stepFrame(1)}
                className={cn(round, 'size-11 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30')}
              >
                <ChevronRight className="size-6" />
              </button>
              <button
                type="button"
                onClick={sharpest}
                disabled={finding}
                className={cn(
                  round,
                  'h-11 gap-2 rounded-xl bg-white/10 px-3 text-sm font-semibold hover:bg-white/20 disabled:opacity-70',
                )}
              >
                {finding ? <LoaderCircle className="size-5 animate-spin" /> : <Focus className="size-5" />}
                Sharpest
              </button>
            </>
          ) : null}
          <button
            type="button"
            aria-label={picked ? 'Unpick frame' : 'Pick frame'}
            aria-pressed={picked}
            onClick={togglePick}
            className={cn(
              round,
              'ml-auto size-16 rounded-full border',
              picked
                ? 'border-yamabuki bg-yamabuki text-ink hover:bg-yamabuki'
                : 'border-white/25 bg-black/55 text-white backdrop-blur hover:bg-black/70',
            )}
          >
            <Star className={cn('size-8', picked && 'fill-current')} />
          </button>
        </div>
      </div>
    </div>
  )
}
