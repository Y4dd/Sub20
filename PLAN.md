# Sub20: Plan

Sub20 trims clips and compresses them under Discord's size limit, on the GPU, in a Tauri desktop app for Windows and Linux, with Sub20 Lite in the browser. From here: a full critique of the app, its fixes, then 1.0 out and posted. MIT.

> **This file holds the phases, the decisions that reach beyond one task, and open questions.** Phase details and each task's own decisions live in `docs/phases/`; `npm run status` prints each phase's open tasks and the manual checks waiting. Phases are open to discussion: to change one, propose it to the owner, then update the phase file and log the decision here. Keep this file under about 12 KB; older decisions move to `docs/decisions/phase-N.md` at each phase's end. Product decisions live in the `CLAUDE.md` of each folder; the history before this plan is in [`docs/plans/`](docs/plans/README.md) (archived 2026-12-08).

---

## The user
The owner, alone: a developer who records game clips (NVIDIA app, Windows) and sends them to Discord, and built Sub20 to stop re-encoding by hand. They test in 15-minute sittings, sporadically, about two a week. Success a month from now: **1.0 is out and posted.** Before that they want the app critiqued end to end (performance, usability and UI, feature completeness, code quality) and the worth-it findings fixed.

### Priorities (ranked by the owner)
1. The critique and its fixes.
2. Reliability: never over the limit, never lose a file.
3. The 1.0 launch.
4. Sub20 Lite past its gate (it doesn't hold up the launch).

### Environment
As `CLAUDE.md`'s Environment: Windows 11 with an RTX 5070 Ti (verified), CI on Ubuntu and Windows. Unverified: GPU encoders other than NVENC, the installed Linux build.

---

## Phases

| Phase | Goal | Status |
|---|---|---|
| 0 | Harness: one `check` that passes, the hook, CI running it, the mock driven by a browser test, fixes the audit found blocking | done |
| 1 | The critique: performance, usability and UI, feature completeness, code quality, each as ranked findings; the owner picks | done |
| 2 | The critique's fixes (the owner's picks, at most 8) | done |
| 3 | Reliability and the beta's close: plans 3 and 7's open work, one hardware sitting | built (T7 closes on 10 January 2027 with whatever has come in; T8 waits on SignPath, which holds nothing) |
| 4 | 1.0 and the launch (plan 5) | in progress (T1, T2, T5, T9 done; T3, T4 built; T8 done 2026-12-23 and live; T7, the 1.0.0 release, is planned for 12 January 2027, after Phase 6) |
| 6 | Safe before 1.0: the faults the December research found, true public words, 0.9.7. Runs before Phase 4 ends | done (0.9.7 published 2026-12-22; T2 not tried on a real iPhone clip) |
| 8 | Found before 1.0: the two faults the December critique reproduced, one Discord check, CLAUDE.md made true. Runs before P4-T7 | done (0.9.8 published 2026-12-23; the Discord check passed 2027-01-01) |
| 5 | Lite past its gate (plan 4) | T1 and T2 done 2026-12-23; the gate itself waits on clips from other browsers and GPUs |
| 7 | Small things after 1.0: copy all, finished notices, paste to add, winget, the Store question | not started |

Check budget: 15 × 2 = **30 minutes** of manual checks per phase at most. Hardware and Discord steps are batched, spread across phases to fit.

### The owner, now
- **First: your friends who share clips** (10 minutes), one at a time, not in a server, AMD owners first. The wait for testers ends on 10 January. The people who sent pull requests are not asked (owner, 2027-01-01).
- **Then submit Sub20** to the two newsletters (10 minutes) and the blogs (5 each). AlternativeTo is submitted. The texts are in `docs/launch/`, on your computer.
- Open the triage task at claude.ai/code/routines and check that a GitHub trigger is attached: the task is on, but had no run on 1 January, though Y4dd/Sub20#9 was opened after it was made.

---

