/**
 * iPadOS 13+ reports a desktop Safari user agent, so the touch-point check is
 * what actually catches iPads.
 */
export function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}
