/**
 * Kontrakten mellom motoren (lib/engine.ts) og grensesnittet (components/*).
 * Grensesnittet snakker bare med motoren gjennom KomaEngine.
 */

export type SourceKind = 'video' | 'image'

export type Source = {
  /** Stabil på tvers av omlastinger: `${name}:${size}:${lastModified}` */
  id: string
  kind: SourceKind
  name: string
  file: File
  width: number
  height: number
  /** Bare video */
  duration?: number
  fps?: number
  frameCount?: number
}

/** Et bestemt bilde. For foto er frame alltid 0. */
export type FrameRef = { sourceId: string; frame: number }

/** `${sourceId}#${frame}` */
export type FrameKey = string

export const frameKey = (ref: FrameRef): FrameKey => `${ref.sourceId}#${ref.frame}`

export function parseFrameKey(key: FrameKey): FrameRef {
  const at = key.lastIndexOf('#')
  return { sourceId: key.slice(0, at), frame: Number(key.slice(at + 1)) }
}

/** En rute på kontaktarket. */
export type Cell = FrameRef & {
  key: FrameKey
  /** Sekunder inn i videoen (0 for foto) */
  time: number
  /** Objekt-URL til en JPEG på ca. 360 px bredde, null til den er laget */
  thumbUrl: string | null
  /** 0..1, normalisert innenfor kilden. null til den er skåret. */
  sharpness: number | null
  /** 0..1, endring mot forrige rute i samme video. null for foto og første rute. */
  motion: number | null
  suggested: boolean
  /** Første bilde i neste rute fra samme kilde (eksklusiv slutt for denne rutens spenn) */
  spanEnd: number
}

/** Intervall for kontaktarket i sekunder. */
export type Density = 0.5 | 1 | 2 | 5

export type VideoFormat = 'image/jpeg' | 'image/png'

export type Settings = {
  /** Format for bilder tatt fra video. Standard image/jpeg. */
  videoFormat: VideoFormat
  /** 0,5..1, standard 0,92 */
  jpegQuality: number
  /** Lagre foto som originalfilen (HEIC forblir HEIC). Standard true. Hvis false konverteres de til videoFormat. */
  keepOriginalStills: boolean
}

export type LoadError = { name: string; reason: string }

export type EngineState = {
  sources: Source[]
  /** Filnavn som leses nå */
  loading: string[]
  /** Filer som ikke kunne åpnes, med en lesbar årsak */
  errors: LoadError[]
  density: Density
  /** Alle ruter, gruppert etter kilde i den rekkefølgen kildene ble lagt til, så etter tid. */
  cells: Cell[]
  /** Fremdrift for kontaktarket over alle ruter */
  progress: { done: number; total: number }
  /** Sortert etter kilderekkefølge, så bilde */
  picks: FrameKey[]
  settings: Settings
}

export type PreparedExport = {
  files: File[]
  totalBytes: number
  /** True når navigator.canShare({ files }) godtar filene */
  canShare: boolean
}

export interface KomaEngine {
  /** For useSyncExternalStore. Må gi samme objekt til noe endres. */
  getSnapshot(): EngineState
  subscribe(listener: () => void): () => void

  /** Tar imot video og foto (også HEIC/HEIF). Gjenoppretter lagrede valg for kjente filer. */
  addFiles(files: File[]): Promise<void>
  removeSource(sourceId: string): void
  /** Fjerner alt (valgene blir liggende i IndexedDB). */
  clear(): void
  dismissError(name: string): void

  setDensity(density: Density): void
  /** Tips: disse rutene er synlige, lag dem først. */
  prioritize(keys: FrameKey[]): void
  /** Pauser bakgrunnsarbeidet på kontaktarket (f.eks. mens visningen dekoder). */
  setBackgroundPaused(paused: boolean): void

  /**
   * Bilde til visningen, som objekt-URL. maxWidth uten verdi = full oppløsning.
   * Går foran kontaktarbeidet. Bufret (liten LRU). Avviser ved feil.
   */
  grabPreview(ref: FrameRef, maxWidth?: number): Promise<string>
  /** Liten miniatyr for et vilkårlig bilde (f.eks. et valg som ikke ligger på arket). Bufret. */
  getThumb(ref: FrameRef): Promise<string>
  /** Bildet med høyest skarphet innenfor ±radiusSeconds (standard 0,5). Foto gir ref.frame. */
  findSharpestNear(ref: FrameRef, radiusSeconds?: number): Promise<number>

  togglePick(ref: FrameRef): void
  isPicked(ref: FrameRef): boolean
  clearPicks(): void

  updateSettings(patch: Partial<Settings>): void

  /** Koder og samler de valgte filene. Kan ta tid; melder fremdrift; avbrytes via signal. */
  prepareExport(
    onProgress: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<PreparedExport>
  /**
   * Må kalles direkte fra en klikk- eller trykkhåndterer (deling krever brukeraktivering).
   * Bruker delingsarket når canShare, ellers lastes en ZIP (eller enkeltfilen) ned.
   * Gir 'shared' | 'downloaded' | 'cancelled'.
   */
  deliver(prepared: PreparedExport): Promise<'shared' | 'downloaded' | 'cancelled'>
}
