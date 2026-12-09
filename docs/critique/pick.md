# The owner's pick (P1-T6)

The four Phase 1 critiques merged into one ranked list, 2026-12-08. **Pick up to 8 for Phase 2.** The rest go to [`docs/backlog.md`](../backlog.md) with their source. With no answer in 7 days, the top 8 are taken.

**How to answer:**
- Pick: `P1-T6 taste: 1, 2, 3, 5, 9, 12, 16, 21`.
- Keep the default: `P1-T6 taste: default`.
- Add a word to any item you pick that touches a decision ("9 yes, overturn it"). Picking a ⚖ item means you agree to change that decision.
- The default overturns nothing: item 6, the only ⚖ item in the top 8, changes the tier names only if Discord itself differs.

**What the marks mean:**
- **⛔ Hard rule:** the code breaks CLAUDE.md's "never lose a file" today. The rule's own words cover items 1 and 2: an original only ever goes to the system bin, and partial files are cleaned on every exit path. Items 3 and 4 are the critiques' reading of the same rule, not its words:
  - a watched clip is silently never compressed (item 3);
  - another file is overwritten (item 4).
- **⚖ Settled:** the fix would change a decision recorded in CLAUDE.md. Picking it overturns that decision, and the line says which one.
- **1.0:** needed before the 1.0 launch.

**How the ranking works:**
- **Order:** hard-rule breaches come first, then the rest by how much a user would feel them.
- **Sizes:** S is under an hour, M a session, L more.
- **Source:** each item names its source file and finding number. The evidence and the fix are there:
  - [`code.md`](code.md) for C;
  - [`ui.md`](ui.md) for U;
  - [`features.md`](features.md) for F;
  - [`performance.md`](performance.md) for P.

| # | What | Area | Size | Marks | Source |
| --- | --- | --- | --- | --- | --- |
| 1 | [done 2026-12-08] **The watch's "Delete them" deletes originals for good** instead of sending them to the Recycle Bin. | Engine (watch) | S | ⛔ | C1 |
| 2 | [done 2026-12-08] **Quitting or updating mid-encode can leave `.part.` files** beside the user's videos, because of a fixed 600 ms wait; the quit dialog promises otherwise. | Shell, engine | S | ⛔ | C2 |
| 3 | [done 2026-12-08] **A watched clip whose encode was canceled is never compressed:** it is recorded as failed and skipped from then on. Its optional half, Cancel all stopping only manual jobs, is a behaviour change for you to choose; it is not done. | Engine (watch) | S | ⛔ | C3 |
| 4 | **On Linux, renaming a result can overwrite another file** whose name differs only in case. | Engine | S | ⛔ (Linux only, narrow) | C4 |
| 5 | **In light, keyboard focus disappears** over the video, on the From and To time fields, and on every toggle. | Window | S | | U1–3 |
| 6 | **Check Discord's size tiers against Discord** in the Discord sitting. Third-party sources disagree on Nitro and server boosts. | Window, site | S, plus a sitting step | ⚖ only if Discord differs: the tier names you set in November 2026 · 1.0 | F1 |
| 7 | **Offer AMD Adrenalin's clip folder** (`Videos\Radeon ReLive`) beside NVIDIA's and Xbox Game Bar's. | Engine (watch) | S | 1.0 | F2 |
| 8 | **Clips refused for the size vanish from the count without a word** ("1 of 1 to compress" over three rows). | Window | S | | U4 |
| 9 | **A GPU encoder at its floor hands the job to the CPU, about 4.5× slower** (AV1 on Wukong: 54.9 s against 12.6 s). Fix: try a smaller picture on the GPU first, after measuring that it lands. | Engine | M | ⚖ Engine decisions: a hardware retry that barely shrinks the file means the encoder is at its floor, and the job moves to the CPU at once | P1 |
| 10 | **The broken-FFmpeg screen contradicts itself** ("FFmpeg is needed first", then "It found FFmpeg") and stops at a hex exit code. | Window | S | | U5 |
| 11 | **In light, the yellow progress nearly disappears:** the dock's bar, a row's fill and the bracket. | Window | S | | U8 |
| 12 | **HEVC and AV1 on NVENC encode twice:** each first try lands 3.8 to 7.0% over (6 of 6). Fix: aim their first try about 6% lower, after more clips. | Engine | S | ⚖ "`hevc_nvenc` and `av1_nvenc` hit low targets" (a new rule for the first aim) | P2 |
| 13 | **A stalled FFmpeg download hangs until Sub20 restarts:** there is no read timeout, and a retry is refused. | Shell | S | | C5 |
| 14 | **The selected row grows while you trim,** pushing the rows below it down, and long names are cut at the end, where the date is. | Window | S | | U7 |
| 15 | **Compress is 27 Tab presses away, and Ctrl+Enter shows only in a tooltip and the keys sheet.** Fix: the clip list as one Tab stop, and Ctrl+Enter on the button. | Window | M | | U6 |
| 16 | **A 200-video drop takes about two minutes to fill in its filmstrips,** two at a time. Fix: more at once on machines with many cores. | Window | S | ⚖ two filmstrips at a time (Shell decisions) | P5 |
| 17 | **SVT-AV1 lands at 69% of the limit on a long clip,** which is also where item 9 sends AV1. Fix: an upward retry that keeps the first result if it lands over. | Engine | M | ⚖ the strict-limit loop only ever retries downward | P3 |
| 18 | **No notice when a manual batch finishes** while you're in a game or in Discord; watched jobs already get one. | Shell | S | | F7 |
| 19 | **At 900×620 the plan row and the dock wrap badly:** a dangling divider, and the options summary cut to "resolution pi…". | Window | S | | U9, U12 |
| 20 | **A selected game recording keeps WebView2 at 560 to 800 MB,** against 214 MB empty. Fix: try `preload="metadata"` and measure. | Window | S | | P6 |
| 21 | **Write the as-built design differences into CLAUDE.md:** the dock's two Quiet buttons, the other uses of yellow, the extra icons, and so on. Documentation only; the code stays. | Docs | S | ⚖ rewrites "One primary button", `--trim`'s reserved uses and the icon list in the Interface decisions | U "as built" |

**Already in the backlog, or added there by this task** (not on the list):
- **From the code critique:** C6, C7, C8 and Lite's memory.
- **From the performance critique:** P4 and P7.
- **From the UI critique:** U10, U11, U13 to U17.
- **From the features critique:**
  - F3 to F6, F8 and F11 (crop, per-clip sound, ranges and joining, paste to add, the Steam note, smaller things);
  - F9 and F10, which plan 6 already holds.
