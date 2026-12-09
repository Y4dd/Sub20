# Phase 2: The critique's fixes

**Status:** see `PLAN.md`. **Depends on:** Phase 1's P1-T6 (the owner's picks). **Read first:** `CLAUDE.md`, `DESIGN.md`, `docs/critique/`

## Goal
Fix what the owner picked from the critique, each with a test through the simulated input where one can be written. Serves priority 1.

## In scope
At most 8 tasks, written from P1-T6's picks when this phase starts, plus the phase-end design audit.

## Out of scope
Anything the owner didn't pick (it stays in `docs/backlog.md`).

---

## Tasks

**Order:** wave 1: T1, T2, T3, T4. Wave 2: T5, T6, T8, then T7 once T3 has landed (both change the clip list and `App.svelte`). T2 changes the planner and its mock mirror (`mock.ts`), so no other task touches `mock.ts` while it builds. Check budget: about 15 of 30 minutes, plus the Discord step in the phase's Discord sitting. Picked by the owner on 2026-12-09: ranks 1–10 of the Main Agent's impact order over `docs/critique/pick.md` (items 4, 12, 14, 9, 13, 10, 8, 7, 6, 5, 11, 15, 20); items 1–3 were fixed ahead of the phase as a side job.

### P2-T1: A Linux rename never overwrites another file [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

Pick item 4 (`code.md` 4): on Linux, renaming a result can overwrite another file whose name differs only in case. Make `rename_result` and `output::place` refuse or pick a free name the same way on every system, with a test that fails without the fix on Linux CI.

**Acceptance.** Automated: the test, on Ubuntu CI. Manual: none.

**Built:** `output::rename` now asks whether the old and new names are one file by comparing their canonical paths (`same_file`), in place of a case-blind comparison on every system. Canonical paths carry the name as the file system stores it, so a case-only rename is still one file on Windows and two on Linux; chosen over code.md's `cfg!(windows)` because Windows folders can be case-sensitive too (`fsutil file setCaseSensitiveInfo`). Anything unsure counts as another file, so the rename is refused rather than overwriting: a symlink (renaming a link onto its target would replace the file with the link, the review's catch), a path `canonicalize` can't resolve, and, by reading `realpath` (not run), a case-only rename on a Linux mount that ignores case. `output::place` needed no change: it finds a free name with `exists()`, which asks the file system on every system. The test `a_name_differing_only_in_case_never_replaces_another_file` skips where the folder ignores case, except on Linux, where it fails rather than skip, and runs on Ubuntu CI; it was also run here with TMP in a case-sensitive NTFS folder, where it failed with the old comparison and passed with the new.

### P2-T2: GPU encodes: a first aim per encoder, and a smaller picture before the CPU [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Pick items 12 and 9 (`performance.md` 2 and 1), both overturning a settled Engine decision (owner, 2026-12-09). (1) Aim each encoder's first try under the target by a margin set from `record.md`'s "First tries per encoder" (`hevc_nvenc` and `av1_nvenc` miss 20 and 19 of 26 today), so HEVC and AV1 on NVENC stop encoding twice; retries and the strict limit stay as they are. (2) When a hardware encoder is at its floor, try the next smaller picture on the GPU before moving to the CPU, keeping the CPU as the last resort; measure on P1-T2's clips that it lands and is faster. Mirror any planner change in `mock.ts` and keep `e2e/planner.spec.mts` passing. Update CLAUDE.md's Engine decisions text in the report for the Main Agent.

**Acceptance.** Automated: unit tests for the margin table and the floor step; the e2e encodes; the planner spec. Measured: first-try misses and the floor case's time, before and after, in `record.md`. Manual: taste, 3 min, picture quality by eye on the floor case's smaller GPU result against the CPU one.

**Built:**
- **The aim.** It is `plan::first_aim`, a table by encoder name: 7% under the planned video bitrate for `hevc_nvenc` and `av1_nvenc`, nothing elsewhere.
  - **Why 7%:** the video is about nine tenths of the file, so 7% off it brings both encoders' upper-quartile miss (105.0 and 105.7%) under the limit.
  - **Not elsewhere:** `h264_nvenc`'s misses are 5 of 26 and spread over clips, too few for a margin. Other hardware encoders are unmeasured, which a `shortcut:` notes.
  - **Where it lives:** it is in the engine's first try, never the plan, so the verdict, `mock.ts` and the planner spec are unchanged. It applies only to a size target: a typed bitrate is the user's. It applies again wherever the bitrate restarts from the plan (the CPU after a floor or a failure).
