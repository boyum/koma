'use client'

import { ToolButton } from '@/components/primitives'
import { formatTimecode, padFrame } from '@/lib/frames'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play, Volume2, VolumeX } from 'lucide-react'

export function Transport({
  frame,
  frameCount,
  fps,
  playing,
  muted,
  onSeek,
  onTogglePlay,
  onToggleMute,
}: {
  frame: number
  frameCount: number
  fps: number
  playing: boolean
  muted: boolean
  onSeek: (frame: number) => void
  onTogglePlay: () => void
  onToggleMute: () => void
}) {
  const last = frameCount - 1

  return (
    <div className="rounded-2xl border border-line bg-white px-3 py-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="order-2 flex items-center justify-between gap-2 sm:order-1 sm:flex-1 sm:justify-start">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-lg font-medium tabular leading-none text-ink">
              {padFrame(frame, frameCount)}
            </span>
            <span className="font-mono text-[11px] tabular text-ink-soft">/ {frameCount}</span>
          </div>
          <div className="flex items-center gap-1 sm:hidden">
            <span className="font-mono text-[11px] tabular text-ink-soft">
              {formatTimecode(frame, fps)}
            </span>
            <ToolButton label={muted ? 'Unmute' : 'Mute'} onClick={onToggleMute} className="size-9">
              {muted ? (
                <VolumeX className="size-4" aria-hidden="true" />
              ) : (
                <Volume2 className="size-4" aria-hidden="true" />
              )}
            </ToolButton>
          </div>
        </div>

        <div className="order-1 flex items-center justify-center gap-0.5 sm:order-2">
          <ToolButton label="Back 10 frames" onClick={() => onSeek(frame - 10)} disabled={frame <= 0}>
            <ChevronsLeft className="size-5" aria-hidden="true" />
          </ToolButton>
          <ToolButton label="Previous frame" onClick={() => onSeek(frame - 1)} disabled={frame <= 0}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </ToolButton>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            className="mx-1 inline-flex size-12 items-center justify-center rounded-full bg-shu text-white shadow-[0_2px_0_0_#b94a00] transition-[background-color,box-shadow,transform] hover:bg-[#d95a01] active:translate-y-px active:shadow-none"
          >
            {playing ? (
              <Pause className="size-5" aria-hidden="true" />
            ) : (
              <Play className="size-5 translate-x-px" aria-hidden="true" />
            )}
          </button>

          <ToolButton label="Next frame" onClick={() => onSeek(frame + 1)} disabled={frame >= last}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </ToolButton>
          <ToolButton label="Forward 10 frames" onClick={() => onSeek(frame + 10)} disabled={frame >= last}>
            <ChevronsRight className="size-5" aria-hidden="true" />
          </ToolButton>
        </div>

        <div className="order-3 hidden items-center justify-end gap-1 sm:flex sm:flex-1">
          <span className="font-mono text-[11px] tabular text-ink-soft">
            {formatTimecode(frame, fps)}
          </span>
          <ToolButton label={muted ? 'Unmute' : 'Mute'} onClick={onToggleMute} className="size-9">
            {muted ? (
              <VolumeX className="size-4" aria-hidden="true" />
            ) : (
              <Volume2 className="size-4" aria-hidden="true" />
            )}
          </ToolButton>
        </div>
      </div>
    </div>
  )
}
