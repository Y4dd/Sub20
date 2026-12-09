# Feature completeness (P1-T4)

What someone sending clips to Discord needs that Sub20 doesn't do, or does halfway. Reviewed 2026-12-08 on `main` after P1-T3 (`cf3a644`). Nothing was changed.

**How it was done:**
- **What Sub20 does** comes from the code (`crates/core`, `src/lib/types.ts`) and CLAUDE.md.
- **What people record with and send through** covers the NVIDIA app, Xbox Game Bar, AMD Adrenalin, OBS, Medal, Steam, phones, and Discord itself.
- **What similar tools offer** comes from their public feature and help pages only: no other project's source was read.
- **Sources:** every outside claim carries its URL and says where it comes from. "The vendor's page" means the maker's own feature or help page. "Third party" means a guide or news site, and those claims are unconfirmed. They were read through web search summaries: Discord's own File Attachments FAQ refused a direct fetch (HTTP 403).

**How to read a finding:**
- **Ranking:** findings are ranked by how many Sub20 users each would reach. There is no telemetry and there was one beta tester by 15 November 2026 (plan 3), so reach is a judgement from who Sub20 is for: people who record game clips on Windows and send them to Discord.
- **Each finding gives:** the evidence, the fix in a line, and its size: S is under an hour, M a session, L more.
- **1.0 or later:** each finding says **1.0 needs** or **can follow**.
- **"Settled"** marks a finding that touches a decision recorded in CLAUDE.md or the plans' "Not planned". Phase 2 doesn't reverse one of those without the owner.

## At a glance

