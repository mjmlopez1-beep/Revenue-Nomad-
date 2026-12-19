---
name: what-to-charge
description: Tell the member what to charge for a fractional seat using Merlin's rate benchmarks, against their own rate. Use when the user asks what to charge, what a seat pays, whether their rate is right, or how to price a proposal.
---

# What to charge

What a fractional seat pays, by function and company size, set against the member's own rate. Reads only. Spends nothing.

## Tools, in this order

1. `my_account`: the member's own rate and function, if they saved them.
2. `rate_benchmarks` with the function (the member's, or the one they ask about) and, when known, the company's revenue band.
3. If a company is named, `get_company` or `prep_meeting` for its revenue band and any posted rate on an open role.

## What to show

- The band for the seat as Merlin returned it, with how many seats it rests on when Merlin says so.
- The member's own rate, and where it sits in that band: below, inside or above.
- A suggested range for this company, taken from the band only, with one sentence on why (company size, seat type, a posted rate).

## Guardrails

- No invented numbers. If the band is thin or missing, say so and do not fill the gap.
- A posted rate is quoted only when the open role has one. Otherwise say "No rate posted".
- Never share another member's rate. Benchmarks are pooled.
