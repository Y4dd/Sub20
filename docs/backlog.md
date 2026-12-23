# Backlog

Work found along the way that no phase holds yet: audit findings past a phase's three fix tasks, flaky tests, ideas. Each entry: **a bold title** (source, date), then what and why in a few lines. The next phase's planning reads this; check-free entries are what idle workers and nightly `/goal` runs take. Delete an entry in the commit that does it.

**Unpicked from the Phase 1 pick list** (P1-T6, owner, 2026-12-09; numbers are `docs/critique/pick.md`'s).
- **18. No notice when a manual batch finishes** (`features.md` 7): now P7-T2.
- **19. The plan row and dock wrap badly at 900×620** (`ui.md` 9, 12). S. The plan row (9) → #3.
- **21. Write the as-built design differences into `src/CLAUDE.md`** (`ui.md`, "as built"): documentation only; the owner's call on each.

**The address on a subdomain** (plan 5's 5.4, set aside again by the owner, 2026-12-09): `sub20.amjad.sh` in place of `y4dd.github.io/Sub20`. Moving restarts search indexing.

**Plan 6, after 1.0** (archived `docs/plans/6-after-1.0.md`, 2026-12-08). Read there for detail; each becomes a task only when a phase takes it.
- **Package managers** (6.1): winget is P7-T4. Scoop, Flathub, AUR, one at a time.
- **Smaller things asked for or left over** (6.4).
- **New features** (6.5), with **words in one place** (3.7: the window's strings in one module, ready for translation; no behaviour change).
- **Lite: VP9, and cutting a result** (`src/lib/web/CLAUDE.md`, "Not in Lite yet").

**From the Phase 1 critique, not on the pick list** (P1-T6, 2026-12-08). Each line names its finding in `docs/critique/`, which has the evidence and the fix. The pick list's unpicked items join these once the owner answers.
- **A dragged handle seeks on every pointer move** (`performance.md` 7): far seeks take about 300 ms on a hard clip; show the filmstrip's frame while dragging. M, a taste round.
- **Small window things** (`ui.md` 13, 17). Fixed on 2026-12-09, with specs: `ui.md` 10 (the dock shows the count and bar, no second percentage), 14 (the download error ends at its cause) and 15 (the `<aside>` is named, and the profiles form a radio group). Left, because each needs a design choice:
  - no help entry on the main screen: where the link goes (the empty state or the title bar) is a taste call;
  - the size picker covering the left handle: it needs a new placement.

  S each.
- **Cut as the primary action while the result's handles are moved** (`ui.md` 11). Settled: text links for actions. S.
- **Undo for Remove, Clear finished and deleting a profile** (`ui.md` 16). M.
- **Editing beyond one trim** (`features.md` 3–5): already in plan 6's 6.4 and 6.5 above. The finding adds evidence from Medal and Discord's clip editor.
- **Paste to add** (`features.md` 6): now P7-T3.
- **Steam's recordings** (`features.md` 8). Settled: no Steam watch. Say "export first" in the guide if asked. S.
- **A spoiler toggle** (`features.md` 11), if the Discord sitting confirms the `SPOILER_` prefix. S. The finding's other small things (GIF, the Windows 11 verb, Send to) are in plan 6 above.

**From the Phase 2 audit** (P2-T9, 2026-12-09; [`docs/critique/audit-phase-2.md`](critique/audit-phase-2.md)). Its P2 findings (1–3) and its radii (4) are proposed as two fix tasks; if one isn't taken, its findings come back here. These are its other P3s:
- **The empty bracket animates its width on drag-over** (audit 5) → #5.

**From the December research** (2026-12-21; read in the code, not reproduced; Phase 6 took the rest):
- **The shipped profile "Smallest (AV1)" saves MKV:** now P8-T3.
- **An encoder that hangs is never noticed:** an encode has no time limit; Cancel works. M. FFmpeg 9.0.2 itself hung on a trim of one odd fragmented MP4 made for a test (P8-T2, tried outside the app).
- **NVENC's quality features are off** (lookahead, adaptive quantisation, multipass). Needs a quality measure (SSIM or VMAF) that `perf` doesn't have, and the first aims measured again. M.
- **200 filmstrips take about two minutes,** two at a time (`pick.md` 16, never moved here). S.

**From Phase 6** (2026-12-21):
- **Lite still grows a clip that already fits** (P6-T3): its planner can cap since P6-T9 (`encoder` in `planner.ts`), but Lite names no encoder, because a browser's isn't in the catalog and how much headroom it needs isn't measured. S to M.
- **FFmpeg outlives a killed Sub20** (P6-T4): after a crash its encode runs on until it finishes, and the unfinished file goes only at a later start. A Windows job object that closes with the app would stop both. M.

**From the critique before 1.0** (2026-12-22; [`docs/critique/before-1.0.md`](critique/before-1.0.md)):
- **A clip wider than 4096 pixels always falls to the CPU** when its size is kept (finding 10, reproduced: 5120×1440 at 20 MB, "Width 5120 exceeds 4096" from `h264_nvenc`). The result is right, only slower. Plan within the encoder's limit, as Lite does (`plan_within`), once it is known which cards have which limit. S to M.
- **WebView2 keeps its memory while minimised** (December research, 17): try its low-memory hint with `scripts/perf/window.mjs`; about 474 MB is the figure to beat. S to M.

**From the site's design round** (P4-T8, 2026-12-23):
- **Empty ground the owner may want back,** each in a settled layout: on a 1440 Mac, 315px under the story in `#lite` (a full screen; `#download` was let off that in November); on a 768×1024 tablet, about 190px over and under the hero, whose window is drawn at 0.42 (the phone's picture would fill it). Owner's call. S each.
- **On a phone the clip strip cuts a long name to "… ke3.mov",** seen in `phone.webp`: `ClipRail.svelte` leaves the name 56px. S, a taste call.

**From Phase 8** (2026-12-22):
- **An MKV whose clock begins late is cut late** (suspected in P5-T2, reproduced 2026-12-23): one whose first picture and sound are at 1.4 s, trimmed from 4 s, begins at what the player shows at 5.4 s. FFmpeg counts `-ss` from the file's first packet, the player from the file's 0, and the length shown is 1.4 s too long. Recorders begin at 0; a stream copy that keeps its times doesn't. An MP4 with the same offset counts right in FFmpeg; how the player shows one isn't checked. S.
- **A near miss is taken for the encoder's floor** (0.9.8's check on the graphics card): `when_over` steps down when a retry shrinks the file by under 5%, though after a small miss that is usually a step in `h264_nvenc`'s size, not its floor. A rule that keeps the picture size without more encodes was built and measured on 2026-12-23, and left out: by VMAF the smaller picture was the better one in 7 of 11 cases, by 1.7 points on average. What would settle it is the owner's eye on two or three pairs, or a rule that keeps the size only where the clip already looks good. Taste. S. Figures: `record.md`, "Near misses".
- **HEVC and AV1 on NVENC haven't been measured on short clips.** `h264_nvenc` ran over on them by about the same half second of video however short they were, which its aim now follows (`plan::first_aim_margin`); the other two keep a fixed 7% measured on clips of 30 s and more. Check-free. S.
- **A whole `.ts` with a still of over 10 s loses its picture after it** (P8-T5, 2026-12-23, made for a test, FFmpeg 9.0.2: 152 of 600 frames for a still of 40 s). FFmpeg takes the still for a fault in the clock (`-dts_delta_threshold`, 10 s). Trimmed, the same clip is right. A real recording like it hasn't been seen. S to M.
- **A trim across a clock that starts again isn't noticed** (P8-T5, by its review): in a `.ts` of two recordings joined end to end, a trim up to the end of the first can carry the second's sound after it, and one across the join skips part of the second. FFprobe gives such a file the length its clock says, so the window shows it short too. A `shortcut:` in `command::seek`. M.
- **A trim that begins inside a still shows nothing until the next picture** (P8-T5; FFmpeg 9.0.2, an MP4 and a `.ts`): trimmed 7 s before the end of a 40 s still, the result had no picture for its first 7 s, and Edge shows the next one there. The original stays since 2026-12-23, and the clip says that it may start with the wrong picture (`engine::begins_with_a_frame`). Two fixes were built and not landed, since each could send an original to the bin that stays today (`record.md`, "A trim that begins in a still"). The second, lighter one is `5623692` on the remote branch `lab/few-ci`, and four things are wrong with it: under about 9 fps its copies push the later frames back; a file cut off just after the still counts as whole; where a clip's picture size or colour tags change, the next part's picture comes too early; and on FFmpeg 6.1.1 what follows the still is late. It waits until after 1.0. M to L.
- **Replace can still lose the original of an MP4 cut off soon after a still, with the sound muted** (found by that fix's review and run again on `main`, 2026-12-23, FFmpeg 9.0.2): an H.264 MP4 with B-frames and its index at the front, a still from 3 to 7 s, cut off after the frames at 7.0 and 7.1 s, trimmed 1.5 to 10.5. Nine cuts of that clip, up to seven frames further on, all sent the original to the bin with nothing said. With the sound kept it stays. FFprobe 9.0.2 gives the lengths in decoding order with B-frames, so the frame at 7.1 s states the still's 4 s, and `engine::gave_out` (P8-T2, `as_stated`) takes the picture to end where the file says. The clip was made with `libx264 -g 60 -bf 3` and `-movflags +faststart`. S to M.
- **A recording with uneven frame times loses a third or more of its motion** (found beside the still's fix, 2026-12-23, made for a test, FFmpeg 9.0.2, `libx264`): one that writes frames whenever the screen changes has an `r_frame_rate` of 90000/1, and FFmpeg then rounds the result's frames to the average rate, 21 a second in one that moves at up to 60. Six trims of that one kept 424 of 662 real frames, and six of an MKV at a steady 30 with three stills in it 414 of 628. A whole clip runs the same command, untried. An `fps` filter at 60 kept 628. Phones' screen recordings may be like this; try a real one first. S to M.
- **A result that begins with a long frame says it is longer than it is** (the same day; FFmpeg 9.0.2, H.264 and HEVC, both encoders): 8 s that begin on the frame before a still of 7 s state 14.1 s, and Edge takes the length stated for the real one. A whole clip of 12 s that begins with a still of 2 s states 12.13. It comes with B-frames; repeating the frame or `-bf 0` cures it. S.
- **Frames missing in the middle of a clip aren't noticed** (the side job that made Replace keep the original at a trim's ends, 2026-12-23, FFmpeg 9.0.2): 2 to 16 s of a `.ts`, an MKV and an MP4 with 5.4 to 9.9 s cut out are saved with a hole, nothing is said, and Replace bins the original, as before. Only where the part kept begins and ends is compared with the source. In the middle a still looks the same unless every track stops. M.
- **On FFmpeg 6.1.1 a dead picture at a trim's start isn't noticed** (the same day): where frames are listed and can't be read, 9.0 leaves the result's picture late, which is seen, and 6.1.1 fills the time with the next picture. Only "Sub20 without FFmpeg" on Ubuntu 24.04. A `shortcut:` in `engine.rs`. S.
- **Cutting a result inside a still may move its picture** (seen on a test clip the same day, FFmpeg 9.0.2; not tried in the app or a player): a copy with `-ss 4 -c copy`, as `cut.rs` makes, of an MP4 with a still from 3 to 7 s has the picture from 7 s at 0 instead of 3 s by FFprobe, while its sound is in place. S to look at.
- **A muted clip that ends in a still is cut at its last frame** (the same day, FFmpeg 9.0.2): 4 s with nothing new after the second came out 2.03 s long. With sound it is whole. Nothing is said, unless the source has no sound either and doesn't state that the frame is held (a `.ts`, an FLV, an MP4 with B-frames): that looks the same as missing frames, so the clip is said to end early and the original stays. S.
- **The window's still inside a still is the next picture** (the same day): `thumbs::frame` at 23 s, in a still from 20 to 27 s, gives the frame at 27 s, and the strip takes its pictures the same way. The player shows the right one. S.
- **The folder watch's words** (its side job, 2026-12-23): a damaged video whose results folder is also gone is told about the folder only. S.
- **"Skip them" is forgotten while the watched folder is unreachable** (the "Already there" side job's review, 2026-12-23, by a test): `Watcher::decide` records a skipped clip by its size and date, which can't be read while the drive or share is away, so nothing is recorded. Once it is back, the new clips of that pile all start at once, though the answer was to skip them, and with "Delete them" their originals go to the bin; ones that were already there are only asked about again. The few videos of a new folder have the same gap when "Already there" goes back to "Skip" while the folder is away (`Watcher::reload`). Keep each clip's size and date with the held pile and with `agreed`. S to M, and the first of the watch's entries to take.
- **Changing the watched folder and back does its clips again** (the same review, 2026-12-23, by a test): the watch remembers one folder, so going from A to B and back to A forgets what was done in A. With "Compress those too", originals that were kept are compressed a second time: five or fewer at once, more after the question. Remembering more than one folder changes `watch.json`'s format, so it needs a migration. M.
- **What the window says when FFmpeg gives no list** (the encoder report's side job): formats stay greyed out until "Test again" or a restart, and an encoder test that ran out of time (25 s) is remembered as failed. S.
- **Options' number fields** ignore what they can't read, such as "2500k", without a message. S.
