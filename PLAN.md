# Koma – redesign plan

Goal: pick the keepers from a filmed photoshoot (and from HEIC stills) quickly,
on a phone first, desktop second. Everything stays in the browser.

## Core flow

1. **Add** – one button, accepts several files at once: videos (mp4/mov/webm…)
   and stills (HEIC/HEIF/JPEG/PNG). Can add more files later.
2. **Contact sheet** – full-screen grid of all sources. Videos are sampled every
   N seconds (0.5 / 1 / 2 / 5, default 1 s), stills are one cell each. Cells
   stream in progressively, visible cells first. Pinch (touch) or a +/- control
   changes column count; a segmented control changes the sampling interval.
   "Suggested" filter shows only the frames the scorer recommends.
3. **Viewer** – tap a cell → full-screen photo. Swipe = previous/next cell.
   Bottom scrub strip + ‹ › = fine-tune one frame at a time. Double-tap / pinch
   zoom with pan to check focus. "Sharpest nearby" jumps to the sharpest frame
   within ±0.5 s. Big star button in thumb reach. Keyboard on desktop.
4. **Picks bar** – fixed bottom bar: "12 picked · Save". Tapping the count opens a
   tray with thumbnails (tap to open, × to remove). Picks persist in IndexedDB
   per file and survive reloads / iOS killing the tab.
5. **Save** – two steps because `navigator.share` needs a fresh tap: (a) encode
   with progress, (b) "Share 12 images" button → iOS/Android share sheet ("Save
   images" → Photos). Desktop / no file-sharing → ZIP download. Video frames
   default to JPEG 92 %; stills are saved as their original file by default.

## Suggestions (scoring)

Computed on each contact-sheet thumbnail while it is generated:
- sharpness = variance of Laplacian on a grayscale downscale
- motion = mean abs difference vs the previous cell of the same video
A cell is suggested when it is the sharpest cell of a "still" run (low motion)
and above the source's median sharpness. Stills: sharpness only, top ~third.

## Removed from the old UI

Hero copy, three fact cards, sample clip, sprocket decoration, "frame
extractor" subtitle, Range panel, Clip panel and fps picker, triple frame
number/timecode, filmstrip step buttons, mute button, PNG default,
`maximumScale: 1`, v0 placeholders.

## Text rules

English, terse. No explanatory paragraphs. Only text that names an action or a
state. Error messages say what to do.

## Architecture / ownership

- `lib/types.ts` – the contract (written first, do not change without reason)
- Agent A – engine: `lib/engine.ts`, `lib/sources.ts`, `lib/heic.ts`,
  `lib/scoring.ts`, `lib/store.ts`, `lib/export.ts`, keeps `lib/frames.ts`
- Agent B – shell: `components/studio.tsx`, `components/add-files.tsx`,
  `components/sheet-grid.tsx`, `components/picks-bar.tsx`,
  `components/settings-sheet.tsx`, `app/*`, removal of old components
- Agent C – `components/viewer.tsx`
