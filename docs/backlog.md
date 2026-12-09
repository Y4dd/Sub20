# Backlog

Work found along the way that no phase holds yet: audit findings past a phase's three fix tasks, flaky tests, ideas. Each entry: **a bold title** (source, date), then what and why in a few lines. The next phase's planning reads this; check-free entries are what idle workers and nightly `/goal` runs take. Delete an entry in the commit that does it.

**Type-check the tests under `src/`** (P0-T3, 2026-12-08; check-free, after P0-T4 lands, since it owns `package.json`). `tsconfig.json` excludes `src/**/*.test.ts` because `@types/node` isn't installed, so `attempts.test.ts` is never type-checked. Add `@types/node` as a dev dependency and a tsconfig for the tests, then drop the exclusion and its `shortcut:` comment.

**Plan 6, after 1.0** (archived `docs/plans/6-after-1.0.md`, 2026-12-08). Read there for detail; each becomes a task only when a phase takes it.
- **Package managers** (6.1): winget, Scoop, Flathub, AUR, one at a time.
- **Smaller things asked for or left over** (6.4).
- **New features** (6.5), with **words in one place** (3.7: the window's strings in one module, ready for translation; no behaviour change).
- **Lite: VP9, and cutting a result** (CLAUDE.md, "Not in Lite yet").

**Gaps from the kickoff audit** (gap audit, 2026-12-08), not in Phase 0:
- **`release.yml` doesn't wait for CI** or run the tests before building a release.
- **`History::cut` has one test;** `Cleanup::patiently` is reached only through the cancel e2e test.
- **`KeysSheet`, the README's key table and `vim()` stay in step** by hand only: a test that compares them.
- **No tests in `tray.rs`, `thumbs.rs`, `job.rs`, `error.rs`;** one in `encoders.rs`.
- **`?update` and `?noffmpeg=broken`** mock flags aren't in CLAUDE.md.

**From the Phase 1 critique, not on the pick list** (P1-T6, 2026-12-08). Each line names its finding in `docs/critique/`, which has the evidence and the fix. The pick list's unpicked items join these once the owner answers.
- **A timed-out helper may leave the real FFmpeg behind a launcher** (`code.md` 6): on Chocolatey shims only, unverified. S, M with its test.
- **An unreadable `history.json` is replaced by an empty one** (`code.md` 7): keep it as `history.broken.json`, as settings do. S.
- **`Codec::from_id` has no caller** (`code.md` 8): delete it. S.
- **Lite keeps every result of a visit in memory** (`code.md`, "Lite only"): a `forget(path)` from `reset` and `remove`. M.
- **CPU encoders miss on the first try too** (`performance.md` 4): gather first-try misses per encoder on more clips before any margin. S to measure.
- **A dragged handle seeks on every pointer move** (`performance.md` 7): far seeks take about 300 ms on a hard clip; show the filmstrip's frame while dragging. M, a taste round.
- **Small window things** (`ui.md` 10, 13, 14, 15, 17): two percentages while compressing; no help entry on the main screen; "Try again." under a Try again button; the clip list's unnamed `<aside>` and the ungrouped profile radios; the size picker covering a handle, and an off-scale radius. S each.
- **Cut as the primary action while the result's handles are moved** (`ui.md` 11). Settled: text links for actions. S.
- **Undo for Remove, Clear finished and deleting a profile** (`ui.md` 16). M.
- **Editing beyond one trim** (`features.md` 3–5): already in plan 6's 6.4 and 6.5 above. The finding adds evidence from Medal and Discord's clip editor.
- **Paste to add** (`features.md` 6): Ctrl+V adds the files on the clipboard. M.
- **Steam's recordings** (`features.md` 8). Settled: no Steam watch. Say "export first" in the guide if asked. S.
- **A spoiler toggle** (`features.md` 11), if the Discord sitting confirms the `SPOILER_` prefix. S. The finding's other small things (GIF, the Windows 11 verb, Send to) are in plan 6 above.
