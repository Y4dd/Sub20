# Performance (P1-T2)

Measured 2026-12-08 on the owner's machine: Windows 11, an RTX 5070 Ti laptop GPU, FFmpeg 9.0.2 from Scoop. The window was a release test copy under `io.github.y4dd.sub20.test`, so the owner's settings and data were never touched. Nothing was changed. The numbers and the commands to rerun them are in [`docs/plans/record.md`](../plans/record.md), under "Performance (P1-T2)".

**What was measured:**

- **The engine** ran on two of the owner's NVIDIA app recordings and one generated clip:
  - The Finals: 1728×1080, 60 fps, 30 s, 218 MB.
  - Black Myth: Wukong: 2560×1600, 30 fps, 2 min 20 s, 740 MB.
  - `game.mp4`: 1080p60, 60 s, moving noise.
- **The window** was measured on generated clips plus one real recording.
- The engine table was run twice (the record has the clean second run), and every launch was warm. Treat a number as a sample, not an average.

**How to read a finding:** findings are ranked by how much a user would feel them on the default path first: H.264 on NVENC, 20 MB. Each gives the evidence, the fix in a line, and its size (S is under an hour, M a session, L more). **Settled** marks a fix that would change a decision in `CLAUDE.md`, which needs the owner.

## What a user would feel

1. **A GPU encoder at its floor hands the job to the CPU, which takes about 4.5× as long.** (Encoder: `crates/core/src/engine.rs:858`, `when_over`.)
   - **Evidence:**
     - On Wukong at 20 MB the planner chose 2304×1440 at 1041 kbps for AV1, a bigger picture than H.264's 1728×1080 at the same bitrate. AV1 on NVENC (`av1_nvenc`) came out 6.6% over the limit.
     - Its retry lowered the bitrate to 941 kbps but shrank the file by only 0.2%. The floor rule then moved the job to SVT-AV1 (`libsvtav1`), the CPU encoder: 54.9 s against 12.6 s for one plain FFmpeg run, 4.4× as long (57.9 against 12.5 s in the first run).
     - The same encoder is not stuck in general. On the same clip at 10 MB the planner chose 1152×720, and `av1_nvenc` followed a 13% bitrate cut with an 11% smaller file. It landed at 96% of the limit in 15.3 s. At 40 MB (2304×1440) it landed on its second try in 27.1 s.
     - `game.mp4` shows the same pattern for H.264 on NVENC (`h264_nvenc`), the default. At 20 MB (1920×1080, 2603 kbps) it was 1.5% over twice and went to libx264: 22.2 s against 6.0 s. At 10 MB (720p) it landed first try in 6.7 s.
     - Not measured: a 20 MB run forced to the next size down. The runs above changed the size and the bitrate together, so "the floor depends on the picture size" is a hypothesis.
     - Both real clips landed first try on `h264_nvenc`. One clip each is not enough to say which clips hit this.
   - **Fix:** first measure a 20 MB run at the next size down on the GPU. If it lands, try that size on the same GPU when the floor rule fires, before the CPU, and let the CPU take over only after that misses.
   - **Size:** M.
   - **Settled:** Engine decisions say a hardware floor "moves to the CPU at once".

2. **HEVC and AV1 on NVENC almost always encode twice.** (Planning: `crates/core/src/plan.rs`. First attempt: `engine.rs:479-591`.)
   - **Evidence:** every first try of `hevc_nvenc` and `av1_nvenc` landed 3.8 to 7.0% over (6 of 6 runs, real and generated). Each of the five that finished on the GPU paid for a second encode (the sixth is finding 1):

     | Run | Plain FFmpeg | Sub20 |
     | --- | --- | --- |
     | The Finals, `hevc_nvenc` | 3.4 s | 6.7 s |
     | The Finals, `av1_nvenc` | 3.5 s | 6.9 s |
     | `game.mp4`, `hevc_nvenc` | 6.9 s | 13.7 s |
     | `game.mp4`, `av1_nvenc` | 6.6 s | 13.1 s |
     | Wukong, `hevc_nvenc` (three tries) | 7.4 s | 22.0 s |

     Both runs gave the same misses. H.264 on NVENC landed first try on both real clips (3.3 and 7.0 s); the earlier record shows it 6 to 17% over on some short clips.
   - **Fix:** aim the first attempt of `hevc_nvenc` and `av1_nvenc` about 6% under the planned video bitrate, in the engine and not the planner, so the verdict and `mock.ts` are unchanged. Measure the margin on more clips first.
   - **Size:** S.
   - **Settled:** Engine decisions say `hevc_nvenc` and `av1_nvenc` "hit low targets". This finding adds the overshoot those words leave out, and an aim below the plan is a new rule there.
   - **Who feels it:** only someone who picks HEVC or AV1 in Options. H.264 is the default.

3. **SVT-AV1 lands far under the limit, which is picture quality left unused.** (`crates/core/src/command.rs:182-207`: `libsvtav1` gets `-b:v` without `-maxrate`.)
   - **Evidence:** on Wukong, `libsvtav1` made 13.8 MB for 20 MB (69% of the limit, at 2304×1440 and 1041 kbps), both through Sub20 and as plain FFmpeg with the same flags. This is also what a user gets when finding 1 hands AV1 to the CPU. On the other two clips it landed at 95.7% (The Finals) and 97.3% (`game.mp4`).
   - **Fix:** retry upward when a CPU result lands more than about 15% under, keeping the first result if the upward try lands over, or try SVT-AV1's own rate-control settings. Measure either before choosing.
   - **Size:** M.
   - **Settled:** the strict-limit loop only ever retries downward today.