## Decisions log
Phases 0 and 1: [`docs/decisions/phase-0-1.md`](docs/decisions/phase-0-1.md). Phases 2 and 6: [`docs/decisions/phase-2-and-6.md`](docs/decisions/phase-2-and-6.md). To 23 December, Phases 3 to 8: [`docs/decisions/phase-3-to-8.md`](docs/decisions/phase-3-to-8.md).
- 2026-12-21: **1.0 no longer waits on testers, Linux or SignPath** (owner). Nothing had been posted and no application made. The wait for testers ends on **10 January 2027** with whatever has come in; 1.0.0 is planned for **12 January**, and only an open crash, lost-file or over-limit bug holds it. **The Arch check is skipped**: Sub20 says publicly that Linux is untested. Don't apply to SignPath yet: it asks for a reputation (1 star today). Apply at about 100 stars and two outside write-ups (the Main Agent's figures; SignPath publishes none).
- 2026-12-21: **One post a week from 26 January 2027**, in place of the 17-day calendar (owner): the owner has two 15-minute sittings a week. Any Hacker News text is written by the owner, never drafted: the site bans generated text.
- 2026-12-22: **The inbox runs once a day** (owner), at about 09:07, and at each sitting, in place of every 20 minutes.
- 2026-12-23: **Finish the plan and polish the site** (owner): everything that needs nobody runs now. P5-T1, P5-T2 and P8-T4 are taken, P4-T8 is kept and rewritten as the site's polish, and the check-free bugs in the backlog are side jobs. Features stay after 1.0; tags, posts and the site's deploy stay the owner's.
- 2026-12-23: **AlternativeTo, two newsletters and the blogs come before 1.0** (owner). The repository had 8 visitors in 14 days, so finding people comes first: friends one at a time, places people search, and writers. No posts in Discord servers that don't know the owner. Reddit and Show HN keep their dates.
- 2026-12-24: **The critique's last questions answered** (owner). **P6-T2 closes** as not tried on a real iPhone clip; a clip that fails becomes a bug report. **`docs/research/`** stays on the owner's computer, uncommitted. **`lightningcss` (MPL-2.0) is accepted** as a build tool, as axe-core is for the tests: Vite minifies the window's, Lite's and the site's CSS with it, and it is never shipped or edited. **Y4dd/Sub20#9** was answered on the pull request on 23 December: no features before 1.0, and changes asked for.
- 2026-12-24: **Nothing lands without the reviewer's APPROVE** (owner), the Main Agent's own changes included, apart from `PLAN.md` and `docs/`. A question only the owner can answer goes in Open questions below with a recommended answer; the task waits on its own branch and other work goes on.
- 2026-12-25: **Reddit's calendar changed** (owner): r/software moves to Wednesday 27 January (its rules), r/SideProject is added on 23 February, the look back moves to 4 March, and r/opensource is dropped (it bars projects made with AI). How to post there: `docs/launch/README.md`, "Posting on Reddit".
- 2026-12-29: **Quality first is automatic, with no setting** (owner, on PR 9): when the part kept is already under the limit, try quality 20 first; otherwise go straight to the size. After 1.0, and after a check on more clips. The contributor was asked to make the change or hand it over. Figures: `record.md`, "A set quality first".
- 2026-12-31: **The quality setting stays, and the cutoff may be looser** (owner, on PR 9), which changes the line above: Sub20 decides by itself, the slider stays under Options' More, and the owner would merge the contributor's pull request with that. Still after 1.0. Cutoffs measured the same day: `record.md`, "When to try quality 20 first".
- 2026-12-31: **Quality 20 as one encode, before 1.0** (owner, on PR 9), which changes "after 1.0" in the two lines above: aim for the quality with a bitrate ceiling, so there is no separate try and no cutoff, and the normal retry stays. The slider stays, off by default. The contributor was asked for their opinion first. The Main Agent's proposed cut-off is 7 January, so it can be reviewed and tried before the 12th; later than that, it goes in the first update after. It stays off by default in 1.0: on 101 clips under 10 MB it missed its mark on the GPU and passed on the CPU. Figures: `record.md`, "One encode with a quality cap".
- 2026-12-31: **Ship on 12 January, post a few times, decide on 4 March** (owner), after four agents judged the launch, its reach, its resume value and shelving it. **Before the tag,** as side jobs: a "Report a problem" link in Settings, install steps that mention Smart App Control, and the fix for a cut that leaves no picture. **Accepted for 1.0:** the backlog's other cases where Replace puts an original in the Recycle Bin; they need Replace turned on, and mostly an odd or damaged clip, and the notes name them. **Before the first Reddit post,** one clip finished on someone else's computer, an AMD one if possible. **On 4 March,** by Windows installer downloads and strangers who wrote: 100 or more and 3 or more, go on at this pace; 30 to 99, stop posting and fix only serious bugs; under 30 and nobody, stop promoting and leave it public.
- 2026-12-31: **`docs/launch/` stays on the owner's computer, uncommitted** (owner): the drafts were public, and they are notes for posts the owner writes. Git's history still has them.
- 2027-01-01: **Five more file-safety fixes go into 1.0** (owner), after an unattended run on the server: Replace bins only the file it read; the watch's move to another drive keeps an original that changed meanwhile; a cut that would push a result over its limit is refused; clips waiting on the bench survive a start without their drive; and "Keep only the sound" always keeps the video, also with Replace on. Two more fixes wait until after 1.0, and the run's other findings are in the backlog, "From the server's run".
- 2027-01-01: **A sixth file-safety fix goes into 1.0** (owner): Replace and the watch leave a recording alone while a program has it open for writing. Found while building it: the watch's move to another drive deleted such a recording for good, not into the bin.

---

## Open questions
Every decision waiting on the owner, one line each, deleted once answered: the question, the answer the agent recommends, and the tasks it blocks. For example: `- **Ship without testing in Safari?** *Yes, and say so in the README.* Blocks: P3-T4.`

None waiting.
