'use client'

import type { EngineState, FrameRef, KomaEngine } from '@/lib/types'
import { parseFrameKey } from '@/lib/types'
import { Star, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { BottomSheet, ConfirmSheet } from './bottom-sheet'
import { ActionButton, ToolButton } from './primitives'

function PickThumb({
  engine,
  frame,
  aspect,
  onOpen,
  onRemove,
}: {
  engine: KomaEngine
  frame: FrameRef
  aspect: number
  onOpen: () => void
  onRemove: () => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const { sourceId, frame: n } = frame
  useEffect(() => {
    let live = true
    engine
      .getThumb({ sourceId, frame: n })
      .then((next) => {
        if (live) setUrl(next)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [engine, sourceId, n])
  return (
    <div className="relative overflow-hidden rounded-lg bg-paper-2" style={{ aspectRatio: aspect }}>
      <button
        type="button"
        aria-label="Open picked frame"
        onClick={onOpen}
        className="absolute inset-0"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" draggable={false} className="size-full object-cover" />
        ) : null}
      </button>
      <button
        type="button"
        aria-label="Remove pick"
        onClick={onRemove}
        className="absolute right-0 top-0 flex size-11 items-start justify-end p-1"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-ink/70 text-white">
          <X className="size-4" />
        </span>
      </button>
    </div>
  )
}

export function PicksBar({
  engine,
  state,
  viewerOpen,
  onOpenViewer,
  onSave,
}: {
  engine: KomaEngine
  state: EngineState
  viewerOpen: boolean
  onOpenViewer: (items: FrameRef[], index: number) => void
  onSave: () => void
}) {
  const [trayOpen, setTrayOpen] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const count = state.picks.length

  const items = useMemo(() => state.picks.map(parseFrameKey), [state.picks])
  const aspects = useMemo(
    () =>
      new Map(
        state.sources.map((s) => [s.id, s.width > 0 && s.height > 0 ? s.width / s.height : 4 / 3]),
      ),
    [state.sources],
  )

  // Close the tray when the last pick goes.
  useEffect(() => {
    if (count === 0) setTrayOpen(false)
  }, [count])

  return (
    <>
      {count > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-3 py-2">
            <button
              type="button"
              onClick={() => setTrayOpen(true)}
              className="flex h-12 min-w-0 items-center gap-2 rounded-xl px-3 text-base font-semibold hover:bg-paper-2"
            >
              <Star aria-hidden className="size-5 fill-yamabuki text-yamabuki" />
              <span className="tabular">{count} picked</span>
            </button>
            <ActionButton onClick={onSave} className="min-w-28">
              Save
            </ActionButton>
          </div>
        </div>
      ) : null}

      <BottomSheet
        open={trayOpen && count > 0}
        onClose={() => setTrayOpen(false)}
        title={`${count} picked`}
        suspended={viewerOpen}
        className="h-[85dvh]"
      >
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((frame, index) => (
            <PickThumb
              key={state.picks[index]}
              engine={engine}
              frame={frame}
              aspect={aspects.get(frame.sourceId) ?? 4 / 3}
              onOpen={() => onOpenViewer(items, index)}
              onRemove={() => engine.togglePick(frame)}
            />
          ))}
        </div>
        <div className="sticky bottom-0 -mx-5 mt-3 flex gap-3 bg-paper px-5 py-2">
          <ActionButton variant="outline" className="flex-1" onClick={() => setConfirmClear(true)}>
            Clear
          </ActionButton>
          <ActionButton
            className="flex-1"
            onClick={() => {
              setTrayOpen(false)
              onSave()
            }}
          >
            Save
          </ActionButton>
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={confirmClear}
        title={`Clear ${count} picks?`}
        confirmLabel="Clear"
        onClose={() => setConfirmClear(false)}
        onConfirm={() => engine.clearPicks()}
      />
    </>
  )
}
