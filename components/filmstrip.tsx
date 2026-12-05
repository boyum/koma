'use client'

import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'

const STEPS = [1, 2, 5, 10, 25, 50]

function Thumb({
  frame,
  active,
  picked,
  thumbCache,
  requestThumb,
  onSelect,
  onTogglePick,
}: {
  frame: number
  active: boolean
  picked: boolean
  thumbCache: Map<number, string>
  requestThumb: (frame: number) => Promise<string>
  onSelect: (frame: number) => void
  onTogglePick: (frame: number) => void
}) {
  const [src, setSrc] = useState<string | null>(() => thumbCache.get(frame) ?? null)

  useEffect(() => {
    const cached = thumbCache.get(frame)
    if (cached) {
      setSrc(cached)
      return
    }
    let cancelled = false
    void requestThumb(frame).then((url) => {
      if (!cancelled && url) setSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [frame, thumbCache, requestThumb])

  return (
    <button
      type="button"
      onClick={(event) => {
        if (event.shiftKey) {
          onTogglePick(frame)
          return
        }
        onSelect(frame)
      }}
      aria-label={`Frame ${frame}${picked ? ', picked' : ''}`}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'group relative h-14 min-w-0 flex-1 overflow-hidden rounded-lg border-2 transition-[border-color,transform,box-shadow] duration-150 sm:h-16',
        active
          ? 'border-shu shadow-[0_2px_10px_-2px_rgba(235,97,1,0.55)]'
          : 'border-transparent hover:border-line',
      )}
    >
      <span className="absolute inset-0 bg-stage" aria-hidden="true" />
      {src ? (
        <img
          src={src || '/placeholder.svg'}
          alt=""
          className="absolute inset-0 size-full object-contain"
          draggable={false}
        />
      ) : (
        <span className="absolute inset-0 animate-pulse bg-white/10" aria-hidden="true" />
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1 pb-0.5 pt-2 text-left font-mono text-[9px] tabular text-white/85">
        {frame}
      </span>
      {picked ? (
        <span
          className="absolute right-1 top-1 size-1.5 rounded-full bg-yamabuki ring-1 ring-black/30"
          aria-hidden="true"
        />
      ) : null}
    </button>
  )
}

export function Filmstrip({
  frames,
  frame,
  frameCount,
  step,
  onStep,
  onSelect,
  picks,
  onTogglePick,
  thumbCache,
  requestThumb,
  windowStart,
  windowEnd,
}: {
  frames: number[]
  frame: number
  frameCount: number
  step: number
  onStep: (step: number) => void
  onSelect: (frame: number) => void
  picks: number[]
  onTogglePick: (frame: number) => void
  thumbCache: Map<number, string>
  requestThumb: (frame: number) => Promise<string>
  windowStart: number
  windowEnd: number
}) {
  const activeFrame = frames.reduce(
    (best, candidate) =>
      Math.abs(candidate - frame) < Math.abs(best - frame) ? candidate : best,
    frames[0] ?? frame,
  )

  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Frames
          </span>
          <span className="font-mono text-xs font-medium tabular text-ink">
            {windowStart}&ndash;{windowEnd}
          </span>
          <span className="font-mono text-[10px] tabular text-ink-soft">of {frameCount}</span>
        </div>

        <div className="flex items-center gap-1">
          <span className="mr-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
            step
          </span>
          {STEPS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onStep(value)}
              aria-pressed={step === value}
              className={cn(
                'h-7 min-w-7 rounded-md px-1.5 font-mono text-[11px] tabular transition-colors duration-150',
                step === value
                  ? 'bg-ink text-paper'
                  : 'text-ink-soft hover:bg-paper-2 hover:text-ink',
              )}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <div className="sprockets h-1.5 w-full" aria-hidden="true" />

      <div className="flex gap-1.5 py-1.5">
        {frames.map((candidate) => (
          <Thumb
            key={candidate}
            frame={candidate}
            active={candidate === activeFrame}
            picked={picks.includes(candidate)}
            thumbCache={thumbCache}
            requestThumb={requestThumb}
            onSelect={onSelect}
            onTogglePick={onTogglePick}
          />
        ))}
      </div>

      <div className="sprockets h-1.5 w-full" aria-hidden="true" />
    </div>
  )
}
