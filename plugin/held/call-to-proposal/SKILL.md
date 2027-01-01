---
name: call-to-proposal
description: Turn a sales call into a proposal draft in Merlin. Use when the user asks to write a proposal from a call, a Granola meeting or their notes. Drafts, matches case studies and moves the deal, then stops before anything is sent.
---

# Call to proposal

From a call to a proposal draft in Merlin, ready for the member to read. Close plan and the trial. Nothing is sent.

## Tools, in this order

1. `list_granola_calls`: the member's recent calls, if Granola is connected. Ask which call if more than one fits. Without Granola, ask the member to paste their notes.
2. `draft_proposal_from_call` with the call (or the pasted notes) and the company. It writes a draft in Proposals in the member's template and voice.
3. `match_evidence` for the same company: the member's closest case studies. Offer to add the closest one or two.
4. `update_pipeline`: move the deal to Proposal, after the member says yes.

Stop there. Show the draft and what it still needs (`get_proposal`).

## What to show

- The draft's title, the scope and the pricing options as saved.
- What it still needs before it can go, from `get_proposal`.
- The case studies matched, in words, with the client hidden unless the member named it.
- The pipeline change, once made.

## Guardrails

- Never call `send_proposal_for_signature` or `send_document_for_signature` in this job. Sending is the member's own step, and it asks first every time.
- Pricing comes from the member: their template, their rate, or what was agreed on the call. Never invent a price.
- Merlin never reads email text. Use the call or the notes the member gives.
