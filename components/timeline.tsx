'use client'

import { formatClock, niceTickInterval } from '@/lib/frames'
import { useCallback, useMemo, useRef } from 'react'

export function Timeline({
  frame,
  frameCount,
  duration,
  picks,
  windowStart,
  windowEnd,
  onSeek,
}: {
  frame: number
  frameCount: number
  duration: number
  picks: number[]
  windowStart: number
  windowEnd: number
  onSeek: (frame: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const last = Math.max(1, frameCount - 1)

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const element = trackRef.current
      if (!element) return
      const rect = element.getBoundingClientRect()
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
      onSeek(Math.round(ratio * last))
    },
    [last, onSeek],
  )

  const ticks = useMemo(() => {
    const interval = niceTickInterval(duration)
    const marks: number[] = []
    for (let time = 0; time <= duration + 0.001; time += interval) marks.push(time)
    return marks
  }, [duration])

  const playheadPercent = (frame / last) * 100
  const windowLeft = (windowStart / last) * 100
  const windowWidth = Math.max(0.6, ((windowEnd - windowStart) / last) * 100)

  return (
    <div className="rounded-2xl border border-line bg-white px-3 pb-2 pt-1">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={frame}
        aria-valuetext={`Frame ${frame} of ${frameCount}`}
        onPointerDown={(event) => {
          draggingRef.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          seekFromClientX(event.clientX)
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return
          seekFromClientX(event.clientX)
        }}
        onPointerUp={(event) => {
          draggingRef.current = false
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onPointerCancel={() => {
          draggingRef.current = false
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            onSeek(frame - 1)
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            onSeek(frame + 1)
          } else if (event.key === 'Home') {
            event.preventDefault()
            onSeek(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            onSeek(last)
          }
        }}
        className="relative h-10 cursor-pointer touch-none select-none"
      >
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-paper-2" />

        <div
          className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-yamabuki/45"
          style={{ left: `${windowLeft}%`, width: `${windowWidth}%` }}
        />

        {ticks.map((time) => (
          <span
            key={time}
            aria-hidden="true"
            className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-line"
            style={{ left: `${(time / Math.max(duration, 0.001)) * 100}%` }}
          />
        ))}

        {picks.map((picked) => (
          <span
            key={picked}
            aria-hidden="true"
            className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-wakatake ring-1 ring-white"
            style={{ left: `${(picked / last) * 100}%` }}
          />
        ))}

        <span
          aria-hidden="true"
          className="absolute top-1/2 h-5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-shu"
          style={{ left: `${playheadPercent}%` }}
        />
        <span
          aria-hidden="true"
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-shu bg-white"
          style={{ left: `${playheadPercent}%` }}
        />
      </div>

      <div className="flex justify-between px-0.5 font-mono text-[10px] tabular text-ink-soft/80">
        <span>0:00</span>
        <span className="hidden sm:inline">{formatClock(duration / 2)}</span>
        <span>{formatClock(duration)}</span>
      </div>
    </div>
  )
}
