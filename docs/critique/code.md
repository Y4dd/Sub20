# Code quality and reliability (P1-T5)

A whole-repo audit, 2026-12-08, on `main` after Phase 0 (`42e2cfd`). Nothing was changed. Gaps already in [`docs/backlog.md`](../backlog.md) aren't repeated here.

**What this repo does:** Sub20 trims videos and compresses them under a size limit with FFmpeg. A Rust engine (`crates/core`) plans and runs each encode and checks the result's size, and a thin Tauri shell (`src-tauri`) hands its commands to a Svelte window (`src`). Sub20 Lite runs the same window in a browser with WebCodecs.

**Load assumed:** one person on their own computer. One to three encodes run at once (`cores / 8`, clamped 1 to 3), a watched clip folder can hold thousands of files, and a drop adds up to 1,000 videos.

**How to read a finding:** they are ranked by how much a user would feel them. Each says where (file:line), what goes wrong and how, the fix in a line, and its size (S under an hour, M a session, L more). "Read" means the failure was traced through the code but not run; nothing here was run unless it says so.

## The brief's areas at a glance

- **Bugs:** findings 2, 3 and 6.
- **Losing a file:** findings 1 (an original deleted outright) and 4 (another file overwritten on Linux). Replace the original (`output::place`), cutting a result and the watch's Move were read and are sound: the result is saved before the original goes, and a refusing bin keeps both.
- **Saving over the limit:** nothing found. The desktop's loop (`engine.rs:479-591`) saves only after `size <= target`; every other exit returns `OverLimit` or an error, and `Cleanup` removes the partial file. Audio-only has no size target by design (`plan.rs:284`). A cut only copies packets out of a result, so it can't grow. Lite refuses an over-limit result (`attempts.ts`, `refuseOver`), tested since P0-T3.
- **Untested risky code left after Phase 0:** the watch's `put_away` Delete branch (1), the exit and update cleanup (2), canceled watch jobs (3), a timed-out helper's kill (6) and the FFmpeg download's network path (5). Each fix below includes its test.
- **Error paths:** findings 2, 3, 5 and 7.
- **The shell's commands:** nothing found. Every command was listed and the risky ones read. The capability list is minimal (no fs, shell or opener plugin permissions for the window), and the CSP allows no remote origin. The asset scope starts empty. `produced` and `may_open` guard results (tested in P0-T6). FFmpeg inputs carry `-protocol_whitelist file`, and the media server needs a 128-bit token and serves only registered files. A new `ffmpeg_folder` must come from the folder dialog. The FFmpeg download is SHA-256 checked before it is unpacked. `save_settings` accepts any `output_folder`, but a result's name is cleaned and its extension is the app's own, so this isn't a way in.
- **Slow paths:** nothing a user would feel at the assumed load. A folder watch lists its tree every poll by design, and progress moves by transform.
- **What to delete:** finding 8. The sweep covered `crates/core`'s `pub fn`s only.

## Must fix

1. **The watch's "Delete them" removes originals for good** (`crates/core/src/watch.rs:552`). Read.
   - **What this is:** Settings → Folder watch → Originals → "Delete them once the result is saved" (`SettingsSheet.svelte:281`) is applied by `put_away` after each watched clip is compressed.
   - **Problem:** it calls `std::fs::remove_file`, so the original never goes to the Recycle Bin. The hard rule says an original only ever goes to the system bin. A watched recording whose result turns out wrong, or that the user wanted to trim differently, is gone. Replace the original (`engine.rs:607-609`) already uses `trash::delete`.
   - **Fix:** call `trash::delete` here as Replace does, passing the bin into `put_away` as a closure, as `output::place` takes one, so a test can use a fake bin. Add that test; only Move is tested now (`watch.rs:812`).
   - **Size:** S.
   - **If we skip it:** a user who chose that option loses originals with no way back.

