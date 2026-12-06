type Sentinel = { released: boolean; release(): Promise<void>; addEventListener?: (t: string, cb: () => void) => void }
type WakeLockApi = { request(type: 'screen'): Promise<Sentinel> }

let holders = 0
let sentinel: Sentinel | null = null
let requesting = false
let listening = false

async function acquire() {
  if (typeof navigator === 'undefined' || requesting) return
  const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock
  if (!api || holders === 0) return
  if (sentinel && !sentinel.released) return
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
  requesting = true
  try {
    sentinel = await api.request('screen')
    if (holders === 0) await release()
  } catch {
    sentinel = null
  } finally {
    requesting = false
  }
}

async function release() {
  const current = sentinel
  sentinel = null
  try {
    await current?.release()
  } catch {
    /* ignore */
  }
}

/** Keeps the screen awake until the returned function is called. Ref-counted, failures are ignored. */
export function holdWakeLock(): () => void {
  if (typeof document !== 'undefined' && !listening) {
    listening = true
    // The browser drops the lock whenever the tab is hidden.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void acquire()
    })
  }
  holders += 1
  void acquire()
  let done = false
  return () => {
    if (done) return
    done = true
    holders -= 1
    if (holders <= 0) {
      holders = 0
      void release()
    }
  }
}
