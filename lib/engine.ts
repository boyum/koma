import {
  createFrameGrabber,
  destroyHiddenVideo,
  createHiddenVideo,
  encodeCanvas,
  readVideoMeta,
  type FrameGrabber,
} from './frames'
import { downloadBlob, frameFileName, uniqueName, zipFiles } from './export'
import { isAppleMobile } from './platform'
import {
  MOTION_WIDTH,
  SHARPNESS_WIDTH,
  downsampleGray,
  laplacianVariance,
  motionBetween,
  normaliseSharpness,
  suggestStills,
  suggestVideo,
  toGray,
  type Gray,
} from './scoring'
import { classifyFile, decodeStill, mimeOf, probeVideo, sourceIdOf, stillErrorReason, videoErrorReason } from './sources'
import { DEFAULT_SETTINGS, loadPicks, loadSettings, savePicks, saveSettings } from './store'
import { holdWakeLock } from './wakelock'
import {
  frameKey,
  parseFrameKey,
  type Cell,
  type Density,
  type EngineState,
  type FrameKey,
  type FrameRef,
  type KomaEngine,
  type LoadError,
  type PreparedExport,
  type Settings,
  type Source,
} from './types'

const THUMB_WIDTH = 360
const THUMB_QUALITY = 0.75
const SEARCH_WIDTH = 160
const MAX_DECODERS = 3
const PREVIEW_CACHE = 10
const FLUSH_MS = 80

type Entry = { url: string; sharp: number; tiny: Gray }
type Slot = { key: FrameKey; frame: number; time: number; spanEnd: number }
type Decoder = { video: HTMLVideoElement; grabber: FrameGrabber; url: string; used: number }
type Runtime = {
  source: Source
  layout: Slot[]
  cursor: number
  cells: Cell[]
  cellByKey: Map<FrameKey, Cell>
  done: number
  ok: number
  fails: number
  decoder?: Decoder
}

const abortError = () => new DOMException('Avbrutt', 'AbortError')
const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

let scratch: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null

function analyseCanvas(canvas: HTMLCanvasElement): { sharp: number; tiny: Gray } {
  const width = SHARPNESS_WIDTH
  const height = Math.max(3, Math.round((canvas.height * width) / Math.max(1, canvas.width)))
  if (!scratch) {
    const el = document.createElement('canvas')
    const ctx = el.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Ingen 2d-kontekst')
    scratch = { canvas: el, ctx }
  }
  const { canvas: el, ctx } = scratch
  if (el.width !== width || el.height !== height) {
    el.width = width
    el.height = height
  }
  ctx.imageSmoothingQuality = 'medium'
  ctx.drawImage(canvas, 0, 0, width, height)
  const gray = toGray(ctx.getImageData(0, 0, width, height).data, width, height)
  return { sharp: laplacianVariance(gray), tiny: downsampleGray(gray, MOTION_WIDTH) }
}

function bitmapToCanvas(bitmap: ImageBitmap, maxWidth?: number): HTMLCanvasElement {
  const scale = maxWidth && bitmap.width > maxWidth ? maxWidth / bitmap.width : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Ingen 2d-kontekst')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas
}

function freeCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0
  canvas.height = 0
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

class Engine implements KomaEngine {
  private state: EngineState = {
    sources: [],
    loading: [],
    errors: [],
    density: 1,
    cells: [],
    progress: { done: 0, total: 0 },
    picks: [],
    settings: DEFAULT_SETTINGS,
  }
  private listeners = new Set<() => void>()
  private settingsLoaded = false

  private epoch = 0
  private runtimes = new Map<string, Runtime>()
  private inFlight = new Set<string>()
  private addChain: Promise<unknown> = Promise.resolve()

  private sourcesArr: Source[] = []
  private loading: string[] = []
  private errors: LoadError[] = []
  private density: Density = 1
  private cellsArr: Cell[] = []
  private progress = { done: 0, total: 0 }
  private picksArr: FrameKey[] = []
  private settings: Settings = DEFAULT_SETTINGS
  private picks = new Map<string, Set<number>>()

