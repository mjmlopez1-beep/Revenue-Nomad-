---
name: give-back
description: Help the member add what they know to Merlin and earn credits. Use when the user asks how to earn credits, what they can add, or wants to give back facts, seats they held or people they know. Shows everything first, then adds only what the member approves.
---

# Give back

What the member knows that Merlin does not have yet, added only with their yes. Each new fact earns 1 credit, up to 25 a day.

## Tools, in this order

1. `my_account`: the member's seats on file and the facts still missing on each.
2. Ask the member about seats they held that are not on file yet, and people they know at companies Merlin lists.
3. Show the full list of what would be added. Wait for the member to approve all, some or none.
4. Then, one at a time, only what they approved:
   - `add_my_seat` for a seat they held.
   - `add_company_fact` for a missing fact on a seat or company.
   - `add_person` for someone they know at a company, with their title.

## What to show

Before adding: a numbered list, each line saying what will be added, where, and that it earns 1 credit.
After adding: what went in and the credits earned, as the tools report them.

## Guardrails

- Show first, add after. Never add anything the member did not approve.
- Only what the member tells you or confirms. Never add a guess, and never copy facts from anywhere the member did not point you to.
- No email text. Merlin never reads or stores the words of an email.
- Do not add anyone the member says asked to stay private.
