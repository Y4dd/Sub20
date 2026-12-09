# Phase 2 design audit (P2-T9)

An `impeccable` audit of the desktop window on the mock backend, 2026-12-09, on `main` after P2-T8 (`7d3e9cc`): every Phase 2 fix that touches the window is in. Nothing in the app was changed. The reference is [`DESIGN.md`](../../DESIGN.md) and CLAUDE.md's "Interface decisions". The site was out of scope, and so was Sub20 Lite at phone size: it needs `plan.wasm` built, and this audit didn't build it.

**How it was run:**
- **The detector** (`impeccable detect`): rendered scans of `?clips` at 1280×800 and 900×620 (no findings), and a source scan of `src/App.svelte`, `src/app.css` and `src/lib/components` (14 findings).
- **The flows** (`E2E_SHOTS=1`, `flows.spec.mts`): every state in both schemes at 1180×780 and 900×620, 19 specs, all passing, looked at by eye.
- **axe-core** (`a11y.spec.mts`, WCAG 2.2 A and AA plus best practice): ten states in both schemes, clean apart from the one known size-picker label.
- **Target sizes and overflow**, measured in the browser in five states at both sizes.
  - Checked for WCAG 2.5.8: targets of 24px or more, or spaced so a 24px circle touches no other target.
  - Checked for page overflow, and for text cut without an ellipsis.
- **The live region**, observed with a MutationObserver during a handle nudge and a compress.

## Audit health score

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 3 | The stage's status line, a polite live region, changes 36 times in 6 s of compressing |
| 2 | Performance | 3 | Progress moves by transform; the empty bracket's drag-over animates `width` |
| 3 | Theming | 3 | The drop ring over a full list is plain yellow in light (1.35:1); the over-video colours are hard-coded |
| 4 | Responsive design | 3 | Targets pass 2.5.8 at both sizes; the size picker covers a handle (already in the backlog) |
| 5 | Implementation integrity | 3 | 10 real source drifts from DESIGN.md (9 radii, 1 colour), none visible as a fault |
| **Total** | | **15/20** | **Good** |

## Implementation integrity verdict

**Pass.** The window expresses one product-specific system:
- the trim bracket is the drop target, the timeline, the progress and the icon;
- one primary button;
- actions are words;
- the type scale is in rem with tabular figures;
- tokens carry both schemes.

The detector's rendered scans found nothing. Its 14 source findings are drift from the documented scale, not interchangeable boilerplate:
- **Radii outside the scale (9).** 1–3px on the thin bars, and 11px on the empty bracket.
- **Radii that are false positives (3).** 16px on the Settings size chips and the play pill: both are 32px tall, so they are DESIGN.md's Pill ("999px, or half the height"), which names the transport's 16px. The detector reads only the 999px.
- **`#d5d8de` (1).** One of the over-video colours.
- **`#c42b1c` (1).** The Windows close button's hover red, which matches the system's own; a false positive, to be documented rather than changed.

## Executive summary

- Score **15/20** (Good). Issues:

  | Severity | Count | Which |
  |---|---|---|
  | P0 | 0 | |
  | P1 | 0 | |
  | P2 | 3 | 1–3 |
  | P3 | 4 | 4–7 |

- Phase 2's fixes hold under the audit:
  - the light scheme's focus rings and progress (P2-T6);
  - the rows that hold still and names cut in the middle (P2-T3), bar a gap of up to a character before the tail (finding 6);
  - one Tab stop for the clip list and the shown Ctrl+Enter (P2-T7);
  - the broken-FFmpeg screen (P2-T4).
- The weakest spot left is what a screen reader hears while a clip compresses.

## Findings by severity

### P2

**1. The status line reads out every progress tick.**
- **Location:** `src/lib/components/Stage.svelte:351`. `<div class="status" aria-live="polite">` holds the percent and the time left, and the plan row while a clip is ready.
- **Category:** Accessibility.
- **Measured:** 36 text changes in 6 s of a mock compress, then 2 more for a five-step handle nudge, each politely announced.
  - Real progress events arrive about twice a second.
  - A screen reader queues "Compressing on the NVIDIA GPU. 42%, about 5 s left. Cancel Show log" over and over, and every handle step reads the whole plan again.
- **Standard:** WCAG 4.1.3 Status Messages is met in letter; the problem is the noise, which buries the messages that matter (it came out too big, the CPU took over, done, failed).
- **Fix:**
  - The live region says only changes of state: waiting, started on which encoder, compressed again, CPU took over, done with its size, failed with its cause.
  - The figures leave the live region; the dock's `progressbar` already carries the number for anyone who asks.
  - The plan row stops being live while a handle is dragged; one announcement when the drag ends is enough.