4. **CPU encodes miss on their first try too, and there a retry costs the most.** (`engine.rs:858`, `lower_bitrate` in `plan.rs:417`.)
   - **Evidence:** on The Finals, libx265 was 6.4% over and took 33.2 s against 16.9 s. libx264 was 2.4% over and took 11.6 s against 5.7 s. libx264 is the H.264 fallback for anyone without a working GPU encoder. On the other two clips both landed first try.
   - **Fix:** none yet. One clip is not enough to set a margin. Gather first-try misses per encoder from more clips (finding 2's measurement) and decide with it.
   - **Size:** S to measure.

5. **A big drop takes about two minutes to fill in its filmstrips.** (`src/lib/app.svelte.ts:27-29`, `ADD_AT_ONCE = 6` and `THUMBS_AT_ONCE = 2`.)
   - **Evidence:**
     - 30 clips of 10 s at 720p were listed 3.5 to 4.0 s after launch, with every filmstrip done at 19.6 to 22.6 s (two runs).
     - 200 clips were listed at 16.6 s, with every filmstrip done at 126.7 s. That is about 0.55 s per clip, two at a time.
     - One cold filmstrip took 1.2 s (10 s, 720p), 1.5 s (The Finals) and 1.6 to 1.9 s (`game.mp4`).
     - The selected clip's filmstrip comes first, so the stage is never what waits.
     - "Every filmstrip" means every row's picture (a filmstrip's middle frame) was in, so the last strips' other frames may have come a little later.
   - **Fix:** set `THUMBS_AT_ONCE` from the core count, for example 4 from 16 threads. Measure that a game's frame rate doesn't care, because a drop can happen mid-game.
   - **Size:** S.
   - **Settled:** Shell decisions set two at a time, after a 30-video drop started 30 filmstrips of four FFmpeg processes each.

6. **A selected game recording keeps WebView2 at 560 to 800 MB.** (`src/lib/components/Stage.svelte:255-286`, both players `preload="auto"`.)
   - **Evidence:** WebView2's private memory, summed over its 7 processes, 20 s after a clip was shown:

     | Selected clip | WebView2 private memory |
     | --- | --- |
     | Nothing (empty bench) | 214 MB |
     | A 10 s 720p clip | 397 MB |
     | One of 30 such clips | 330 MB |
     | The Finals (1080p60, 60 Mbps) | 609 MB |
     | `game.mp4` | 561 MB |
     | `game.mp4`, after ten seeks | 800 MB |

     - Sub20's own process stays at 7 to 11 MB.
     - The 200-clip drop matched the 30-clip one (332 MB), so memory follows the preview, not the count.
     - A game running beside Sub20 was not measured. The extra 350 to 600 MB is what we'd expect a user to notice there.
   - **Fix:** try `preload="metadata"` and measure memory and seek time against `auto`. It's unverified whether it lowers either.
   - **Size:** S.

7. **A seek across a hard clip takes about a quarter of a second, and a dragged handle seeks on every move.** (`Timeline.svelte:58-79` calls `onseek` on each pointer move, and `Stage.svelte:116-121` sets `currentTime`.)
   - **Evidence:** ten far seeks on `game.mp4` (keyframes every 2 s at 60 fps) took a median of 267 ms in one run and 312 ms in another, and at most 729 ms. The lag a drag shows, in small steps, was not measured. Real recordings may have closer keyframes.
   - **Fix:** while a handle is dragged, show the filmstrip's nearest frame, and seek the player on release or when the pointer pauses.
   - **Size:** M.
   - **Settled:** none, but it changes how trimming feels, so it belongs in P1-T3's taste round.

## Fine as it is

- **Launch:** a usable window 0.70 to 1.27 s after start (three runs). WebView2's DevTools attached at 0.46 to 0.73 s.
- **Idle with an empty bench:** WebView2 at 0.41% of one core and 214 MB private, and Sub20 at 0% and 7 MB. The 13 November 2026 record had 0.47% and 232 MB.
- **While compressing `game.mp4`:**
  - WebView2 used 25 to 29% of one core (32 to 35% in November) and Sub20 0.07 to 0.15%.
  - FFmpeg used about 6 cores and 1.28 GB private.
  - That sample spans the two NVENC tries and the libx264 fallback of finding 1, so it is a mix of GPU and CPU encoding.
- **The engine's own cost:** small. A job that lands first try takes at most 6% longer than plain FFmpeg with the same flags, run just before it (`h264_nvenc` on The Finals 3.30 s against 3.27 s, on Wukong 7.03 against 6.73 s; libx265 on `game.mp4` 16.88 against 15.95 s).
- **Encoder detection:** 1.8 to 2.1 s (six runs), on every launch, in the background (`src-tauri/src/lib.rs:1394`). A first compress waits for it only if it starts within about 2 s of launch.

## Not measured

- Other GPUs (Quick Sync, AMF), Linux, a cold first launch after a reboot, and Lite.
- A game running during any of this.
- Each number is one or two runs, except launch (three) and detection (six).
- Whether the app can leave an FFmpeg behind when it is killed during its startup encoder test. One `libaom-av1` test process was found orphaned after the runs; `window.mjs` used to force-kill the copy about 1 s after it was usable, and now waits 3 s first.
