# Launch drafts and calendar

Drafted 2026-12-09 for P4-T3 (plan 5's 5.7 and 5.8), against the app as of 0.9.6. **Nothing here has been posted.** You read each draft (about 20 minutes, over two sittings) and post on the calendar's days. Everything is written in your voice, first person, as a person and not as an advert; change anything that doesn't sound like you, and cut any line about you that isn't true.

[`beta-post.md`](beta-post.md) comes before all of this, for the beta in Phase 3, so it isn't on the calendar.

## Before you post anything

1. Search every file for `[[`. Each is a placeholder that something unfinished fills in. **None may be left when you post.**
2. For a Reddit, AlternativeTo or Product Hunt draft, read that place's rules the week you post and fill in its Rules block. They weren't read for these drafts: those sites refused automated access, and rules read now would be stale by the day you post anyway. The Hacker News and awesome-list rules were read on 2026-12-09 and are quoted in their files, each with its link.
3. Reread the facts against the app as released: a draft is only as true as the build it describes.

| Placeholder | What fills it | Comes from |
| --- | --- | --- |
| `[[WRITE-UP]]` | the address of the page on hitting an exact file size with hardware encoders | P4-T2. Don't post the Show HN until it exists |
| `[[ARCH]]` | wording about Linux: until the Arch pass, the drafts say "Windows and Linux" as the README does, and nothing stronger | P3-T6's Arch pass: say "checked on Arch" only after it, and delete the marker either way |
| `[[RULES]]` | the place's rule on self-promotion, quoted, with the date you read it and a link | you, the week you post |
| `[[METRIC]]`, `[[ORDER]]` | a number about the repository, and where a line sorts in a list | GitHub, or `npm run stats` once P4-T4 has built it; the list itself, that day |
| `[[BEFORE MB]]`, `[[AFTER MB]]`, `[[TITLE]]` | the sizes and the time in the demo | P4-T5's animation |
| `[[GAME]]`, `[[CLIP FACT]]`, `[[OWNER]]` | what only you can say: the game, a clip's real figures, your own reason | you |

The site's address is `https://y4dd.github.io/Sub20/` for 1.0 (owner, 2026-12-09), and is written into the drafts.

## What no draft says

- Anything about signing. 1.0 ships unsigned (owner, 2026-12-09), and signing comes in a 1.0.x if it is granted. The one place it appears is the Show HN file's "If asked" list, as the answer to someone who asks why Windows warns.
- That Intel, AMD or VAAPI encoders are verified. The posts say only NVIDIA's encoder was tried, and that the CPU takes over when an encoder fails.
- That there is a macOS desktop app. There isn't (0.9.3 was the last).
- Anything Phase 5's gate holds back, including the planner's WebAssembly build, so the engineering drafts leave it out.
- Another project as Sub20's inspiration, or as what it follows or derives from. The README's one Licence line is the only mention, by your decision. If someone asks, point at that line; don't bring it up.
- A promise of how often releases come (owner, 2026-12-09: none is promised).
- A number that isn't in `docs/plans/record.md` or `CLAUDE.md`, or a quote nobody gave. Each draft lists its figures and where they come from in a comment at the top. Two figures are from generated clips and the drafts say so: the hour of 1080p60, and the test clip behind the 24.7 s and 18.2 s.

## The posts

| File | Where | Audience |
| --- | --- | --- |
| [show-hn.md](show-hn.md) | Hacker News | engineers: how a size target is hit |
| [reddit-rust.md](reddit-rust.md) | r/rust | how the engine is built |
| [reddit-sveltejs.md](reddit-sveltejs.md) | r/sveltejs | a Svelte 5 app that drives a Rust engine |
| [reddit-tauri.md](reddit-tauri.md) | r/tauri | what a real Tauri 2 app ran into |
| [reddit-opensource.md](reddit-opensource.md) | r/opensource | MIT, what is bundled and how |
| [reddit-software.md](reddit-software.md) | r/software | people who need the job done |
| [reddit-coolgithubprojects.md](reddit-coolgithubprojects.md) | r/coolgithubprojects | a short repository post |
| [reddit-discordapp.md](reddit-discordapp.md) | r/discordapp | people hitting the upload limit |
| [reddit-game-communities.md](reddit-game-communities.md) | the games you play | a template, one community at a time |
| [alternativeto.md](alternativeto.md) | AlternativeTo | people comparing tools |
| [product-hunt.md](product-hunt.md) | Product Hunt | a maker launch |
| [awesome-svelte.md](awesome-svelte.md) | pull request | a good fit |
| [awesome-rust.md](awesome-rust.md) | pull request | only once the repository has the stars or downloads the list asks for |
| [awesome-ffmpeg.md](awesome-ffmpeg.md) | pull request | an unclear fit; read the file first |
| [awesome-tauri.md](awesome-tauri.md) | none | the list no longer takes applications |
| [video-pc.md](video-pc.md) | short video | the PC script (the phone videos are dropped) |

## The calendar

Day 0 is the day 1.0.0 is published, and the calendar assumes it is a **Monday**, so that **day 1 is a Tuesday**: Show HN goes on a Tuesday, Wednesday or Thursday, in the morning in the US (plan 5). The weekdays below are for that start. If you publish on another day, move the whole calendar until day 1 is a Tuesday, Wednesday or Thursday, and then keep weekends empty by moving any post that lands on one to the Monday after it, and everything after it by the same distance. Different audiences go on different days, and one community a day at most: you answer every comment on the day, and one person can't do that for two threads at once.

Rules for every post:

- Read the rules first, and follow them over anything written here.
- Never ask anyone to upvote or comment. Hacker News says so in its Show HN page.
- A post that is removed isn't posted again. Read the reason and ask the moderators.
- Write what happened under each entry, including the quiet ones: it is what the first month's routine (P4-T4) is planned from.

### Day 0 (Monday): publish 1.0.0

Publish the release. Install it from the release page, and update a 0.9.x install to it. Check the site shows it. No post today.

What happened:

### Day 1 (Tuesday): Show HN

[show-hn.md](show-hn.md). The morning in the US. Stay in the thread all day.

What happened:

### Day 2 (Wednesday): r/rust

[reddit-rust.md](reddit-rust.md).

What happened:

### Day 3 (Thursday): r/sveltejs

[reddit-sveltejs.md](reddit-sveltejs.md).

What happened:

### Day 4 (Friday): r/tauri

[reddit-tauri.md](reddit-tauri.md).

What happened:

### Days 5 and 6 (the weekend): nothing

Answer what came in; fix what people found.

What happened:

### Day 7 (Monday): AlternativeTo, and the awesome-svelte pull request

[alternativeto.md](alternativeto.md) and [awesome-svelte.md](awesome-svelte.md). Neither needs a thread kept open, so this is a quiet day on purpose.

What happened:

### Day 8 (Tuesday): the short video

[video-pc.md](video-pc.md), on the accounts you made for it. It reuses the demo animation, which P4-T5 makes before day 0.

What happened:

### Day 9 (Wednesday): r/opensource

[reddit-opensource.md](reddit-opensource.md).

What happened:

### Day 10 (Thursday): r/software, and the awesome-rust pull request if it qualifies

[reddit-software.md](reddit-software.md). [awesome-rust.md](awesome-rust.md) only if the repository meets the list's bar by then, and say with what number (`[[METRIC]]`).

What happened:

### Day 11 (Friday): r/coolgithubprojects

[reddit-coolgithubprojects.md](reddit-coolgithubprojects.md).

What happened:

### Days 12 and 13 (the weekend): nothing

What happened:

### Day 14 (Monday): r/discordapp

[reddit-discordapp.md](reddit-discordapp.md). This is the audience with the problem, so it goes after the engineers have found the bugs.

What happened:

### Day 15 (Tuesday): one game community

[reddit-game-communities.md](reddit-game-communities.md), for the game you play most. One only: a second waits until this one has gone quiet.

What happened:

### Day 16 (Wednesday): Product Hunt

[product-hunt.md](product-hunt.md). Its own rules first (not read here: the site refused automated access).

What happened:

### Day 17 (Thursday): look back

No post. Read what people asked, answer what is left, and decide what the first month's routine (P4-T4) should cover. [awesome-ffmpeg.md](awesome-ffmpeg.md) is here too, if you decided it fits.

What happened:

## The links

- Repository: `https://github.com/Y4dd/Sub20`
- Latest release: `https://github.com/Y4dd/Sub20/releases/latest`
- Site: `https://y4dd.github.io/Sub20/`
