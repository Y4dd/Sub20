# Phase 1: The critique

**Status:** see `PLAN.md`. **Depends on:** Phase 0 (the browser driver for screenshots and flows, `check` green). **Read first:** `CLAUDE.md` (Interface decisions, Engine decisions), [`../architecture.md`](../architecture.md)

## Goal
Evaluate the whole app before 1.0, across performance, usability and UI, feature completeness and code quality, as ranked findings the owner picks from in one sitting. Serves priority 1.

## In scope
Measuring and reviewing the desktop app (window and engine) on this machine and on the mock; Lite only where a finding is shared. Each review writes `docs/critique/<area>.md`: findings ranked by how much a user would feel them, each with evidence (a number, a screenshot, file:line), the fix in a line and its size (S/M/L). The site is out: it had four critique rounds in November.

## Out of scope
Fixing anything (Phase 2 does, from the owner's picks), new features beyond naming them, changing settled decisions (`docs/plans/README.md`, "Settled") without flagging them as such.

---

## Tasks

**Order:** wave 1: T1, T2, T4, T5. Wave 2: T3 (needs T1). Wave 3: T6 (needs T2–T5). Check budget: 20 of 30 minutes.

### P1-T1: DESIGN.md from the shipped app [done 2026-12-09]
**Depends on:** none. **Model:** Opus.

Record the app's design system as it is, with the `impeccable` skill's documenter: tokens from `src/app.css`, type, radii by role, the trim bracket's uses, one-primary-button and copy rules, from the Interface decisions in `CLAUDE.md` (link, don't copy them). This is the reference the UI critique and every later UI task judge against.

**Acceptance.** Automated: none beyond `check`. Manual (the owner): taste, 5 min, reading it: "is this the app's look?".

**Built:** `DESIGN.md` (the skill's eight sections, with frontmatter tokens) and its sidecar `.impeccable/design.json` were written by the `impeccable-documenter` agent from `src/app.css` and the components, recording the code where it differs from CLAUDE.md. Every frontmatter colour was checked against `app.css` (dark and light), and a sample of values against the components. There was no owner interview: the North Star ("The Cutting Bench", after the `--bench` token and the clip list's name) and the colour names are inferred, and the taste check is where the owner confirms or renames them. DESIGN.md links to CLAUDE.md's Interface decisions for the reasoning rather than copying it. There is no PRODUCT.md (the skill offers one; not made, out of scope). The sidecar's tonal ramps are generated, not project tokens. **Where the code differs from CLAUDE.md**, recorded for P1-T3 to rank:
- Bordered Quiet buttons beside the one primary (`Dock.svelte:153,163`), a third exception to "one primary button".
- `--trim` beyond its four reserved uses:
  - the dark focus ring, `app.css:112`;
  - the drag-over outline, `App.svelte:236`;
  - the current size tile, `Dock.svelte:316`;
  - the timeline readout, `Timeline.svelte:385`;
  - through `--trim-mark`, yellow in dark: the rename border, `ClipRail.svelte:409`, and the "soft" verdict dot, `Stage.svelte:689`;
  - `accent-color` in Options and Settings;
  - the progress fills.
- Icons outside CLAUDE.md's list: plus, down, sliders, folder, trash, check, play/pause, download/share.
- Monospace outside the FFmpeg log: the install commands, `DropStage.svelte:286`.
- One uppercase label: `KeysSheet.svelte:74`.
- Light-scheme defects:
  - the toggle's focus ring stays yellow, `Toggle.svelte:82`;
  - yellow fills without `--trim-edge`: `DropStage.svelte:199`, `Timeline.svelte:385`, the progress fills.

**Result (owner, 2026-12-09):** taste pass, "DESIGN.md looks good": it describes the window, and the names are kept.

### P1-T2: Performance [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

Measure, on this machine, with numbers in `docs/plans/record.md`: launch to usable window; window CPU idle and while compressing; memory with a 30- and a 200-video drop; filmstrip time; preview seek; encode time per encoder against plain FFmpeg with the same flags; detection time at startup. Rank what a user would feel. Never touch the owner's real settings (a test copy with its own identifier).

