'use client'

import { ActionButton } from '@/components/primitives'
import { cn } from '@/lib/utils'
import { Film, Loader2, Upload } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'

const facts = [
  { color: 'bg-shu', label: 'No upload', detail: 'The file is read in this tab only' },
  { color: 'bg-yamabuki', label: 'Frame accurate', detail: 'Step one frame at a time' },
  { color: 'bg-wakatake', label: 'PNG, JPEG, ZIP', detail: 'Single stills or a whole range' },
]

export function DropZone({
  onFile,
  onSample,
  busy,
  error,
}: {
  onFile: (file: File) => void
  onSample: () => void
  busy: boolean
  error: string | null
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0]
      if (file) onFile(file)
    },
    [onFile],
  )

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:pt-12">
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          handleFiles(event.dataTransfer.files)
        }}
        className={cn(
          'relative overflow-hidden rounded-3xl border-2 border-dashed bg-white px-5 py-10 text-center transition-colors duration-200 sm:px-10 sm:py-14',
          dragging ? 'border-shu bg-[#fff6ee]' : 'border-line',
        )}
      >
        <div className="sprockets mx-auto mb-8 h-1.5 w-full max-w-xs" aria-hidden="true" />

        <h1 className="text-balance text-3xl font-semibold leading-[1.15] tracking-tight text-ink sm:text-[2.6rem]">
          Look at every frame.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-pretty text-[15px] leading-relaxed text-ink-soft">
          Drop a video to step through it frame by frame and pull stills out. Nothing is uploaded
          &mdash; the file is decoded right here in your browser.
        </p>

        <div className="mt-8 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:items-center">
          <ActionButton onClick={() => inputRef.current?.click()} disabled={busy} className="sm:px-6">
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
            {busy ? 'Reading video' : 'Choose a video'}
          </ActionButton>
          <ActionButton variant="outline" onClick={onSample} disabled={busy}>
            <Film className="size-4" aria-hidden="true" />
            Try a sample clip
          </ActionButton>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          className="sr-only"
          onChange={(event) => {
            handleFiles(event.target.files)
            event.target.value = ''
          }}
        />

        {error ? (
          <p role="alert" className="mt-5 text-sm font-medium text-[#b7282e]">
            {error}
          </p>
        ) : null}

        <div className="sprockets mx-auto mt-10 h-1.5 w-full max-w-xs" aria-hidden="true" />
      </div>

      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="rounded-2xl border border-line bg-white/60 px-4 py-3">
            <dt className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span className={cn('size-2 rounded-full', fact.color)} aria-hidden="true" />
              {fact.label}
            </dt>
            <dd className="mt-1 pl-4 text-xs leading-relaxed text-ink-soft">{fact.detail}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
