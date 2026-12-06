// Kjør: node --experimental-strip-types lib/scoring.test.mjs
import assert from 'node:assert/strict'
import {
  laplacianVariance, motionBetween, normaliseSharpness, suggestVideo,
  suggestStills, downsampleGray, percentile, toGray,
} from './scoring.ts'

const gray = (w, h, f) => {
  const data = new Uint8Array(w * h)
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data[y * w + x] = f(x, y)
  return { data, width: w, height: h }
}

// flat < jevn gradient < sjakkbrett
const flat = gray(32, 32, () => 100)
const ramp = gray(32, 32, (x) => x * 4)
const checker = gray(32, 32, (x, y) => ((x + y) % 2 ? 255 : 0))
assert.equal(laplacianVariance(flat), 0)
assert.ok(laplacianVariance(ramp) < 1)
assert.ok(laplacianVariance(checker) > 1000)
// uskarphet gir lavere skarphet
const edge = gray(32, 32, (x) => (x < 16 ? 0 : 255))
const soft = gray(32, 32, (x) => Math.min(255, Math.max(0, (x - 8) * 32)))
assert.ok(laplacianVariance(edge) > laplacianVariance(soft))

assert.equal(motionBetween(flat, flat), 0)
assert.equal(motionBetween(flat, gray(32, 32, () => 228)), 1)
assert.equal(motionBetween(flat, gray(8, 8, () => 0)), null)

const small = downsampleGray(checker, 8)
assert.equal(small.width, 8)
assert.equal(small.height, 8)
assert.ok(Math.abs(small.data[0] - 127) <= 1)
assert.deepEqual(toGray([255, 255, 255, 255], 1, 1).data[0], 255)

assert.equal(percentile([1, 2, 3, 4, 5], 0.5), 3)
const n = normaliseSharpness([10, 20, null, 40])
assert.equal(n[2], null)
assert.ok(n.every((v) => v === null || (v >= 0 && v <= 1)))
assert.equal(Math.max(...n.filter((v) => v !== null)), 1)

// to rolige serier adskilt av en bevegelsestopp; skarpeste i hver serie over medianen
const sharp = [5, 9, 6, 2, 4, 8, 7, 1]
const motion = [null, 0.01, 0.01, 0.9, 0.01, 0.01, 0.01, 0.01]
const s = suggestVideo(sharp, motion)
assert.equal(s[3], false) // moving cell never suggested
assert.equal(s[1], true)
assert.equal(s[0], false)
assert.equal(s[5], true)
assert.equal(s.filter(Boolean).length, 2)
assert.deepEqual(suggestVideo([null, null], [null, null]), [false, false])
// ruter uten skåring bryter serier, men gir ingen feil
assert.doesNotThrow(() => suggestVideo([1, null, 3], [null, null, null]))

assert.deepEqual(suggestStills([1, 9, 5, 7, 3, 2]), [false, true, false, true, false, false])
assert.deepEqual(suggestStills([1, 2]), [false, false])
console.log('skåring OK')
