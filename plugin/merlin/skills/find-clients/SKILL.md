---
name: find-clients
description: Find the member's next fractional clients with Merlin. Use when the user asks who to go after, who is hiring in their function, where to find work, or for a prospect list. Ranks companies with a reason built from facts and the best way in.
---

# Find my next clients

Companies worth the member's time, ranked, each with why it fits and how to get in. Reads only. Spends nothing.

## Tools, in this order

1. `find_clients`: the bundled job. Pass the member's filters if they gave any (function, industry, employees, revenue, hq, limit). It ranks companies that fit the member's ideal client first, and in each group those hiring in the member's function now, then those that hired fractionals in other functions but not theirs yet, each with a reason and the best way in.
2. If the member wants more depth on the list, `search_companies`, `list_open_roles` and `ways_in` (one company at a time) refine it.

## What to show

A ranked list, five by default. For each company:

- Its name, or for a locked company its free facts and id.
- **Why it fits**: the reason line exactly as Merlin gave it.
- The open role, if any: title and the day it was listed. Say "No rate posted" when there is none.
- **Best way in**: the route Merlin returned, or that none is on file yet.

End with one line: which one to start with and the next question ("Prep me for [company]").

## Guardrails

- Pass reasons on as they are. Never add a fact, a fit score or a number Merlin did not give.
- A locked company is never named or guessed. Opening one is the `unlock` tool, which says how many credits it takes first: ask the member before calling it.
- No email or phone numbers here. Each is a separate unlock, which says how many credits it takes and waits for the member's yes.
