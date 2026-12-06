import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  videoFormat: 'image/jpeg',
  jpegQuality: 0.92,
  keepOriginalStills: true,
}

const SETTINGS_KEY = 'koma:settings'
const DB_NAME = 'koma'
const STORE = 'picks'

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const data = JSON.parse(raw) as Partial<Settings>
    const quality = Number(data.jpegQuality)
    return {
      videoFormat: data.videoFormat === 'image/png' ? 'image/png' : 'image/jpeg',
      jpegQuality: Number.isFinite(quality) ? Math.min(1, Math.max(0.5, quality)) : DEFAULT_SETTINGS.jpegQuality,
      keepOriginalStills:
        typeof data.keepOriginalStills === 'boolean'
          ? data.keepOriginalStills
          : DEFAULT_SETTINGS.keepOriginalStills,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* ignore */
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** Picked frame numbers saved for a source id. Never rejects. */
export async function loadPicks(sourceId: string): Promise<number[]> {
  try {
    const db = await openDb()
    if (!db) return []
    return await new Promise<number[]>((resolve) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(sourceId)
      request.onsuccess = () => {
        const value: unknown = request.result
        resolve(
          Array.isArray(value)
            ? value.filter((n): n is number => Number.isInteger(n) && n >= 0)
            : [],
        )
      }
      request.onerror = () => resolve([])
    })
  } catch {
    return []
  }
}

/** Fire and forget. An empty list deletes the record. */
export function savePicks(sourceId: string, frames: number[]) {
  void (async () => {
    try {
      const db = await openDb()
      if (!db) return
      const store = db.transaction(STORE, 'readwrite').objectStore(STORE)
      if (frames.length === 0) store.delete(sourceId)
      else store.put(frames, sourceId)
    } catch {
      /* ignore */
    }
  })()
}
