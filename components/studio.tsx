'use client'

import { createEngine } from '@/lib/engine'
import type { Cell, Density, FrameRef, KomaEngine } from '@/lib/types'
import { EllipsisVertical, Plus, Settings as SettingsIcon, Sparkles } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AddFiles, FileInput, Notices } from './add-files'
import { ConfirmSheet } from './bottom-sheet'
import { PicksBar } from './picks-bar'
import { Segmented, ToolButton } from './primitives'
import { SaveSheet } from './save-sheet'
import { SettingsSheet } from './settings-sheet'
import { SheetGrid, useColumns } from './sheet-grid'
import { Viewer } from './viewer'

const DENSITIES: { value: Density; label: string }[] = [
  { value: 0.5, label: '0.5s' },
  { value: 1, label: '1s' },
  { value: 2, label: '2s' },
  { value: 5, label: '5s' },
]

type ViewerState = { items: FrameRef[]; index: number } | null

function StudioInner() {
  const [engine] = useState<KomaEngine>(() => createEngine())
  const state = useSyncExternalStore(
    useCallback((listener: () => void) => engine.subscribe(listener), [engine]),
    useCallback(() => engine.getSnapshot(), [engine]),
    useCallback(() => engine.getSnapshot(), [engine]),
  )

  const [viewer, setViewer] = useState<ViewerState>(null)
  const [suggestedOnly, setSuggestedOnly] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [columns, setColumns] = useColumns()
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const addFiles = useCallback(
    (files: File[]) => {
      void engine.addFiles(files)
    },
    [engine],
  )
  const dismissError = useCallback((name: string) => engine.dismissError(name), [engine])
  const openPicker = useCallback(() => inputRef.current?.click(), [])

  // Page-wide drag & drop
  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth += 1
      setDragging(true)
    }
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length > 0) addFiles(files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles])

  // Overflow menu: click outside / Esc
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const pickedKeys = useMemo(() => new Set(state.picks), [state.picks])
  const shown = useMemo<Cell[]>(() => {
    if (!suggestedOnly) return state.cells
    const picked = new Set<string>()
    // A cell counts as picked when a pick falls inside its span.
    const frames = new Map<string, number[]>()
    for (const key of pickedKeys) {
      const at = key.lastIndexOf('#')
      const id = key.slice(0, at)
      const list = frames.get(id)
      const frame = Number(key.slice(at + 1))
      if (list) list.push(frame)
      else frames.set(id, [frame])
    }
    for (const cell of state.cells) {
      const list = frames.get(cell.sourceId)
      if (list?.some((f) => f >= cell.frame && f < cell.spanEnd)) picked.add(cell.key)
    }
    return state.cells.filter((cell) => cell.suggested || picked.has(cell.key))
  }, [state.cells, suggestedOnly, pickedKeys])

  const openViewer = useCallback((items: FrameRef[], index: number) => {
    setViewer({ items, index })
  }, [])

  const { progress } = state
  const generating = progress.total > 0 && progress.done < progress.total
  const hasSources = state.sources.length > 0

  return (
    <>
      <FileInput ref={inputRef} onFiles={addFiles} />

      {!hasSources ? (
        <AddFiles
          onAdd={openPicker}
          dragging={dragging}
          loading={state.loading}
          errors={state.errors}
          onDismiss={dismissError}
        />
      ) : (
        <div className="min-h-dvh">
          <header className="sticky top-0 z-20 border-b border-line bg-paper/95 pl-[max(8px,env(safe-area-inset-left))] pr-[max(8px,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] backdrop-blur">
            <div className="flex h-14 items-center gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon.svg"
                alt="Koma"
                width={28}
                height={28}
                className="mx-1 hidden size-7 min-[420px]:block"
              />
              <ToolButton label="Add videos or photos" onClick={openPicker}>
                <Plus className="size-6" />
              </ToolButton>
              <Segmented
                label="Frame interval"
                className="min-w-0 flex-1 sm:max-w-60 sm:flex-none"
                value={state.density}
                options={DENSITIES}
                onChange={(density) => engine.setDensity(density)}
              />
              <div className="flex-1 max-sm:hidden" />
              <ToolButton
                label="Suggested"
                pressed={suggestedOnly}
                onClick={() => setSuggestedOnly((v) => !v)}
              >
                <Sparkles className="size-5" />
              </ToolButton>
              <ToolButton label="Settings" onClick={() => setSettingsOpen(true)}>
                <SettingsIcon className="size-5" />
              </ToolButton>
              <div ref={menuRef} className="relative">
                <ToolButton
                  label="More"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <EllipsisVertical className="size-5" />
                </ToolButton>
                {menuOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-30 mt-1 min-w-40 rounded-xl border border-line bg-white p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        setConfirmClearAll(true)
                      }}
                      className="flex h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-destructive hover:bg-paper-2"
                    >
                      Clear all
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
            {generating ? (
              <>
                <div
                  role="progressbar"
                  aria-label="Contact sheet"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-line"
                >
                  <div
                    className="h-full bg-shu transition-[width] duration-200"
                    style={{ width: `${(progress.done / progress.total) * 100}%` }}
                  />
                </div>
                <span className="tabular pointer-events-none absolute right-2 top-full mt-1 rounded bg-paper/90 px-1.5 font-mono text-xs leading-5 text-ink-soft">
                  {progress.done} / {progress.total}
                </span>
              </>
            ) : null}
          </header>

          <Notices
            loading={state.loading}
            errors={state.errors}
            onDismiss={dismissError}
            className="px-3 pt-2"
          />

          <SheetGrid
            engine={engine}
            sources={state.sources}
            cells={shown}
            picks={state.picks}
            columns={columns}
            onColumnsChange={setColumns}
            keysEnabled={viewer === null && !settingsOpen && !saveOpen}
            onOpen={openViewer}
          />

          {suggestedOnly && shown.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-soft">
              {generating ? 'Scoring…' : 'No suggestions'}
            </p>
          ) : null}

          {dragging ? (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center border-4 border-dashed border-shu bg-paper/80 text-lg font-semibold">
              Drop to add
            </div>
          ) : null}

          <PicksBar
            engine={engine}
            state={state}
            viewerOpen={viewer !== null}
            onOpenViewer={openViewer}
            onSave={() => setSaveOpen(true)}
          />
        </div>
      )}

      <SettingsSheet
        engine={engine}
        settings={state.settings}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
      <SaveSheet engine={engine} open={saveOpen} onClose={() => setSaveOpen(false)} />
      <ConfirmSheet
        open={confirmClearAll}
        title="Clear all files?"
        confirmLabel="Clear all"
        onClose={() => setConfirmClearAll(false)}
        onConfirm={() => {
          engine.clear()
          setSuggestedOnly(false)
        }}
      />

      {viewer ? (
        <Viewer
          engine={engine}
          items={viewer.items}
          index={viewer.index}
          onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
        />
      ) : null}
    </>
  )
}

/** The engine touches browser APIs, so the studio renders on the client only. */
export const Studio = dynamic(() => Promise.resolve(StudioInner), {
  ssr: false,
  loading: () => <div className="min-h-dvh bg-paper" />,
})
