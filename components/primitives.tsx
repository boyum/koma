'use client'

import { cn } from '@/lib/utils'
import { LoaderCircle } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'

type ActionVariant = 'primary' | 'ink' | 'outline' | 'quiet' | 'danger'

const actionStyles: Record<ActionVariant, string> = {
  primary: 'bg-shu text-white hover:bg-[#d95a01]',
  ink: 'bg-ink text-paper hover:bg-[#2b3c5b]',
  outline: 'border border-line bg-white text-ink hover:bg-paper-2',
  quiet: 'text-ink-soft hover:bg-paper-2 hover:text-ink',
  danger: 'bg-destructive text-white hover:bg-[#9d2227]',
}

export function ActionButton({
  variant = 'primary',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ActionVariant }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-40',
        actionStyles[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function ToolButton({
  label,
  className,
  children,
  pressed,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-ink transition-colors duration-150 hover:bg-paper-2 active:translate-y-px disabled:pointer-events-none disabled:opacity-30',
        pressed && 'bg-yamabuki/30 hover:bg-yamabuki/40',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden className={cn('size-4 animate-spin', className)} />
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex rounded-xl bg-paper-2 p-0.5', className)}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'tabular h-11 min-w-0 flex-1 rounded-[10px] px-1 font-mono text-xs font-medium transition-colors duration-150',
              active ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-7 w-12 shrink-0 rounded-full transition-colors duration-150',
        checked ? 'bg-shu' : 'bg-line',
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow transition-transform duration-150',
          checked && 'translate-x-5',
        )}
      />
    </button>
  )
}

/** m:ss eller h:mm:ss, med .5 for halve sekunder. */
export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds)
  const half = seconds - whole >= 0.25 ? '.5' : ''
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  const ss = String(s).padStart(2, '0')
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${ss}${half}`
    : `${m}:${ss}${half}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes < 1e7 ? 1 : 0)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
}