- **The smaller picture.** It is `plan::smaller`: one rung down the ladder, at most once per job, when a hardware encoder would otherwise hand a size miss to the CPU (at its floor, or out of retries). `when_over` returns `StepDown` before `UseCpu`.
  - **Lowest picture:** 720p, the rung where the verdict starts capping a shrunk picture, and never under automatic resolution's smallest.
  - **Automatic resolution only:** Original and a fixed size are left alone, because Options promises they keep the picture they name.
  - **Unmeasured elsewhere:** the step is measured on NVENC only; other hardware encoders take it unmeasured, which a `shortcut:` notes.
  - **Worst case:** a job that misses everywhere now runs up to nine encodes (three at the planned picture, three one size down, three on the CPU), against six before.
  - **Bitrate:** the smaller picture keeps the bitrate the floored try had. Restarting from the plan missed again at 720p and cost a fourth encode.
  - **If the CPU still runs:** it encodes the planned picture, which it can reach. A failure fall-back after a step down returns to it too.
  - **What is reported:** the result and its history entry report the picture actually encoded, and the job log says why it shrank. The stage's verdict stays the planned one.
  - **Tested:** `a_hardware_encoder_at_its_floor_tries_a_smaller_picture_first` (e2e, GPU only) runs a 1080p60 noise clip at 20 MB a minute. On the RTX 5070 Ti it steps down to 720p and lands; each other ending is checked for what it must hold.
- **Measured** (`record.md`, "A first aim per encoder"):
  - First tries over: `hevc_nvenc` from 20 to 3 of 26, `av1_nvenc` from 19 to 4.
  - HEVC and AV1 jobs on `game.mp4` at 10 MB: 22 s to 15.5 s.
  - The H.264 floor case: 24.7 s on libx264 at 1080p, now 18.2 s on `h264_nvenc` at 720p.
- **Tools:** the `compress` example gained `--short-side`, and plans for the codec of the encoder it is given. `perf` gained `--encoder` and applies the aim.

**Result (owner, 2026-12-09):** taste pass: "not much of a difference", the default kept (the smaller GPU picture before the CPU).

### P2-T3: The clip list: rows that hold still, full names, refused clips said [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Pick items 14 and 8 (`ui.md` 7 and 4): the selected row grows while trimming and pushes the rows below; long names are cut at the end, where the date is; clips refused for the size drop out of the count without a word ("1 of 1 to compress" over three rows). Keep the row's height fixed, cut names in the middle, and say refused clips in the count. Specs through the browser driver.

**Acceptance.** Automated: e2e specs for each. Manual: taste, 3 min, trimming a clip on the mock (`?clips`).

**Built:** in `ClipRail.svelte`, a row's second line no longer wraps: a trim reads "0:51 of 1:12" (`clock` without tenths, against "51.1 s of 1 min 12 s"), a clip refused for the size "Too long", other refusals "Can't compress" (the refusal in full as the line's title, and on the stage). Names are cut in the middle by `nameParts` in `format.ts`: the head ends in an ellipsis, the tail (`NAME_TAIL`, the last 7 characters: the extension and what recorders put just before it) always shows whole. 7, not more, because the selected row, narrowed by its two buttons, has about 68px for the name at 900 wide: there the head keeps little more than its ellipsis ("h…ke3.mov"), since the stage names the clip in full; a right-to-left clip of a longer tail was tried and cut letters in half. The count says the refused clips: "1 of 1 to compress, 2 too long" ("can't be compressed" when a refusal isn't the size's). The name is also in the row whole, visually hidden, for screen readers (the two parts are hidden from them). Specs in `e2e/flows.spec.mts` ("the clip list"): every row's box unchanged at each step of a handle drag at 1180×780 and 900×620, the name cut with its end whole and clear of the buttons, and the count. Taste check: `docs/manual-tests/P2-T3.md`.

**Result (owner, 2026-12-09):** taste pass.

### P2-T4: First-run FFmpeg: a stalled download recovers, the broken screen reads true [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Pick items 13 and 10 (`code.md` 5, `ui.md` 5): the FFmpeg download has no read timeout and refuses a retry until restart; the broken-FFmpeg screen says "FFmpeg is needed first", then "It found FFmpeg", and ends on a hex exit code. Add the timeout and let a retry run; make the screen say one thing with the cause and the fix (`advice::explain`'s style). Tests for the timeout (local server) and specs for `?noffmpeg=broken`.

