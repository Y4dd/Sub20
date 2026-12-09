# Sub20: Plan

Sub20 trims clips and compresses them under Discord's size limit, on the GPU, in a Tauri desktop app for Windows and Linux, with Sub20 Lite in the browser. From here: a full critique of the app, its fixes, then 1.0 out and posted. MIT.

> **This file holds the phases, the decisions that reach beyond one task, and open questions.** Phase details and each task's own decisions live in `docs/phases/`; `npm run status` prints each phase's open tasks and the manual checks waiting. Phases are open to discussion: to change one, propose it to the owner, then update the phase file and log the decision here. Keep this file under about 12 KB; older decisions move to `docs/decisions/phase-N.md` at each phase's end. Product decisions live in `CLAUDE.md`; the history before this plan is in [`docs/plans/`](docs/plans/README.md) (archived 2026-12-08).

---

## The user
The owner, alone: a developer who records game clips (NVIDIA app, Windows) and sends them to Discord, and built Sub20 to stop re-encoding by hand. They test in 15-minute sittings, sporadically, about two a week. Success a month from now: **1.0 is out and posted.** Before that they want the app critiqued end to end (performance, usability and UI, feature completeness, code quality) and the worth-it findings fixed.

### Priorities (ranked by the owner)
1. The critique and its fixes.
2. Reliability: never over the limit, never lose a file.
3. The 1.0 launch.
4. Sub20 Lite past its gate (it doesn't hold up the launch).

### Environment
As `CLAUDE.md`'s Environment: Windows 11 with an RTX 5070 Ti (verified), Arch by hand, CI on Ubuntu and Windows. Unverified: GPU encoders other than NVENC, the installed Linux build.

---

## Phases

| Phase | Goal | Status |
|---|---|---|
| 0 | Harness: one `check` that passes, the hook, CI running it, the mock driven by a browser test, fixes the audit found blocking | built (T8's check waiting; no design round: Phase 1 is the critique) |
| 1 | The critique: performance, usability and UI, feature completeness, code quality, each as ranked findings; the owner picks | done |
| 2 | The critique's fixes (the owner's picks, at most 8) | planned: 8 tasks and the audit, waiting for P0-T8 to pass |
| 3 | Reliability and the beta's close: plans 3 and 7's open work, one hardware sitting | not started |
| 4 | 1.0 and the launch (plan 5) | not started |
| 5 | Lite past its gate (plan 4) | not started |

Check budget: 15 × 2 = **30 minutes** of manual checks per phase at most. Hardware and Discord steps are batched, spread across phases to fit.

### The owner, now
Calendar-bound, so they start beside Phase 0 rather than wait for Phase 3:
- Post the beta post (`docs/launch/beta-post.md`) for three to five testers, one not on NVIDIA.
- SignPath (3.8): apply, or check the application.

---

## Decisions log
- 2026-12-08: **Adopted the coordinator workflow** (kickoff). `docs/plans/` archived as history; its open tasks moved into phases 3–5 and plan 6 into `docs/backlog.md`. Stack unchanged (Rust, Tauri 2, Svelte 5, Astro). Research pass: one gap audit (no prior-art or library pass, as the owner asked): `check` covers svelte-check only, no window tests, release keys and Lite retry untested, release-style build not in CI. Critique (advisor): push policy left to the owner; four workflow scripts and the hooks path added at kickoff; Phase 0's waves fixed and a test glob so T2/T3 skip `package.json`; plan 7's waiting checks pulled into Phase 0's unused budget (P0-T8); testers and SignPath started now, not in Phase 3; P1-T6 given a default; plans README marked archived; untested audit findings moved to the backlog; P0-T1 covers fresh and shared worktrees; P1-T4 limited to public feature descriptions. Dismissed: none.
- 2026-12-08: **Push per task** (owner): each landed task goes to `origin/main` once `check` and its review pass; replaces "push only on the owner's word, in batches". Releases still need the owner's word.
- 2026-12-08: **Mediabunny's MPL-2.0 accepted** (owner) while its code is never edited and its licence notice is preserved. The built Lite chunk drops the notice today: backlog, first.
- 2026-12-08: **`target/` is excluded from OneDrive sync** (owner); nothing to delete. The shared `CARGO_TARGET_DIR` stays, for worktrees.
- 2026-12-08: **Cargo goes through `node scripts/cargo.mjs`** (P0-T1). Worktrees sharing `%LOCALAPPDATA%\sub20-target` build files with the same names, and cargo releases its lock before `cargo test` runs the binaries, so raw cargo can collide (LNK1104). The wrapper sets the folder and holds a lock of its own; workers run cargo through it, `local_checks`' `cargo test --workspace` included.
- 2026-12-08: **Tests under `src/` are type-stripped by Node, not type-checked** (P0-T3): `tsconfig.json` excludes `src/**/*.test.ts` (no `@types/node`) and allows `.ts` imports. Lite's retry loop now lives in `src/lib/web/attempts.ts` (added to `risky_paths`).
- 2026-12-08: **P0-T8's update-from-the-tray step moves to Phase 4's release (5.6)** (owner), since it needs a release after 0.9.6; P0-T8 keeps steps 1–5.
- 2026-12-08: **The window is tested through `npm run e2e`** (P0-T4): specs in `e2e/*.spec.mts` drive the mock in the system browser, headless; `check` and the hook don't run them, CI's Window (e2e) job does. `shoot()` in `e2e/harness.mts` is how the critique takes screenshots (fixed size, both schemes, `.shots/`).
- 2026-12-08: **DESIGN.md is the UI reference** (P1-T1): it records the shipped window and links CLAUDE.md's Interface decisions for the reasons; where code and CLAUDE.md differ it says "as built", and P1-T3 ranks those differences.
- 2026-12-08: **Phase 0 skips its design round** (Main Agent): it changed no screen, and Phase 1 is the full critique.
- 2026-12-08: **The UI critique is `docs/critique/ui.md`** (P1-T3): 17 findings and the ranking of P1-T1's "as built" differences (its "adopt" items wait for P1-T6, as CLAUDE.md edits if picked). `e2e/flows.spec.mts` runs the main flows (screenshots under `E2E_SHOTS=1`). `e2e/a11y.spec.mts` runs IBM's Apache-2.0 accessibility engine with the known violations listed, in place of axe-core until the owner decides on MPL-2.0.
- 2026-12-08: **The feature-completeness critique is `docs/critique/features.md`** (P1-T4): 11 findings, two for 1.0 (check Discord's size tiers against Discord in the owner's Discord sitting; offer AMD Adrenalin's clip folder), the rest to follow. Discord's own help pages refused automated reads, so its tiers beyond the 20 MiB free limit are unverified.
- 2026-12-08: **P1-T2 measured performance** (`docs/critique/performance.md`, numbers in `record.md`). Findings 1–3 touch settled Engine decisions (the GPU floor moving the job to the CPU, the first-attempt aim, retrying only downward) and finding 5 a Shell decision (`THUMBS_AT_ONCE = 2`); each needs the owner before Phase 2 takes it.
- 2026-12-08: **Phase 2 waits at the cap** (Main Agent): building runs one phase past the oldest must-pass check (P0-T8), so Phase 2 starts once P0-T8 passes and the pick is in; workers take check-free backlog work meanwhile. Phase 1 skips its design round: it was the critique.
- 2026-12-09: **The three never-lose-a-file breaches are fixed now, ahead of Phase 2** (owner): pick items 1–3 (`code.md` 1–3) run as one side job past the cap. Item 3's optional half (Cancel all stopping only manual jobs) is left out until the owner chooses it.
- 2026-12-09: **Phase 2 is the owner's pick** (P1-T6): items 4, 12, 14, 9, 13, 10, 8, 7, 6, 5, 11, 15, 20 as eight tasks, plus the design audit. **Items 12 and 9 overturn Engine decisions** (owner): each encoder gets a first-try aim under the target from measured misses, and a hardware encoder at its floor tries a smaller picture on the GPU before the CPU; the strict limit is unchanged. Unpicked items went to the backlog.
- 2026-12-09: **axe-core accepted as a test-only dev dependency** (owner; MPL-2.0, never shipped or edited); it replaces IBM's engine in `e2e/a11y.spec.mts`. **DESIGN.md passed its taste read** (owner): Phase 1 is done.

---

## Open questions
- **SignPath** (3.8): granted yet?
- **Visits on the site** (5.5): a counter or none.
