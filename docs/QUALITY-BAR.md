# Merlin quality bar: the owner's checklist

Every screen, every state and every tap is held to these ten criteria. A screen passes only when every line below
passes, on desktop (1440 wide) and on phone (iPhone 13, 390 wide). "State" means each of: first visit with nothing
yet, some data, lots of data, locked or on a lower plan, loading, error, and after the action is done.

The owner judges like a first-time member who has never been told how anything works. If a line needs explaining,
it fails.

## 1. Intuitive with no explanation

- [ ] Within 3 seconds a new member can say what the screen is for and what to tap first.
- [ ] Every control looks like what it does: a button looks tappable, a link looks like a link, a card that looks
      tappable opens something.
- [ ] Every label says the outcome, not the mechanism ("Find your warm intros", not "Connect source").
- [ ] Every chip, badge, color and icon is self-evident or has a short hint on hover and tap.
- [ ] No step asks the member to know something the screen didn't tell them.

## 2. Every word earns its place, in the member's language

- [ ] No sentence that could be cut without losing meaning. One idea per line.
- [ ] Words a fractional operator uses (clients, seats, warm intros, decision makers, target companies),
      never internal terms (records, entities, credits math, signals, tokens).
- [ ] Specific beats vague: "Merlin found 1 target company" beats "Something new".
- [ ] No em dashes. No AI words (AI, Claude, Clay, LLM, model, GPT) in member-facing text except where a member
      connects their own tool. The app speaks as Merlin, never "we".
- [ ] No invented numbers. Every number on screen comes from real data or the plan rules.
- [ ] No stale copy: nothing says "pick a company" once the member has picked one.

## 3. No dead ends

- [ ] Every empty state says why it's empty and gives one button that fixes it.
- [ ] Every error says what happened and what to do next, with a button.
- [ ] Every link and route resolves (no 404 from inside the app; the 404 page itself leads home).
- [ ] Every "find", "connect", "add" or "draft" promise on screen has a working way to do it on that screen or one tap away.
- [ ] Locked things say what unlocks them and offer that action.

## 4. One design system

- [ ] Buttons: one primary style, one secondary, one quiet. Same size, radius and casing everywhere.
      At most one primary button per card or panel.
- [ ] Type: one family for UI, one for display headings. At most 4 sizes on a screen. No mixed fonts in one block.
- [ ] Spacing on the 4px grid; consistent padding inside cards; nothing touching an edge or another element.
- [ ] Colors only from the tokens in docs/design-system.md. Status colors mean the same thing everywhere.
- [ ] Logos load for every company that has a site; a clean initial tile when they don't. No broken images.
- [ ] Alignment: columns line up, headers sit on the same baseline, no stray borders or lines.
- [ ] The bar to meet: Apple, Linear, Notion.

## 5. Fast, with accurate state

- [ ] A tap responds within 100 ms (pressed state, spinner or optimistic change). No double submits: a button
      that saves is disabled while saving.
- [ ] Pages show content within 1 second on a normal connection; skeletons, not blank screens.
- [ ] After any action every place that shows that fact updates without a reload (checklists, counts, badges, Home).
- [ ] Done states are true: a step shows done only when it really is done, and shows done as soon as it is.
- [ ] No console errors, no hydration warnings, no failed requests on any screen.

## 6. Logic matches the member's journey

- [ ] Order of steps follows what a fractional actually does: define who you want, find them, find a way in,
      reach out, win, deliver.
- [ ] The next step is always the most obvious thing on the screen.
- [ ] Data entered once (ICP, function, rate, go-to-market motion) is used everywhere it matters and never asked twice.
- [ ] Doing a step from any screen counts (picking a company in Crystal Ball completes "pick a company" on Home).

## 7. Real value and next actions

- [ ] Every screen gives the member something they couldn't get elsewhere, or a clear action toward a client.
- [ ] Every record (company, person, seat) ends in an action: follow, find a way in, draft a note, add to pipeline.
- [ ] Recommendations say why ("Hiring a fractional CMO, Series B, your function").

## 8. Honesty and privacy

- [ ] Nothing is sent without the member's tap. No auto-send, no bulk send.
- [ ] California people: name and email hidden. Public names on US seats only. Opt-outs respected.
- [ ] LinkedIn never named as a data source on public pages. No export.
- [ ] Plans and prices on screen match lib/billing/rules.ts exactly. "Coming soon" where a thing isn't live.

## 9. Brand and conversion

- [ ] Public pages look premium and on-brand, and the next tap toward sign-up is the most visible thing.
- [ ] The recommended plan stands out. Every upgrade prompt says what the member gets, in one line.
- [ ] Owner-written lines are kept exactly (hero, "Your next Fractional client is looking for you.", "Real rates, shared.").

## 10. Catch it first

- [ ] Every screen above has been opened, in every state, on desktop and phone, and every control tapped,
      before the owner sees it.
- [ ] Each fix gets an automated check so it can't come back (scripts/test-bar.mts plus the suites in test-all.sh).

## How it's checked

| Check | Automated by |
|---|---|
| Em dashes, AI words, "we", "Connect your network" (never "Connect your contacts") | scripts/test-copy.mts in the source; scripts/test-bar.mts on screen. Both read one set of rules, scripts/copyRules.mts |
| Console errors, page errors and hydration warnings; failed requests (4xx and 5xx, except a signed-out page's 401s); broken images; internal links that 404; horizontal scroll; buttons outside the system (.m-btn, .btn, .mk-btn) or off its sizes (36, 44, 48 tall, 10px corners, 12 on the landing, weight 600, no capitals); fonts outside the brand's (Plus Jakarta Sans, Geist Mono, Young Serif in the wordmark only); empty states with no button; phone targets under 44 by 44; words cut off; controls drawn over each other | scripts/test-bar.mts (serve suite "bar"): every public page and every page in the signed-in navigation, for Free, Pro, the trial and a member not set up yet, at 1440 and 390 |
| Accessibility | journey suite (axe) |
| Privacy rules | california, leaders, names, rates-credits suites |
| Prices | prices, billing, skin suites |
| Everything else | The screen-by-screen audit ledger in docs/audit/, redone before every big release |
