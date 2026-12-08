# Usability, UI and UX (P1-T3)

An `impeccable` critique of the desktop window on the mock backend, 2026-12-08, on `main` after P1-T5 (`921be58`). Nothing in the app was changed. The reference is [`DESIGN.md`](../../DESIGN.md) and CLAUDE.md's "Interface decisions"; the site and Lite are out of scope.

**How it was run:**
- **Assessment A** (design review) and **Assessment B** (detector and contrast) ran as two separate agents that didn't see each other's output.
- **The flows** run as specs in [`e2e/flows.spec.mts`](../../e2e/flows.spec.mts): first run, no FFmpeg (and its two errors), adding, trimming by mouse, compressing, the finished clip, Cut, a refused plan, the three sheets, and keyboard only. With `E2E_SHOTS=1` they save every state in both schemes at 1180×780 and 900×620 (60 screenshots, in the git-ignored `.shots/`).
- **The accessibility pass** runs as a spec in [`e2e/a11y.spec.mts`](../../e2e/a11y.spec.mts). It uses IBM's Equal Access engine (`accessibility-checker-engine`, Apache-2.0; axe-core is MPL-2.0 and waits on the owner), against WCAG 2.2 A and AA, over ten states in both schemes.
- The crops below are in [`ui/`](ui/).

**How to read a finding:** they are ranked by how much a user would feel them. Each gives the evidence (a screenshot, a measurement, or file:line), the fix in a line, and its size: S is under an hour, M a session, L more. "Settled" marks a finding that touches a settled decision in CLAUDE.md; Phase 2 doesn't reverse one of those without the owner.

## At a glance

- **Score:** 30/40 on Nielsen's ten heuristics (Good). Help and documentation is the weakest (2); flexibility and efficiency the strongest (4).
- **Design specificity:** high. The yellow bracket is the drop target, the trim, the progress and the icon. The copy predicts the outcome ("Should look good", "it holds 22 seconds at most"), and the done state is built around handing the file on. The light scheme reads a little more stock than the dark one.
- **Cognitive load:** low. One check out of eight fails: Options' Resolution offers five choices, softened by Auto being the default. The done state shows five actions, the most it should.
- **The journey:**
  - The empty state is confident, and the bench is calm.
  - Compressing is informed, with an ETA.
  - The peak is "19.4 MB, down from 612 MB" in green, beside Copy.
  - The two low points are the broken-FFmpeg screen (finding 5) and refused clips that seem to vanish from the count (finding 4).
- **Worth keeping as it is:**
  - The bracket as one system.
  - Errors that give numbers and the fix: the refused plan's message is the best copy in the app.
  - A done state aimed at Discord: the file chip, Copy with its Ctrl+C, and the result playing in the same player.
- **The accessibility pass:**
  - No contrast failure on any text, in either scheme.
  - Two real gaps (finding 15) and two engine false positives, listed under "Checked and clean".
  - The worst gaps are focus rings the engine can't see: findings 1 to 3.
- **The detector** (Assessment B): no primary findings in the source or on the page, in either scheme. It raised 13 advisories (off-scale radii and two literal colours). All but one are explained by DESIGN.md; that one is an 11px radius in finding 17.

## Must fix

1. **In light, keyboard focus disappears over the video** (`src/app.css:118`; the timeline handles set their own ring at `src/lib/components/Timeline.svelte:333-336`). Seen.
   - **What this is:** in the light scheme the global focus ring turns Ink (`--text`, near-black), but the video well stays near-black in both schemes.
   - **Problem:** a focused control over the picture shows no ring in light: the Original/Result switch, the play/pause pill, and the handles where they sit over the filmstrip. In dark the same focused Result button has a yellow ring. A keyboard user loses their place exactly where they trim and switch views. ![The focused Result button, dark then light](ui/focus-over-video.png)
   - **Fix:** controls over the well keep a light ring with a dark keyline in both schemes, scoped to the well, the handles' own rule included.
   - **Size:** S.