  private thumbs = new Map<FrameKey, Entry>()
  private failed = new Set<FrameKey>()
  private motionCache = new Map<string, number | null>()
  private previews = new Map<string, string>()
  private pendingPreviews = new Map<string, Promise<string>>()
  private pendingThumbs = new Map<FrameKey, Promise<string>>()
  private cellIndex = new Map<FrameKey, { rt: Runtime; slot: Slot }>()

  private dirtyCells = new Set<string>()
  private concatDirty = false
  private stillsDirty = false
  private picksDirty = false
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private microtaskQueued = false

  private urgent: Array<() => Promise<void>> = []
  private pumping = false
  private paused = false
  private priority: FrameKey[] = []

  /* ---------- tilstand ---------- */

  getSnapshot = (): EngineState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    // Innstillinger leses ved første abonnement (etter hydrering), slik at server og
    // første klientrendering er enige om standardverdiene.
    if (!this.settingsLoaded && typeof window !== 'undefined') {
      this.settingsLoaded = true
      const loaded = loadSettings()
      if (JSON.stringify(loaded) !== JSON.stringify(this.settings)) {
        this.settings = loaded
        this.emit(true)
      }
    }
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(immediate = false) {
    if (immediate) {
      if (this.microtaskQueued) return
      this.microtaskQueued = true
      queueMicrotask(() => this.flush())
    } else if (!this.flushTimer && !this.microtaskQueued) {
      this.flushTimer = setTimeout(() => this.flush(), FLUSH_MS)
    }
  }

  private markDirty(sourceId: string) {
    this.dirtyCells.add(sourceId)
    this.concatDirty = true
  }

  private flush() {
    this.microtaskQueued = false
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    if (this.concatDirty) this.rebuildCells()
    if (this.picksDirty) this.rebuildPicks()
    this.state = {
      sources: this.sourcesArr,
      loading: this.loading,
      errors: this.errors,
      density: this.density,
      cells: this.cellsArr,
      progress: this.progress,
      picks: this.picksArr,
      settings: this.settings,
    }
    for (const listener of [...this.listeners]) {
      try {
        listener()
      } catch {
        /* en ødelagt abonnent skal ikke stoppe de andre */
      }
    }
  }

  private rebuildPicks() {
    this.picksDirty = false
    const keys: FrameKey[] = []
    for (const [id, rt] of this.runtimes) {
      const frames = this.picks.get(id)
      if (!frames) continue
      for (const frame of [...frames].sort((a, b) => a - b)) {
        keys.push(frameKey({ sourceId: rt.source.id, frame }))
      }
    }
    this.picksArr = keys
  }

  private rebuildCells() {
    this.concatDirty = false
    const dirty = this.dirtyCells
    this.dirtyCells = new Set()
    const stillRts = [...this.runtimes.values()].filter((rt) => rt.source.kind === 'image')
    const stillsChanged = this.stillsDirty || stillRts.some((rt) => dirty.has(rt.source.id))
    this.stillsDirty = false

    let stillSharp = new Map<string, number | null>()
    let stillSuggested = new Map<string, boolean>()
    if (stillsChanged || dirty.size) {
      const raws = stillRts.map((rt) => this.thumbs.get(frameKey({ sourceId: rt.source.id, frame: 0 }))?.sharp ?? null)
      const norm = normaliseSharpness(raws)
      const sug = suggestStills(raws)
      stillRts.forEach((rt, i) => {
        stillSharp.set(rt.source.id, norm[i])
        stillSuggested.set(rt.source.id, sug[i])
      })
    }

    const all: Cell[] = []
    let done = 0
    for (const rt of this.runtimes.values()) {
      const id = rt.source.id
      const needs = dirty.has(id) || (rt.source.kind === 'image' && stillsChanged)
      if (needs) this.computeCells(rt, stillSharp, stillSuggested)
      done += rt.done
      for (const cell of rt.cells) all.push(cell)
    }
    this.cellsArr = all
    this.progress = { done, total: all.length }
  }

