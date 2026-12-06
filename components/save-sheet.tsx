'use client'

import type { KomaEngine, PreparedExport } from '@/lib/types'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from './bottom-sheet'
import { ActionButton, Spinner, formatBytes } from './primitives'

type Phase =
  | { kind: 'preparing'; done: number; total: number }
  | { kind: 'ready'; prepared: PreparedExport }
  | { kind: 'error' }
  | { kind: 'done'; label: string }

export function SaveSheet({
  engine,
  open,
  onClose,
}: {
  engine: KomaEngine
  open: boolean
  onClose: () => void
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'preparing', done: 0, total: 0 })
  const [attempt, setAttempt] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const closeTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    controller.current = abort
    setPhase({ kind: 'preparing', done: 0, total: 0 })
    engine
      .prepareExport((done, total) => {
        if (!abort.signal.aborted) setPhase({ kind: 'preparing', done, total })
      }, abort.signal)
      .then((prepared) => {
        if (!abort.signal.aborted) setPhase({ kind: 'ready', prepared })
      })
      .catch(() => {
        if (!abort.signal.aborted) setPhase({ kind: 'error' })
      })
    return () => {
      abort.abort()
      window.clearTimeout(closeTimer.current)
    }
  }, [engine, open, attempt])

  // Must call deliver synchronously from the click (share needs user activation).
  const deliver = (prepared: PreparedExport) => {
    engine
      .deliver(prepared)
      .then((result) => {
        if (result === 'cancelled') return
        setPhase({ kind: 'done', label: result === 'shared' ? 'Shared' : 'Saved' })
        closeTimer.current = window.setTimeout(onClose, 1200)
      })
      .catch(() => setPhase({ kind: 'error' }))
  }

  const count = phase.kind === 'ready' ? phase.prepared.files.length : 0

  return (
    <BottomSheet open={open} onClose={onClose} title="Save">
      <div className="flex flex-col gap-4 pb-2" aria-live="polite">
        {phase.kind === 'preparing' ? (
          <>
            <div className="flex min-h-11 items-center gap-3 text-base">
              <Spinner className="text-shu" />
              <span className="tabular">
                {phase.total > 0 ? `Preparing ${phase.done} / ${phase.total}` : 'Preparing'}
              </span>
            </div>
            <ActionButton variant="outline" onClick={onClose}>
              Cancel
            </ActionButton>
          </>
        ) : null}
        {phase.kind === 'ready' ? (
          <>
            <ActionButton className="h-14 text-lg" onClick={() => deliver(phase.prepared)}>
              {phase.prepared.canShare
                ? `Share ${count} ${count === 1 ? 'image' : 'images'}`
                : count > 1
                  ? 'Download ZIP'
                  : 'Download'}
            </ActionButton>
            <p className="tabular text-center text-sm text-ink-soft">
              {formatBytes(phase.prepared.totalBytes)}
            </p>
          </>
        ) : null}
        {phase.kind === 'error' ? (
          <>
            <p role="alert" className="text-base text-destructive">
              Could not prepare images.
            </p>
            <ActionButton onClick={() => setAttempt((n) => n + 1)}>Try again</ActionButton>
          </>
        ) : null}
        {phase.kind === 'done' ? (
          <div className="flex min-h-14 items-center justify-center gap-2 text-lg font-semibold text-wakatake">
            <Check className="size-6" />
            {phase.label}
          </div>
        ) : null}
      </div>
    </BottomSheet>
  )
}
