'use client'

import { cn } from '@/lib/utils'
import { X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ActionButton, ToolButton } from './primitives'

/** Åpne ark, det øverste sist. Bare det øverste reagerer på Esc. */
const stack: string[] = []

const FOCUSABLE =
  'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  suspended = false,
  className,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Ignorer Esc (f.eks. når fullskjermvisningen ligger over). */
  suspended?: boolean
  className?: string
}) {
  const id = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const suspendedRef = useRef(suspended)
  const [dy, setDy] = useState(0)
  const drag = useRef<{ startY: number; pointerId: number } | null>(null)

  useEffect(() => {
    onCloseRef.current = onClose
    suspendedRef.current = suspended
  })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    stack.push(id)
    panelRef.current?.focus({ preventScroll: true })

    const onKey = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id || suspendedRef.current) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key === 'Tab' && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
        if (nodes.length === 0) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        const active = document.activeElement
        if (event.shiftKey && (active === first || active === panelRef.current)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && active === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const at = stack.indexOf(id)
      if (at >= 0) stack.splice(at, 1)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [open, id])

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    drag.current = { startY: event.clientY, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }, [])
  const onPointerMove = useCallback((event: React.PointerEvent) => {
    if (!drag.current) return
    setDy(Math.max(0, event.clientY - drag.current.startY))
  }, [])
  const onPointerUp = useCallback((event: React.PointerEvent) => {
    if (!drag.current) return
    const moved = Math.max(0, event.clientY - drag.current.startY)
    drag.current = null
    setDy(0)
    if (moved > 96) onCloseRef.current()
  }, [])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <div
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 animate-in bg-ink/40 duration-200 fade-in"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: dy ? 'none' : undefined }}
        className={cn(
          'relative flex max-h-[85dvh] w-full animate-in flex-col rounded-t-2xl bg-paper shadow-2xl outline-none duration-200 slide-in-from-bottom sm:max-w-lg',
          className,
        )}
      >
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="flex shrink-0 touch-none flex-col items-center pt-2"
        >
          <div aria-hidden className="h-1 w-10 rounded-full bg-line" />
          <div className="flex w-full items-center justify-between pl-5 pr-2">
            <h2 className="text-base font-semibold">{title}</h2>
            <ToolButton label="Lukk" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
              <X className="size-5" />
            </ToolButton>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
          {children}
        </div>
      </div>
    </div>
  )
}

export function ConfirmSheet({
  open,
  title,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="flex gap-3 pb-1">
        <ActionButton variant="outline" className="flex-1" onClick={onClose}>
          Avbryt
        </ActionButton>
        <ActionButton
          variant="danger"
          className="flex-1"
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </ActionButton>
      </div>
    </BottomSheet>
  )
}
