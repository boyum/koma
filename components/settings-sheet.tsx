'use client'

import type { KomaEngine, Settings } from '@/lib/types'
import { BottomSheet } from './bottom-sheet'
import { Segmented, Switch } from './primitives'

export function SettingsSheet({
  engine,
  settings,
  open,
  onClose,
}: {
  engine: KomaEngine
  settings: Settings
  open: boolean
  onClose: () => void
}) {
  const isJpeg = settings.videoFormat === 'image/jpeg'
  return (
    <BottomSheet open={open} onClose={onClose} title="Innstillinger">
      <div className="flex flex-col gap-5 pb-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Videobilder</span>
          <Segmented
            label="Format for videobilder"
            value={settings.videoFormat}
            onChange={(videoFormat) => engine.updateSettings({ videoFormat })}
            options={[
              { value: 'image/jpeg', label: 'JPEG' },
              { value: 'image/png', label: 'PNG' },
            ]}
          />
        </div>
        {isJpeg ? (
          <label className="flex flex-col gap-2">
            <span className="flex items-baseline justify-between text-sm font-medium">
              Kvalitet
              <span className="tabular font-mono text-xs text-ink-soft">
                {Math.round(settings.jpegQuality * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={50}
              max={100}
              step={1}
              value={Math.round(settings.jpegQuality * 100)}
              onChange={(event) =>
                engine.updateSettings({ jpegQuality: Number(event.target.value) / 100 })
              }
              className="h-11 w-full"
            />
          </label>
        ) : null}
        <div className="flex min-h-11 items-center justify-between gap-4">
          <span className="text-sm font-medium">
            Behold originale fotofiler (HEIC forblir HEIC)
          </span>
          <Switch
            label="Behold originale fotofiler"
            checked={settings.keepOriginalStills}
            onChange={(keepOriginalStills) => engine.updateSettings({ keepOriginalStills })}
          />
        </div>
      </div>
    </BottomSheet>
  )
}