2. **The From and To time fields look the same focused as hovered** (`src/lib/components/Stage.svelte:634-638`). Measured by `flows.spec.mts` ("every focusable control shows a visible focus ring", a `todo` until fixed).
   - **What this is:** the two typed trim times under the timeline.
   - **Problem:** `:focus` sets `outline: none` and changes only the border to `--line-strong`, which is what hover does too (`:625`). They are the only focusable controls in the window without a ring (out of the first 40 Tab stops).
   - **Fix:** delete `outline: none` so the global `:focus-visible` ring shows, then drop the spec's `todo`.
   - **Size:** S.

3. **The toggle's focus ring stays yellow in light** (`src/lib/components/Toggle.svelte:82`). Read; yellow is 1.57:1 on a light sheet (`--surface`, white) and 1.35:1 on Bench.
   - **What this is:** every switch in Settings and Options.
   - **Problem:** the global ring turns Ink in light, but the toggle sets its own yellow ring with no light override, so a focused switch on a near-white sheet is almost invisible.
   - **Fix:** use the global ring's colour (or `--trim-mark` in light).
   - **Size:** S.

## Should fix

4. **Refused clips vanish from the count without a word** (`src/lib/components/ClipRail.svelte:68`, `:19`). Seen.
   - **What this is:** with a size too small for some clips, each refused row loses its checkbox, and the list header counts only the clips that can be compressed.
   - **Problem:** the header reads "1 of 1 to compress" over three rows. Two rows say "Too long for this size", and the dock says "Compress 1 video" without saying which. A user who doesn't select each refused row can't tell why two clips dropped out. ![The header over three rows, two refused](ui/refused-count.png)
   - **Fix:** count every row ("1 of 3 can be compressed"). The rows already line up, so the checkbox rule stays as CLAUDE.md has it.
   - **Size:** S.

