'use client'

import type { Cell, FrameKey, KomaEngine, Source } from '@/lib/types'
import { parseFrameKey } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Star, Trash2 } from 'lucide-react'
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { ConfirmSheet } from './bottom-sheet'
import { ToolButton, formatTime } from './primitives'

const STORAGE_KEY = 'koma.columns'
const MIN_COLUMNS = 2
const GAP = 2
const ROWS_PER_CHUNK = 4
/** Smallest cell width (px) that still shows the time label. */
const LABEL_MIN_WIDTH = 72

function maxColumns(): number {
  if (typeof window === 'undefined') return 6
  return window.matchMedia('(pointer: coarse)').matches ? 6 : 8
}

function defaultColumns(): number {
  const width = window.innerWidth
  if (width < 640) return 3
  if (width < 1024) return 4
  return 6
}

/** Persisted column count (2–6 on touch, 2–8 with a mouse). Client-only. */
export function useColumns(): [number, (columns: number) => void] {
  const [columns, setColumns] = useState<number>(() => {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY))
    const base = Number.isInteger(stored) && stored > 0 ? stored : defaultColumns()
    return Math.min(maxColumns(), Math.max(MIN_COLUMNS, base))
  })
  const set = useCallback((next: number) => {
    const clamped = Math.min(maxColumns(), Math.max(MIN_COLUMNS, Math.round(next)))
    setColumns(clamped)
    try {
      window.localStorage.setItem(STORAGE_KEY, String(clamped))
    } catch {
      /* private mode */
    }
  }, [])
  return [columns, set]
}

/** Collects which cells are on screen and reports them, debounced. */
class Visibility {
  private io: IntersectionObserver | null = null
  private visible = new Set<FrameKey>()
  private timer: number | undefined

  constructor(private readonly report: (keys: FrameKey[]) => void) {}

  private ensure(): IntersectionObserver {
    if (!this.io) {
      this.io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const key = (entry.target as HTMLElement).dataset.key
            if (!key) continue
            if (entry.isIntersecting) this.visible.add(key)
            else this.visible.delete(key)
          }
          this.schedule()
        },
        { rootMargin: '300px 0px' },
      )
    }
    return this.io
  }

  observe(el: HTMLElement) {
    this.ensure().observe(el)
  }

  unobserve(el: HTMLElement) {
    this.io?.unobserve(el)
    const key = el.dataset.key
    if (key) this.visible.delete(key)
  }

  private schedule() {
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.report([...this.visible]), 100)
  }

  dispose() {
    window.clearTimeout(this.timer)
  }
}

type CellItem = { cell: Cell; index: number; picked: boolean }
/** A video, or a run of consecutive photos shown as one section. */
type Group = { key: string; sources: Source[]; isPhoto: boolean; items: CellItem[] }

const GridCell = memo(function GridCell({
  cell,
  index,
  picked,
  aspect,
  showTime,
  isPhoto,
  tracker,
  onOpen,
}: {
  cell: Cell
  index: number
  picked: boolean
  aspect: number
  showTime: boolean
  isPhoto: boolean
  tracker: Visibility
  onOpen: (index: number) => void
}) {
  const ref = useCallback(
    (el: HTMLButtonElement | null) => {
      if (!el) return
      tracker.observe(el)
      return () => tracker.unobserve(el)
    },
    [tracker],
  )
  const label = isPhoto ? 'Photo' : formatTime(cell.time)
  return (
    <button
      ref={ref}
      type="button"
      data-key={cell.key}
      aria-label={`${label}${cell.suggested ? ', suggested' : ''}${picked ? ', picked' : ''}`}
      onClick={() => onOpen(index)}
      style={{ aspectRatio: aspect }}
      className="relative block w-full overflow-hidden bg-paper-2 outline-offset-[-2px]"
    >
      {cell.thumbUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cell.thumbUrl}
          alt=""
          draggable={false}
          decoding="async"
          className="size-full object-cover"
        />
      ) : null}
      {cell.suggested ? (
        <span
          aria-hidden
          className="absolute right-0 top-0 size-4 bg-yamabuki [clip-path:polygon(0_0,100%_0,100%_100%)]"
        />
      ) : null}
      {showTime && !isPhoto ? (
        <span
          aria-hidden
          className="tabular absolute bottom-1 left-1 rounded bg-ink/60 px-1 font-mono text-xs leading-4 text-white"
        >
          {label}
        </span>
      ) : null}
      {picked ? (
        <Star
          aria-hidden
          className="absolute bottom-1 right-1 size-5 fill-yamabuki text-yamabuki drop-shadow-[0_1px_1px_rgb(0_0_0/0.5)]"
        />
      ) : null}
    </button>
  )
})