**Acceptance.** Automated: the measuring scripts are committed and rerunnable. Manual: none.

**Built:** [`docs/critique/performance.md`](../critique/performance.md) has seven findings ranked by what a user would feel, three of them marked as touching settled Engine decisions. The numbers are in `docs/plans/record.md` under "Performance (P1-T2)". The scripts are rerunnable:

- `crates/core/examples/perf.rs` times the encoder test, then each working encoder as plain FFmpeg against the engine with the same first-attempt flags, and lists retries and fallbacks. It warms the engine first, because the app tests encoders at startup.
- `scripts/perf/clips.mjs` generates the clips.
- `scripts/perf/window.mjs` drives a release test copy (`io.github.y4dd.sub20.test`) over WebView2's DevTools port with playwright-core. It resets only that copy's data and turns update checks off, and it samples CPU and private memory per process group with PowerShell.

The engine was measured on two of the owner's NVIDIA app recordings plus a generated noise clip. A floor test at 10 and 40 MB showed the 20 MB fallbacks were GPU floors at the planned picture size, not encoders ignoring their bitrate; that is finding 1. The engine table was run twice; the record keeps the second, clean run, made with nothing else encoding. The reviewer's fixes: a guard that refuses any exe not built under the test identifier, counting only the clip list's rows, waiting before closing a copy, and seeks spread over the clip's own length.

### P1-T3: Usability, UI and UX [done 2026-12-08]
**Depends on:** P1-T1. **Model:** Opus.

An `impeccable` critique of the window on the mock, through the browser driver: first run, empty state, adding, trimming, compressing, the finished clip and Cut, errors (`?noffmpeg`, a refused plan), Settings, Options, History, keyboard only, both schemes, 1180×780 and 900×620, and an axe pass. Screenshots in the findings.

**Acceptance.** Automated: the axe pass and flows run as specs. Manual: none (taste comes in T6).

**Built:** [`docs/critique/ui.md`](../critique/ui.md): 17 findings ranked as must (3), should (6) and nice to have (8), plus a ranking of P1-T1's "as built" differences (2 to fix, the rest for CLAUDE.md to adopt). It scores 30/40 on Nielsen's heuristics. The critique followed the skill's dual-agent method, with design review and detector as separate agents, and every claim the review made was checked against a screenshot or the source before it went in. The crops are in `docs/critique/ui/`. The flows run as `e2e/flows.spec.mts`, which saves screenshots under `E2E_SHOTS=1` through a new `snap()` helper in the harness (both schemes, 1180×780 and 900×620). The accessibility pass is `e2e/a11y.spec.mts`. It uses IBM's `accessibility-checker-engine` (Apache-2.0, a dev dependency) in place of axe-core, which is MPL-2.0 and waits on the owner's licence decision; this was the Main Agent's fallback, (b). It checks WCAG 2.2 A and AA over ten states in both schemes. Known violations are listed with their finding, so only new ones fail; removing the History button's label failed every state. It waits for entrance animations before scanning, because the empty bracket's fade-in read as a contrast failure. The time fields' missing focus ring is a `todo` spec until Phase 2 fixes finding 2. `npm run e2e` is now 48 specs and one todo.

### P1-T4: Feature completeness [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

What someone sending clips to Discord needs that Sub20 doesn't do, or does halfway: clip sources (OBS, Medal, Steam, phones), Discord's flows, `docs/backlog.md` (plan 6), Lite's gaps, what similar tools offer, from their public feature descriptions only: never another project's source, and no mention of the project that inspired Sub20. Rank by how many users it would reach, and mark what 1.0 needs versus what can follow.

**Acceptance.** Automated: none. Manual: none.

**Built:** [`docs/critique/features.md`](../critique/features.md) has 11 findings. Two are for 1.0:
- check Discord's size tiers against Discord in the owner's Discord sitting;
- offer AMD Adrenalin's `Videos\Radeon ReLive` as a clip folder.