2. **Quitting or updating mid-encode can leave `.part.` files beside the user's videos** (`src-tauri/src/lib.rs:1466-1470` on exit, `lib.rs:1016-1019` before an update installs). Read.
   - **What this is:** with jobs running, both paths call `cancel_all`, sleep 600 ms, then let the process end. The quit dialog promises "Quitting stops it and deletes the unfinished file."
   - **Problem:** the partial file is removed only when the job's `Cleanup` runs. That happens after `taskkill` returns, and on Windows it retries for up to 5 s while the killed file is still locked (`engine.rs:743`; CLAUDE.md records a CI runner's Defender holding one for over a second). Once 600 ms have passed, the process exits (on quit) or the update goes ahead (the installer's timing wasn't checked), and `.clip.1a2b3c4d.part.mp4` stays in the user's folder. Windows doesn't hide dot files, so the user sees it.
   - **Fix:** wait until `engine.active() == 0`, which is true only after `Cleanup` has run (`engine.rs:317`), for at most about 6 s, in place of the fixed 600 ms. The cleanest form is a core `Engine::stop_all(timeout)` with a test that cancels a running fake encode and finds no `.part.` file.
   - **Size:** S.
   - **If we skip it:** stray unfinished files, and the dialog's promise broken.

3. **A watched clip whose encode was canceled is never compressed** (`crates/core/src/watch.rs:519-537`). Read; the 600 ms exit window in finding 2 decides whether the record is saved.
   - **What this is:** with "Compress new videos straight away" on, `dispatch` records each job's outcome in `watch.json` against the file's size and modification time. `scan` skips any file with a matching record, whatever the outcome (`watch.rs:430-438`).
   - **Problem:** a canceled job comes back as `Err("canceled")` and is stored as `Outcome::Failed`, the same as a real failure. `cancel_all` stops watch jobs too, and it runs on quit (`lib.rs:1468`), before an update (`lib.rs:1017`), and from the window's Cancel all (`cancel_all` command). So quitting Sub20 while a watched clip compresses, or pressing Cancel all on a manual batch, leaves that clip uncompressed with no notice. The next start doesn't pick it up, because its record matches. The same goes for a one-off failure such as a full disk, unless the file changes.
   - **Fix:** don't record a canceled job, so the next scan or start finds it again (the engine's waiter could carry `Canceled` rather than a string). Separately, and a behaviour change for the owner to choose: make the window's Cancel all stop only manual jobs (`Engine::cancel_manual`, beside `active_manual`). Test: cancel a watched job and see the clip handed out again on the next scan.
   - **Size:** S.
   - **If we skip it:** clips silently go missing from the watch's work, which defeats its point.

## Should fix

4. **On Linux, renaming a result can overwrite another file whose name differs only in case** (`crates/core/src/output.rs:101-111`). Read; Linux only, and narrow.
   - **What this is:** `rename` refuses a name that is taken, unless the old and new names are equal ignoring case, since that is the same file on Windows.
   - **Problem:** the case-blind comparison applies on every system. On Linux, in a folder holding the result `clip.mp4` and a different file `Clip.mp4`, renaming the result to "Clip" passes the check, and `std::fs::rename` replaces `Clip.mp4`.
   - **Fix:** compare case-blind only under `cfg!(windows)`. Add a test that runs on Ubuntu CI.
   - **Size:** S.
   - **If we skip it:** a rare way to lose a file on Linux.

