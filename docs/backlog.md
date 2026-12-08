# Backlog

Work found along the way that no phase holds yet: audit findings past a phase's three fix tasks, flaky tests, ideas. Each entry: **a bold title** (source, date), then what and why in a few lines. The next phase's planning reads this; check-free entries are what idle workers and nightly `/goal` runs take. Delete an entry in the commit that does it.

**Keep Mediabunny's licence notice in Lite's build** (owner's condition for MPL-2.0, 2026-12-08; check-free, take first). `node_modules/mediabunny` starts with an MPL-2.0 header, but the built `dist-web/assets/media-*.js` has none: Vite drops it. Keep it (legal comments kept in that chunk, or Mediabunny's LICENSE shipped beside Lite and named where the site lists licences), with a check that fails when the notice is missing.

**Type-check the tests under `src/`** (P0-T3, 2026-12-08; check-free, after P0-T4 lands, since it owns `package.json`). `tsconfig.json` excludes `src/**/*.test.ts` because `@types/node` isn't installed, so `attempts.test.ts` is never type-checked. Add `@types/node` as a dev dependency and a tsconfig for the tests, then drop the exclusion and its `shortcut:` comment.

**Lite: two paths still untested** (P0-T3, 2026-12-08; check-free). `backend.ts` dropping an over-limit result, and `fit`'s CPU path when no GPU size fits.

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