The rest can follow: crop and 9:16, per-clip sound tracks, several ranges and joining clips, paste to add, a notice when a manual batch finishes, Steam (Settled), reach (package managers, translations, the Linux tray), Lite's gaps, and smaller things. Plan 6's items are ranked in among them rather than listed again.

How it was researched and judged:
- **Sources:** each outside claim carries its URL and is tagged as the vendor's own page or a third party (unconfirmed). They were read through web search, since Discord's File Attachments FAQ refused a direct fetch (403).
- **Reach** is a judgement: there is no telemetry and there was one tester by 15 November 2026.
- **Where other tools differ by decision** (hosted links, recording, HandBrake's size presets set by clip length) is listed under "Settled".
- **Credit:** a grep for the inspiring project's name finds nothing.

### P1-T5: Code quality and reliability [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

A whole-repo audit (`ponytail:ponytail-audit` or equal): bugs, what loses a file or saves one over the limit, untested risky code left after Phase 0, error paths, security of the shell's commands, slow paths, what to delete. Each finding with file:line and a failure scenario.

**Acceptance.** Automated: none. Manual: none.

**Built:** [`docs/critique/code.md`](../critique/code.md): eight findings ranked by how much a user would feel them, plus one on Lite kept outside the ranking. Fix first: the watch's "Delete them" deletes originals instead of binning them; quitting or updating mid-encode can leave `.part.` files (a fixed 600 ms wait); a canceled watched clip is recorded as failed and never compressed. Nothing found that saves over the limit or opens the shell's commands. Done with `ponytail:ponytail-audit`, by reading: no encode, build or test was run for it, and each finding says what was read and what is unverified (the launcher-kill ordering in `ffmpeg::run`). The file lists what wasn't opened.

### P1-T6: The owner's pick [done 2026-12-09]
**Depends on:** P1-T2, P1-T3, P1-T4, P1-T5. **Model:** Opus.

Merge the four files into one ranked list on one page, at most about 20 items, each with its size and the area. The owner picks up to 8 for Phase 2; the rest go to `docs/backlog.md` with their source.

**Acceptance.** Automated: none. Manual (the owner): taste, 15 min, picking. Default if unanswered for 7 days: the top 8 by rank.

**Built:** [`docs/critique/pick.md`](../critique/pick.md) merges the four critiques into one table of 21 items, each with its area, size, marks and source finding. The pick is queued as `docs/manual-tests/P1-T6.md` (taste, 15 min; the top 8 are taken if it goes unanswered for 7 days).
- **Ranking:** the hard-rule breaches come first, as the Main Agent asked: code findings 1 to 3, then code 4 (a Linux rename overwriting another file), which breaks the same rule by the critique's reading. The rest are ranked by how much a user would feel them, with the two 1.0 needs among them (items 6 and 7). Item 6, the only ⚖ item in the default top 8, overturns the tier names only if Discord differs.
- **⚖ marks:** six items touch a settled CLAUDE.md decision, and each names the decision a pick would overturn: performance 1 to 3 and 5, Discord's tier names, and adopting the UI critique's as-built differences into CLAUDE.md. That last one is one item, since it is documentation only.
- **Merged items:** the three focus-ring findings (`ui.md` 1 to 3) are one item, and so are the two 900×620 layout findings (`ui.md` 9 and 12).
- **The backlog:** the findings left off the list went there now, in one entry with their sources. Features 9 and 10 are already in plan 6's entry, so they weren't added again. The list's unpicked items move there once the owner answers.

**Result (owner, 2026-12-09):** the first 10 of the Main Agent's impact order: items 4, 12, 14, 9, 13, 10, 8, 7, 6, 5, 11, 15, 20, as Phase 2's eight tasks; 12 and 9 overturn their Engine decisions. Items 1–3 were fixed ahead of the phase. Unpicked: 16, 17, 18, 19, 21, now in the backlog.

---

## Open questions
- None yet.