export function SheetGrid({
  engine,
  sources,
  cells,
  picks,
  columns,
  onColumnsChange,
  keysEnabled,
  onOpen,
}: {
  engine: KomaEngine
  sources: Source[]
  /** Cells currently shown (already filtered). */
  cells: Cell[]
  picks: FrameKey[]
  columns: number
  onColumnsChange: (columns: number) => void
  keysEnabled: boolean
  onOpen: (items: Cell[], index: number) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [removing, setRemoving] = useState<Source[] | null>(null)

  const tracker = useMemo(() => new Visibility((keys) => engine.prioritize(keys)), [engine])
  useEffect(() => () => tracker.dispose(), [tracker])

  // Latest values for native listeners
  const columnsRef = useRef(columns)
  const changeRef = useRef(onColumnsChange)
  const cellsRef = useRef(cells)
  const openRef = useRef(onOpen)
  const keysRef = useRef(keysEnabled)
  useEffect(() => {
    columnsRef.current = columns
    changeRef.current = onColumnsChange
    cellsRef.current = cells
    openRef.current = onOpen
    keysRef.current = keysEnabled
  })

  const handleOpen = useCallback((index: number) => openRef.current(cellsRef.current, index), [])

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Pinch (touch), ctrl/cmd + wheel, +/- keys
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let startDistance = 0
    const distance = (event: TouchEvent) =>
      Math.hypot(
        event.touches[0].clientX - event.touches[1].clientX,
        event.touches[0].clientY - event.touches[1].clientY,
      )
    const onTouchStart = (event: TouchEvent) => {
      startDistance = event.touches.length === 2 ? distance(event) : 0
    }
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || startDistance === 0) return
      event.preventDefault()
      const ratio = distance(event) / startDistance
      if (ratio > 1.3) {
        changeRef.current(columnsRef.current - 1)
        startDistance = distance(event)
      } else if (ratio < 0.77) {
        changeRef.current(columnsRef.current + 1)
        startDistance = distance(event)
      }
    }
    const onTouchEnd = () => {
      startDistance = 0
    }
    let wheelAcc = 0
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      wheelAcc += event.deltaY
      if (Math.abs(wheelAcc) >= 40) {
        changeRef.current(columnsRef.current + (wheelAcc > 0 ? 1 : -1))
        wheelAcc = 0
      }
    }
    const onGesture = (event: Event) => event.preventDefault()
    const onKey = (event: KeyboardEvent) => {
      if (!keysRef.current || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (event.key === '+' || event.key === '=') changeRef.current(columnsRef.current - 1)
      else if (event.key === '-' || event.key === '_') changeRef.current(columnsRef.current + 1)
    }
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', onGesture)
    el.addEventListener('gesturechange', onGesture)
    window.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', onGesture)
      el.removeEventListener('gesturechange', onGesture)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const groups = useMemo<Group[]>(() => {
    const byId = new Map(sources.map((source) => [source.id, source]))
    const pickedFrames = new Map<string, number[]>()
    for (const key of picks) {
      const ref = parseFrameKey(key)
      const list = pickedFrames.get(ref.sourceId)
      if (list) list.push(ref.frame)
      else pickedFrames.set(ref.sourceId, [ref.frame])
    }
    const result: Group[] = []
    let current = null as Group | null
    cells.forEach((cell, index) => {
      const source = byId.get(cell.sourceId)
      if (!source) return
      const isPhoto = source.kind === 'image'
      const continues =
        current !== null &&
        (isPhoto
          ? current.isPhoto
          : !current.isPhoto && current.sources[0].id === source.id)
      if (!continues) {
        current = { key: source.id, sources: [source], isPhoto, items: [] }
        result.push(current)
      } else if (current && isPhoto && !current.sources.includes(source)) {
        current.sources.push(source)
      }
      const frames = pickedFrames.get(cell.sourceId)
      const picked = frames ? frames.some((f) => f >= cell.frame && f < cell.spanEnd) : false
      current?.items.push({ cell, index, picked })
    })
    return result
  }, [sources, cells, picks])

  const cellWidth = width > 0 ? (width - GAP * (columns - 1)) / columns : 0
  const showTime = cellWidth >= LABEL_MIN_WIDTH
  const chunkSize = columns * ROWS_PER_CHUNK

  return (
    <div
      ref={rootRef}
      className="pb-[calc(env(safe-area-inset-bottom)+88px)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      style={{ touchAction: 'pan-y' }}
    >
      {groups.map(({ key, sources: groupSources, isPhoto, items }) => {
        const source = groupSources[0]
        // Photos have mixed orientations, so they share a square tile.
        const aspect = isPhoto
          ? 1
          : source.width > 0 && source.height > 0
            ? source.width / source.height
            : 16 / 9
        const title = isPhoto ? 'Photos' : source.name
        const removeLabel = isPhoto ? `Remove ${groupSources.length} photos` : `Remove ${source.name}`
        const rowHeight = cellWidth / aspect + GAP
        const chunks: CellItem[][] = []
        for (let i = 0; i < items.length; i += chunkSize) chunks.push(items.slice(i, i + chunkSize))
        return (
          <section key={key} aria-label={title}>
            <div className="flex h-11 items-center gap-2 pl-3 pr-1">
              <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
              <span className="tabular shrink-0 font-mono text-xs text-ink-soft">
                {isPhoto ? groupSources.length : formatTime(source.duration ?? 0)}
              </span>
              <ToolButton label={removeLabel} onClick={() => setRemoving(groupSources)}>
                <Trash2 className="size-[18px] text-ink-soft" />
              </ToolButton>
            </div>
            {chunks.map((chunk, chunkIndex) => {
              const rows = Math.ceil(chunk.length / columns)
              const style: CSSProperties = {
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gap: GAP,
                paddingBottom: GAP,
                contentVisibility: 'auto',
                containIntrinsicSize: cellWidth > 0 ? `auto ${rows * rowHeight}px` : undefined,
              }
              return (
                <div key={chunkIndex} className={cn('grid')} style={style}>
                  {chunk.map(({ cell, index, picked }) => (
                    <GridCell
                      key={cell.key}
                      cell={cell}
                      index={index}
                      picked={picked}
                      aspect={aspect}
                      showTime={showTime}
                      isPhoto={isPhoto}
                      tracker={tracker}
                      onOpen={handleOpen}
                    />
                  ))}
                </div>
              )
            })}
          </section>
        )
      })}
      <ConfirmSheet
        open={removing !== null}
        title={
          !removing
            ? 'Remove?'
            : removing.length === 1
              ? `Remove ${removing[0].name}?`
              : `Remove ${removing.length} photos?`
        }
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) for (const item of removing) engine.removeSource(item.id)
        }}
      />
    </div>
  )
}
