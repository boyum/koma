'use client'

import { ActionButton, NumberField, Panel, SectionLabel, Segmented } from '@/components/primitives'
import { buildRange } from '@/lib/export'
import {
  STANDARD_RATES,
  formatClock,
  formatTimecode,
  padFrame,
  type GrabFormat,
  type VideoMeta,
} from '@/lib/frames'
import { isAppleMobile } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { Download, Loader2, Star, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

export type ExportState = { running: boolean; done: number; total: number }

export function Inspector({
  meta,
  frame,
  picks,
  format,
  quality,
  busyFrame,
  exportState,
  onFormat,
  onQuality,
  onFps,
  onTogglePick,
  onDownloadFrame,
  onDownloadPicks,
  onClearPicks,
  onExportRange,
  onCancelExport,
}: {
  meta: VideoMeta
  frame: number
  picks: number[]
  format: GrabFormat
  quality: number
  busyFrame: boolean
  exportState: ExportState
  onFormat: (format: GrabFormat) => void
  onQuality: (quality: number) => void
  onFps: (fps: number) => void
  onTogglePick: (frame: number) => void
  onDownloadFrame: (frame: number) => void
  onDownloadPicks: () => void
  onClearPicks: () => void
  onExportRange: (from: number, to: number, step: number) => void
  onCancelExport: () => void
}) {
  const last = meta.frameCount - 1
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(() => Math.min(meta.frameCount - 1, 9))
  const [rangeStep, setRangeStep] = useState(1)
  const [appleMobile, setAppleMobile] = useState(false)

  useEffect(() => setAppleMobile(isAppleMobile()), [])

  // iOS caps how much a single tab can hold, and the ZIP is assembled in memory.
  const heavyBatch = appleMobile ? 60 : 300

  const rangeFrames = useMemo(
    () => buildRange(from, to, rangeStep, meta.frameCount),
    [from, to, rangeStep, meta.frameCount],
  )

  const isPicked = picks.includes(frame)
  const exporting = exportState.running
  const progress = exportState.total ? (exportState.done / exportState.total) * 100 : 0

  return (
    <div className="flex flex-col gap-3">
      <Panel>
        <SectionLabel hint={formatTimecode(frame, meta.fps)}>Current frame</SectionLabel>

        <div className="mt-2 flex items-end justify-between gap-3">
          <p className="font-mono text-4xl font-medium leading-none tabular tracking-tight text-ink">
            {padFrame(frame, meta.frameCount)}
          </p>
          <p className="pb-1 font-mono text-xs tabular text-ink-soft">
            {formatClock(frame / meta.fps)}
          </p>
        </div>

        <div className="mt-4">
          <Segmented
            label="Image format"
            value={format}
            onChange={onFormat}
            options={[
              { value: 'image/png', label: 'PNG' },
              { value: 'image/jpeg', label: 'JPEG' },
            ]}
          />
        </div>

        {format === 'image/jpeg' ? (
          <label className="mt-3 flex items-center gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              Quality
            </span>
            <input
              type="range"
              min={40}
              max={100}
              step={1}
              value={Math.round(quality * 100)}
              onChange={(event) => onQuality(Number(event.target.value) / 100)}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-paper-2"
              aria-label="JPEG quality"
            />
            <span className="w-8 text-right font-mono text-[11px] tabular text-ink">
              {Math.round(quality * 100)}
            </span>
          </label>
        ) : null}

        <div className="mt-4 flex gap-2">
          <ActionButton
            onClick={() => onDownloadFrame(frame)}
            disabled={busyFrame || exporting}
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
            variant={isPicked ? 'ink' : 'outline'}
            onClick={() => onTogglePick(frame)}
            aria-pressed={isPicked}
            className="px-3"
          >
            <Star
              className={cn('size-4', isPicked && 'fill-yamabuki text-yamabuki')}
              aria-hidden="true"
            />
            <span className="sr-only">{isPicked ? 'Remove pick' : 'Pick frame'}</span>
          </ActionButton>
        </div>
      </Panel>

      <Panel>
        <SectionLabel hint={picks.length ? `${picks.length} picked` : undefined}>Picks</SectionLabel>

        {picks.length === 0 ? (
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            Star frames as you go, then pull them all out in one ZIP. Press{' '}
            <kbd className="rounded border border-line bg-paper-2 px-1 font-mono text-[10px]">S</kbd>{' '}
            to pick the frame you are on.
          </p>
        ) : (
          <>
            <div className="mt-2 flex flex-wrap gap-1">
              {picks.slice(0, 24).map((picked) => (
                <button
                  key={picked}
                  type="button"
                  onClick={() => onTogglePick(picked)}
                  className="group inline-flex items-center gap-1 rounded-md bg-paper-2 px-1.5 py-1 font-mono text-[10px] tabular text-ink transition-colors hover:bg-[#f6e2c8]"
                  aria-label={`Remove frame ${picked} from picks`}
                >
                  {picked}
                  <X className="size-2.5 text-ink-soft group-hover:text-shu" aria-hidden="true" />
                </button>
              ))}
              {picks.length > 24 ? (
                <span className="px-1 py-1 font-mono text-[10px] text-ink-soft">
                  +{picks.length - 24} more
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex gap-2">
              <ActionButton
                variant="ink"
                onClick={onDownloadPicks}
                disabled={exporting}
                className="flex-1"
              >
                <Download className="size-4" aria-hidden="true" />
                {picks.length} as ZIP
              </ActionButton>
              <ActionButton variant="outline" onClick={onClearPicks} disabled={exporting} className="px-3">
                Clear
              </ActionButton>
            </div>
          </>
        )}
      </Panel>

      <Panel>
        <SectionLabel hint={`${rangeFrames.length} frames`}>Range</SectionLabel>

        <div className="mt-2 grid grid-cols-3 gap-2">
          <NumberField label="From" value={from} min={0} max={last} onChange={setFrom} />
          <NumberField label="To" value={to} min={0} max={last} onChange={setTo} />
          <NumberField label="Every" value={rangeStep} min={1} max={999} onChange={setRangeStep} />
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFrom(frame)
              setTo(frame)
            }}
            className="rounded-md bg-paper-2 px-2 py-1 font-mono text-[10px] text-ink-soft transition-colors hover:text-ink"
          >
            this frame
          </button>
          <button
            type="button"
            onClick={() => {
              setFrom(frame)
              setTo(Math.min(last, frame + 9))
            }}
            className="rounded-md bg-paper-2 px-2 py-1 font-mono text-[10px] text-ink-soft transition-colors hover:text-ink"
          >
            next 10
          </button>
          <button
            type="button"
            onClick={() => {
              setFrom(0)
              setTo(last)
            }}
            className="rounded-md bg-paper-2 px-2 py-1 font-mono text-[10px] text-ink-soft transition-colors hover:text-ink"
          >
            whole clip
          </button>
          {picks.length > 1 ? (
            <button
              type="button"
              onClick={() => {
                setFrom(Math.min(...picks))
                setTo(Math.max(...picks))
              }}
              className="rounded-md bg-paper-2 px-2 py-1 font-mono text-[10px] text-ink-soft transition-colors hover:text-ink"
            >
              picks span
            </button>
          ) : null}
        </div>

        {rangeFrames.length > heavyBatch ? (
          <p className="mt-2 text-[11px] leading-relaxed text-[#b7282e]">
            {rangeFrames.length} frames is a big batch
            {appleMobile ? ' for a phone or tablet' : ''}. Narrow the range or raise the step if the
            export stalls.
          </p>
        ) : null}

        <div className="mt-3">
          {exporting ? (
            <div className="flex flex-col gap-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-2">
                <div
                  className="h-full rounded-full bg-shu transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] tabular text-ink-soft">
                  {exportState.done} / {exportState.total}
                </span>
                <button
                  type="button"
                  onClick={onCancelExport}
                  className="font-mono text-[11px] text-ink-soft underline underline-offset-2 hover:text-shu"
                >
                  cancel
                </button>
              </div>
            </div>
          ) : (
            <ActionButton
              variant="ink"
              onClick={() => onExportRange(from, to, rangeStep)}
              disabled={rangeFrames.length === 0}
              className="w-full"
            >
              <Download className="size-4" aria-hidden="true" />
              Export {rangeFrames.length} frames
            </ActionButton>
          )}
        </div>
      </Panel>

      <Panel>
        <SectionLabel>Clip</SectionLabel>
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              Resolution
            </dt>
            <dd className="mt-0.5 font-mono tabular text-ink">
              {meta.width}&times;{meta.height}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              Duration
            </dt>
            <dd className="mt-0.5 font-mono tabular text-ink">{formatClock(meta.duration)}</dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              Frames
            </dt>
            <dd className="mt-0.5 font-mono tabular text-ink">{meta.frameCount}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
              Rate
              {meta.fpsDetected ? (
                <span className="size-1.5 rounded-full bg-wakatake" title="Detected from the file" />
              ) : (
                <span className="size-1.5 rounded-full bg-yamabuki" title="Assumed — check this" />
              )}
            </dt>
            <dd className="mt-0.5">
              <select
                value={meta.fps}
                onChange={(event) => onFps(Number(event.target.value))}
                aria-label="Frame rate"
                className="w-full rounded-md border border-line bg-white px-1 py-0.5 font-mono text-xs tabular text-ink focus:border-shu focus:outline-none"
              >
                {STANDARD_RATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate} fps
                  </option>
                ))}
                {!STANDARD_RATES.includes(meta.fps) ? (
                  <option value={meta.fps}>{meta.fps} fps</option>
                ) : null}
              </select>
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">
          {meta.fpsDetected
            ? 'Frame rate measured from the file. Change it if the frame numbers drift.'
            : 'Frame rate could not be measured, so 30 fps is assumed. Set it to match the source.'}
        </p>
      </Panel>
    </div>
  )
}