5. **The broken-FFmpeg screen contradicts itself and stops at an exit code** (`src/lib/components/DropStage.svelte:49-53`). Seen (`?noffmpeg=broken`).
   - **What this is:** the first screen when an FFmpeg is found but won't start.
   - **Problem:** the heading says "FFmpeg is needed first", and the next line says "It found FFmpeg in C:\Users\you\scoop\shims, but it stopped with exit code 0xC0000142". The user gets a hex code and no fix, although the fix (Sub20's own download) is the button right under it. ![The broken-FFmpeg screen](ui/ffmpeg-broken.png)
   - **Fix:** a heading that names the problem ("FFmpeg wouldn't start"), then "Download Sub20's copy, or fix the one in …", with the code kept for Copy diagnostics.
   - **Size:** S.

6. **Compress is 27 Tab presses from load, and its shortcut is hidden** (`src/lib/components/Dock.svelte:155`, `src/lib/components/ClipRail.svelte`). Measured by `flows.spec.mts`, with three clips.
   - **What this is:** reaching the one primary action from the keyboard.
   - **Problem:** each clip row adds about four Tab stops (checkbox, row, rename, remove), so the count grows with the bench. Ctrl+Enter compresses from anywhere, but it appears only in the button's `title`. The keys sheet is reachable through `?` or a quiet link at the foot of Settings (`SettingsSheet.svelte:400`), and nothing on the main screen mentions either.
   - **Fix:** make the clip list one Tab stop with arrow keys inside (as `Segmented` already does), and show `Ctrl+Enter` on Compress the way Copy shows `Ctrl+C`.
   - **Size:** M.

7. **The selected row grows when you trim or a plan is refused** (`src/lib/components/ClipRail.svelte:19-21`). Seen at both sizes.
   - **What this is:** the second line under each clip's name.
   - **Problem:** "55.1 s of 1 min 12 s" and "Too long for this size" wrap onto a third line, so the row grows and pushes the rows below it down while the user drags a handle. The name is cut to "harbour-…", from the end where recorders put the date and time. ![The selected row wrapping](ui/row-reflow.png)
   - **Fix:** a second line that fits ("55 of 72 s", "Too long"), set `nowrap`; cut long names in the middle instead of the end.
   - **Size:** S.

8. **In light, the yellow progress nearly disappears** (`src/lib/components/Dock.svelte:408`, `ClipRail.svelte:226`, `Timeline.svelte:273` and `:385`, `DropStage.svelte:199`). Seen; yellow on the light ground is 1.35:1, and a busy bracket and its handles fade to 45% (`Timeline.svelte:341`, `:346`).
   - **What this is:** the yellow fills that carry no `--trim-edge`: the dock's batch bar, a row's progress, the encode's fill, the timeline readout and the empty bracket's grips.
   - **Problem:** while compressing, the 6px batch bar is a faint yellow line on white, and the bracket's 45% fade turns it pale. The one thing that says "it's working" is the hardest thing to see in light. ![The dock and bracket while compressing, light](ui/progress-light.png)
   - **Fix:** give these fills the `--trim-edge` outline (or `--trim-mark` in light), as the primary button and handles already have.
   - **Size:** S.

9. **At 900×620 the plan row wraps around a dangling divider** (`src/lib/components/Stage.svelte`, `.plan`). Seen.
   - **Problem:** the verdict ("Should look good") drops to a line of its own, with a hairline divider left hanging at the start of it. ![The plan row at 900×620](ui/plan-wrap-900.png)
   - **Fix:** separate the facts with gaps (or dividers drawn on the item before), so a wrapped item starts clean.
   - **Size:** S.

## Nice to have

10. **Two different percentages while compressing.** The clip says 3% and the dock says 1% ("0 of 3 done"), because the dock averages across the batch (`Dock.svelte:43-49`). It looks like a mismatch. **Fix:** keep the count and the bar in the dock, and drop its percentage. **Size:** S. ![The dock and stage while compressing](ui/progress-light.png)

11. **Cut is the smallest target in its state.** While the result's handles are moved, "Cut" is a link as light as "Keep all of it", and the dock's big button says "Clear finished" (seen in `cut-*`, regenerated by `E2E_SHOTS=1 npm run e2e`). **Fix:** make Cut that state's one primary action. **Size:** S. **Settled:** text links for actions, and Cut and Keep all of it in place of the file chip.

12. **At 900×620 the options summary is cut to "resolution pi…"** (`compressing-900x620`). The 264px clip list keeps its width and the summary loses out. **Fix:** a narrower list under about 1000px wide. **Size:** S. ![The dock at 900×620](ui/dock-900.png)

13. **There's no way into help from the main screen.** The empty state, the size picker and the codec notes teach well, but the keys sheet and the shortcuts are found only by `?` or the foot of Settings (heuristic 10 scored 2). **Fix:** a "Keys (?)" link in the empty state, or `?` shown in the title bar's History/Settings group. **Size:** S.

14. **A failed download says "Try again." under a Try again button.** The error ends "…connection reset. Try again." (`src-tauri/src/lib.rs:237`, and the same in the mock), directly above the button that now reads "Try again". **Fix:** end the message at the cause. **Size:** S.

15. **Two gaps from the accessibility pass** (`e2e/a11y.spec.mts`, listed there as known):
    - The clip list's `<aside>` has no name (`ClipRail.svelte:55`; `aria_complementary_labelled`, every state with clips). **Fix:** `aria-label="Videos"`.
    - Settings' default-profile radios aren't grouped (`SettingsSheet.svelte:100-104`; `input_checkboxes_grouped`). **Fix:** `role="radiogroup"` with a name on the list.
    - **Size:** S together.

16. **No undo for Remove, Clear finished or deleting a profile.** Each acts at once. A removed clip is only a re-add away, so this is light. **Fix:** a notice with Undo for a few seconds. **Size:** M.

17. **Small things:**
    - The size picker covers the left trim handle while it is open (`size-picker-*`, regenerated by `E2E_SHOTS=1 npm run e2e`).
    - The empty bracket uses an 11px radius that is on no role in DESIGN.md (`DropStage.svelte:167`, detector advisory); its grips use 10px.
    - "Converted to ordinary colour" is plain and good; "exit code 0xC0000142" is the one place raw machine text reaches a first screen (finding 5).

## The "as built" differences (from P1-T1)

P1-T1 recorded where the code differs from CLAUDE.md's Interface decisions. Ranked by how much a user would feel each:

**Fix, because users feel them:**
- **The toggle's yellow focus ring in light:** finding 3.
- **Yellow fills without `--trim-edge` in light:** finding 8.

**Adopt into CLAUDE.md, because the code is right.** All are low, ranked by how noticeable they are:
- **The yellow focus ring in dark:** clear even on the yellow button.
- **The two Quiet buttons in the dock** (Cancel all, Clear finished): the dock's action slot needs a button's weight when Compress isn't there. Name them as the exception.
- **The current size tile filled yellow:** a "this one" state, like a switched-on toggle.
- **The progress fills:** CLAUDE.md already calls the bracket the progress display.
- **The drag-over outline:** it means "drop here", like the bracket.
- **The timeline readout:** part of the bracket.
- **`accent-color` on native controls:** reads as "switched on".
- **`--trim-mark` on the rename border and the "soft" verdict dot.** The dot reads as a traffic-light amber, a small clash with yellow's meaning, but keep it.
- **The extra icons** (plus, down, sliders, folder, trash, check, play/pause, download/share): update the list in CLAUDE.md.
- **Monospace on the install command:** it is a command to copy.
- **The keys sheet's one uppercase label:** trivial either way.

## Heuristics (Assessment A)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Two percentages while compressing (10); focus invisible in places (1–3) |
| 2 | Match with the real world | 3 | A raw exit code on a first screen (5) |
| 3 | User control and freedom | 3 | No undo for Remove, Clear finished, deleting a profile (16) |
| 4 | Consistency and standards | 3 | Three button styles share the dock's action slot; time fields' focus looks like hover (2) |
| 5 | Error prevention | 3 | Refused clips drop out of the count unexplained (4) |
| 6 | Recognition rather than recall | 3 | Ctrl+Enter and `?` aren't shown (6, 13) |
| 7 | Flexibility and efficiency | 4 | Vim motions with counts, Ctrl+Enter, Ctrl+C, profiles, the watch, drag-out |
| 8 | Aesthetic and minimalist design | 3 | Rows and the plan row reflow (7, 9) |
| 9 | Error recovery | 3 | The refused message is excellent; the broken-FFmpeg screen isn't (5) |
| 10 | Help and documentation | 2 | No help entry on the main screen (13) |
| | **Total** | **30/40** | **Good** |

**Personas:**
- **A power user:** the shortcuts are excellent but hidden (6, 13).
- **A keyboard or screen-reader user:**
  - Compress is 27 Tab presses away (6).
  - Rings are missing on the time fields (2), over the video in light (1) and on toggles in light (3).
  - The status line is `aria-live="polite"`, which is right.
- **A first-timer:**
  - The title bar's tools are icons only (settled: the icon allow-list).
  - The broken-FFmpeg screen gives a hex code (5).
  - Cut doesn't look like the thing to press (11).

## Checked and clean

- **Text contrast:** every token pair that carries text passes 4.5:1 in both schemes (Assessment B's table). The tightest is `--bad` on Bench in light, at 4.61.
  - `--faint` is 2.91 on Bench in light, but it colours only struck-through disabled segments, which WCAG 1.4.3 exempts, and the file chip's grip icon.
  - `--trim` never colours text.
  - The engine's one low contrast (2.29 to 3.22 on the empty state) was the bracket's 700 ms fade-in. Measured after it settles, the text is at full opacity, so the spec now waits for entrances to finish.
- **Two engine false positives:**
  - **`input_label_exists`** on Options' encoder, tuning and "never below" selects: they have `<label for>`, and the violations vanish once their `<details>` is open, so the spec opens it before scanning.
  - **`label_content_exists`** on the clip list's checkboxes, listed as known in the spec: each `<input>` carries its own `aria-label` ("Compress harbour-drone-take3.mov").
- **Sheets:** each opens as a named modal dialog, Escape closes it and focus returns to its opener (flows spec, all three).
- **The flows:** every one ran end to end with no console error at 1180×780. At 900×620 they were captured for screenshots, not driven.
- **Copy:** sentence case, plain verbs and numbers throughout; nothing found against CLAUDE.md's copy rules beyond 5 and 14.

**Not checked:**
- Real WebView2 and WebKitGTK rendering: the mock ran in headless Edge.
- Drag and drop of real files.
- The folder watch's screens (`?watch` flags), beyond P0-T4's open-without-error specs.
- 900×620 in light, by the detector.
- The Settings sheet below its first screen, by eye (read from source).
- Thumbnails show black in some screenshots: the mock's frames hadn't arrived when they were taken, so that is not a finding.
