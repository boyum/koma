'use client'

import type { LoadError } from '@/lib/types'
import { cn } from '@/lib/utils'
import { Plus, X } from 'lucide-react'
import { forwardRef } from 'react'
import { ActionButton, Spinner, ToolButton } from './primitives'

export const ACCEPT = 'video/*,image/*,.heic,.heif,.mov'

/** Skjult filinput for flere filer. Åpnes med ref.current?.click(). */
export const FileInput = forwardRef<HTMLInputElement, { onFiles: (files: File[]) => void }>(
  function FileInput({ onFiles }, ref) {
    return (
      <input
        ref={ref}
        type="file"
        multiple
        accept={ACCEPT}
        tabIndex={-1}
        aria-hidden
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
    )
  },
)

/** Filer som lastes, og feil som kan lukkes. */
export function Notices({
  loading,
  errors,
  onDismiss,
  className,
}: {
  loading: string[]
  errors: LoadError[]
  onDismiss: (name: string) => void
  className?: string
}) {
  if (loading.length === 0 && errors.length === 0) return null
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {loading.map((name) => (
        <div
          key={name}
          role="status"
          className="flex min-h-11 items-center gap-3 rounded-xl bg-paper-2 px-4 text-sm"
        >
          <Spinner className="shrink-0 text-shu" />
          <span className="min-w-0 truncate">{name}</span>
        </div>
      ))}
      {errors.map((error) => (
        <div
          key={error.name}
          role="alert"
          className="flex items-center gap-2 rounded-xl bg-destructive/10 py-1 pl-4 pr-1 text-sm text-destructive"
        >
          <span className="min-w-0 flex-1 py-2">
            <span className="block truncate font-medium">{error.name}</span>
            <span className="block">{error.reason}</span>
          </span>
          <ToolButton
            label={`Lukk ${error.name}`}
            className="text-destructive hover:bg-destructive/10"
            onClick={() => onDismiss(error.name)}
          >
            <X className="size-5" />
          </ToolButton>
        </div>
      ))}
    </div>
  )
}

export function AddFiles({
  onAdd,
  dragging,
  loading,
  errors,
  onDismiss,
}: {
  onAdd: () => void
  dragging: boolean
  loading: string[]
  errors: LoadError[]
  onDismiss: (name: string) => void
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 pb-[max(24px,env(safe-area-inset-bottom))] pl-[max(24px,env(safe-area-inset-left))] pr-[max(24px,env(safe-area-inset-right))] pt-[max(24px,env(safe-area-inset-top))]">
      <div
        className={cn(
          'flex w-full max-w-sm flex-col items-center gap-6 rounded-3xl border-2 border-dashed border-transparent px-4 py-10 transition-colors',
          dragging && 'border-shu bg-shu/5',
        )}
      >
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={32} height={32} className="size-8" />
          <h1 className="text-2xl font-semibold tracking-tight">Koma</h1>
        </div>
        <ActionButton className="h-14 w-full text-lg" onClick={onAdd}>
          <Plus className="size-5" />
          Legg til videoer eller foto
        </ActionButton>
        <p className="text-sm text-ink-soft">Filene blir på denne enheten.</p>
        <Notices loading={loading} errors={errors} onDismiss={onDismiss} className="w-full" />
      </div>
    </main>
  )
}
