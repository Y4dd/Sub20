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
| 0 | Harness: one `check` that passes, the hook, CI running it, the mock driven by a browser test, fixes the audit found blocking | not started |
| 1 | The critique: performance, usability and UI, feature completeness, code quality, each as ranked findings; the owner picks | not started |
| 2 | The critique's fixes (the owner's picks, at most 8) | not started |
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
- 2026-12-08: **Adopted the coordinator workflow** (kickoff). `docs/plans/` archived as history; its open tasks moved into phases 3–5 and plan 6 into `docs/backlog.md`. Stack unchanged (Rust, Tauri 2, Svelte 5, Astro; Mediabunny is MPL-2.0, see Open questions). Research pass: one gap audit (no prior-art or library pass, as the owner asked): `check` covers svelte-check only, no window tests, release keys and Lite retry untested, release-style build not in CI. Critique (advisor): push policy left to the owner; four workflow scripts and the hooks path added at kickoff; Phase 0's waves fixed and a test glob so T2/T3 skip `package.json`; plan 7's waiting checks pulled into Phase 0's unused budget (P0-T8); testers and SignPath started now, not in Phase 3; P1-T6 given a default; plans README marked archived; untested audit findings moved to the backlog; P0-T1 covers fresh and shared worktrees; P1-T4 limited to public feature descriptions. Dismissed: none.
- 2026-12-08: **Push per task** (owner): each landed task goes to `origin/main` once `check` and its review pass; replaces "push only on the owner's word, in batches". Releases still need the owner's word.

---

## Open questions
- **Mediabunny is MPL-2.0** (file-level copyleft, used unmodified from npm), outside the permissive list in the Hard rules: log it as accepted, or not.
- **The 6.6 GB `target/` in the repo folder** is synced by OneDrive: delete it once `check` builds in `%LOCALAPPDATA%sub20-target` (the owner's call).
- **SignPath** (3.8): granted yet?
- **Visits on the site** (5.5): a counter or none.