**Acceptance.** Automated: the tests and specs. Manual: none.

**Built:**
- **The stalled download.** It is the shell's `download_client`, with a read timeout of 30 s (`DOWNLOAD_QUIET`): a connection that goes quiet ends in "nothing arrived for 30 seconds. Check the connection and try again", which the screen's Try again answers.
- **The retry.** The timeout is what lets a stalled download end, so Try again runs; the "already downloading" flag is now a guard (`Fetch`) that lets go however the download ends.
- **Tested:** a local server that sends the start of a file and then nothing, at a 300 ms quiet time, and the guard on its own.
- **The broken-FFmpeg screen.** It says one thing: "FFmpeg won't start", where it was found, "but it won't run" (true of a crash, a hang and a refusal to launch alike), and the fix, which follows the lookup order.
  - **The fix it names:** a folder chosen in Settings comes first, so it says to choose one with a working FFmpeg. The FFmpeg that came with Sub20 comes next, so it says reinstalling Sub20 brings it back. Otherwise it says "Download FFmpeg below, or reinstall the one you have", using the button's own name. A download lands after both of the first two, so it is not offered as their fix.
  - **The exit code:** it is left off the screen. Copy diagnostics already reports it, and the screen says where to find that.
- **Specs:** `flows.spec.mts` checks the heading, the fix, that "needed first" and the hex code are gone, and that Copy diagnostics is there. `window.spec.mts` opens `?noffmpeg=broken` by its heading.

### P2-T5: 1.0's reach: AMD's clip folder and Discord's tiers [done 2026-12-09]
**Depends on:** none. **Model:** Sonnet.

Pick items 7 and 6 (`features.md` 2 and 1). Offer AMD Adrenalin's `Videos\Radeon ReLive` in `watch::clip_folders` beside NVIDIA's and Xbox's, with a test. Prepare the Discord-tier check as a step in the phase's Discord sitting: the size picker's tiers and names against what Discord itself allows; only a Discord difference changes the names (owner's tier names, November 2026).

**Acceptance.** Automated: the clip-folder test. Manual (Discord sitting): must-pass, 5 min, the tiers against Discord.

**Built:** `clip_folders_in` lists AMD Adrenalin's `Radeon ReLive` after the other two, recursive (the critique's guess: whether Adrenalin keeps a folder per game is unconfirmed, and recursive is safe either way), and its test now makes that folder and checks the order, the path and the flag. Settings builds the label from the name, so it reads "Watch AMD Adrenalin clips" with no window change. Left alone on purpose: the site's and CLAUDE.md's "NVIDIA app's or Xbox Game Bar's folder" sentences and the mock's demo list (the site's screenshots show the mock's Settings), because the folder is AMD's own page's word and no AMD machine has confirmed it; `docs/testing.md` asks the AMD tester to confirm the folder and whether it holds one per game, and the copy follows that. The Discord step is `docs/manual-tests/P2-T5.md`: the four tiers against Discord's own pages, and an upload just under each paid tier the owner has; nothing in the app changes unless Discord differs.

**Result (owner, 2026-12-09):** steps 1–3 and 5 pass, 4 fails. Free 20 MB, Nitro Basic 50 MB, Nitro 1 GB, as the picker says. Server boosts give 50 MB at level 2 and 100 MB at level 3, so no level gives the picker's 500 MB (fix: P2-T12). A file one byte under 20 MB uploaded on a free account.

### P2-T6: The light scheme: focus and the yellow progress show [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Pick items 5 and 11 (`ui.md` 1–3 and 8): in light, keyboard focus disappears over the video, on the From and To fields and on every toggle; the yellow progress (dock bar, row fill, bracket) nearly vanishes. Fix within `DESIGN.md`'s tokens (`--trim-mark`, `--trim-edge`); turn `e2e`'s focus-ring `todo` into a spec, and add a contrast check for the progress.

**Acceptance.** Automated: the specs. Manual: taste, 3 min, both on the mock in light.

