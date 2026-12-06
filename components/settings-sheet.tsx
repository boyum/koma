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
    <BottomSheet open={open} onClose={onClose} title="Settings">
      <div className="flex flex-col gap-5 pb-2">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Video frames</span>
          <Segmented
            label="Video frame format"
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
              Quality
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
            Keep original photo files (HEIC stays HEIC)
          </span>
          <Switch
            label="Keep original photo files"
            checked={settings.keepOriginalStills}
            onChange={(keepOriginalStills) => engine.updateSettings({ keepOriginalStills })}
          />
        </div>
      </div>
    </BottomSheet>
  )
}
