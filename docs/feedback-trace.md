# Owner beta feedback: where each item is guarded

Every item the owner raised in the beta notes of December 3 and 4, 2026, with the test that keeps it fixed. Each row names one test file and one check in it, word for word. `scripts/test-trace.mts` reads this table and fails when a named check is no longer in its file, so a renamed or deleted check shows up at once. When you rename a check, update its row here in the same commit.

Sources: the owner decisions of December 3 (CLAUDE.md, "Product principles"), the owner audit of December 3, and the December 4 beta notes behind the commits fb2-jr (4b53c81), fb2-enrich (b7e66a0), fb2-conn (98367bc), fb2-netw (1fddfca), the integration fixes (d6ebb8c), factfix (5bf77a0), teamup (ba48e9b), logofix (146833f, 87d467f), Warm Paths taps and Clay for contacts (345b404), the loading logo (d86254d) and the test fixes (d73487e).

Format: one row per guard. Column 4 is the test file and column 5 is the exact check name, each in backticks. An item can have more than one row.

## December 3: owner decisions and audit

| Date | Feedback item | Source | Test file | Check |
| --- | --- | --- | --- | --- |
| Dec 3 | A company field suggests as you type: "sale" shows Salesforce, salesforce.com | CLAUDE.md principles | `scripts/test-company-field.mts` | `'sale' suggests Salesforce first, with salesforce.com` |
| Dec 3 | "www.salesforce.com" resolves to the same company | CLAUDE.md principles | `scripts/test-company-field.mts` | `'www.salesforce.com' meets Salesforce` |
| Dec 3 | Never refuse a reasonable entry: a website Merlin does not know is taken | CLAUDE.md principles | `scripts/test-company-field.mts` | `set-up never refuses a website it doesn't know` |
| Dec 3 | A company a member says they worked with is added to Merlin | CLAUDE.md principles | `scripts/test-company-field.mts` | `a company new to Merlin is proposed as an add, with its website` |
| Dec 3 | Show every choice: the function picker has a button for every function | CLAUDE.md principles | `scripts/test-company-field.mts` | `the function question offers every function as a button` |
| Dec 3 | Explain a limit when it applies ("Pick up to 3") | CLAUDE.md principles | `scripts/test-company-field.mts` | `the limit on who is hired before you is said where it applies` |
| Dec 3 | A limit never silently stops a control: the server says it plainly | CLAUDE.md principles | `scripts/test-onboard.mts` | `more than 3 before is refused with a plain message` |
| Dec 3 | Every limit is tested below, at and above it, with its words and reset | CLAUDE.md principles | `scripts/test-limits.mts` | `the guard catches a new limit (a made-up NEW_THING_MAX in a made-up file is not known)` |
| Dec 3 | Activation is designed: the journey asks for the core actions in the owner's order | CLAUDE.md activation | `scripts/test-activation.mts` | `set-up's three and Connect Slack, then the seven in CLAUDE.md's order: network, invite, explore, pipeline, unlock, draft, sent` |
| Dec 3 | Build your ideal client names Claude or ChatGPT, never a model's maker | CLAUDE.md copy | `scripts/test-onboard-audit.mts` | `the member reads Merlin and the apps they connect, never a model's maker` |
| Dec 3 | The ideal client draft is a draft only: the member checks every part | CLAUDE.md copy | `scripts/test-onboard-audit.mts` | `an AI draft keeps values on Merlin's lists (any case, any dash), says what it left out, and names a bare website` |
| Dec 3 | The new design's shell carries its own mark, never the old lockup | Owner audit | `scripts/test-studio.mts` | `owner audit 2026-12-03: the new design's shell is its dark sidebar with its own mark, never the old lockup` |
| Dec 3 | One label on every button that starts joining: Find your way in | Owner audit | `scripts/test-skin.mts` | `the join forms' buttons say Find your way in, like the header's` |
| Dec 3 | Every plan card's button says Find your way in | Owner audit | `scripts/test-skin.mts` | `plans' buttons: every card says Find your way in` |
| Dec 3 | Close is back on Plans as Coming soon, with no price | Owner audit | `scripts/test-audit-signup.mts` | `three cards: Free, Pro, and Close as Coming soon` |
| Dec 3 | No trial features on any plan card | Owner audit | `scripts/test-skin.mts` | `no card mentions the trial's features` |
| Dec 3 | Each plan card adds to the one before | Owner audit | `scripts/test-skin.mts` | `Pro and Close each start from the plan before` |
| Dec 3 | No made-up company in the homepage story | Owner audit | `scripts/test-skin.mts` | `the sample company is made up (Larkspur), never the real one` |
| Dec 5 | Earning reads as earning: Enrich with a +1 credit coin (owner: "just show +1 credit") | Owner | `scripts/test-company-intel.mts` | `a missing fact has Add, with its +1 credit (FactCell)` |
| Dec 3 | A fact not on file reads Not matched yet, never a miss | Owner audit | `scripts/test-company-intel.mts` | `a fact not on file is never a miss: Not on file yet` |
| Dec 3 | Home moves skip recruiter postings | Owner audit | `scripts/test-audit-pages.mts` | `a company whose only open posting is a recruiter has no open role (no hiring signal)` |
| Dec 3 | My Network's Import contacts opens the picker, never the Settings table | Owner audit | `scripts/test-ui3.mts` | `P2.3 Warm Paths' Connect actions open the picker, never the Settings table` |
| Dec 3 | Quality bar: no horizontal scroll on a phone | Owner quality bar | `scripts/test-quality.mts` | `375 px: no horizontal scroll on the main pages` |

## December 4: beta notes

| Date | Feedback item | Source | Test file | Check |
| --- | --- | --- | --- | --- |
| Dec 4 | A journey step ticks only from the member's own action: a company opened free never ticks the credit step | fb2-jr | `scripts/test-journey-fb2.mts` | `Pro: companies opened free never tick the decision maker's email step` |
| Dec 4 | An email bought ticks the credit step and says what changed | fb2-jr | `scripts/test-journey-fb2.mts` | `Pro: an email bought ticks it, and says what changed` |
| Dec 4 | Draft a note opens the draft at once | fb2-jr | `scripts/test-journey-fb2.mts` | `the top button opens the note here, never another page` |
| Dec 4 | Draft a note under no warm path opens the same draft | fb2-jr | `scripts/test-journey-fb2.mts` | `Draft a note in the More menu opens the same note` |
| Dec 4 | Mark as sent ticks the draft step from the live pipeline, no reload | fb2-jr | `scripts/test-journey-fb2.mts` | `Mark as sent ticks the draft and sent steps at once (the live pipeline, no reload)` |
| Dec 4 | Find their email lands on the company's people, where the finder is | fb2-jr | `scripts/test-journey-fb2.mts` | `Home's draft and email steps land on the company with what to do` |
| Dec 4 | Invite step: search by name, members and fractionals not on Merlin | fb2-jr | `scripts/test-journey-fb2.mts` | `search by name, the same people Team up finds` |
| Dec 4 | Invite step: Copy invite, Message on LinkedIn, Open in Gmail only with an address | fb2-jr | `scripts/test-journey-fb2.mts` | `per person: Copy invite, Message on LinkedIn, and Open in Gmail only with an address` |
| Dec 4 | Invite step: your link with Copy, Post it on LinkedIn, Copy the message | fb2-jr | `scripts/test-journey-fb2.mts` | `your invite link: Copy link, Post it on LinkedIn (LinkedIn's share page), Copy a ready message with the link` |
| Dec 4 | The invite step is marked by an invite sent, never by opening the sheet | fb2-jr | `scripts/test-journey-fb2.mts` | `each way used marks the step; opening the sheet does not` |
| Dec 4 | I asked LinkedIn for my data makes the step wait | fb2-jr | `scripts/test-journey-fb2.mts` | `asked under a day ago: the step waits, says so, and the path moves on` |
| Dec 4 | After a day, Home asks for the LinkedIn file with Upload | fb2-jr | `scripts/test-journey-fb2.mts` | `a day on: Home asks for the file with Upload` |
| Dec 4 | One goal line | fb2-jr | `scripts/test-journey-fb2.mts` | `one goal line, the owner's` |
| Dec 4 | Each step says what it gets the member first | fb2-jr | `scripts/test-journey-fb2.mts` | `every step says what it gets the member before the ask` |
| Dec 4 | A done step says what changed from real counts | fb2-jr | `scripts/test-journey-fb2.mts` | `results use real counts only` |
| Dec 4 | The next-step strip sits at the page's own width | fb2-jr | `scripts/test-journey-fb2.mts` | `the strip has no gutter of its own inside the page's` |
| Dec 4 | The invite step says when no email is known | test fixes | `scripts/test-people.mts` | `${f}: Open in Gmail only with an address, "No email on file" otherwise` |
| Dec 4 | Find email shows on every person with no email, Clay connected or not | fb2-enrich | `scripts/test-find-email.mts` | `Clay on, not connected: the button shows, says Find John's email (one label, button audit #16), and opens a sheet` |
| Dec 4 | Find email shows even with Clay off for Merlin | fb2-enrich | `scripts/test-find-email.mts` | `RN_CLAY off for Merlin: the button still shows, the same way` |
| Dec 4 | California people: the button switched off with the reason, never sent | fb2-enrich | `scripts/test-find-email.mts` | `California: the button shows disabled, with the reason beside it, even with Clay connected` |
| Dec 4 | Outside the US and no HQ: switched off with the reason | fb2-enrich | `scripts/test-find-email.mts` | `outside the US and no HQ on file: the same, each with its reason` |
| Dec 4 | An email in the member's own Google contacts shows on the person | fb2-enrich | `scripts/test-find-email.mts` | `Ann's own contacts: John Doe at Acme with his email, from Google, matched to his record` |
| Dec 4 | A Google-known email is never in another member's view | fb2-enrich | `scripts/test-find-email.mts` | `never in Ben's view of the table` |
| Dec 4 | Add it to Merlin earns credits (3 since Dec 23), only on that tap | fb2-enrich | `scripts/test-find-email.mts` | `Ann taps Add it to Merlin: it is added, and earns her 3 credits` |
| Dec 4 | A fellow fractional known from Google is matched by the seat they held | fb2-enrich | `scripts/test-find-email.mts` | `John Fraser: listed apart as a seat holder Ann knows, with the seat's public id and his email` |
| Dec 4 | A seat holder at a California company is never sent to Clay | fb2-enrich | `scripts/test-find-email.mts` | `a seat holder at a California company: never sent to Clay (the server refuses it too)` |
| Dec 4 | Connections: one big card per source, with one switch | fb2-conn | `scripts/test-conn-cards.mts` | `each card: its name, what it gives you in one line, its status, and one switch` |
| Dec 4 | Clay uses the same card and switch as every source | fb2-conn | `scripts/test-conn-cards.mts` | `Clay's card has the same ConnToggle as every source, and no Connect button` |
| Dec 4 | Claude and ChatGPT are two cards, each with its own status | fb2-conn | `scripts/test-conn-cards.mts` | `two cards, each its own status: ChatGPT connected leaves Claude as it was` |
| Dec 4 | Claude Code and Cursor sit under For developers | fb2-conn | `scripts/test-conn-cards.mts` | `Claude Code and Cursor: one line for developers that says what they are for` |
| Dec 4 | Check the connection pulses and polls by itself | fb2-conn | `scripts/test-conn-cards.mts` | `Check the connection is the volt and pulses while it waits; motion respects reduced motion` |
| Dec 4 | LinkedIn: the current download steps | fb2-conn | `scripts/test-conn-cards.mts` | `it says it takes about a day and LinkedIn emails when it is ready` |
| Dec 4 | LinkedIn: matched by profile link, a name only breaks a tie | fb2-conn | `scripts/test-conn-cards.mts` | `one profile link at two companies: the name in the file settles it` |
| Dec 4 | Other contacts files tuck away once Google, LinkedIn and Claude or ChatGPT are on | fb2-conn | `scripts/test-conn-cards.mts` | `hidden once Google, LinkedIn and Claude or ChatGPT are all on, with nothing in it` |
| Dec 4 | Big cards and 44px taps | fb2-conn | `scripts/test-conn-cards.mts` | `big cards: a 52px icon, an 18px name, 92px tall at least; Details is a 44px tap` |
| Dec 4 | Every sheet and dialog opens centered at 720px and wider | fb2-netw | `scripts/test-netw-beta.mts` | `every shared sheet is centered at 720px and up, not only the dialog ones` |
| Dec 4 | Phones keep the bottom sheet | fb2-netw | `scripts/test-netw-beta.mts` | `phones keep the bottom sheet` |
| Dec 4 | Warm Paths says where paths come from, with See every way in | fb2-netw | `scripts/test-netw-beta.mts` | `Warm Paths' strip names each source, connected or Connect, and Every way in says what it counts` |
| Dec 4 | Every locked company is shown in place, never cut short | fb2-netw | `scripts/test-netw-beta.mts` | `the locked companies a way in waits at are all listed in place, never cut at five` |
| Dec 4 | Warm Paths reloads when the member comes back | fb2-netw | `scripts/test-netw-beta.mts` | `Warm Paths reads its list again when the member comes back to the tab` |
| Dec 4 | Every way in: Open free fits | fb2-netw | `scripts/test-netw-beta.mts` | `the short button says Open free in the trial` |
| Dec 4 | Every way in: the right panel wraps | fb2-netw | `scripts/test-netw-beta.mts` | `the side panel's buttons wrap inside it` |
| Dec 4 | Every way in: the plan state shows (Trial: N opens left today) | fb2-netw | `scripts/test-netw-beta.mts` | `Every way in's side panel uses the short button and shows the plan` |
| Dec 4 | The decision maker follows the member's function | fb2-netw | `scripts/test-netw-beta.mts` | `Marketing's head by title takes a Chief Commercial Officer and a CRO` |
| Dec 4 | Never another function's head as the decision maker | fb2-netw | `scripts/test-netw-beta.mts` | `and never falls back to the head of another function on file` |
| Dec 4 | The CEO first at a small company | integration fixes | `scripts/test-netw-beta.mts` | `Marketing at a small company: the CEO first (they hire the fractional), as the company page says` |
| Dec 4 | Network opens on the first tab with something in it | fb2-netw | `scripts/test-netw-beta.mts` | `the page opens on the first list with something in it` |
| Dec 4 | Logos in Next move | fb2-netw | `scripts/test-netw-beta.mts` | `company logos come from the app's one logo (CoLogo)` |
| Dec 4 | Names from web pages: no stray quotes | fb2-netw | `scripts/test-netw-beta.mts` | `a stored name never ends in a quote` |
| Dec 4 | Fix it: a company fact can be put right, and the fixer is told what happens next | factfix | `scripts/test-fact-fix.mts` | `the fix says what happens next` |
| Dec 4 | Other members see the fact as it is and pick between the two | factfix | `scripts/test-fact-fix.mts` | `another member sees the old value, with the fix to pick` |
| Dec 4 | The sheet offers This is right, Fix it and Which is right? | factfix | `scripts/test-fact-fix.mts` | `the sheet offers This is right, Fix it and Which is right?` |
| Dec 4 | Five fixes a UTC day, per member | factfix | `scripts/test-fact-fix.mts` | `another member's day is their own` |
| Dec 4 | Fix it: shown to the fixer now, to everyone once a second member agrees (through the real API) | factfix | `scripts/test-critical.mts` | `now everyone sees SaaS` |
| Dec 4 | Team up and Refer it: search every fractional, members and not | teamup | `scripts/test-teamup.mts` | `members and non-members both come back` |
| Dec 4 | Search by function | teamup | `scripts/test-teamup.mts` | `search by function: CMOs, members and not` |
| Dec 4 | Never a Californian | teamup | `scripts/test-teamup.mts` | `a Californian by his own location: never shown (Cal)` |
| Dec 4 | US seats only | teamup | `scripts/test-teamup.mts` | `outside the US: never shown (Yuri, at a Toronto company Ana opened)` |
| Dec 4 | No email in any search answer | teamup | `scripts/test-teamup.mts` | `no email in any answer` |
| Dec 4 | Merlin sends nothing: the member sends the invite themselves | teamup | `scripts/test-teamup.mts` | `nothing sent: no email, no message` |
| Dec 4 | The inviter hears when the invitee joins | teamup | `scripts/test-teamup.mts` | `the inviter's alert: <Name> joined Merlin. Team up on <Company>.` |
| Dec 4 | Test accounts are out of Peers and search | teamup | `scripts/test-teamup.mts` | `test accounts: never found (Test T., a throwaway inbox, a 'Test Tester' seat)` |
| Dec 4 | Logos: safe SVG icons only | logofix | `scripts/test-company-lock.mts` | `an SVG with an event handler is refused whole: the 32px /favicon.ico instead` |
| Dec 4 | Logos: a favicon sent as octet-stream is typed by its bytes | logofix | `scripts/test-company-lock.mts` | `a /favicon.ico sent as application/octet-stream is read and typed by its bytes: a 32px PNG, used when nothing better exists` |
| Dec 4 | Logos: www and the bare domain are tried for each other | logofix | `scripts/test-company-lock.mts` | `www and the bare domain are each other's twin; any other host has none` |
| Dec 4 | Logos: no 7-day lock-in on a passing failure | logofix | `scripts/test-company-lock.mts` | `a site that times out is a miss that may pass: RETRY_LATER, never written to the volume as a 7-day miss` |
| Dec 4 | Logos from website-builder file hosts the homepage links | logofix | `scripts/test-company-lock.mts` | `a Webflow site's icon its homepage links on cdn.prod.website-files.com is used (the 256px webclip)` |
| Dec 4 | A builder address the homepage never links is refused | logofix | `scripts/test-company-lock.mts` | `a builder address the homepage never links as its icon (only in an <img> or <a>) is refused: no logo, the builder's host never asked` |
| Dec 4 | With a peer on the company view, once a screen | logofix | `scripts/test-peers.mts` | `never twice on one screen: one company page, the old look's record not on it` |
| Dec 4 | Warm Paths: on a phone, a tap opens that company's way in | Warm Paths taps | `scripts/test-warm.mts` | `phone: every company a row button that says it opens (aria-expanded), none open before a tap` |
| Dec 4 | Warm Paths: wider screens show the first company's way in | Warm Paths taps | `scripts/test-warm.mts` | `wider screens: the first company's path shows in the aside before any tap` |
| Dec 4 | Clay for the member's own contacts: only a name and the company's domain go | Clay for contacts | `scripts/test-clay.mts` | `only her name and her company's domain went to Clay` |
| Dec 4 | Clay for contacts: never a California company | Clay for contacts | `scripts/test-clay.mts` | `a contact at a company with its HQ in California: never sent` |
| Dec 4 | Clay for contacts: never outside the US | Clay for contacts | `scripts/test-clay.mts` | `a contact at a company outside the US: never sent` |
| Dec 4 | Clay for contacts: the outcome is the member's alone | Clay for contacts | `scripts/test-clay.mts` | `the outcome is kept for Jordan alone, under k` |
| Dec 4 | Loading screen: the new mark, never the old lockup | loading logo | `scripts/test-studio.mts` | `served: the page's first HTML is the landing page with the new mark in its header, never the old lockup` |
| Dec 4 | The visitor's shell: the new mark on the dark bar | loading logo | `scripts/test-studio.mts` | `the visitor's shell: the landing's own dark bar with the new mark, never the old lockup` |

## December 8: peer growth release (rel18)

| Date | Feedback item | Source | Test file | Check |
| --- | --- | --- | --- | --- |
| Dec 8 | A locked company's email and phone show only Opens with the company, with the lock | rel18 owner list | `scripts/test-people.mts` | `a locked company's email and phone say it opens with the company in words, with the lock, in the head alone: no action, no line under it, never a button of their own` |
| Dec 8 | The person card draws the lock and those words in the head | rel18 owner list | `scripts/test-peergrow.mts` | `the card draws the lock and those words in the head, with no action of its own` |
| Dec 8 | The weekly email has one map line, the tile's counts, only when something is new | rel18 owner list | `scripts/test-peergrow.mts` | `the weekly email's counts are the tile's counts (one buildMap)` |
| Dec 8 | No map line in a week with nothing new on the map | rel18 owner list | `scripts/test-peergrow.mts` | `nothing new on the map, or no map: no map line at all` |
| Dec 8 | Never an invented number in the map line | rel18 owner list | `scripts/test-peergrow.mts` | `never an invented number: new can't exceed the total, and anything that isn't a count is nothing` |
| Dec 8 | Every growth email keeps the compact pine wordmark header | rel18 owner list | `scripts/test-peergrow.mts` | `every growth email: the compact pine wordmark bar, the same as the live release's, and no image` |
| Dec 8 | Sent with Merlin on proposals, contracts and signed copies, with a tagged link | rel18 owner list | `scripts/test-peergrow.mts` | `proposals, contracts and signed copies carry the line, tagged with where it is` |
| Dec 8 | Close members can turn Sent with Merlin off; on other plans the limit is said | rel18 owner list | `scripts/test-peergrow.mts` | `on Free, turning it off is refused, and says it is part of Close` |
| Dec 8 | Admin Health counts visits and sign-ups from Sent with Merlin | rel18 owner list | `scripts/test-peergrow.mts` | `Admin Health shows the visits and sign-ups` |
| Dec 8 | The growth story: stop cold pitching. It was in the growth emails; round 3 of the email look (Dec 22, less text in every email) takes it out of them, and the tile's words keep it | rel18 owner list, then the email look | `scripts/test-peergrow.mts` | `the growth emails leave it out: one line and a button` |
| Dec 8 | The full table stays fast: the growth check on each visit writes nothing when nothing is due | rel18 full suite (burst) | `scripts/test-peergrow.mts` | `a tick with nothing due writes nothing (the state is the same object)` |
| Dec 8 | The map's hourly look writes only when a map moved | rel18 full suite (burst) | `scripts/test-peergrow.mts` | `a second look with no map changed writes nothing` |
| Dec 24 | Companies looking at fractionals is built behind a switch, off by default | Owner's visitors decision | `scripts/test-visitors.mts` | `off by default: every address answers 404, the script is an empty one so a line left on a website is no error there, no table is made and nothing is said of it` |
| Dec 24 | A visitor's internet address is never kept | Owner's visitors decision | `scripts/test-visitors.mts` | `the address is in no table and no file` |
| Dec 24 | Show a company only when the network's owner is that company, or both sources agree | Owner's visitors decision | `scripts/test-visitors.mts` | `a paid answer on its own is counted as unconfirmed and shown to nobody` |
| Dec 24, Dec 30 | Test the best source before costs grow: 100 credits a day, 1,000 a month, all in; 2,000 and 10,000 since Pro names 75 | Owner's visitors decision, then the cost review | `scripts/test-visitors.mts` | `unset, they are 2,000 credits a day and 10,000 a month` |
| Dec 24 | Others see a company only after 3 different fractionals, and never whose pages or how many | Owner's visitors decision, then the outside review | `scripts/test-visitors.mts` | `the third one tells every fractional of that function that it looked, and never at whom or how many` |
| Dec 24 | A Slack alert the moment a company looks, at most one a company a day | Owner's visitors decision | `scripts/test-visitors.mts` | `the same company is told once a day` |
| Dec 24 | A scorecard to judge the test by: different companies, never views | Owner's visitors decision, then the outside review | `scripts/test-visitors.mts` | `the scorecard counts different companies, not views or days` |
| Dec 24 | Merlin's next privacy words for this are out, for everyone once their profile is linked | Owner's visitors decision | `scripts/test-visitors.mts` | `Privacy 1.10 is what names it, and today's version still does: no earlier version does` |
| Dec 24 | Wrong company? hides it for that member | Owner's visitors decision | `scripts/test-visitors.mts` | `Wrong company hides it for that member, and for them alone` |
| Dec 24 | A name needs two sources, or a website on file that points back | Who's looking, outside review | `scripts/test-visitors.mts` | `a provider everyone knows is told by its name, and nothing is paid to ask` |
| Dec 24 | A member's own client never shows under other fractionals, and never alerts | Who's looking, outside review | `scripts/test-visitors.mts` | `a member's own client is never at others for them, now or past` |
| Dec 24 | Nobody else hears of a company where a member holds that seat | Who's looking, outside review | `scripts/test-visitors.mts` | `a company where a member holds that seat is told to nobody else, at others or at their own profile` |
| Dec 24 | Add it opens the Revenue Nomad card in Settings | Who's looking, outside review | `scripts/test-visitors.mts` | `that button opens Settings at the Revenue Nomad card, which is there` |
| Dec 24 | The owner says Right or Wrong of each name, and sees how it was found | Who's looking, outside review | `scripts/test-visitors.mts` | `the owner sees the names, how each was found, and says Right or Wrong` |
| Dec 24 | A week with no name is never said to be one where nobody looked | Who's looking, outside review | `scripts/test-visitors.mts` | `a week with no name is never said to be one where nobody looked` |
| Dec 24 | The page says someone at the company, never its head, and the note never mentions the visit | Who's looking, outside review | `scripts/test-visitors.mts` | `a note that starts there says not to mention the visit, and no other note does` |
| Dec 24 | A card carries why now and the tie the member has | Who's looking, outside review | `scripts/test-visitors.mts` | `a card says its size and place, that it is hiring, and the tie the member has there, each once` |
| Dec 25 | On Free a company that looked is described, never named | Who's looking, owner | `scripts/test-visitors.mts` | `Free: the answer has no name, website, id or first letters of a company the member doesn't have open` |
| Dec 25 | What is said of it never fits only a few companies | Who's looking, owner | `scripts/test-visitors.mts` | `what is said of a company with no name fits 5 on Merlin or more: one freight company's open role isn't said, builders have no state, and a law firm among four is only a company` |
| Dec 25, Dec 30 | 75 names a month on Pro (50 until Dec 30), 200 on Ultra | Who's looking, owner | `scripts/test-visitors.mts` | `past the month's 75, the latest visitors have the names, and the rest show as on Free` |
| Dec 25 | What one member's visitors may cost in a month | Who's looking, owner | `scripts/test-visitors.mts` | `a month's paid answers for one member stop at 60 credits on Free, 1,950 on Pro and the trial, 5,200 on Ultra: past it only the free source is asked` |
| Dec 24 | A hotel, a guest network or a shared office is never the company | Who's looking, outside review | `scripts/test-visitors.mts` | `a hotel Merlin has on file is not the company that looked: its guests are on its network` |
| Dec 24 | The reader is left out of the 3 | Who's looking, outside review | `scripts/test-visitors.mts` | `the reader is left out: a company at them and 2 others is not at 3 others` |
| Dec 24 | Others hear once a day, so nobody can watch it move | Who's looking, outside review | `scripts/test-visitors.mts` | `what happened today reaches others tomorrow, so nobody can watch it move` |
| Dec 24 | No company is told to more than 10 members as one that looked at others | Who's looking, outside review | `scripts/test-visitors.mts` | `one company is told to 10 members at most as one that looked at others, and those keep it; the 12 it looked at took none of the ten` |
| Dec 24 | The site's words say that others may be told, and who serves the script | Who's looking, outside review | `scripts/test-visitors.mts` | `they name everything that is kept: what others are told and from which saved list, who acted and until when, and the day a place was last heard from` |
| Dec 24 | A closed account's totals go at once | Who's looking, outside review | `scripts/test-visitors.mts` | `closing an account takes its profile's days, its websites and all it was told, at once` |
| Dec 24 | A company looked at you is a switch in Notifications | Who's looking, outside review | `scripts/test-visitors.mts` | `A company looked at you is a switch in Notifications, for Slack, the bell and email` |
| Dec 24 | Two votes, or the owner, settle a wrong company for everyone, and Undo puts it back | Who's looking, outside review | `scripts/test-visitors.mts` | `two votes settle it for everyone, and a new visit is not kept` |
| Dec 24 | Read your pricing only on the day it happened | Who's looking, outside review | `scripts/test-visitors.mts` | `pricing is said of the day it was read, on the page and in the alert` |
| Dec 24 | One evening is one visit | Who's looking, outside review | `scripts/test-visitors.mts` | `one person opening a page 20 times is one visit, not 20` |
| Dec 24 | Two tests before Merlin turns this on: 30 people at work, then 90 days | Who's looking, outside review | `scripts/test-visitors.mts` | `test 1: 30 people at work, 9 in 10 names right; test 2: 90 days, the share named and who acted` |
| Dec 25 | A function's list shows only when 10 other members in it have a place that counts, else one list over every function | Who's looking, privacy review | `scripts/test-visitors.mts` | `a function's list needs 10 other members in it with a place that counts; with 9 its members read the one over every function, and with 9 over every function nobody reads any` |
| Dec 25 | A company that reached 3 is saved with its day and no member, and shows until then whoever leaves | Who's looking, privacy review | `scripts/test-visitors.mts` | `a company that reached 3 shows until its day, though all three of them are gone, and then goes` |
| Dec 25 | What one member does today moves nothing that others are told today | Who's looking, privacy review | `scripts/test-visitors.mts` | `nothing one member does moves what others are told that day: a win nobody else knows of, a place switched on or off, a profile taken away, an account closed` |
| Dec 25 | A changed function counts after 7 days, a first one at once | Who's looking, privacy review | `scripts/test-visitors.mts` | `a first function counts at once, a changed one from the 7th day, and 100 changes in half a second show one list` |
| Dec 25 | Another member's private win never empties a member's own page | Who's looking, privacy review | `scripts/test-visitors.mts` | `another member's private win, case or unconfirmed seat never takes a company off a member's own page; a seat on file does; at others each of them hides it` |
| Dec 25 | A visit to a member's own profile is always told, and takes none of the ten places | Who's looking, privacy review | `scripts/test-visitors.mts` | `an eleventh is told of a company that looked at their own profile, always, and not of it at others` |
| Dec 25 | The admin's download leaves out who was told what | Who's looking, privacy review | `scripts/test-visitors.mts` | `the admin's download never says who was told that a company looked, or when; the rest of the alert log stays` |
| Dec 25 | Nothing turns on before the privacy policy that names it is in force | Who's looking, privacy review | `scripts/test-visitors.mts` | `the switch alone turns nothing on until the policy that names it is in force` |
| Dec 25 | A locked company's place in the list says nothing of its name | Who's looking, privacy review | `scripts/test-visitors.mts` | `a locked company's place in either list says nothing of its name: they come after the named ones, in no order of their names or websites` |
| Dec 25 | The line on a website never makes its page wait for Merlin | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `the line asks Merlin for its script only once the page has loaded, once, with whose site it is; a page that is already there is asked at once` |
| Dec 25 | Wrong company? can be taken back at any time | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `what a member hid is listed for them alone, with a way to show it again that nobody else can use` |
| Dec 25 | One member's tap alone never hides a company from others | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `one member's tap alone hides a company from nobody else, the owner's tap on their own page included` |
| Dec 25 | A company counts once, though its name went after 60 days | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `a name that comes back is wrong or right as before, on the owner's list to be changed, and counted once` |
| Dec 25 | The number of companies leaves out wrong names and keeps those a member left behind | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `a wrong name is no company in the count: the owner's word, or two members'` |
| Dec 25 | The limit on credits is all in: a network's kind is asked about within it | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `it is all in: networks are asked about within it, never on top` |
| Dec 25 | A mistyped website can be put right by its member | Who's looking, cost and abuse review | `scripts/test-visitors.mts` | `a website typed wrong can be put right by its own member, in the same place, until it was heard from` |
| Dec 25 | A sale note, a funding round, a page's label or what a firm does never comes in as a company | Only companies on the list | `scripts/test-investor-follow.mts` | `a sale note, a round and a line are marked as what they are, and no buyer is held` |
| Dec 25 | A name that only looks like one of those stays whole | Only companies on the list | `scripts/test-investor-follow.mts` | `names that only look like it stay whole` |
| Dec 25 | A name read better is never told as a new deal | Only companies on the list | `scripts/test-investor-follow.mts` | `a company that did join the page since is news, and it alone` |
| Dec 25 | Add takes a member's own company as they typed it | Only companies on the list | `scripts/test-names-aside.mts` | `the switch off or on, a member's own company is taken as they typed it` |
| Dec 25 | The buyer in a sale note is never shown as the company | Only companies on the list | `scripts/test-names-aside.mts` | `  one a member holds a seat at, whose link is the buyer's: it stays, and the buyer's name is not put on it` |
| Dec 25 | A row with the company's own website and something on it takes the company's name | Only companies on the list | `scripts/test-names-aside.mts` | `a label with the company's own website and a member's seat takes the company's name in place` |
| Dec 25 | Nothing on file changes until the switch, and a second start changes nothing | Only companies on the list | `scripts/test-names-aside.mts` | `a second start changes nothing, to the byte` |
| Dec 25 | Taking the switch away brings every row back | Only companies on the list | `scripts/test-names-aside.mts` | `the switch taken away: the same rows under the same names as before it` |
| Dec 25 | What was paid for a row with nothing on it is given back once | Only companies on the list | `scripts/test-names-aside.mts` | `  and gives nothing back a second time` |
| Dec 25 | Admin: Rows that are not companies, by kind | Only companies on the list | `scripts/test-names-admin.mts` | `the numbers are those of the start's log line` |
| Dec 25 | Keep it, for good | Only companies on the list | `scripts/test-names-admin.mts` | `the next start keeps what was kept, and nothing else` |
| Dec 25 | Nothing on file costs nothing, on every plan | Only companies on the list | `scripts/test-empty-rows.mts` | `only empty ones: nothing is spent` |
| Dec 25 | A row that gets its first fact later costs 3 credits again | Only companies on the list | `scripts/test-empty-rows.mts` | `  the next tap, at its price, costs 3 credits` |
| Dec 25 | A list never leads with rows that have nothing on file | Only companies on the list | `scripts/test-empty-rows.mts` | `a search never puts one before a company with something on file` |
| Dec 28 | Who's looking opens on the last 14 days, the most days first | Who's looking, version 2 | `scripts/test-look2.mts` | `the page opens on the last 14 days, the most days first` |
| Dec 28 | Days, never visits, and one row a company | Who's looking, version 2 | `scripts/test-look2.mts` | `a row counts days, never how often: two pages on one day are one` |
| Dec 28 | Counts and rows always agree | Who's looking, version 2 | `scripts/test-look2.mts` | `the headline counts the rows shown, companies and people apart` |
| Dec 28 | A member new for 12 days never reads it as nobody came | Who's looking, version 2 | `scripts/test-look2.mts` | `a member new for less than the time picked is told since when, and not once it is past` |
| Dec 28 | On Free, dots and kind only, and no name in anything sent | Who's looking, version 2 | `scripts/test-look2.mts` | `Free: the locked company's name and website are in nothing the server sent, and in no picture's address` |
| Dec 28 | Warm path and Fits me stay off Free | Who's looking, version 2 | `scripts/test-look2.mts` | `Fits me and Warm path are not on Free at all, and Fits me needs an ideal client` |
| Dec 28 | A reader of a private link is named to its maker alone | Who's looking, version 2 | `scripts/test-look2.mts` | `another member's link reaches nobody` |
| Dec 28 | Naming a reader never uses one of the month's 50 | Who's looking, version 2 | `scripts/test-look2.mts` | `opening a link takes none of the month's names` |
| Dec 28 | Add all to targets: at most 25, with one Undo | Who's looking, version 2 | `scripts/test-look2.mts` | `Add all adds 25 and one Undo takes out all of them, and leaves the target that was there before` |
| Dec 28 | A website alone is enough, and so is having no Revenue Nomad profile yet | Who's looking, version 2 | `scripts/test-look2.mts` | `a website alone is enough: the line to paste, and what the website is built with` |
| Dec 28 | A forwarded link never says the first reader read it | Who's looking, version 2, outside review | `scripts/test-look2.mts` | `a forwarded link never puts the name on someone else's reading, in the row or in the company` |
| Dec 28 | Opening Home uses up no name and no place for a company at others | Who's looking, version 2, outside review | `scripts/test-visitors.mts` | `opening Home takes no place and no name for a company that looked at others` |
| Dec 28 | Hide, then Show again, never gives a name past the month's limit | Who's looking, version 2, outside review | `scripts/test-visitors.mts` | `shown again, it is still named, and the month never holds more than 75 names` |
| Dec 28 | A hidden frame of a member's page never reports another website's visitors | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `inside a frame on some other website the line sends nothing, so that website's visitors are never counted as this one's` |
| Dec 28 | Nobody adds a company's website as their own | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `a website of a company on file is asked about by the company's name, in any form, a page inside it and a change to it too, and nothing is added before the answer` |
| Dec 28 | A company on file later stops the line, and the member is told | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `a website whose company comes on file later stops there: nobody is looked up, what was found stays, and the member is told which company it is` |
| Dec 28 | One member never uses up everyone's credits | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `a flood of visits in one day stops at that member's day, 390 credits, far from everyone's` |
| Dec 28 | Do Not Track is read before anything is loaded | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `with Do Not Track or Global Privacy Control on, or inside a frame, the line never asks Merlin for its script` |
| Dec 28 | A page on Carrd or Squarespace is taken | Who's looking, own websites, outside review | `scripts/test-visitors.mts` | `a page at a well-known website builder is a member's own website, whether or not the builder is a company on file` |
| Dec 28 | A forwarded reader's day is not the company's | Who's looking, own websites, outside review | `scripts/test-look2.mts` | `a day someone else opened the link is no day of the company's: not in its number, its dots or the chart, and still in what it says` |
| Dec 30 | The button is Explore network, never Add 10 people | People Claude found | `scripts/test-warm2-pages.mts` | `the sheet: what it is, what to do, and who` |
| Dec 30 | A button that opens their network never drops anybody | People Claude found | `scripts/test-warm2-pages.mts` | `all removed: the button says so and never offers the network, and both can still come back` |
| Dec 30 | Explore network takes you to a relevant screen | People Claude found | `scripts/test-warm2-pages.mts` | `Explore network: the sheet is gone, the page is their map, in view, with the focus on it` |