- **Suggested command:** `/impeccable harden`.

**2. The drop ring over a full list is plain yellow in light.**
- **Location:** `src/App.svelte:243`, `main.over:not(.empty) { outline: 3px solid var(--trim) }`.
- **Category:** Theming / Accessibility.
- **Problem:** 1.35:1 on the light bench (found in the review of P2-T6). It is the only sign that a drop onto a full window will be taken.
- **Standard:** WCAG 1.4.11 Non-text Contrast.
- **Fix:** `--trim-mark`, the Amber Companion Rule's colour for a thin yellow mark, and DESIGN.md's line that lists this outline as plain Trim.
- **Suggested command:** `/impeccable colorize`.

**3. The colours over the video are hard-coded.**
- **Location:** `Stage.svelte:552-588` (the play pill and its time) and `:714-732` (the Original/Result switch): `#fff`, `#d5d8de`, `#c9cdd6`, `#14161b`, `rgb(12 13 16 / 0.72)` and `/ 0.9`.
- **Category:** Theming.
- **Problem:** they are right in both schemes, because the well is near-black in both. But they are written out about a dozen times, with no name: those lines in `Stage.svelte`, the playhead (`Timeline.svelte:384`) and a window button (`TitleBar.svelte:192`). DESIGN.md describes the overlays but gives no values, so the next control over the video will pick its own. P2-T6 added `--ring-well` for the same ground.
- **Fix:** name them beside `--ring-well`, e.g. `--on-well`, `--on-well-muted` and `--well-glass`. Use them here and in the playhead, and list them in DESIGN.md.
- **Suggested command:** `/impeccable polish`.

### P3

**4. Radii off the documented scale.**
- **Locations:** 1–3px on the dock bar, the download bar, the row meter, the snap and playhead lines and the grips; 11px on the empty bracket (`DropStage.svelte:178`). The 16px chips and play pill are on the scale (DESIGN.md's Pill, half the height).
- **Fix:** the thin bars want a `bar` step in DESIGN.md's scale (half their height). The bracket's 11px follows its grips' 10px plus the border; document it with them.

**5. The empty bracket animates its width on drag-over** (`DropStage.svelte:179`, `transition: width 320ms`).
- It lays the page out each frame, but only while files are held over the empty window, which is the one time nothing else is running. Under reduced motion it is near-instant, like every transition.
- **Fix:** scale it if it ever shows in a trace.

**6. A middle-cut name can show a gap before its tail** (`ClipRail.svelte`, `nameParts`): "harb…  ke3.mov" at 1180 wide on a finished row.
- The head (`.head`, already `flex: 0 1 auto`) shrinks to the room it has, and `text-overflow` ends it on a whole character. What is left of its box, up to a character's width, shows as space before the tail.
- **Fix:** CSS can't close it. Cutting the head to fit in script (measure it, then cut) would, at the cost of a measure on every resize. Leaving it is reasonable.

**7. Sheets are modal by `aria-modal` alone** (`Sheet.svelte:41-42`; the window behind isn't `inert`).
- Chromium, and so WebView2, takes `aria-modal` to hide the rest from a screen reader, and Tab is held inside.
- Whether WebKitGTK does the same on Linux is unverified.
- **Fix:** `inert` on the main window while a sheet is open.

## Patterns

- **Colours for the video's ground** grew one control at a time (3, and P2-T6's ring); they want one named family.
- **The live region** grew to hold everything under the timeline. It is the one place where "the status line says what will happen, is happening, or happened" (CLAUDE.md, Copy) became chatter for a screen reader.

## Positive findings

- **axe:** clean across ten states in both schemes.
- **Focus rings:** every focus ring is now measured at 3:1 against what is drawn around it, by spec.
- **Target sizes:** all pass WCAG 2.5.8 at both window sizes. The handles' grab areas reach past their 16px drawing.
- **Units:** every font size is in rem, from one scale in `app.css`.
- **Reduced motion:** every CSS animation and transition drops to 0.001ms, and the download's waiting bar has its own still state. The one motion driven by script is the playhead following a video the user played (`Stage.svelte:160`).
- **Progress:** it moves by transform, with one `will-change`, on the encode's veil.
- **Rendered scans:** the detector found nothing in the window as drawn, at either size.

## Recommended actions

Two fix tasks:
1. **[P2] `/impeccable harden`:** the status line announces changes of state only (finding 1).
2. **[P2] `/impeccable polish`:** the theming drift, one task:
   - the drop ring in light (finding 2);
   - name the over-video colours (finding 3);
   - put the radii on the scale (finding 4).