- **The core job is complete.** The full path from a recorder's clip to Discord is in place:
  - add it (drop, Open with, Explorer's verb, a folder, or the watch), trim it and compress it under the limit;
  - get it into Discord with Copy (Ctrl+C), drag-out, or Share in Lite on a phone.
  - Nothing a user needs for that path is missing.
- **1.0 needs two small things:**
  - Check Discord's size tiers against Discord itself (finding 1).
  - Offer AMD's clip folder beside the NVIDIA app's and Xbox Game Bar's (finding 2).
- **What can follow:**
  - Editing beyond one trim: crop, removing a middle part, joining clips, per-track sound.
  - Small conveniences: paste to add, a notice when a batch finishes.
  - Reach: package managers, translations, the Linux tray, and Lite's gaps.
- **Where others go further on purpose:** some tools share a hosted link rather than a file, and that answers the size limit by uploading. Sub20 decided against storing uploads (Settled).

## Already covered

These are things a clip sender needs that Sub20 already does, so they aren't findings:
- **Sound:** mute (`AudioChoice::None`), audio only (`audio_only`), and every track mixed into one (the microphone on a track of its own, as OBS and the NVIDIA app record it).
- **Phone videos:** HDR in PQ or HLG is tone-mapped to SDR, and rotation is applied.
- **Files:** MP4 or MKV. Eighteen input types are recognised (`watch.rs:24-27`), covering every recorder above.
- **Sharing a result:** the size picker names Discord's tiers, H.264 is the default because it plays inline everywhere, and a cut needs no second encode.
- **Phones:** Lite installs as a web app with a share target, so a phone's clip can be shared into it and the result shared on to Discord.

## 1.0 needs

1. **Discord's tiers in the size picker need checking against Discord now** (`src/lib/format.ts:61-66`, `crates/core/src/settings.rs:177`). **Settled:** the owner named the tiers in November 2026.
   - **What this is:** the picker labels 20 MB "Free", 50 MB "Nitro Basic", 500 MB "Server boost" and 1 GB "Nitro". Only the free limit has been verified, by upload in November 2026 (CLAUDE.md, "Discord facts").
   - **Problem:** third-party sources report that Discord changed its limits twice in 2026, and they disagree:
     - **Third party, unconfirmed:** the free limit went from 10 MB to 20 MB on 13 August 2026 ([Dexerto](https://www.dexerto.com/entertainment/discord-raises-free-upload-limit-to-20mb-after-lowering-it-two-years-ago-3398251/), [Laxis](https://www.laxis.com/tools/discord-video-compressor/)). Guides found by the same search say Nitro went to 1 GB in October 2026 and give a server-boost limit of 50 MB at level 2, not 500 MB ([Laxis](https://www.laxis.com/blog/discord-file-size-limit/), [file.kiwi](https://file.kiwi/blog/discord-file-size-limit); which guide said which wasn't pinned down).
     - **Still disagreeing:** older guides give 10 MB free and 500 MB Nitro ([Tella](https://www.tella.com/tools/video-compressor-for-discord)).
     - **What this affects:** the picker and the site's copy use these tier names, and nothing in public copy may be invented.
   - **Fix:** in the owner's Discord sitting, read Discord's own Nitro and File Attachments pages, and upload a file just under each limit the owner has. Change `DISCORD_TIERS` and the site only if they differ.
   - **Size:** S, plus a step in the batched Discord sitting.
   - **1.0 needs:** yes, because the launch post and the site repeat the tiers.

2. **The watch offers only the NVIDIA app's and Xbox Game Bar's folders, not AMD's** (`crates/core/src/watch.rs:60-66`).
   - **What this is:** Settings offers each recorder's clip folder as a one-click watch.
   - **Problem:** AMD's own page gives Adrenalin's default save folder as `Videos\Radeon ReLive` ([AMD, the vendor's page](https://www.amd.com/en/resources/support-articles/faqs/DH3-023.html)). An AMD user, and the beta asks for at least one, has to find and type the folder.
   - **Fix:**
     - Add `("AMD Adrenalin", "Radeon ReLive", true)` to `clip_folders_in`, with its test.
     - The `true` (recursive) is a guess: whether it keeps a folder per game is unconfirmed, and recursive is safe either way.
     - The AMD tester confirms the folder by hand.
   - **Size:** S.
   - **1.0 needs:** yes. It is one line, and it is the other GPU maker's built-in recorder.

## Can follow

3. **No crop, so no vertical (9:16) clip** (plan 6.5, "Crop and aspect").
   - **Problem:** a clip from a wide game is sent as recorded. Medal's editor offers a vertical crop ([Medal, the vendor's page](https://medal.tv/learn/clip-editor)), and online compressors list crop beside trim ([VEED](https://www.veed.io/tools/video-compressor/discord-video-compressor), [VideoProc](https://www.videoproc.com/video-editor/video-compressor-for-discord.htm)). On Discord a crop mostly serves phones and a focus on one part of the screen.
   - **Fix:** a crop box on the stage, kept per clip like the trim, with presets for 16:9, 9:16 and 1:1. The planner already takes display dimensions, so it plans from the cropped size.
   - **Size:** L: a new control in the window, the planner's input and the scale filter.
   - **Can follow.**

4. **Sound is all or nothing per batch, not per clip or per track** (plan 6.4, "Pick sound tracks per clip").
   - **Problem:** with the mic on a track of its own, a user can't send a clip with only the game's sound, or only their voice. Options are global, and mixing is on or off for the batch.
   - **Evidence:** Discord's own clip editor has separate toggles for Game Audio and Voice Channel Audio ([Discord, the vendor's page](https://support.discord.com/hc/en-us/articles/16861982215703), read through a search summary).
   - **Fix:** with more than one track (`MediaInfo::audio_tracks`), a row under the stage's trim to switch each track on or off for that clip.
   - **Size:** M.
   - **Can follow.**

5. **One kept range per clip: a middle part can't be removed, and clips can't be joined** (plan 6.5, "Merge several clips into one").
   - **Problem:** a dull stretch in the middle of a play can't be cut out. Two replays of one match can't be sent as one file.
   - **Fix:** several ranges on one timeline, encoded as one, then joining whole clips through a new concat step.
   - **Size:** L.
   - **Can follow.**

6. **No paste to add.** Ctrl+V does nothing on the window (no paste handler in `src/`, checked by grep).
   - **Problem:** copying a clip in Explorer and pasting it into Sub20 is the mirror of Sub20's own Copy, and it doesn't work. Drop, Open with and Explorer's verb do.
   - **Fix:** a shell command that reads the clipboard's file list (`clipboard-rs` is already a dependency) and hands it to `add_videos`, run on Ctrl+V when no field has the focus.
   - **Size:** M.
   - **Can follow.**

7. **No notice when a manual batch finishes in the background** (`src-tauri/src/notify.rs` follows watch jobs only).
   - **Problem:** a user who starts a long batch and switches to a game or to Discord learns it finished only by looking. Watched jobs already get a notice.
   - **Fix:** one notice per finished batch while the window lacks focus, through `Notices`, with the same rules for busy times.
   - **Size:** S.
   - **Can follow.**

8. **Steam's recordings must be exported by hand first.** **Settled:** CLAUDE.md leaves Steam out of the watch because its recordings are stream segments.
   - **Evidence:** Steam's export makes an MP4 and has its own file-size option ([Steam support, the vendor's page](https://help.steampowered.com/faqs/view/23B7-49AD-4A28-9590); the size option from [Shacknews](https://shacknews.com/article/142140/how-to-use-steam-game-recording), third party). A Steam user exports, then drops the file on Sub20.
   - **Fix:** none needed for 1.0. If asked for, say this in the guide.
   - **Size:** S.
   - **Can follow.**

9. **Reach beyond the installer.** These are plan 6.1, plan 6.3 and plan 6.5, in the order they reach people:
   - **Package managers** (winget, Scoop, Flathub, AUR): places people look for software. M each.
   - **Translations:** the window's strings move into one module first. L.
   - **The tray and start at sign-in on Linux:** no clip folders are offered there either (`watch.rs:52-58`), and Linux's recorders weren't surveyed. M.
   - **Can follow.**

10. **Lite's gaps** (CLAUDE.md, "Not in Lite yet"; `Capabilities` in `src/lib/types.ts:336-371`).
    - **The gaps:** no cut (`can.cut`), no VP9 for a browser without H.264, AV1 or HEVC, and no history. A browser can't watch a folder.
    - **Who it reaches:** Lite is how a phone sends clips, and its gate (Phase 5) comes first.
    - **Fix:** cut by copying packets from a keyframe with Mediabunny (M); VP9 needs a place in the codec picker (M).
    - **Can follow.**

11. **Smaller things:**
    - **A spoiler option.** Third-party reports say Discord marks an attachment whose name starts with `SPOILER_` as a spoiler ([Discord's feedback forum](https://support.discord.com/hc/en-us/community/posts/360051911534-Easier-way-to-spoiler-attachments-on-mobile); no official page found). Sub20's rename can already do it by hand. If the owner's Discord sitting confirms it, a "Spoiler" toggle beside rename is S.
    - **GIF output** for short clips (plan 6.5): S to M.
    - **A top-level "Compress with Sub20"** on Windows 11, with no "Show more options" (plan 6.4): M.
    - **A "Send to" shortcut** (plan 6.4): only if Explorer's menu behaves badly with many files.
    - **Can follow.**

## Settled, and why others differ

- **A hosted link instead of a file.** Medal shares a link that plays in Discord without a file-size limit, by its own description ([Medal, the vendor's page](https://medal.tv/learn/clip-editor)). Steam hosts a clip behind a link that expires after two days ([Steam support](https://help.steampowered.com/faqs/view/23B7-49AD-4A28-9590)). Both answer the size limit by uploading. Sub20's "Not planned" list rules out storing uploads, and the only request it makes by itself is the update check.
- **Recording.** Discord records clips itself in its Windows app (30 s, 60 s or 2 min, with hardware encoding to compress them), and has added Auto Clips for Nitro in early access ([Discord, the vendor's page](https://support.discord.com/hc/en-us/articles/16861982215703); [Discord's blog](https://discord.com/blog/introducing-auto-clips)). Sub20 starts from a recorder's file and records nothing. That keeps it out of the game's way, and it is the brief.
- **A size target guaranteed by length, not by checking.** HandBrake's Discord presets promise a size for clips up to a stated length, for example "Discord Nitro Medium 5-10 Minutes 720p30" ([HandBrake docs](https://handbrake.fr/docs/en/1.8.0/technical/official-presets.html)). Sub20 plans for the exact clip, checks the size after each encode, and never saves a result over the limit. Nothing to add.
- **No login, no Android app, no macOS desktop app:** by decision (CLAUDE.md).

## Not checked

- **Discord's current limits** for Nitro, Nitro Basic and each server-boost level: Discord's own page refused the fetch (finding 1).
- **The `SPOILER_` prefix** has no official source (finding 11).
- **Recorders' default folders:**
  - OBS, Medal and Linux's recorders were not surveyed. OBS saves wherever its Recording Path points ([OBS's guide](https://obsproject.com/kb/standard-recording-output-guide)).
  - Whether Adrenalin makes a folder per game (finding 2).
- **What Discord's clip editor really does today.** It was read through a search summary, not used.
- **Any feature as it behaves in another tool.** Only public descriptions were read, and none was tried.