**Built:**
- **One ring colour.** `--focus` (yellow in dark, Ink in light) is the global ring's colour and the toggle's and checkbox's, which drew their own yellow; the light override in `ClipRail` went with it.
- **Over the video.** Controls in the stage's well and the timeline handles take a white ring with a dark keyline on each side (`--ring-well`, `--keyline-well`, a 6px shadow of `--well` under the 2px ring), in both schemes, since a frame may be any colour. Dark keeps yellow elsewhere.
- **The time fields.** `outline: none` is gone, so the global ring shows.
- **The progress.** These fills get the `--trim-edge` inset outline: the dock's batch bar, the download's bar, the timeline readout and the empty-state grips. A row's 3px meter is a thin mark, so it is `--trim-mark`. A busy or finished bracket keeps its 45% fade in dark and turns `--trim-mark` in light: faded yellow and faded amber both stayed under 3:1 on the bench, and the amber reads as a muted state beside the idle yellow. The encode's front line sits on the filmstrip, near-black in both schemes, so it is unchanged.
- **Specs** (`flows.spec.mts`): the focus-ring `todo` is now a spec run in both schemes, over the window's first 40 Tab stops and 60 in Settings (with at least one switch). A ring passes at 3:1 against what is drawn just outside it, or with a keyline of its own; over a picture only a keyline counts. A light-only spec does the same for the Original/Result switch after a compress. A contrast spec checks the dock bar, a row's meter and the busy bracket at 3:1 in light. All four failed on the old styles.
- **DESIGN.md**: its as-built notes on the ring and on the edge-less fills now say what is built.

**Result (owner, 2026-12-09):** taste pass.

### P2-T7: Compress within reach of the keyboard [done 2026-12-09]
**Depends on:** P2-T3 (the clip list and `App.svelte`). **Model:** Opus.

Pick item 15 (`ui.md` 6): Compress is 27 Tab presses away, and Ctrl+Enter shows only in a tooltip and the keys sheet. Make the clip list one Tab stop (arrow keys inside, as `Segmented` does) and show Ctrl+Enter on the button. Keep `vim()`, the keys sheet and the README in step (the consistency test checks).

**Acceptance.** Automated: a spec counting Tab presses to Compress. Manual: none.

**Built:** Compress is 16 Tab presses from load with three clips, against 27. The clip list is one Tab stop, a roving tabindex as in `Segmented`: only the selected row (else the first) is in the Tab order. Each row's checkbox, rename and remove are out of it, still clickable, and have their keys (S, F2, Delete), which the row announces through `aria-keyshortcuts`. Up, Down, j, k, gg, G and Delete already moved the selection through `vim()`. `App.svelte` now notes whether the key was pressed in the list before `vim()` acts, and then moves focus to the newly selected row (`ClipRail`'s `follow`), so the watch, a notice or loading the page never pulls focus into the list. Closing the rename field with Enter or Escape returns to the row. The field now takes focus through an attachment instead of `autofocus`: Svelte's autofocus acts only when nothing has focus, so F2 on a row or a click on the pencil had always left the field unfocused. Compress shows `Ctrl+Enter` (⌘ Return on a Mac) in a `kbd` beside its label, hidden from screen readers in favour of `aria-keyshortcuts`, and hidden at 720px and under and on coarse pointers, where there is no keyboard. The button's title went. No keys were added, so `vim()`, the keys sheet and the README are unchanged. Specs in `e2e/flows.spec.mts` ("keyboard only"):
- one stop in the list, and at most 16 Tab presses to Compress;
- the shortcut is on the button;
- arrows and k move both focus and selection, Tab leaves the list and Shift+Tab returns to it;
- F2 focuses the name field, and Escape or Enter returns to the row;
- after Delete, focus is on the next row.
`window.spec.mts` now finds Compress by its accessible name, which leaves out the shortcut.

### P2-T8: Preview memory with a game recording [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Pick item 20 (`performance.md` 6): a selected game recording keeps WebView2 at 560–800 MB against 214 MB empty, which matters beside a game. Try `preload="metadata"` and anything else that releases decoded frames, measured on the installed-style build with P1-T2's script; keep seek and playback as they are. If nothing helps, record why and close.

**Acceptance.** Measured: before and after in `record.md`. Automated: e2e still passes. Manual: none.

