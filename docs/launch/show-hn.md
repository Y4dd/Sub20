# Show HN

<!--
Numbers and where they come from (all on the owner's machine: Windows 11, RTX 5070 Ti laptop GPU, FFmpeg 9.0.2):
- 20 MiB, and 20,971,000 bytes uploaded / 20,972,000 refused on a free account, 12 November 2026: docs/plans/record.md "Settled first"; CLAUDE.md "Engine decisions".
- h264_nvenc over the target on 5 of 26 first tries; hevc_nvenc 20 of 26; av1_nvenc 19 of 26: record.md "First tries per encoder" (8 December 2026).
- After aiming 7% under: hevc_nvenc 3 of 26, av1_nvenc 4 of 26: record.md "A first aim per encoder, and a smaller picture before the CPU" (9 December 2026). The 7% is CLAUDE.md, `plan::first_aim`.
- h264_nvenc's floor near 600 kbps on a busy 720p30 clip, 691 kbps even at QP 51: CLAUDE.md "Engine decisions" ("Measured on an RTX 5070 Ti").
- The 5% rule; the one rung smaller on the same encoder before the CPU: CLAUDE.md "Engine decisions"; record.md "A first aim per encoder, and a smaller picture before the CPU" (9 December 2026).
- 24.7 s ending on libx264 at 1080p, against 18.2 s on h264_nvenc at 720p (game.mp4, 20 MB): record.md, P2-T2 table (9 December 2026).
- The Finals clip, 218 MB to 19.79 MB, 3.30 s, one try: record.md "Performance (P1-T2)" (8 December 2026).
- A generated hour of 1080p60 with two sound tracks (testsrc2 with noise, h264_nvenc at 8 Mbps) to 481 MB for 500, 159 to 162 s: record.md "An hour-long recording" (9 December 2026).
- "20 MB is too small for 2 hours of video: it holds 37 minutes at most": CLAUDE.md; record.md "Real clips".
- Sub20's own process 7 MB; WebView2 214 MB idle: record.md "Performance (P1-T2)" (release build, 8 December 2026).
- MIT; FFmpeg ships as GPL 3 binaries that Sub20 builds, with the sources: CLAUDE.md Hard rules and "Shell decisions".
- The update check is the only request the app makes by itself: CLAUDE.md Hard rules.
-->

**Status:** draft, not posted. **When:** day 1, a Tuesday to Thursday morning in the US. **Rules read:** Hacker News's Show HN page, 2026-12-09 (`https://news.ycombinator.com/showhn.html`).

## What the rules say, and how this draft meets them

Quoted from that page on 2026-12-09, in short:

- Show HN is "for something you've made that other people can play with". A blog post can't be one, so the link goes to the repository, where the downloads are, and the write-up goes in the first comment.
- "The project should be non-trivial", and you must be around to discuss it: be there all day.
- "Please make it easy for users to try your thing out, ideally without barriers such as signups or emails." Sub20 has no account.
- "Please don't ask friends to upvote or comment."
- "New features and upgrades ("Foo 1.3.1 is out") generally aren't substantive enough". Search Hacker News first to see whether Sub20 was submitted before; the post is about the whole app, not a version.

## Title

```
Show HN: Sub20 – trim a clip and fit it under Discord's upload limit
```

Link: `https://github.com/Y4dd/Sub20`

## The first comment

Hacker News doesn't render Markdown, so this is plain text. Post it as your own comment, right after submitting.

```
When Discord says a clip is too large, you have to cut it and re-encode it smaller, and I was doing both by hand all the time. Sub20 does both in one place: drop the video in, drag two handles to trim, pick a size, and the result comes out under it. It's a Rust engine driving FFmpeg, in a Tauri window, MIT licensed, with no account and no upload. The only request the app makes by itself is the update check.

The part worth talking about is landing under a size on hardware encoders. A file one byte over the limit is useless, so the rule is that nothing over the target is ever saved.

The arithmetic is easy: size and length give a bitrate. The encoders are the hard part. Discord's free limit is 20 MiB; I checked it by upload (20,971,000 bytes went through, 20,972,000 didn't), so 1 MB in the app is 1024 x 1024 bytes. Then every result is measured, and one that lands over is encoded again at a lower bitrate, up to twice more.

NVENC overshoots a lot. Taking 26 clip-and-size cases on my RTX 5070 Ti, the first try came out over the target on 5 for h264_nvenc, but on 20 for hevc_nvenc and 19 for av1_nvenc. So those two now aim 7% under the plan on the first try; that brought them to 3 and 4 over. Each miss still costs a second encode, so the aim is about avoiding that.

Low bitrates are the other trap. On a busy 720p30 clip h264_nvenc won't go under about 600 kbps whatever the flags (691 kbps even at QP 51), so asking it for less barely changes the file. If a retry shrinks the file by less than 5%, Sub20 treats the encoder as being at its floor. It tries one size smaller on the same encoder, and only then hands over to the CPU encoder. On one test clip that took a 20 MB job from 24.7 s (ending on libx264 at 1080p) to 18.2 s (h264_nvenc at 720p).

If it can't fit at all, it says so and says what to change. 20 MB is too small for 2 hours of video: it holds 37 minutes at most.

Some other numbers from the same machine, one run each: a 30 s, 218 MB game clip became 19.79 MB in 3.30 s for the whole job, first try. A generated hour of 1080p60 with two sound tracks went to 481 MB for a 500 MB limit in about 160 s. The app's own process sits at 7 MB; WebView2, which draws the window, is about 214 MB when idle.

I wrote up how the size is hit in more detail here: [[WRITE-UP]]

What I haven't verified: only NVIDIA's encoder has been tried. If an encoder fails, the CPU takes over. I haven't seen the Intel, AMD or Linux GPU encoders succeed. If you have one of those GPUs, I'd like to hear what happened. There is no macOS app. [[ARCH]]

Source and downloads for Windows and Linux: https://github.com/Y4dd/Sub20
```

## If asked

Short answers, each from the app or the repository. Say "I don't know" where it is true; don't invent.

- **Why not HandBrake?** (Check HandBrake's current version first: the site's compare page says it has no setting for a file size, and that is a claim about someone else's tool.) It's the better tool for converting films or controlling every setting. It has no setting for a file size, so for a clip under 20 MB you work out the bitrate, encode, check, and try again. Sub20 does that sum and check, and encodes again by itself when it lands over (the site's compare page says the same).
- **Why not LosslessCut?** It cuts without encoding, which is instant and lossless, and the best tool when size doesn't matter. A 30 s cut of a high-bitrate recording can still be well over 20 MB; Sub20 encodes the part you keep, aimed at the size. (Sub20's own result can also be cut shorter without encoding again, from the finished file.)
- **Why does Windows warn me?** Only if asked: 1.0 isn't code-signed, so Windows shows "Windows protected your PC" the first time. Click More info, then Run anyway. Each release lists SHA-256 checksums, and updates are signed with a key of the app's own.
- **Is anything uploaded?** No. Nothing leaves the machine. The update check is the only request the app makes by itself, and it can be switched off in Settings.
- **FFmpeg and the licence?** Sub20 is MIT. FFmpeg is a separate program that ships beside it, GPL 3, built by the project with every source archive and the build scripts published next to the binaries. A smaller download without FFmpeg uses the one already on your computer.
- **Does it use my GPU?** NVIDIA's encoder has been run here; see above for the rest.
- **Why Tauri and not Electron?** `[[OWNER]]` (your own reason; the files in this folder don't give one).
