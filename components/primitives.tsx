'use client'

import { cn } from '@/lib/utils'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ActionVariant = 'primary' | 'ink' | 'outline' | 'quiet'

const actionStyles: Record<ActionVariant, string> = {
  primary:
    'bg-shu text-white shadow-[0_2px_0_0_#b94a00] hover:bg-[#d95a01] active:shadow-none',
  ink: 'bg-ink text-paper shadow-[0_2px_0_0_#0d1524] hover:bg-[#2b3c5b] active:shadow-none',
  outline: 'border border-line bg-white text-ink hover:bg-paper-2',
  quiet: 'text-ink-soft hover:bg-paper-2 hover:text-ink',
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
        'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[background-color,box-shadow,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-40',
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
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-xl text-ink transition-colors duration-150 hover:bg-paper-2 active:translate-y-px disabled:pointer-events-none disabled:opacity-30',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function SectionLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink-soft">
        {children}
      </h2>
      {hint ? <span className="font-mono text-[10px] text-ink-soft/70">{hint}</span> : null}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-paper-2 p-1">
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
              'h-9 flex-1 rounded-lg text-xs font-semibold transition-colors duration-150',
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

export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
  className,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  className?: string
}) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
        {label}
      </span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const parsed = Number(event.target.value)
          if (!Number.isFinite(parsed)) return
          onChange(Math.min(max, Math.max(min, Math.round(parsed))))
        }}
        className="tabular h-11 w-full rounded-xl border border-line bg-white px-3 font-mono text-base text-ink transition-colors focus:border-shu focus:outline-none"
      />
    </label>
  )
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cn('rounded-2xl border border-line bg-white p-4 shadow-[0_1px_0_0_#efe8d6]', className)}
    >
      {children}
    </section>
  )
}
