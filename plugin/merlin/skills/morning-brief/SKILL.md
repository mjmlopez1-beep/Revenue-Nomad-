---
name: morning-brief
description: Run the member's Merlin morning brief. Use when the user asks for their morning brief, what to do today, what is new, or starts the day with Merlin. Reads today's moves, the pipeline, this week's changes and new roles, then picks three moves.
---

# Merlin morning brief

A short start to the member's day from Merlin: what is due, what changed, and the three moves worth making first. Reads only. Spends nothing.

## Tools, in this order

1. `todays_moves`: each move with why now and the facts a note may use.
2. `my_pipeline`: deals by stage and the follow-ups due today or overdue.
3. `weekly_changes`: the last 7 days at companies the member follows and in their saved searches.
4. `list_open_roles` with `since_days: 1` (or 7 on a Monday): new open roles in the member's function.

If a tool is switched off or not offered, skip it and say so in one line.

## What to show

- **Due today**: follow-ups from `my_pipeline`, one line each (company, stage, the next step).
- **What changed**: the counts from `weekly_changes`, then up to five items, newest first.
- **New roles**: up to five, each with its title, function, the company's free facts and the day it was listed.
- **Your three moves**: pick three from all of the above. For each: what to do, why now (from the facts returned), and the one Merlin question that does it next, for example "Prep me for my call with [company]" or "Draft outreach to [company]".

Keep it to one screen. Lead with the moves if the member asks for "just the moves".

## Guardrails

- Use only what the tools return. Never add a fact, a name or a number.
- A locked company is described by its free facts and its id. Never guess its name.
- Never unlock anything here. If a move needs an unlock, say what it costs and wait for the member's yes.
- Nothing is sent. Drafts are for the member to send themselves.
