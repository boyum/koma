/**
 * Contract between the engine (lib/engine.ts) and the UI (components/*).
 * The UI only talks to the engine through KomaEngine.
 */

export type SourceKind = 'video' | 'image'

export type Source = {
  /** Stable across reloads: `${name}:${size}:${lastModified}` */
  id: string
  kind: SourceKind
  name: string
  file: File
  width: number
  height: number
  /** Video only */
  duration?: number
  fps?: number
  frameCount?: number
}

/** A specific frame. For stills, frame is always 0. */
export type FrameRef = { sourceId: string; frame: number }

/** `${sourceId}#${frame}` */
export type FrameKey = string

export const frameKey = (ref: FrameRef): FrameKey => `${ref.sourceId}#${ref.frame}`

export function parseFrameKey(key: FrameKey): FrameRef {
  const at = key.lastIndexOf('#')
  return { sourceId: key.slice(0, at), frame: Number(key.slice(at + 1)) }
}

/** One tile on the contact sheet. */
export type Cell = FrameRef & {
  key: FrameKey
  /** Seconds into the video (0 for stills) */
  time: number
  /** Object URL of a ~360px wide JPEG, null until generated */
  thumbUrl: string | null
  /** 0..1, normalised within its source. null until scored. */
  sharpness: number | null
  /** 0..1, change versus the previous cell of the same video. null for stills / first cell. */
  motion: number | null
  suggested: boolean
  /** First frame of the next cell of the same source (exclusive end of this cell's span) */
  spanEnd: number
}

/** Contact-sheet sampling interval in seconds. */
export type Density = 0.5 | 1 | 2 | 5

export type VideoFormat = 'image/jpeg' | 'image/png'

export type Settings = {
  /** Encoding for frames taken from video. Default image/jpeg. */
  videoFormat: VideoFormat
  /** 0.5..1, default 0.92 */
  jpegQuality: number
  /** Save stills as their original file (HEIC stays HEIC). Default true. If false they are converted to videoFormat. */
  keepOriginalStills: boolean
}

export type LoadError = { name: string; reason: string }

export type EngineState = {
  sources: Source[]
  /** File names currently being read */
  loading: string[]
  /** Files that could not be opened, with a human readable reason ("HEVC video is not supported in this browser — try Safari") */
  errors: LoadError[]
  density: Density
  /** All cells, grouped by source in the order sources were added, then by time. */
  cells: Cell[]
  /** Contact sheet generation progress over all cells */
  progress: { done: number; total: number }
  /** Sorted by source order, then frame */
  picks: FrameKey[]
  settings: Settings
}

export type PreparedExport = {
  files: File[]
  totalBytes: number
  /** True when navigator.canShare({ files }) accepts these files */
  canShare: boolean
}

export interface KomaEngine {
  /** For useSyncExternalStore. Must return the same object until something changes. */
  getSnapshot(): EngineState
  subscribe(listener: () => void): () => void

  /** Accepts videos and stills (including HEIC/HEIF). Restores persisted picks for known files. */
  addFiles(files: File[]): Promise<void>
  removeSource(sourceId: string): void
  /** Removes everything (picks stay persisted in IndexedDB). */
  clear(): void
  dismissError(name: string): void

  setDensity(density: Density): void
  /** Hint: these cells are on screen, generate them first. */
  prioritize(keys: FrameKey[]): void
  /** Pause background contact-sheet work (e.g. while the viewer is decoding). */
  setBackgroundPaused(paused: boolean): void

  /**
   * Image for the viewer, as an object URL. maxWidth undefined = full resolution.
   * Jumps ahead of contact-sheet work. Cached (small LRU). Rejects on failure.
   */
  grabPreview(ref: FrameRef, maxWidth?: number): Promise<string>
  /** Small thumbnail for any frame (e.g. a pick that is not on the sheet). Cached. */
  getThumb(ref: FrameRef): Promise<string>
  /** Frame with the highest sharpness within ±radiusSeconds (default 0.5). Stills return ref.frame. */
  findSharpestNear(ref: FrameRef, radiusSeconds?: number): Promise<number>

  togglePick(ref: FrameRef): void
  isPicked(ref: FrameRef): boolean
  clearPicks(): void

  updateSettings(patch: Partial<Settings>): void

  /** Encode/collect the picked files. Can take a while; reports progress; cancel via signal. */
  prepareExport(
    onProgress: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<PreparedExport>
  /**
   * Must be called directly from a click/tap handler (share needs user activation).
   * Uses the share sheet when canShare, otherwise downloads a ZIP (or the single file).
   * Resolves 'shared' | 'downloaded' | 'cancelled'.
   */
  deliver(prepared: PreparedExport): Promise<'shared' | 'downloaded' | 'cancelled'>
}
