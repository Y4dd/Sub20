# Phase 0: Harness

**Status:** see `PLAN.md`. **Depends on:** nothing. **Read first:** `CLAUDE.md` (Project config, Commands worth knowing), [`../architecture.md`](../architecture.md)

## Goal
Make every later task checkable without the owner: one `check` that passes today and runs before every push, CI running it, and a browser driver over the mock so the window's behaviour is tested, not looked at. Serves every priority; the critique (Phase 1) stands on it.

## In scope
The `check` script and its CI wiring, the pre-push hook, a browser test runner against the mock backend, and tests for the highest-risk untested code the gap audit (2026-12-08) found: the release keys, Lite's retry loop, the shell's path guards, mock-vs-Rust planner parity, the release-style build.

## Out of scope
New features, refactors beyond what a seam needs, the critique itself, site checks (`site/` keeps its own taste-skill checks), coverage targets.

---

## Tasks

**Order:** wave 1: T1, T6, T8. Wave 2 (after T1): T2, T3, T4. Wave 3 (after T4): T5, T7 (T4 and T7 share `ci.yml`). T2 and T3 add test files only: T1's glob picks them up, so they never touch `package.json`. Check budget: 25 of 30 minutes (T8).

### P0-T1: One `check`, the hook, CI on it [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

Replace `check` (today `svelte-check` only) with `check:ui` (svelte-check + `node --test` over a glob, `scripts/**/*.test.mts` and `src/**/*.test.ts`, so later tasks add tests without editing `package.json`) and `check:rust` (`cargo fmt --all --check`, `clippy --workspace --all-targets --locked -D warnings`, `cargo test --workspace --lib --bins --locked`; e2e stays CI-only). `src-tauri` needs `dist/`, so build it first when missing. Cargo must default to `%LOCALAPPDATA%\sub20-target` on the owner's machine without an env var, so the workers' worktrees share one build instead of each building cold: a small `scripts/cargo.mjs` wrapper (a committed `.cargo/config.toml` can't, per the audit), keeping the generic hook untouched. In the same commit move CI's Interface job to Node 24 running `check:ui`.

**Acceptance.** Automated: `npm run check` passes on Windows warm in under about 3 minutes; it also passes in a fresh worktree with no `dist/`, and in two worktrees sharing one `CARGO_TARGET_DIR` (cargo's lock serialises them; say how long the second waits); CI green; a push from a fresh `npm ci` runs the hook. Manual (the owner): none.

**Built:** `check` is `check:ui && check:rust`; `test:scripts` is gone, since the glob covers it. `scripts/cargo.mjs` defaults `CARGO_TARGET_DIR` to `%LOCALAPPDATA%\sub20-target` on Windows (a set one wins; elsewhere cargo keeps its own) and builds `dist/` with `vite build` when `dist/index.html` is missing. The brief assumed cargo's lock serialises worktrees, but it doesn't: worktrees write the same file names (cargo's hash ignores the workspace path), and cargo lets its lock go before `cargo test` runs the binaries, so a second worktree linked over the first's running test binary (LNK1104). So each cargo call through the wrapper, except `fmt`, also holds `sub20-cargo.lock` in the target folder: an atomic folder holding the pid, taken over from a dead holder or after an hour (Windows reuses pids). When it has to wait, it names the holder and the folder to delete. Raw `cargo` bypasses it. Measured on the owner's machine: 75 s in a fresh worktree with no `dist/`, 18 s warm, and 42 s just after another worktree built, because switching recompiles the workspace crates. With two worktrees at once (three runs), the first finished in about 40 s and the second waited 33–35 s, finishing in 73–126 s; all passed. CI's Interface job runs `check:ui` on Node 24, and the Rust job is unchanged.

### P0-T2: Release keys tested [done 2026-12-08]
**Depends on:** P0-T1 (scripts in `package.json`). **Model:** Sonnet.

A `node --test` for `scripts/collect-release.mjs`: fake bundle files in a temp folder, every download renamed and keyed as `update_key` in `src-tauri/src/lib.rs` expects (lean and full, deb, rpm, AppImage, NSIS), and `ROWS` matching what is collected. Also `set-version.mjs` on copies of the three files, and `fetch-ffmpeg.mjs` refusing a wrong SHA-256 (no download: a local file). Name the files `scripts/*.test.mts` so T1's glob runs them; no `package.json` change.

**Acceptance.** Automated: the tests pass, and fail when a key in the Rust table or the script is changed alone. Manual: none.

**Built:** three tests run each script as a child process in a temp folder. `collect-release.test.mts` writes fake NSIS, deb, rpm and AppImage bundles with signatures for both builds, runs `collect` four times and `manifest` once, and checks the renamed files, the eight `latest.json` keys, `SHA256SUMS.txt`, and that the notes' table links each download once. The keys are checked against a fixed list (the script) and against the `assert_eq!(update_key(…))` table read from `lib.rs` (the app), so a key changed on either side alone fails; tried on both, and on a `ROWS` entry removed. `set-version.mjs` got one seam, `--files-only`, which skips the lock-file refresh, so its test runs it on copies and checks one line changes per file. `fetch-ffmpeg.test.mts` runs a copy of the script beside pins of its own against a server on 127.0.0.1 (Node's `fetch` reads no `file:` URL), with the temp folder pointed into the test's, and checks the refusal leaves nothing in the cache or `src-tauri/binaries`; disabling the comparison fails it.

### P0-T3: Lite's retry loop behind a seam [done 2026-12-08]
**Depends on:** P0-T1. **Model:** Opus.

Pull `src/lib/web/fit.ts`'s attempt loop out behind an injected `encode` (returns a size), with no behaviour change, and test it under `node --test`: an over-limit result is never kept or reported under, retries follow `lower_bitrate` up to `SIZE_RETRIES`, cancel stops it, the GPU refusal steps down. No `package.json` change: T1's glob runs the test. The planner calls stay the wasm ones (or a stub with the same contract, said in the test).

**Acceptance.** Automated: the tests pass; `npm run build:web` still builds; lite-lab unchanged. Manual: none.

**Built:** One behaviour change, found by the tests: a retry that was canceled or failed left the previous over-limit attempt's file in the private file system until Lite next opened (it was dropped only after the next encode finished); `tryToFit` now drops it on every exit (a commit of its own). Otherwise the move is exact: `src/lib/web/attempts.ts` holds `tryToFit` (the loop) and `onTheGpu`, with the encoder, the planner's `lowerBitrate`/`sizeRetries` and `gpuTakes` injected, and its only runtime import is `./gpu.ts`, so Node runs it; `fit.ts` passes the real ones and re-exports `Attempt` for the lab. The loop also checks the signal before each attempt, which the real encode already did first thing. The planner is a scripted stub (it records what it was asked and answers from a list), not a port of `lower_bitrate`, so the rule keeps one home in `plan.rs`; `sizeRetries: 2` mirrors `SIZE_RETRIES`. `tsconfig.json` allows `.ts` imports (Node needs them) and leaves `src/**/*.test.ts` out of svelte-check, since there is no `@types/node` and `package.json` stays as it is; the tests are type-stripped, not type-checked. Untested here: `backend.ts` dropping an over-limit `Fitted`, and `fit`'s CPU path when `onTheGpu` returns `null`.

### P0-T4: A browser driver over the mock [done 2026-12-08]
**Depends on:** P0-T1. **Model:** Opus.

`playwright-core` (Apache-2.0) with the system browser (`channel: msedge` here, `chrome` on CI; no browser download), started against `vite` on the mock, as `npm run e2e`. First specs: `?clips` loads with no console error; `]`, `[`, `s` (Leave out), `?` (keys sheet, Escape returns focus) change what the dock and stage say; each mock flag (`?watch`, `?watch=compress|pile|notice|bench-notice|pile-notice`, `?noffmpeg`, `?noffmpeg=fail|broken`, `?update`, `?frame=native`, `?lite` if `plan.wasm` is built) opens without error. A screenshot helper at a fixed size, both schemes, for later critique tasks. A CI job runs `npm run e2e` on Ubuntu.

**Acceptance.** Automated: `npm run e2e` passes locally and on CI, and fails when a key binding is removed. Manual: none.

**Built:** `e2e/harness.mts` starts Vite through its API on a free port, so it never clashes with a running `npm run dev` on 1420 or with another worktree. It starts one headless browser per spec file (`msedge` on Windows, `chrome` elsewhere, `E2E_CHANNEL` to override) and loads the window once first, so Vite's first dependency scan doesn't reload a page mid-test. `open(query)` gives a fresh page that collects uncaught errors and `console.error`, and every spec asserts none. `npm run e2e` runs `e2e/**/*.spec.mts` one file at a time, so neither `check` nor the hook starts a browser. Each flag spec waits for a visible marker of its flag. `?watch=compress` waits for the title bar's "Watching, compressing". `?watch=notice` waits for the finished clip its notice puts on the bench (about 15 s). `?watch=bench-notice` opens with `?clips` and waits for its notice to select the benched game clip. `?noffmpeg=fail` clicks Download and waits for the error. `?watch=pile-notice` is the exception: its click only refreshes the watch, so it shows the same pile as `?watch=pile` and only its open is covered (a `shortcut:` in the spec). `?lite` runs only when `plan.wasm` is built: it passed here and is skipped on CI. `shoot(query, name, { size, act })` saves `.shots/<name>-<W>x<H>-<scheme>.png` in both schemes at scale 1, after the demo clips have arrived (or the title bar, with no clips), for the Phase 1 critique. Checked by removing each of `[`, `]`, `s` and `?` from `App.svelte` in turn: each failed its own spec. No headless Edge was left after a passing or a failing run. CI's `Window (e2e)` job runs on Ubuntu with the runner's Chrome. The spec files aren't type-checked (svelte-check covers `src/` only); Node strips their types. 18 specs, about 30 s here.

### P0-T5: Mock and Rust planners agree [done 2026-12-08]
**Depends on:** P0-T4. **Model:** Sonnet.

A spec in the browser driver that imports `src/lib/mock.ts`'s planner and the wasm planner (`planner.ts`) in the page and compares their plans over a grid of sources, sizes, codecs and trims (the 972 cases of November 2026 or more), reporting the first disagreement. It needs `plan.wasm` built: the CI job builds it.

**Acceptance.** Automated: the spec passes, and fails when the mock's AAC floor is changed. Manual: none.

**Built:** `e2e/planner.spec.mts` imports `planFor` from `mock.ts` and `loadPlanner` from `planner.ts` in a page under the e2e harness, and compares 10,500 cases. The grid is seven sources (the mock's demo sizes, a short 1080p, 720p24 and 480p), sizes of 8, 10, 20, 50 and 500 MB, the three codecs, and four sound choices (AAC, Opus in MKV, Opus in MP4, no sound). It also covers five sets of the other Options choices (defaults, a 30 fps cap, a fixed 720p, a fixed 2,500 kbps, and both together) and five trims (whole, the first 5 s, the middle third, one within 0.02 s of the ends, and one past the end). It compares the fields the window shows and the job is given (start, length, trimmed, target bytes, video and audio kbps, sound, size, scaled, frame-rate cap, verdict), or the refusal's words, and reports the first case that differs; `notes` and `expectedBytes` are left out, since the mock doesn't model them. Review added the Options axes, and they found the mock wrong: with a fixed bitrate it still stepped the sound down and could refuse, where `plan.rs` keeps the sound as asked and never refuses. It also capped the frame rate without Rust's 0.01 fps margin. Both are fixed in `mock.ts`. With the mock's AAC floor changed from 48 to 64, the spec fails at case 3001. CI's Window job now builds `plan.wasm` before `npm run e2e`, so this spec and `?lite` run there instead of skipping; locally both skip without `plan.wasm`, as `?lite` did.

### P0-T6: The shell's guards tested [done 2026-12-08]
**Depends on:** none. **Model:** Opus.

Pull the predicates out of `src-tauri/src/lib.rs` as plain functions, no behaviour change, with unit tests: `result_url`, `open_file`, `copy_file` refuse paths that aren't results (and the licence notice for `open_file`); `save_settings` refuses an `ffmpeg_folder` not picked through `pick_folder`; relative sources are dropped. Same for `tray::refresh`'s menu items as a list built from state (update offered, downloading, paused).

**Acceptance.** Automated: the tests pass on Windows and Ubuntu CI (tray tests Windows only). Manual: none.

**Built:** `produced` takes the results set (a `Mutex`, as `bench_arrivals` already does) instead of `AppState`, because a test can't build one. `open_file`'s rule is `may_open` and `save_settings`'s is `ffmpeg_folder_chosen`; both keep their error strings and check order, and the tests assert which error comes back. `local()` was already plain and only gained a test; relative drops in `find_videos` were already tested in `crawl.rs`. The tray menu is `tray::items(&Shown)`, a list of (id, label, enabled) that `menu()` turns into `MenuItem`s, so no `AppHandle` is needed to test it. Not covered: each command's wiring to its predicate, which needs Tauri's mock runtime; that harness wasn't added.

### P0-T7: The release-style build in CI [done 2026-12-08]
**Depends on:** P0-T4 (shares `.github/workflows/ci.yml`). **Model:** Sonnet.

A CI job on Ubuntu: `npx tauri build --debug --no-bundle` (UI embedded, CSP enforced), then the bundle check from `CLAUDE.md`: the desktop build's assets contain no `webBackend`, and `dist-web/` none of `mockBackend` or Tauri code, as a small script also runnable locally.

**Acceptance.** Automated: the job passes, and fails when the alias in `vite.config.ts` is removed. Manual: none.

**Built:** CI's new job, Release-style build, runs on Ubuntu: `npx tauri build --debug --no-bundle`, then `npm run build:web`, then `node scripts/check-bundles.mjs`. Minifying renames `webBackend` and `mockBackend`, so grepping the built assets for those names (as CLAUDE.md's Lite section says) never finds them and can't fail. The script instead looks for a string literal from each backend's own source: `_browsercpu` (Lite), `harbour-drone-take3.mov` (the mock) and `download_ffmpeg` (Tauri). It checks that each string is still in its source file and still reaches the build that should have it, so a renamed marker fails rather than passing quietly. `scripts/check-bundles.test.mts` covers it on fake builds. With the alias removed, the check fails because `dist-web/` carries the mock. `dist/` stays clean either way, because the build turns `LITE` into a constant and drops Lite's code; the alias is what keeps the mock out of Lite. Ran locally on Windows: the debug build, `build:web` and the check all pass.

### P0-T8: Plan 7's waiting checks, in one sitting [done 2026-12-09]
**Depends on:** none. **Model:** Sonnet.

Plan 7 (the watch without a window) is built; six owner checks wait (archived `docs/plans/7-tray.md`, "Needs the owner"). Prepare them as one manual-test script, with the test copy built and installed so the owner only clicks: closing during a manual compress, a full-screen and a borderless game while a watched clip encodes (frame-time overlay), sign out and in with start at sign-in, an update from the tray, Task Manager's Startup toggle, uninstall leaving no Run value. Record results in plan 7 and close it, or move it back to plan 6.

**Acceptance.** Automated: none (real Windows session). Manual (the owner): must-pass 1–6, about 25 min, one or two sittings.

**Built:** the script is `docs/manual-tests/P0-T8.md`. Steps 1–2 run in a release test copy (`io.github.y4dd.sub20.test`; the recipe was checked: `tauri build --no-bundle` with the identifier override built in 42 s). It watches `Videos\NVIDIA` with compress on, saves results to `Videos\Sub20 test results`, and has `checkUpdates` off, so an older copy can't install a release over the real Sub20. Steps 3–5 run on the owner's installed 0.9.6: a copy launched from Claude's side may not write the real HKCU Run value, and the uninstall hook removes only the real identifier's value. Uninstall comes last. Startup apps is checked before 0.9.6 is reinstalled, because the reinstalled app's first start writes the Run value back from the kept settings. The agent copies the real app data aside first, since one wrong tick in the uninstaller deletes it. Step 6 (update from the tray) waits for the first release after 0.9.6, because a lower-version test copy would update the real install. The game step compares a watched encode (below normal) with the same clip compressed by hand (normal), since nothing else runs a watched encode at normal priority. Plan 7 closes, or goes back to plan 6, once the results are in.

**Changed (owner, 2026-12-08):** step 6, an update from the tray, moved to Phase 4's release 1.0.0 (5.6), since it needs a release after 0.9.6; the script holds steps 1–5.

**Result (owner, 2026-12-09):** `P0-T8 pass`, steps 1–5. Step 2 (a game while a watched clip encodes) passed on the owner's long use while gaming, not the scripted overlay measurement; no frame-time numbers were taken.

---

## Open questions
- None.
