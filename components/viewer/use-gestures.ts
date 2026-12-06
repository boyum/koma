'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'

export const MAX_SCALE = 6
export const FULL_RES_SCALE = 1.5
const DOUBLE_TAP_SCALE = 2.5
const TAP_SLOP = 8
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_DIST = 32

type Mode = 'idle' | 'pending' | 'swipe' | 'dismiss' | 'pan' | 'pinch' | 'ignore'

export type GestureOptions = {
  /** Mottar pekerhendelser. Forelderen får den uttonede bakgrunnsfargen når man drar nedover. */
  stageRef: RefObject<HTMLElement | null>
  /** Flyttes ved sveip og lukking. */
  slideRef: RefObject<HTMLElement | null>
  /** Transformasjon for zoom og panorering. */
  zoomRef: RefObject<HTMLElement | null>
  /** Bredde / høyde på bildet som vises. */
  getAspect: () => number
  canNavigate: (dir: 1 | -1) => boolean
  /** Kalles etter utgangsanimasjonen (eller straks ved redusert bevegelse). */
  onNavigate: (dir: 1 | -1) => void
  onClose: () => void
  /** Enkelttrykk (etter vinduet for dobbelttrykk). */
  onTap: () => void
  /** Sann når zoomet forbi terskelen for full oppløsning. */
  onZoomedChange: (zoomed: boolean) => void
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function useGestures(options: GestureOptions) {
  const optsRef = useRef(options)
  useEffect(() => {
    optsRef.current = options
  })

  const apiRef = useRef<{
    zoomBy: (factor: number) => void
    zoomReset: () => void
    reset: () => void
  } | null>(null)

  useEffect(() => {
    const stage = optsRef.current.stageRef.current
    const slide = optsRef.current.slideRef.current
    const zoom = optsRef.current.zoomRef.current
    if (!stage || !slide || !zoom) return
    const backdrop = stage.parentElement
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)')

    let scale = 1
    let tx = 0
    let ty = 0
    let sx = 0
    let sy = 0
    let bg = 0
    let raf = 0
    let zoomedFlag = false
    let rectL = 0
    let rectT = 0
    let rectW = 1
    let rectH = 1
    const pointers = new Map<number, { x: number; y: number }>()
    let mode: Mode = 'idle'
    let startX = 0
    let startY = 0
    let startT = 0
    let baseTx = 0
    let baseTy = 0
    let lastX = 0
    let lastY = 0
    let lastT = 0
    let vx = 0
    let vy = 0
    let pinchDist = 1
    let pinchScale = 1
    let pinchMidX = 0
    let pinchMidY = 0
    let pinchTx = 0
    let pinchTy = 0
    let lastTapT = 0
    let lastTapX = 0
    let lastTapY = 0
    let tapTimer = 0
    let zoomTimer = 0
    let busy = false
    let disposed = false

    const apply = () => {
      raf = 0
      zoom.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${scale})`
      const k = 1 - Math.min(Math.max(sy, 0) / rectH, 1) * 0.2
      slide.style.transform = `translate3d(${sx}px,${sy}px,0) scale(${k})`
      if (backdrop) backdrop.style.backgroundColor = bg > 0 ? `rgba(7,9,13,${1 - bg})` : ''
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply)
    }
    const measure = () => {
      const r = stage.getBoundingClientRect()
      rectL = r.left
      rectT = r.top
      rectW = Math.max(1, r.width)
      rectH = Math.max(1, r.height)
    }
    const clampPan = () => {
      const ar = optsRef.current.getAspect() || 1
      let dw: number
      let dh: number
      if (rectW / rectH > ar) {
        dh = rectH
        dw = rectH * ar
      } else {
        dw = rectW
        dh = rectW / ar
      }
      const mx = Math.max(0, (dw * scale - rectW) / 2)
      const my = Math.max(0, (dh * scale - rectH) / 2)
      tx = clamp(tx, -mx, mx)
      ty = clamp(ty, -my, my)
    }
    const notifyZoom = () => {
      const z = scale > FULL_RES_SCALE
      if (z !== zoomedFlag) {
        zoomedFlag = z
        optsRef.current.onZoomedChange(z)
      }
    }
    const zoomTo = (target: number, cx: number, cy: number, animate: boolean) => {
      measure()
      const ns = clamp(target, 1, MAX_SCALE)
      const px = cx - rectL - rectW / 2
      const py = cy - rectT - rectH / 2
      const ratio = ns / scale
      tx = px - (px - tx) * ratio
      ty = py - (py - ty) * ratio
      scale = ns
      if (ns === 1) {
        tx = 0
        ty = 0
      } else clampPan()
      if (animate && !reduceMq.matches) {
        zoom.style.transition = 'transform 200ms ease-out'
        window.clearTimeout(zoomTimer)
        zoomTimer = window.setTimeout(() => {
          zoom.style.transition = ''
        }, 230)
      }
      schedule()
      notifyZoom()
    }

    const snapBack = () => {
      const k = 1 - Math.min(Math.max(sy, 0) / rectH, 1) * 0.2
      const from = `translate3d(${sx}px,${sy}px,0) scale(${k})`
      sx = 0
      sy = 0
      bg = 0
      apply()
      if (!reduceMq.matches) {
        slide.animate([{ transform: from }, { transform: 'translate3d(0,0,0) scale(1)' }], {
          duration: 180,
          easing: 'ease-out',
        })
      }
    }
    const commitNav = (dir: 1 | -1) => {
      if (reduceMq.matches) {
        sx = 0
        schedule()
        optsRef.current.onNavigate(dir)
        return
      }
      busy = true
      const target = -dir * rectW
      const a = slide.animate(
        [
          { transform: `translate3d(${sx}px,0,0)`, opacity: 1 },
          { transform: `translate3d(${target}px,0,0)`, opacity: 0 },
        ],
        { duration: 140, easing: 'ease-in', fill: 'forwards' },
      )
      a.onfinish = () => {
        sx = 0
        sy = 0
        slide.style.opacity = '0'
        slide.style.transform = 'translate3d(0,0,0)'
        a.cancel()
        busy = false
        if (!disposed) optsRef.current.onNavigate(dir)
      }
    }
    const commitDismiss = () => {
      if (reduceMq.matches) {
        optsRef.current.onClose()
        return
      }
      busy = true
      const a = slide.animate(
        [
          { transform: `translate3d(${sx}px,${sy}px,0) scale(0.8)`, opacity: 1 },
          { transform: `translate3d(${sx}px,${rectH}px,0) scale(0.8)`, opacity: 0 },
        ],
        { duration: 160, easing: 'ease-in', fill: 'forwards' },
      )
      a.onfinish = () => {
        busy = false
        if (!disposed) optsRef.current.onClose()
      }
    }

    const onDown = (e: PointerEvent) => {
      if (busy || (e.pointerType === 'mouse' && e.button !== 0) || pointers.size >= 2) return
      measure()
      zoom.style.transition = ''
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      try {
        stage.setPointerCapture(e.pointerId)
      } catch {
        // pekeren kan allerede være borte
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinchDist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        pinchScale = scale
        pinchMidX = (a.x + b.x) / 2
        pinchMidY = (a.y + b.y) / 2
        pinchTx = tx
        pinchTy = ty
        if (sx !== 0 || sy !== 0 || bg !== 0) {
          sx = 0
          sy = 0
          bg = 0
          schedule()
        }
        mode = 'pinch'
        return
      }
      mode = 'pending'
      startX = lastX = e.clientX
      startY = lastY = e.clientY
      startT = lastT = performance.now()
      vx = 0
      vy = 0
      baseTx = tx
      baseTy = ty
    }

    const onMove = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      p.x = e.clientX
      p.y = e.clientY

      if (mode === 'pinch') {
        if (pointers.size < 2) return
        const [a, b] = [...pointers.values()]
        const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const ns = clamp((pinchScale * d) / pinchDist, 1, MAX_SCALE)
        const ratio = ns / pinchScale
        const p0x = pinchMidX - rectL - rectW / 2
        const p0y = pinchMidY - rectT - rectH / 2
        const p1x = mx - rectL - rectW / 2
        const p1y = my - rectT - rectH / 2
        tx = p1x - (p0x - pinchTx) * ratio
        ty = p1y - (p0y - pinchTy) * ratio
        scale = ns
        if (ns === 1) {
          tx = 0
          ty = 0
        } else clampPan()
        schedule()
        notifyZoom()
        return
      }
      if (pointers.size !== 1 || mode === 'idle' || mode === 'ignore') return

      const dx = e.clientX - startX
      const dy = e.clientY - startY
      const now = performance.now()
      if (now - lastT >= 24) {
        vx = (e.clientX - lastX) / (now - lastT)
        vy = (e.clientY - lastY) / (now - lastT)
        lastX = e.clientX
        lastY = e.clientY
        lastT = now
      }

      if (mode === 'pending') {
        if (Math.hypot(dx, dy) < TAP_SLOP) return
        if (scale > 1.01) {
          mode = 'pan'
          baseTx = tx
          baseTy = ty
          startX = e.clientX
          startY = e.clientY
          return
        }
        if (Math.abs(dx) > Math.abs(dy)) mode = 'swipe'
        else if (dy > 0) mode = 'dismiss'
        else mode = 'ignore'
        return
      }
      if (mode === 'pan') {
        tx = baseTx + (e.clientX - startX)
        ty = baseTy + (e.clientY - startY)
        clampPan()
        schedule()
      } else if (mode === 'swipe') {
        const dir = dx < 0 ? 1 : -1
        sx = optsRef.current.canNavigate(dir) ? dx : dx * 0.25
        schedule()
      } else if (mode === 'dismiss') {
        sy = Math.max(0, dy)
        sx = dx * 0.4
        bg = Math.min(sy / (rectH * 0.6), 0.85)
        schedule()
      }
    }

    const onUp = (e: PointerEvent, cancelled: boolean) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      try {
        stage.releasePointerCapture(e.pointerId)
      } catch {
        // allerede sluppet
      }

      if (mode === 'pinch') {
        const rest = [...pointers.values()][0]
        if (rest) {
          if (scale < 1.02) {
            scale = 1
            tx = 0
            ty = 0
            schedule()
            notifyZoom()
            mode = 'ignore'
          } else {
            mode = 'pan'
            baseTx = tx
            baseTy = ty
            startX = rest.x
            startY = rest.y
          }
        } else mode = 'idle'
        return
      }
      if (pointers.size > 0) return

      const m = mode
      mode = 'idle'
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      const stale = performance.now() - lastT > 120
      const vX = stale ? 0 : vx
      const vY = stale ? 0 : vy

      if (m === 'swipe') {
        const dir: 1 | -1 = dx < 0 ? 1 : -1
        const flick = Math.abs(vX) > 0.5 && Math.sign(vX) === Math.sign(dx)
        if (!cancelled && (Math.abs(dx) > rectW * 0.2 || flick) && optsRef.current.canNavigate(dir)) {
          commitNav(dir)
        } else snapBack()
      } else if (m === 'dismiss') {
        if (!cancelled && (dy > 110 || vY > 0.6)) commitDismiss()
        else snapBack()
      } else if (m === 'pending' && !cancelled) {
        const t = performance.now()
        if (t - startT > 500) return
        if (
          t - lastTapT < DOUBLE_TAP_MS &&
          Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < DOUBLE_TAP_DIST
        ) {
          window.clearTimeout(tapTimer)
          lastTapT = 0
          zoomTo(scale > 1.05 ? 1 : DOUBLE_TAP_SCALE, e.clientX, e.clientY, true)
        } else {
          lastTapT = t
          lastTapX = e.clientX
          lastTapY = e.clientY
          window.clearTimeout(tapTimer)
          tapTimer = window.setTimeout(() => optsRef.current.onTap(), DOUBLE_TAP_MS)
        }
      }
    }
    const onUpEv = (e: PointerEvent) => onUp(e, false)
    const onCancelEv = (e: PointerEvent) => onUp(e, true)

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))
      zoomTo(scale * f, e.clientX, e.clientY, false)
    }

    stage.addEventListener('pointerdown', onDown)
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerup', onUpEv)
    stage.addEventListener('pointercancel', onCancelEv)
    stage.addEventListener('wheel', onWheel, { passive: false })

    const center = () => {
      measure()
      return [rectL + rectW / 2, rectT + rectH / 2] as const
    }
    apiRef.current = {
      zoomBy: (factor) => {
        const [cx, cy] = center()
        zoomTo(scale * factor, cx, cy, true)
      },
      zoomReset: () => {
        const [cx, cy] = center()
        zoomTo(1, cx, cy, true)
      },
      reset: () => {
        scale = 1
        tx = 0
        ty = 0
        sx = 0
        sy = 0
        bg = 0
        zoom.style.transition = ''
        window.clearTimeout(tapTimer)
        lastTapT = 0
        schedule()
        notifyZoom()
      },
    }

    return () => {
      disposed = true
      apiRef.current = null
      stage.removeEventListener('pointerdown', onDown)
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerup', onUpEv)
      stage.removeEventListener('pointercancel', onCancelEv)
      stage.removeEventListener('wheel', onWheel)
      if (raf) cancelAnimationFrame(raf)
      window.clearTimeout(tapTimer)
      window.clearTimeout(zoomTimer)
      if (backdrop) backdrop.style.backgroundColor = ''
    }
  }, [])

  return {
    zoomBy: useCallback((f: number) => apiRef.current?.zoomBy(f), []),
    zoomReset: useCallback(() => apiRef.current?.zoomReset(), []),
    reset: useCallback(() => apiRef.current?.reset(), []),
  }
}
