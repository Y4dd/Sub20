# Backlog

Work found along the way that no phase holds yet: audit findings past a phase's three fix tasks, flaky tests, ideas. Each entry: **a bold title** (source, date), then what and why in a few lines. The next phase's planning reads this; check-free entries are what idle workers and nightly `/goal` runs take. Delete an entry in the commit that does it.

**Unpicked from the Phase 1 pick list** (P1-T6, owner, 2026-12-09; numbers are `docs/critique/pick.md`'s).
- **16. Filmstrips two at a time** (`performance.md` 5): a 200-video drop takes about two minutes. Settled: `THUMBS_AT_ONCE = 2`. S.
- **17. SVT-AV1 lands at 60–69% on 2560×1600 clips** (`performance.md` 3, `record.md`): an upward retry would be a new rule; the strict loop only retries downward. M.
- **18. No notice when a manual batch finishes** (`features.md` 7). S.
- **19. The plan row and dock wrap badly at 900×620** (`ui.md` 9, 12). S. The plan row (9) → #3.
- **21. Write the as-built design differences into CLAUDE.md** (`ui.md`, "as built"): documentation only; the owner's call on each.

**The address on a subdomain** (plan 5's 5.4, set aside again by the owner, 2026-12-09): `sub20.amjad.sh` in place of `y4dd.github.io/Sub20`. Moving restarts search indexing.

**Plan 6, after 1.0** (archived `docs/plans/6-after-1.0.md`, 2026-12-08). Read there for detail; each becomes a task only when a phase takes it.
- **Package managers** (6.1): winget, Scoop, Flathub, AUR, one at a time.
- **Smaller things asked for or left over** (6.4).
- **New features** (6.5), with **words in one place** (3.7: the window's strings in one module, ready for translation; no behaviour change).
- **Lite: VP9, and cutting a result** (CLAUDE.md, "Not in Lite yet").

**Gaps from the kickoff audit** (gap audit, 2026-12-08), not in Phase 0:

**From the Phase 1 critique, not on the pick list** (P1-T6, 2026-12-08). Each line names its finding in `docs/critique/`, which has the evidence and the fix. The pick list's unpicked items join these once the owner answers.
- **SVT-AV1 can land far under on its first try** (`performance.md` 4; record.md, "A first aim for the CPU encoders"): it never misses, but lands at 60 to 69% on some clips (the 2560×1600 recordings, the aim trainer, `game.mp4` at 10 MB), giving quality away. A first aim over the plan would risk misses; it may need a per-clip estimate instead. M.
- **A dragged handle seeks on every pointer move** (`performance.md` 7): far seeks take about 300 ms on a hard clip; show the filmstrip's frame while dragging. M, a taste round.
- **Small window things** (`ui.md` 13, 17). Fixed on 2026-12-09, with specs: `ui.md` 10 (the dock shows the count and bar, no second percentage), 14 (the download error ends at its cause) and 15 (the `<aside>` is named, and the profiles form a radio group). Left, because each needs a design choice:
  - no help entry on the main screen: where the link goes (the empty state or the title bar) is a taste call;
  - the size picker covering the left handle: it needs a new placement;
  - the empty bracket's 11px radius: which role in `DESIGN.md` it takes (the Phase 2 audit's radii fix may settle it).

  S each.
- **Cut as the primary action while the result's handles are moved** (`ui.md` 11). Settled: text links for actions. S.
- **Undo for Remove, Clear finished and deleting a profile** (`ui.md` 16). M.
- **Editing beyond one trim** (`features.md` 3–5): already in plan 6's 6.4 and 6.5 above. The finding adds evidence from Medal and Discord's clip editor.
- **Paste to add** (`features.md` 6): Ctrl+V adds the files on the clipboard. M.
- **Steam's recordings** (`features.md` 8). Settled: no Steam watch. Say "export first" in the guide if asked. S.
- **A spoiler toggle** (`features.md` 11), if the Discord sitting confirms the `SPOILER_` prefix. S. The finding's other small things (GIF, the Windows 11 verb, Send to) are in plan 6 above.

**From the Phase 2 audit** (P2-T9, 2026-12-09; [`docs/critique/audit-phase-2.md`](critique/audit-phase-2.md)). Its P2 findings (1–3) and its radii (4) are proposed as two fix tasks; if one isn't taken, its findings come back here. These are its other P3s:
- **The empty bracket animates its width on drag-over** (audit 5) → #5.
- **A middle-cut name can show a gap before its tail** (audit 6): up to a character's width of the head's box, left by `text-overflow`. Only script can close it (measure, then cut); leaving it is reasonable. S.

**Flaky: `a_watched_clip_is_encoded_below_normal_priority` on Windows CI** (2026-12-09, run 48297305086 on 94fdc0b, a scripts-only commit): "manual-priority ended before it was seen running; seen watched [6], manual []". The manual job can finish between two samples of the priority check on a fast runner. Make the manual clip long enough, or the check sample more often, so it is seen running. S.
