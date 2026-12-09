# Backlog

Work found along the way that no phase holds yet: audit findings past a phase's three fix tasks, flaky tests, ideas. Each entry: **a bold title** (source, date), then what and why in a few lines. The next phase's planning reads this; check-free entries are what idle workers and nightly `/goal` runs take. Delete an entry in the commit that does it.

**Type-check the tests under `src/`** (P0-T3, 2026-12-08; check-free, after P0-T4 lands, since it owns `package.json`). `tsconfig.json` excludes `src/**/*.test.ts` because `@types/node` isn't installed, so `attempts.test.ts` is never type-checked. Add `@types/node` as a dev dependency and a tsconfig for the tests, then drop the exclusion and its `shortcut:` comment.

**Flaky: `a_watched_clip_is_encoded_below_normal_priority` on Windows CI** (CI run 48193129860, 2026-12-09; check-free). It failed with "both encodes were seen running" (`crates/core/tests/e2e.rs:423`) on a commit that touched no Rust, and passed on re-run. Its 200 × 100 ms wait for both FFmpeg processes to show up is likely too short on a busy runner. Lengthen it, or wait for each job's `Started` event before sampling.

**Plan 6, after 1.0** (archived `docs/plans/6-after-1.0.md`, 2026-12-08). Read there for detail; each becomes a task only when a phase takes it.
- **Package managers** (6.1): winget, Scoop, Flathub, AUR, one at a time.
- **Smaller things asked for or left over** (6.4).
- **New features** (6.5), with **words in one place** (3.7: the window's strings in one module, ready for translation; no behaviour change).
- **Lite: VP9, and cutting a result** (CLAUDE.md, "Not in Lite yet").

**Gaps from the kickoff audit** (gap audit, 2026-12-08), not in Phase 0:
- **`release.yml` doesn't wait for CI** or run the tests before building a release.
- **`History::cut` has one test;** `Cleanup::patiently` is reached only through the cancel e2e test.
- **`app.svelte.ts` against faked commands** with `mockIPC` (`@tauri-apps/api/mocks`, installed): the bench is never saved before it is restored, the `#early` buffer, `opened`/`benched` events.
- **`KeysSheet`, the README's key table and `vim()` stay in step** by hand only: a test that compares them.
- **No tests in `tray.rs`, `thumbs.rs`, `job.rs`, `error.rs`;** one in `encoders.rs`.
- **`?update` and `?noffmpeg=broken`** mock flags aren't in CLAUDE.md.