  private computeCells(rt: Runtime, stillSharp: Map<string, number | null>, stillSuggested: Map<string, boolean>) {
    const { layout } = rt
    const entries = layout.map((slot) => this.thumbs.get(slot.key) ?? null)
    let sharp: (number | null)[]
    let motion: (number | null)[]
    let suggested: boolean[]
    if (rt.source.kind === 'image') {
      sharp = [stillSharp.get(rt.source.id) ?? null]
      motion = [null]
      suggested = [stillSuggested.get(rt.source.id) ?? false]
    } else {
      sharp = normaliseSharpness(entries.map((e) => (e ? e.sharp : null)))
      motion = layout.map((slot, i) => {
        const a = i > 0 ? entries[i - 1] : null
        const b = entries[i]
        if (!a || !b) return null
        const cacheKey = `${layout[i - 1].key}>${slot.key}`
        if (!this.motionCache.has(cacheKey)) this.motionCache.set(cacheKey, motionBetween(a.tiny, b.tiny))
        return this.motionCache.get(cacheKey) ?? null
      })
      suggested = suggestVideo(sharp, motion)
    }

    const cellByKey = new Map<FrameKey, Cell>()
    let done = 0
    const cells = layout.map((slot, i) => {
      const entry = entries[i]
      if (entry || this.failed.has(slot.key)) done += 1
      const prev = rt.cellByKey.get(slot.key)
      const thumbUrl = entry ? entry.url : null
      if (
        prev &&
        prev.thumbUrl === thumbUrl &&
        prev.sharpness === sharp[i] &&
        prev.motion === motion[i] &&
        prev.suggested === suggested[i] &&
        prev.spanEnd === slot.spanEnd
      ) {
        cellByKey.set(slot.key, prev)
        return prev
      }
      const cell: Cell = {
        sourceId: rt.source.id,
        frame: slot.frame,
        key: slot.key,
        time: slot.time,
        thumbUrl,
        sharpness: sharp[i],
        motion: motion[i],
        suggested: suggested[i],
        spanEnd: slot.spanEnd,
      }
      cellByKey.set(slot.key, cell)
      return cell
    })
    rt.cells = cells
    rt.cellByKey = cellByKey
    rt.done = done
  }

  /* ---------- oppsett ---------- */

  private makeLayout(source: Source): Slot[] {
    if (source.kind === 'image') {
      return [{ key: frameKey({ sourceId: source.id, frame: 0 }), frame: 0, time: 0, spanEnd: 1 }]
    }
    const fps = source.fps ?? 30
    const duration = source.duration ?? 0
    const frameCount = source.frameCount ?? 1
    const step = this.density
    const count = Math.max(1, Math.ceil(duration / step - 1e-6))
    const slots: Slot[] = []
    for (let k = 0; k < count; k += 1) {
      const time = k * step
      const frame = Math.min(frameCount - 1, Math.floor(time * fps))
      if (slots.length && slots[slots.length - 1].frame === frame) continue
      slots.push({ key: frameKey({ sourceId: source.id, frame }), frame, time, spanEnd: frameCount })
    }
    for (let i = 0; i + 1 < slots.length; i += 1) slots[i].spanEnd = slots[i + 1].frame
    return slots
  }

  private reindex() {
    this.cellIndex.clear()
    for (const rt of this.runtimes.values()) {
      for (const slot of rt.layout) this.cellIndex.set(slot.key, { rt, slot })
    }
  }

  /* ---------- legge til og fjerne ---------- */