**Built:** both players in `Stage.svelte` load with `preload="metadata"` in place of `auto`. With `game.mp4` shown, WebView2 holds about 474 MB in place of 611 MB, and after ten seeks about 690 MB in place of 725 MB. Seeks got faster too: the median went from 263 to 200 ms and the slowest from 730 to 465 ms. A muted two-second play still runs. The gain is mostly for a clip that is only shown: once seeks have spread the buffers, memory is close to what it was. Both players now seek on `loadedmetadata` even to 0, so WebKit (Lite in Safari, WebKitGTK on Linux), which may paint nothing on a metadata-only load, shows the first frame. Before, `seek` skipped a move to where the player already was. The numbers are in `record.md`, "The preview's preload". `scripts/perf/window.mjs` gained a `preview` step, not in its default list: memory after the clip is shown, ten seeks, memory again, and a muted two-second play. Releasing the frames of an idle video (unloading it) was left out, because the next seek or play would wait on a reload, which the task ruled out.

### P2-T12: Server boost is 100 MB, not 500 [done 2026-12-09]
**Depends on:** none. **Model:** Sonnet.

P2-T5's step 4 failed (owner, 2026-12-09): Discord's server boosts give 50 MB at level 2 and 100 MB at level 3, and no tier gives 500 MB. Make the presets 20 (Free), 50 (Nitro Basic), 100 (Server boost) and 1024 (Nitro): `DISCORD_SIZES` in `settings.rs` and `DISCORD_TIERS` in `format.ts`, with a test first that fails on today's 500. `tidy()` moves a saved list still equal to today's default (20, 50, 500, 1024) to the new one, as it already does for the older default; an edited list is left alone. Then the README, the site, the guides, `docs/testing.md` and CLAUDE.md's Interface decisions line, wherever 500 MB or the boost tier is said (report the CLAUDE.md wording for the Main Agent). The tier names stay the owner's.

**Acceptance.** Automated: the preset and migration tests; the window's size-picker spec. Manual: none.

**Built:** `DISCORD_SIZES` is 20, 50, 100, 1024 and `DISCORD_TIERS` names 100 "Server boost" (500 names nothing). `OLD_DEFAULT_SIZES` holds both earlier defaults (20, 50, 100, 500 and 20, 50, 500, 1024) and `tidy()` moves a list equal to either to the new one; the test checks both, and that an edited list (20, 50, 100 or 20, 50, 500) stays. Tests that fail on 500: Rust asserts the constant, the migration of the 500 list and the default; `format.test.ts` asserts the names and reads `DISCORD_SIZES` out of `settings.rs` so the two lists can't drift apart again; `flows.spec.mts` opens the picker and reads its four labels. Also changed: the mock's list, Lite's list (10, 20, 50, 100: its 500 would have lost its tier name), the README (two lines), `docs/testing.md`'s Nitro step, the site's limits table, its two Discord guides and the home page's FAQ and picture description, and a CHANGELOG line under Unreleased. The site's two size-picker pictures (`size.webp`, `size-narrow.webp`) showed 500 MB and were retaken from the mock in headless Edge at 2×, the same crops. Left alone: the 0.9.x changelog entry (history), `e2e/planner.spec.mts`'s 500 MB planner case and `plan.rs`'s 500 MB test (a size to plan for, not a tier). CLAUDE.md's Interface decisions line is for the Main Agent (wording in the report).

### P2-T9: The phase-end design audit [done 2026-12-09]
**Depends on:** P2-T3, P2-T6, P2-T7. **Model:** Opus.

One `impeccable` audit of the window after this phase's fixes, at most three fix tasks from it; the rest to `docs/backlog.md`.

**Acceptance.** Automated: none beyond `check` and e2e. Manual: none.

**Built:**
- **The audit** is [`docs/critique/audit-phase-2.md`](../critique/audit-phase-2.md): an `impeccable` audit on `main` after P2-T8, scoring 15/20 ("Good", 3 in each of five dimensions), with no P0 or P1.
- **How it was run:**
  - the detector on the window as drawn (clean) and on its source (14 drifts);
  - every flow's screenshots in both schemes at both sizes;
  - axe's ten states;
  - target sizes and overflow measured in five states;
  - the live region watched during a compress.
