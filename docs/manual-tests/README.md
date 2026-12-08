# Manual tests waiting

Checks only the user can do (CLAUDE.md, Project config: `human_checks`). Each one that is waiting has a file here, named after its task: `P1-T1.md`. The folder holds only the waiting ones, so an empty folder (just this README) means nothing is waiting.

- **Written by** the task session that built the task, at build time. The phase file states the checks as part of the task's spec; the runnable script lives here. How a script is written (six steps at most, one setup line, a pass and a failure for every step, must-pass or taste) is under "Manual checks" in [`CLAUDE.md`](../../CLAUDE.md).
- **Queued by** the file's own **Queue** line under its title (`**Queue:** must-pass 1, 2, 3 · taste 4 · blocks none · <where> · 6 min`), which `npm run status` lists. There is no table to keep by hand.
- **Run together:** before the user's test slot, the Main Agent gives one run order across the waiting files, so setup happens once.
- **Results are shorthand** in chat: `P1-T1 pass`, `P1-T1 3 fail: <what happened>`, `P1-T1 taste: <choice>`.
- **Taste expires:** a script with only taste steps that nobody answered 7 days after it was added (its git add date) ships its default. `npm run status` marks it EXPIRED; the Main Agent deletes the script and records "expired, default kept" in the task's section. A script with a must-pass step never expires.
- **On a pass** the result goes into the phase file, the task is marked `[done …]`, and this file is deleted. **On a failure** the file stays until a re-check after the fix passes.
