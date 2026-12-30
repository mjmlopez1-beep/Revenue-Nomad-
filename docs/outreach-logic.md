# Outreach logic

Owner decision, Dec 14 2026: the old drafter read like spam ("Clear Skye came up for me this week. When a SaaS
company is past $5M, Sales is usually what needs an owner next. Worth 20 minutes next week?"). Merlin is about
relevance and a better experience for both sides, never cold shots in the dark. Every note Merlin drafts now tells
one short, true story that the company would see as a logical fit, or Merlin does not draft it.

One engine writes every outreach note: `lib/outreachStory.ts`. It is pure (no I/O), so the app, the server's moves,
workflows and the connector all share it.

## Where notes are drafted (all on the one engine)

| Surface | Code | How it reaches the engine |
| --- | --- | --- |
| Home "Your moves today", Crystal Ball, Hiring now, Companies, Seats, People, the company page's Your way in | `lib/moves.ts` `buildMove` / `buyerNoteMove` put `Move.story`; `lib/moveNote.ts` `draftNote` | the note sheet `app/post/MoveNote.tsx` |
| Person card, Warm Paths, My Network, the relationship map (Targets and Paths) | `app/post/ui3/PersonCard.tsx` `personNote` -> `personNoteMove({ story })` | the same note sheet |
| The warm note to someone the member knows | `lib/warmNote.ts` (the tie on file only: opening and recall) | the engine's opening line |
| Paths route steps (write to them yourself, and the follow-up) | `lib/paths/ways.ts` `stepsOfDraft` | `storyNote` and `followUpNote` |
| Home "Needs you today" follow-ups, the pipeline, the deal drawer | `lib/pipelineNote.ts` `draftFollowUp` | `followUpStory` for a note with no reply yet |
| Workflows' Draft a note step | `lib/workflows/steps.ts` `stepDraft` | `storyNote` |
| The connector's `draft_outreach` and `todays_moves` | `lib/mcp/jobs.ts`, `lib/mcp/tools.ts` | `storyNote`, through `draftNote` |
| The old look's Your way in (`app/post/network/Network.tsx`) | `noteFor` | a warm ask with no claim in it |

Peer notes (a seat holder, an invite to connect, a referral partner) are not outreach to a company and keep their
own templates, with the same banned phrases kept out.

## Inputs: only what Merlin has on file

Company side (`companyStory(c, row, fn)` from the member's own record of the company):

- industry, size, revenue, HQ region
- functions it hired fractionals for, and when (a seat's function and start)
- each seat's why, hours, start and end
- open roles: title, listed date, posted rate and hours
- leadership change: a leader its website listed for a function is gone (Crystal Ball's departure, with its day)
- a seat ending (its end month ahead) or a year in (started 12 months ago and still going)
- growth on file: headcount grew (Crystal Ball's headcount, with the numbers), full-time sales roles posted
- a raise on file (SEC Form D, its month)
- decision makers with titles, warm paths, members who held seats there (the way in)

Member side (`Me.proof`, from the member's own record, private to them):

- their function and how they describe themselves
- their past seats: function, the client's industry, size and revenue
- Evidence Bank case studies that are ready, with a result (only with Evidence Bank open on their plan)
- their voice (`my_voice`) when saved, applied after the engine writes
- their warm tie to the recipient (dated facts only: lib/warmNote.ts)
- the past clients most like this company: same industry, same size band, same revenue band, ranked

Nothing else. No Gmail message text and no LinkedIn message words are ever read.

## What a note may say (owner, 2026-12-14)

A note may state only:

1. **What is public.** An open role a posting shows (the demand scan, or a posting link on file), a leadership change
   on the company's own site, a raise, headcount growth, sales roles posted.
2. **What the member knows first-hand.** Their own proof, and how they know the person. A note to the member's own
   contact never reads cold: "It's been a while since we last met" (a meeting), "It's been a while since we last
   spoke" (an email or message), "We overlapped at X" (a company both were at), and for a bare connection "We're
   connected on LinkedIn but have never properly talked, so I wanted to introduce myself" (or "We've never properly
   talked..." for a contacts file row). Never a date or a count.

Facts from the exchange decide who, when and which angle, but never appear in the note: a seat's end month, a seat's
hours or rate, a past fractional hire (its year and function), who held a seat, an open role only a member reported.
These triggers are `isPrivate` in lib/outreachStory.ts (seatEnding, seatYear, pastHire, and any trigger flagged
`private`). A connection's date is never said.

When every reason to write is private, the note gives none: "I'm a fractional VP Sales, and I've worked with SaaS
companies your size. Would part-time help with pipeline or forecasting be useful right now?" With no trigger at all, the gate
offers the one-tap fixes.

The member's private panel ("What this note rests on") still shows every fact the draft rests on. Private ones sit
under "Shown to you only. The note never mentions these." One item per seat (its hours ride on it), and the warm path
named ("Morgan is in your LinkedIn connections").

The outreach-story suite fuzzes 400 made-up worlds and fails if any note or follow-up states a seat end, hours, a
rate, a holder, a past hire's year or function, a member-reported role, or a connection date.

## The story: 4 short parts, under 110 words

1. **Why you, why now.** One specific, true trigger the way a person writes it: "I saw you're looking for a fractional
   CRO.", "Congrats on your raise in October." Only a public trigger is stated; see "What a note may say". A leader gone
   from a page is asked about ("Is someone leading sales for you right now?"), never stated.
   Never "came up for me", "I came across", "I noticed", or anything that sounds like watching them.
   Never Merlin or a data source.
   It must still be true on the day the note is written: a role that is open by the one rule (lib/openNow.ts openRoleNow),
   and a raise, a leader gone, growth or sales hiring no older than FUNDING_NEW_DAYS (`isNews`), with its day on file.
   Otherwise the note gives no reason.
2. **Why me.** Who the member is and their closest true proof in one sentence: "I'm a fractional sales leader, and I've
   worked with SaaS companies your size." Or a result from the Evidence Bank, with the client's name only where the
   member shows it. "Companies" takes two of them. Work in another function is named. Never the word "seat".
3. **The bridge.** One question about the work: "Is pipeline or forecasting the first thing you'd want fixed?" Never a
   guess or a claim about what companies like theirs need. Left out of an ask for an introduction.
4. **The ask.** "Happy to share how I'd spend the first 30 days. Do you have 20 minutes this week?" For a full-time role:
   "I could cover the role part-time while you hire." Never the hours on file.

A short voice says why now and who they are in one sentence ("I saw you're hiring a VP Sales, and I'm a fractional CRO.").

A real warm path leads the note: "Sam Ortiz suggested I reach out" only once an intro was made; otherwise
"We both know Sam Ortiz". To someone the member knows, the warm opener leads it (see "What a note may say"), never a date or a count.

Every sentence carries the ids of the facts it rests on (`StoryLine.cites`). The suite builds drafts from a fact
list and checks each sentence cites one.

## The ladder: never refuse (owner, Dec 15, 2026)

Every member gets a first note. Merlin works down from the richest data to the plainest, each rung a little less
personal (`Story.rung`), and never refuses:

1. A matching case study, or past seats at a similar company (same industry or size).
2. Any past seat in the member's function ("I've done this twice before."), with no industry or size claimed.
3. The member's role and the hiring signal at the company alone (the trigger, the bridge and the ask).
4. The plainest facts on file: the company and the member's function, for a short note.

Below rung 1 the sheet offers "Add a past seat" under the note, as an optional improvement, never a blocker. No fix
ever points at a page that is not out yet (the Evidence Bank is Coming soon in production). With no recipient on file
the note opens "Hi there,".

At a locked company nothing is drafted, and its name never appears: the sheet explains the unlock instead. That is the
one gate left.

## The recipient

Picked by role match to the member's function (a CRO or VP Sales for a Sales fractional), then who hired a seat,
then a decision maker. For a posting with no name on file, the note goes to the hiring manager by role ("The hiring
manager for the VP Sales role"). Never "Whoever the posting names". No pronouns: names, or they and them.

## Angles and follow-ups

When the data supports it, two angles: trigger-led (the moment first) and proof-led (the result first). The member
picks one and edits it.

A follow-up ("Sent 14 days ago") adds one new, true thing: a trigger that came after the note, or a proof point the
first note did not use. Never "just checking in", "bumping this" or "touch base". With nothing new on file, Merlin
says so and offers to follow the company and wait for a signal.

## Rules

- Merlin drafts, the member sends. Nothing is sent without their tap.
- No em dashes. No AI or tool words. Sentence case.
- California names stay hidden. A locked company's name is never in a note.
- The connector's `draft_outreach` keeps its name and inputs; only what it answers changed.
- Tests: `scripts/test-outreach-story.mts`.
