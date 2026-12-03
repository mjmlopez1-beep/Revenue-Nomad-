---
name: prep-call
description: Prep the member for a call with a company using Merlin. Use when the user says they have a call, a meeting or an intro with a company, or asks for a brief, background or questions to ask.
---

# Prep a call

One brief for one company, built from what Merlin has and what the member can see. Reads only. Spends nothing.

## Tools, in this order

1. `find_company` only if the member names a company Merlin does not find by name: it needs the full name or website.
2. `prep_meeting` with the company's id, name or domain. It returns the company's facts, each fractional seat (who held it, the role and the rate where the member can see them), people, ways in, open roles, the member's own proposals and pipeline stage there, a rate benchmark and 3 to 5 questions.

## What to show

1. **The company in two lines**: industry, size, revenue, HQ and what it sells, as returned.
2. **Fractional history**: each seat, newest first. Who held it and what it paid only where shown. Where it reads locked, say so and what opening it costs.
3. **People**: who decides, with titles, as far as the member can see.
4. **Your history with them**: pipeline stage and proposals, if any.
5. **What to charge**: the rate band for the seat.
6. **Ways in**: the best route first.
7. **Questions to ask**: the questions returned, as a numbered list. The member picks.

## Guardrails

- Use only what `prep_meeting` returns. No outside facts, no guessed numbers.
- Locked stays locked. A locked company is described by its facts and id and never named. Offer the unlock with its price and wait for a yes before calling `unlock`.
- Never contact anyone. If the member wants a note after the brief, use `draft_outreach`, which only drafts.
