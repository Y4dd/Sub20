# Phase 1: The critique

**Status:** see `PLAN.md`. **Depends on:** Phase 0 (the browser driver for screenshots and flows, `check` green). **Read first:** `CLAUDE.md` (Interface decisions, Engine decisions), [`../architecture.md`](../architecture.md)

## Goal
Evaluate the whole app before 1.0, across performance, usability and UI, feature completeness and code quality, as ranked findings the owner picks from in one sitting. Serves priority 1.

## In scope
Measuring and reviewing the desktop app (window and engine) on this machine and on the mock; Lite only where a finding is shared. Each review writes `docs/critique/<area>.md`: findings ranked by how much a user would feel them, each with evidence (a number, a screenshot, file:line), the fix in a line and its size (S/M/L). The site is out: it had four critique rounds in November.

## Out of scope
Fixing anything (Phase 2 does, from the owner's picks), new features beyond naming them, changing settled decisions (`docs/plans/README.md`, "Settled") without flagging them as such.

---

## Tasks

**Order:** wave 1: T1, T2, T4, T5. Wave 2: T3 (needs T1). Wave 3: T6 (needs T2–T5). Check budget: 20 of 30 minutes.

### P1-T1: DESIGN.md from the shipped app
**Depends on:** none. **Model:** Opus.

Record the app's design system as it is, with the `impeccable` skill's documenter: tokens from `src/app.css`, type, radii by role, the trim bracket's uses, one-primary-button and copy rules, from the Interface decisions in `CLAUDE.md` (link, don't copy them). This is the reference the UI critique and every later UI task judge against.

**Acceptance.** Automated: none beyond `check`. Manual (the owner): taste, 5 min, reading it: "is this the app's look?".

### P1-T2: Performance
**Depends on:** none. **Model:** Opus.

Measure, on this machine, with numbers in `docs/plans/record.md`: launch to usable window; window CPU idle and while compressing; memory with a 30- and a 200-video drop; filmstrip time; preview seek; encode time per encoder against plain FFmpeg with the same flags; detection time at startup. Rank what a user would feel. Never touch the owner's real settings (a test copy with its own identifier).

**Acceptance.** Automated: the measuring scripts are committed and rerunnable. Manual: none.

### P1-T3: Usability, UI and UX
**Depends on:** P1-T1. **Model:** Opus.

An `impeccable` critique of the window on the mock, through the browser driver: first run, empty state, adding, trimming, compressing, the finished clip and Cut, errors (`?noffmpeg`, a refused plan), Settings, Options, History, keyboard only, both schemes, 1180×780 and 900×620, and an axe pass. Screenshots in the findings.

**Acceptance.** Automated: the axe pass and flows run as specs. Manual: none (taste comes in T6).

### P1-T4: Feature completeness
**Depends on:** none. **Model:** Opus.

What someone sending clips to Discord needs that Sub20 doesn't do, or does halfway: clip sources (OBS, Medal, Steam, phones), Discord's flows, `docs/backlog.md` (plan 6), Lite's gaps, what similar tools offer, from their public feature descriptions only: never another project's source, and no mention of the project that inspired Sub20. Rank by how many users it would reach, and mark what 1.0 needs versus what can follow.

**Acceptance.** Automated: none. Manual: none.

### P1-T5: Code quality and reliability
**Depends on:** none. **Model:** Opus.

A whole-repo audit (`ponytail:ponytail-audit` or equal): bugs, what loses a file or saves one over the limit, untested risky code left after Phase 0, error paths, security of the shell's commands, slow paths, what to delete. Each finding with file:line and a failure scenario.

**Acceptance.** Automated: none. Manual: none.

### P1-T6: The owner's pick
**Depends on:** P1-T2, P1-T3, P1-T4, P1-T5. **Model:** Opus.

Merge the four files into one ranked list on one page, at most about 20 items, each with its size and the area. The owner picks up to 8 for Phase 2; the rest go to `docs/backlog.md` with their source.

**Acceptance.** Automated: none. Manual (the owner): taste, 15 min, picking. Default if unanswered for 7 days: the top 8 by rank.

---

## Open questions
- None yet.
