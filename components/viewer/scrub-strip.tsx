'use client'

import { useRef } from 'react'

const PX_PER_FRAME = 10

/**
 * Horisontal berøringsstripe. Å dra mot venstre går framover i tid (tikkene følger fingeren),
 * ca. 10 px per bilde, regnet fra bildet draget startet på.
 */
export function ScrubStrip({
  frame,
  min,
  max,
  onFrame,
  onScrubbing,
}: {
  frame: number
  min: number
  max: number
  onFrame: (frame: number) => void
  onScrubbing: (scrubbing: boolean) => void
}) {
  const drag = useRef<{ id: number; x: number; base: number } | null>(null)
  const latest = useRef(frame)
  latest.current = frame

  const end = (id: number) => {
    if (drag.current?.id !== id) return
    drag.current = null
    onScrubbing(false)
  }

  // Tikkene ligger i et bredt lag; bare fasen under 100 px må flyttes.
  const phase = -(((frame % 10) + 10) % 10) * PX_PER_FRAME

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Bla gjennom bilder"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={frame}
      className="relative h-12 w-full touch-none overflow-hidden rounded-xl bg-white/10 outline-none focus-visible:ring-2 focus-visible:ring-shu"
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        if (drag.current) return
        drag.current = { id: e.pointerId, x: e.clientX, base: latest.current }
        e.currentTarget.setPointerCapture(e.pointerId)
        onScrubbing(true)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const next = Math.min(max, Math.max(min, d.base + Math.round(-(e.clientX - d.x) / PX_PER_FRAME)))
        if (next !== latest.current) {
          latest.current = next
          onFrame(next)
        }
      }}
      onPointerUp={(e) => end(e.pointerId)}
      onPointerCancel={(e) => end(e.pointerId)}
      onLostPointerCapture={(e) => end(e.pointerId)}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-1/2 w-[20000px] will-change-transform"
        style={{
          transform: `translateX(${phase - 10000}px)`,
          backgroundImage:
            'repeating-linear-gradient(90deg, rgba(255,255,255,0.85) 0 2px, transparent 2px 100px), repeating-linear-gradient(90deg, rgba(255,255,255,0.4) 0 1px, transparent 1px 10px)',
          backgroundSize: '100% 55%, 100% 32%',
          backgroundRepeat: 'no-repeat, no-repeat',
          backgroundPosition: '0 100%, 0 100%',
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-1.5 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-shu"
      />
    </div>
  )
}