  addFiles(files: File[]): Promise<void> {
    const epoch = this.epoch
    const todo: File[] = []
    const newErrors: LoadError[] = []
    for (const file of files) {
      const kind = classifyFile(file)
      if (!kind) {
        newErrors.push({ name: file.name, reason: 'Ikke en video eller et foto.' })
        continue
      }
      const id = sourceIdOf(file)
      if (this.runtimes.has(id) || this.inFlight.has(id)) continue
      this.inFlight.add(id)
      todo.push(file)
    }
    if (newErrors.length) this.pushErrors(newErrors)
    if (!todo.length) return Promise.resolve()
    this.loading = [...this.loading, ...todo.map((f) => f.name)]
    this.emit(true)

    const run = async () => {
      for (const file of todo) {
        try {
          await this.addOne(file, epoch)
        } catch {
          if (epoch === this.epoch) {
            this.pushErrors([{ name: file.name, reason: classifyFile(file) === 'video' ? videoErrorReason(file) : stillErrorReason(file) }])
          }
        } finally {
          this.inFlight.delete(sourceIdOf(file))
          const at = this.loading.indexOf(file.name)
          if (at >= 0) {
            this.loading = this.loading.filter((_, i) => i !== at)
            this.emit(true)
          }
        }
      }
    }
    const job = this.addChain.then(run)
    this.addChain = job.catch(() => undefined)
    return job.catch(() => undefined)
  }

  private pushErrors(errors: LoadError[]) {
    const names = new Set(errors.map((e) => e.name))
    this.errors = [...this.errors.filter((e) => !names.has(e.name)), ...errors]
    this.emit(true)
  }

  private async addOne(file: File, epoch: number) {
    const id = sourceIdOf(file)
    let source: Source
    let entry: Entry | null = null

    if (classifyFile(file) === 'video') {
      const meta = await probeVideo(file)
      source = { id, kind: 'video', name: file.name, file, ...meta }
    } else {
      const bitmap = await decodeStill(file)
      let canvas: HTMLCanvasElement | null = null
      try {
        source = { id, kind: 'image', name: file.name, file, width: bitmap.width, height: bitmap.height }
        canvas = bitmapToCanvas(bitmap, THUMB_WIDTH)
        const blob = await encodeCanvas(canvas, 'image/jpeg', THUMB_QUALITY)
        const analysis = analyseCanvas(canvas)
        entry = { url: URL.createObjectURL(blob), ...analysis }
      } finally {
        bitmap.close()
        if (canvas) freeCanvas(canvas)
      }
    }

    const saved = await loadPicks(id)
    if (epoch !== this.epoch || this.runtimes.has(id)) {
      if (entry) URL.revokeObjectURL(entry.url)
      return
    }
    const limit = source.frameCount ?? 1
    const frames = saved.filter((f) => f < limit)
    if (frames.length) {
      this.picks.set(id, new Set(frames))
      this.picksDirty = true
    }

    const rt: Runtime = {
      source,
      layout: [],
      cursor: 0,
      cells: [],
      cellByKey: new Map(),
      done: 0,
      ok: 0,
      fails: 0,
    }
    rt.layout = this.makeLayout(source)
    this.runtimes.set(id, rt)
    if (entry) this.thumbs.set(rt.layout[0].key, entry)
    this.sourcesArr = [...this.sourcesArr, source]
    this.reindex()
    this.markDirty(id)
    this.emit(true)
    this.kick()
  }

  removeSource(sourceId: string) {
    this.dropSource(sourceId)
    this.emit(true)
  }

  private dropSource(sourceId: string) {
    const rt = this.runtimes.get(sourceId)
    if (!rt) return
    this.runtimes.delete(sourceId)
    const prefix = `${sourceId}#`
    for (const [key, entry] of this.thumbs) {
      if (key.startsWith(prefix)) {
        URL.revokeObjectURL(entry.url)
        this.thumbs.delete(key)
      }
    }
    for (const key of this.failed) if (key.startsWith(prefix)) this.failed.delete(key)
    for (const key of this.motionCache.keys()) if (key.startsWith(prefix)) this.motionCache.delete(key)
    for (const [key, url] of this.previews) {
      if (key.startsWith(prefix)) {
        URL.revokeObjectURL(url)
        this.previews.delete(key)
      }
    }
    this.picks.delete(sourceId)
    this.picksDirty = true
    this.priority = this.priority.filter((k) => !k.startsWith(prefix))
    this.sourcesArr = this.sourcesArr.filter((s) => s.id !== sourceId)
    this.dirtyCells.delete(sourceId)
    this.concatDirty = true
    if (rt.source.kind === 'image') this.stillsDirty = true
    this.reindex()
    // Riv ned dekoderen i den serielle køen, så en pågående henting ikke kuttes.
    if (rt.decoder) void this.runUrgent(async () => this.destroyDecoder(rt))
  }