- **Fix tasks proposed:** two, in the report to the Main Agent: the live status (finding 1), and the theming drift (findings 2–4: the drop ring in light, the over-video colours named, the radii on the scale).
- **Backlog:** its other three P3s, and the drop ring (already there from P2-T6's review) until its task lands.
- **Phase 2's fixes held:** the focus rings, the progress, the rows that hold still and the FFmpeg screen.

### P2-T10: The status line speaks only when something changes [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

The P2-T9 audit's finding 1 (`docs/critique/audit-phase-2.md`): the stage's `aria-live` status line announces every progress tick, about twice a second, and the whole plan on each handle step. The live region says only changes of state: waiting, started on which encoder, compressed again, the CPU took over, done with its size, failed with its cause. The figures leave it (the dock's `progressbar` carries the number), and the plan row is announced once when a drag ends. Use `impeccable` (`harden`). A spec counts the live region's changes during a mock compress and a handle nudge.

**Acceptance.** Automated: the spec. Manual: none.

**Built:**
- **The visible status line is no longer live.** A visually hidden `aria-live="polite"` line beside it (`Stage.svelte`, `spoken`) says what it says, in words and without figures:
  - waiting;
  - reading;
  - compressing on which encoder;
  - compressed again;
  - the CPU took over;
  - finishing;
  - done with its size;
  - the failure's own words.
- **The figures leave it.** The percent and the time left are in the dock's progress bar.
- **The plan, a refusal and what a cut keeps** are said 800 ms after they stop changing (`SETTLE_MS`), so a drag or a run of arrow keys is said once.
  - They are said only after the trim, the cut or the options have changed since they were last said (`asked`), so a plan arriving a moment after a clip opens isn't read out, and putting a trim back is.
  - A change of status says its words at once, a plan included, and waits for a plan still being made: a cancel ("Canceled. 1 min 12 s, …"), Compress again and Try again.
  - A clip just shown says nothing: its row and heading name it.
  - `shortcut:` a plan slower than the 800 ms (Lite probing its GPU) may be said stale, then right.
- **The spec** (`flows.spec.mts`, "what a screen reader hears") watches the live line during a run:
  - nothing on load;
  - one sentence for five arrow steps on a handle;
  - the plan again after Keep all of it;
  - at most six sentences for a whole mock compress, with no percent or time left, ending on "Done: 19.4 MB, down from 612 MB.";
  - the plan at once after Compress again, and "Canceled." at once after Cancel.
- **Other specs touched.** The ten spec lookups that waited for status text (`too small`, `down from`, `Compressing on the`) now look inside `.status`, since the hidden line says the same words.

### P2-T11: Theming drift: the drop ring, the colours over the video, the radii [done 2026-12-09]
**Depends on:** P2-T10 (both change `Stage.svelte`). **Model:** Opus.

The P2-T9 audit's findings 2 to 4. (1) The drop ring over a full list (`App.svelte`, `main.over:not(.empty)`) uses `--trim-mark`, since plain yellow is 1.35:1 in light; correct DESIGN.md's line on it. (2) Name the colours over the video beside `--ring-well` (e.g. `--on-well`, `--on-well-muted`, `--well-glass`), use them in `Stage.svelte`, the playhead and the title bar button, and list them in DESIGN.md. (3) Put the thin bars' radii on DESIGN.md's scale (a `bar` step) and document the bracket's 11px with its grips. Use `impeccable` (`polish`). Extend the light-scheme contrast spec to the drop ring.

**Acceptance.** Automated: the spec; e2e passes. Manual: none.

**Built:**
- **The drop ring** over a full list is `--trim-mark`. A new spec in `e2e/flows.spec.mts` judges it just inside each edge of the window in light. It was 1.35:1 before and passes at 3:1.
- **The colours over the video well** are named beside `--ring-well` in `app.css`: `--on-well` (white), `--on-well-muted`, `--well-glass` and `--well-glass-hover`.
  - They are used for the transport, the caption, the FFmpeg log, the Original/Result switch and the playhead.
  - The caption's `#d5d8de` merged into `--on-well-muted`.
  - The switch's pressed side takes `--well` as its ink, not `#14161b`.
- **The title bar's close button** keeps its white on `#c42b1c`. That is Windows's own look and is not over the well, so it is documented as such rather than given a well name.
- **The thin bars** are `999px`, DESIGN.md's new Bar step: half the thickness, the same look as before. The two 3px marks at 2px now end at 1.5px.
- **The other radii:** the link's 3px became Thumb's 4px. The empty bracket's 11px is documented with its grips, as `bracket` in DESIGN.md's `rounded`.
- **DESIGN.md** lists the new colours and moves the drop ring to the Amber Mark. The generated `.impeccable/design.json` sidecar is left to the next `document` run.

---

## Open questions
- None yet.