5. **A stalled FFmpeg download hangs until Sub20 restarts** (`src-tauri/src/lib.rs:205-210`, `lib.rs:236-238`). Read; the fix's method checked in the locked reqwest 0.13.5.
   - **What this is:** "Download FFmpeg" in the build without FFmpeg streams the archive with `reqwest`, which has a connect timeout but no read timeout.
   - **Problem:** if the connection goes quiet mid-download (Wi-Fi drops without a reset, a laptop sleeps), `response.chunk()` waits forever. The window shows the download stuck, and trying again is refused with "FFmpeg is already downloading" (`FETCHING`, `lib.rs:189`) until Sub20 is restarted.
   - **Fix:** add `.read_timeout(Duration::from_secs(30))` to the client builder (present in reqwest 0.13.5's `ClientBuilder`).
   - **Size:** S.
   - **If we skip it:** first-run users on a flaky connection are stuck on the one screen that gets them going.

6. **A timed-out helper run may leave the real FFmpeg running behind a launcher** (`crates/core/src/ffmpeg.rs:226-238`, `ffmpeg.rs:248-253`). Read; unverified, and it matters only where `ffmpeg.exe` is a launcher (Chocolatey's shims). **Fixed** in 9b1310f (2026-12-09): a Windows CI test against Chocolatey's FFmpeg confirmed it, and the timeout now goes through `kill_tree`.
   - **What this is:** probes, thumbnails, keyframe lists and the encoder test go through `ffmpeg::run` with a time limit. On timeout it calls `end_tree` (`taskkill /T /F /PID`) to stop what a launcher started.
   - **Problem:** `tokio::time::timeout` drops the wait future before the `Err` branch runs, and `kill_on_drop` then kills the launcher first. By the time `taskkill /T` runs, its PID may be gone, and the real FFmpeg under it may survive. `run_ffmpeg`'s cancel does it the other way round (`kill_tree`: tree first, then the launcher). CLAUDE.md says timed-out helper runs stop both; this ordering suggests otherwise.
   - **Fix:** pin the wait future and call `end_tree(pid)` before dropping it. The windows-latest CI job, whose FFmpeg is a Chocolatey shim, would settle it with a test that times out a long `ffprobe` and then looks for a surviving `ffprobe.exe`.
   - **Size:** S (M with the test).
   - **If we skip it:** a stray FFmpeg can keep a core busy after a slow file times out, on Chocolatey installs.

## Nice to have

7. **A history file that can't be read is replaced by an empty one on the next job** (`crates/core/src/history.rs:39-45`). Read.
   - **What this is:** `History::open` falls back to an empty list when `history.json` doesn't parse. The next finished job saves that list over the file.
   - **Problem:** `write_atomic` prevents a torn write, but a file can still fail to parse: an older Sub20 reading a newer one's entries (a future `Origin` variant, say, after a tester goes back a version), or a hand edit. History is then lost without a word. Settings keep the bad file as `settings.broken.json` (`settings.rs:306`).
   - **Fix:** rename it to `history.broken.json` the same way.
   - **Size:** S.

8. **`Codec::from_id` has no caller** (`crates/core/src/encoders.rs:33-40`). Grepped across `crates`, `src-tauri` and the examples.
   - **Fix:** delete it, 8 lines.
   - **Size:** S.

## Lite only

The phase reviews Lite only where a finding is shared, so this one is outside the ranking. It goes to the backlog if not taken.

- **Lite keeps every result of a visit in memory** (`src/lib/web/backend.ts:60-61`, `190`). Read. Results live in `results` and their object URLs in `urls`, and nothing removes them when a clip is trimmed again, compressed again or removed. Re-compressing a 40 MB clip five times on a phone holds 200 MB until the tab closes; a 64 MB or larger limit holds the files on disk until the next visit instead. Fix: a `forget(path)` the window calls from `reset` and `remove`, which drops the blob and revokes its URL. Needs a `Backend` method and its `can` flag (M).

**Verdict:** fix 1, 2 and 3 first. They are the hard rules: an original lost, unfinished files left behind, and watched clips silently skipped. Each is S.

**Lean:** -8 lines possible (finding 8), no dependency to drop.

**Not checked:**
- **Not opened:**
  - core: `command.rs` (FFmpeg flags), `probe.rs` (ffprobe parsing), `hardware.rs` (encoder detection), `progress.rs`, `diagnostics.rs`;
  - shell: `notify.rs`, `sign_in.rs`, and the window rebuild in `lib.rs`;
  - window: the Svelte components, `tauri.ts`, `mock.ts`;
  - `site/`, `scripts/`, the workflows and `hooks.nsh`.
- **Not run:** no encode, no build and no test was run for this audit; every finding is from reading.
- **The unused-code sweep** covered core's public functions only, not TypeScript exports or Svelte components.
