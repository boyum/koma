/**
 * iPadOS 13+ oppgir en desktop-Safari user agent, så sjekken på berøringspunkter
 * er det som faktisk fanger iPad.
 */
export function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}