  clear() {
    this.epoch += 1
    for (const id of [...this.runtimes.keys()]) this.dropSource(id)
    this.errors = []
    this.loading = []
    this.priority = []
    this.picks.clear()
    this.picksDirty = true
    this.concatDirty = true
    this.emit(true)
  }

  dismissError(name: string) {
    this.errors = this.errors.filter((e) => e.name !== name)
    this.emit(true)
  }

  /* ---------- kontaktark ---------- */

  setDensity(density: Density) {
    if (density === this.density) return
    this.density = density
    for (const rt of this.runtimes.values()) {
      if (rt.source.kind !== 'video') continue
      rt.layout = this.makeLayout(rt.source)
      rt.cursor = 0
      this.dirtyCells.add(rt.source.id)
    }
    this.concatDirty = true
    this.reindex()
    this.emit(true)
    this.kick()
  }

  prioritize(keys: FrameKey[]) {
    this.priority = keys.slice(0, 400)
    this.kick()
  }

  setBackgroundPaused(paused: boolean) {
    this.paused = paused
    if (!paused) this.kick()
  }

  /* ---------- arbeidskø ---------- */

  private runUrgent<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.urgent.push(async () => {
        try {
          resolve(await task())
        } catch (error) {
          reject(error)
        }
      })
      this.kick()
    })
  }

  private kick() {
    if (!this.pumping) void this.pump()
  }

  private async pump() {
    if (this.pumping) return
    this.pumping = true
    let release: (() => void) | null = null
    try {
      for (;;) {
        const job = this.urgent.shift()
        if (job) {
          await job()
          continue
        }
        if (this.paused) break
        const next = this.nextBackground()
        if (!next) break
        release ??= holdWakeLock()
        await this.generate(next.rt, next.slot)
      }
    } catch {
      /* jobbene melder selv fra om feil */
    } finally {
      release?.()
      this.pumping = false
    }
    // Arbeid kan ha havnet i køen mens løkka avsluttet.
    if (this.urgent.length || (!this.paused && this.nextBackground())) this.kick()
  }

  private pending(key: FrameKey) {
    return !this.thumbs.has(key) && !this.failed.has(key)
  }

  private nextBackground(): { rt: Runtime; slot: Slot } | null {
    while (this.priority.length) {
      const hit = this.cellIndex.get(this.priority[0])
      if (hit && this.pending(hit.slot.key)) return hit
      this.priority.shift()
    }
    for (const rt of this.runtimes.values()) {
      while (rt.cursor < rt.layout.length && !this.pending(rt.layout[rt.cursor].key)) rt.cursor += 1
      if (rt.cursor < rt.layout.length) return { rt, slot: rt.layout[rt.cursor] }
    }
    return null
  }

  private async generate(rt: Runtime, slot: Slot) {
    try {
      await this.produceThumb(rt, slot.frame)
      rt.ok += 1
      rt.fails = 0
    } catch {
      this.failed.add(slot.key)
      rt.fails += 1
      this.markDirty(rt.source.id)
      this.emit()
      if (rt.ok === 0 && rt.fails >= 3 && this.runtimes.get(rt.source.id) === rt) {
        this.pushErrors([{ name: rt.source.name, reason: videoErrorReason(rt.source.file) }])
        this.dropSource(rt.source.id)
      }
    }
  }

  /** Må kjøres i den serielle køen. Lagrer miniatyren og returnerer den. */
  private async produceThumb(rt: Runtime, frame: number): Promise<Entry> {
    const key = frameKey({ sourceId: rt.source.id, frame })
    const existing = this.thumbs.get(key)
    if (existing) return existing
    const source = rt.source
    let blob: Blob
    let analysis: { sharp: number; tiny: Gray }

    if (source.kind === 'video') {
      const dec = await this.useDecoder(rt)
      const result = await dec.grabber.grab(frame, source.fps ?? 30, source.duration ?? 0, THUMB_WIDTH, async (canvas) => ({
        blob: await encodeCanvas(canvas, 'image/jpeg', THUMB_QUALITY),
        analysis: analyseCanvas(canvas),
      }))
      blob = result.blob
      analysis = result.analysis
    } else {
      const bitmap = await decodeStill(source.file)
      const canvas = bitmapToCanvas(bitmap, THUMB_WIDTH)
      try {
        blob = await encodeCanvas(canvas, 'image/jpeg', THUMB_QUALITY)
        analysis = analyseCanvas(canvas)
      } finally {
        bitmap.close()
        freeCanvas(canvas)
      }
    }

    if (this.runtimes.get(source.id) !== rt) throw new Error('Kilden er fjernet')
    const entry: Entry = { url: URL.createObjectURL(blob), ...analysis }
    this.thumbs.set(key, entry)
    this.markDirty(source.id)
    this.emit()
    return entry
  }

  /* ---------- dekodere ---------- */

  private async useDecoder(rt: Runtime): Promise<Decoder> {
    let dec = rt.decoder
    if (dec && dec.video.error) {
      this.destroyDecoder(rt)
      dec = undefined
    }
    if (!dec) {
      const live = [...this.runtimes.values()].filter((r) => r.decoder)
      while (live.length >= MAX_DECODERS) {
        live.sort((a, b) => (a.decoder?.used ?? 0) - (b.decoder?.used ?? 0))
        const oldest = live.shift()
        if (oldest) this.destroyDecoder(oldest)
      }
      const url = URL.createObjectURL(rt.source.file)
      const video = createHiddenVideo(url)
      dec = { video, grabber: createFrameGrabber(video), url, used: 0 }
      rt.decoder = dec
    }
    dec.used = Date.now()
    if (dec.video.readyState < 1) await readVideoMeta(dec.video)
    if (dec.video.error || dec.video.readyState < 1) {
      this.destroyDecoder(rt)
      throw new Error('Kunne ikke dekode videoen')
    }
    return dec
  }

  private destroyDecoder(rt: Runtime) {
    const dec = rt.decoder
    if (!dec) return
    rt.decoder = undefined
    dec.grabber.release()
    destroyHiddenVideo(dec.video)
    URL.revokeObjectURL(dec.url)
  }

  /* ---------- visning ---------- */

  private lookup(ref: FrameRef): Runtime {
    const rt = this.runtimes.get(ref.sourceId)
    if (!rt) throw new Error('Fant ikke kilden')
    return rt
  }

  private clampFrame(rt: Runtime, frame: number) {
    if (rt.source.kind === 'image') return 0
    return Math.min((rt.source.frameCount ?? 1) - 1, Math.max(0, Math.round(frame)))
  }

  grabPreview(ref: FrameRef, maxWidth?: number): Promise<string> {
    let rt: Runtime
    try {
      rt = this.lookup(ref)
    } catch (error) {
      return Promise.reject(error)
    }
    const frame = this.clampFrame(rt, ref.frame)
    const key = `${frameKey({ sourceId: ref.sourceId, frame })}@${maxWidth ?? 0}`
    const cached = this.previews.get(key)
    if (cached) {
      this.previews.delete(key)
      this.previews.set(key, cached)
      return Promise.resolve(cached)
    }
    const pending = this.pendingPreviews.get(key)
    if (pending) return pending

    const promise = this.runUrgent(async () => {
      const source = rt.source
      let url: string
      if (source.kind === 'video') {
        const dec = await this.useDecoder(rt)
        const blob = await dec.grabber.grab(frame, source.fps ?? 30, source.duration ?? 0, maxWidth, (canvas) =>
          encodeCanvas(canvas, 'image/jpeg', 0.92),
        )
        url = URL.createObjectURL(blob)
      } else if (!maxWidth && /^image\/(jpeg|png|webp)$/.test(mimeOf(source.file))) {
        url = URL.createObjectURL(source.file)
      } else {
        const bitmap = await decodeStill(source.file)
        const canvas = bitmapToCanvas(bitmap, maxWidth)
        try {
          url = URL.createObjectURL(await encodeCanvas(canvas, 'image/jpeg', 0.92))
        } finally {
          bitmap.close()
          freeCanvas(canvas)
        }
      }
      if (this.runtimes.get(source.id) !== rt) {
        URL.revokeObjectURL(url)
        throw new Error('Kilden er fjernet')
      }
      this.previews.set(key, url)
      while (this.previews.size > PREVIEW_CACHE) {
        const oldest = this.previews.keys().next().value as string
        const old = this.previews.get(oldest)
        this.previews.delete(oldest)
        // Visningen kan fortsatt vise den et øyeblikk.
        if (old) setTimeout(() => URL.revokeObjectURL(old), 15000)
      }
      return url
    })
    this.pendingPreviews.set(key, promise)
    const clean = () => this.pendingPreviews.delete(key)
    promise.then(clean, clean)
    return promise
  }

  getThumb(ref: FrameRef): Promise<string> {
    let rt: Runtime
    try {
      rt = this.lookup(ref)
    } catch (error) {
      return Promise.reject(error)
    }
    const frame = this.clampFrame(rt, ref.frame)
    const key = frameKey({ sourceId: ref.sourceId, frame })
    const have = this.thumbs.get(key)
    if (have) return Promise.resolve(have.url)
    const pending = this.pendingThumbs.get(key)
    if (pending) return pending
    const promise = this.runUrgent(async () => (await this.produceThumb(rt, frame)).url)
    this.pendingThumbs.set(key, promise)
    const clean = () => this.pendingThumbs.delete(key)
    promise.then(clean, clean)
    return promise
  }

  async findSharpestNear(ref: FrameRef, radiusSeconds = 0.5): Promise<number> {
    const rt = this.runtimes.get(ref.sourceId)
    if (!rt || rt.source.kind !== 'video') return ref.frame
    const source = rt.source
    const fps = source.fps ?? 30
    const frameCount = source.frameCount ?? 1
    const center = this.clampFrame(rt, ref.frame)
    const reach = Math.max(1, Math.ceil(radiusSeconds * fps))
    const stride = fps > 50 ? 2 : 1
    const from = Math.max(0, center - reach)
    const to = Math.min(frameCount - 1, center + reach)

    return this.runUrgent(async () => {
      let best = center
      let bestScore = -1
      let dec: Decoder
      try {
        dec = await this.useDecoder(rt)
      } catch {
        return center
      }
      // Start i midten, så like verdier avgjøres til fordel for bildet brukeren står på.
      const order: number[] = []
      for (let f = from; f <= to; f += 1) if ((f - center) % stride === 0) order.push(f)
      order.sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
      for (const f of order) {
        if (this.runtimes.get(source.id) !== rt) break
        try {
          const score = await dec.grabber.grab(f, fps, source.duration ?? 0, SEARCH_WIDTH, (canvas) => {
            const ctx = canvas.getContext('2d')
            if (!ctx) throw new Error('Ingen 2d-kontekst')
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
            return laplacianVariance(toGray(data, canvas.width, canvas.height))
          })
          if (score > bestScore) {
            bestScore = score
            best = f
          }
        } catch {
          /* hopp over bilder som ikke lar seg dekode */
        }
      }
      return best
    })
  }

  /* ---------- valg og innstillinger ---------- */

  togglePick(ref: FrameRef) {
    const rt = this.runtimes.get(ref.sourceId)
    if (!rt) return
    const frame = this.clampFrame(rt, ref.frame)
    const set = this.picks.get(ref.sourceId) ?? new Set<number>()
    if (set.has(frame)) set.delete(frame)
    else set.add(frame)
    if (set.size) this.picks.set(ref.sourceId, set)
    else this.picks.delete(ref.sourceId)
    savePicks(ref.sourceId, [...set].sort((a, b) => a - b))
    this.picksDirty = true
    this.emit(true)
  }

  isPicked(ref: FrameRef): boolean {
    return this.picks.get(ref.sourceId)?.has(ref.frame) ?? false
  }

  clearPicks() {
    for (const id of this.picks.keys()) savePicks(id, [])
    this.picks.clear()
    this.picksDirty = true
    this.emit(true)
  }

  updateSettings(patch: Partial<Settings>) {
    const next: Settings = { ...this.settings, ...patch }
    next.jpegQuality = Math.min(1, Math.max(0.5, Number(next.jpegQuality) || DEFAULT_SETTINGS.jpegQuality))
    this.settings = next
    saveSettings(next)
    this.emit(true)
  }

  /* ---------- eksport ---------- */

  async prepareExport(
    onProgress: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<PreparedExport> {
    if (signal?.aborted) throw abortError()
    this.flush()
    const keys = [...this.picksArr]
    const settings = this.settings
    const total = keys.length
    const names = new Set<string>()
    const files: File[] = []
    const release = holdWakeLock()
    onProgress(0, total)
    try {
      for (let i = 0; i < keys.length; i += 1) {
        if (signal?.aborted) throw abortError()
        const ref = parseFrameKey(keys[i])
        const rt = this.runtimes.get(ref.sourceId)
        if (rt) files.push(await this.exportOne(rt, ref.frame, settings, names))
        onProgress(i + 1, total)
      }
    } finally {
      release()
      // Canvas i full oppløsning frigjøres ikke raskt på iOS.
      void this.runUrgent(async () => {
        for (const rt of this.runtimes.values()) rt.decoder?.grabber.release()
      }).catch(() => undefined)
    }
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0)
    return { files, totalBytes, canShare: this.canShareFiles(files) }
  }

  private async exportOne(rt: Runtime, frame: number, settings: Settings, names: Set<string>): Promise<File> {
    const source = rt.source
    const ext = settings.videoFormat === 'image/png' ? 'png' : 'jpg'
    const quality = settings.videoFormat === 'image/png' ? undefined : settings.jpegQuality
    if (source.kind === 'video') {
      const name = uniqueName(frameFileName(baseName(source.name), frame, source.fps ?? 30, ext), names)
      const blob = await this.runUrgent(async () => {
        const dec = await this.useDecoder(rt)
        return dec.grabber.grab(frame, source.fps ?? 30, source.duration ?? 0, undefined, (canvas) =>
          encodeCanvas(canvas, settings.videoFormat, quality),
        )
      })
      return new File([blob], name, { type: settings.videoFormat })
    }
    if (settings.keepOriginalStills) {
      return new File([source.file], uniqueName(source.name, names), {
        type: mimeOf(source.file),
        lastModified: source.file.lastModified,
      })
    }
    const name = uniqueName(`${baseName(source.name)}.${ext}`, names)
    const bitmap = await decodeStill(source.file)
    const canvas = bitmapToCanvas(bitmap)
    try {
      const blob = await encodeCanvas(canvas, settings.videoFormat, quality)
      return new File([blob], name, { type: settings.videoFormat })
    } finally {
      bitmap.close()
      freeCanvas(canvas)
    }
  }

  /** Bare telefoner: på desktop er ZIP mer nyttig enn delingsdialogen. */
  private canShareFiles(files: File[]): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || !files.length) return false
    const phone = isAppleMobile() || /Android/i.test(navigator.userAgent)
    if (!phone) return false
    try {
      return Boolean(navigator.canShare?.({ files }))
    } catch {
      return false
    }
  }

  async deliver(prepared: PreparedExport): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const { files } = prepared
    if (prepared.canShare) {
      try {
        // Kalles før noen await, så trykkets brukeraktivering fortsatt gjelder.
        await navigator.share({ files })
        return 'shared'
      } catch (error) {
        if (isAbort(error)) return 'cancelled'
      }
    }
    if (files.length === 0) return 'cancelled'
    if (files.length === 1) {
      downloadBlob(files[0], files[0].name)
    } else {
      downloadBlob(await zipFiles(files), 'koma-picks.zip')
    }
    return 'downloaded'
  }
}

export function createEngine(): KomaEngine {
  return new Engine()
}
