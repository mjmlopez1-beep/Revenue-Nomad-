# Signal matrix: two high-intent opportunities a day, for every function

Owner goal (Dec 18, 2026): every member, whatever their function, gets at least 2 high-intent opportunities a day. Merlin supports 17 functions. Today the signals are mostly sales and marketing shaped, plus open roles, and real fractional listings are scarce (about 21 a month outside one talent network).

This is Phase 1: an audit of what exists, the matrix of what should exist, a coverage measurement that runs on production, and a ranked plan. Nothing members see changes in this phase. No member is named here: only counts by function.

The code that goes with it:

- `lib/radar/coverage.ts` `dailyCoverage(seed, state, nowMs)`: today's high-intent opportunities per member and per function, with the same selection Today and Crystal Ball use. Pure and read-only.
- `lib/radar/matrix.ts`: the matrix below as data (`SIGNALS`, `matrixByFunction`) and the gap ranking (`rankGaps`).
- `scripts/audit-signal-coverage.mts`: prints counts only. Safe to run on production data.
- `scripts/test-signal-coverage.mts` (suite `signal-coverage`): a made-up seed with members in every function.

## 1. What exists today

### 1.1 Crystal Ball's signal kinds

Every kind is detected in `lib/radar/signals.ts` (`detectSignals` for events, `standingSignals` for states still true today), filtered and scored per member in `lib/radar/match.ts` (`matchWhy`, `scoreFor`), with priors from `lib/radar/predict.ts`.

| Kind | What happened | Source | Schedule and daily cap | Functions it maps to, and how | Best band |
|---|---|---|---|---|---|
| `role` | An open fractional or interim role | Fractional job boards (fractionaljobs.io, findfractionaljobs.com RSS, freehire.me with a key) and companies' public ATS feeds (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio, Breezy, Teamtailor) | Weekly scan, Monday 12:00 UTC; at most 60 roles a scan (`MAX_ROLES`), 400 feeds a run (`FEEDS_PER_RUN`), 150 discoveries a run | The member's own function only (`sig.fn === p.fn`), the role's function read from its title (`functionOf`) | High always (`ROLE_P` 1 x fit) |
| `seat` | A fractional seat ended | Member contributions (end month or Ended) | When a member records it | Own function | High (`SEAT_P` 0.85); x0.35 when it went full-time |
| `adjacent` | A fractional leader hired in another function | Member contributions and the seat scan | When the seat comes in; re-surfaced once when its window opens | Every function except the hire's own, through the 16 transition rules (`RULES`) or the propensity fallback; thin-prior functions lifted at most to Medium (`thinLift`) | High only on a strong rule with the team page read (Marketing, Finance, RevOps, People in practice) |
| `departure` | A leader gone from the company's own team page | Leadership pages (`lib/leaders`) | Daily 06:00 UTC, 400 companies (`DAILY_BATCH`), homepage plus up to 5 pages and 6 guessed paths each; re-read after 30 or 90 days | Own function, any function the title reads as; CEO and founders are dropped (`classifyTitle`) | High (0.55, `SIGNAL_PRIORS.departure`) |
| `funding` | Raised money, $1M or more | SEC EDGAR Form D (`lib/funding`), with `RN_FUNDING=1` | Daily 06:00 UTC, up to 200 filing documents a run, 5 days of indexes; news for 90 days; at most 3 history raises a member a run | Finance 0.35, Marketing 0.3, Sales 0.3; every other function 0.08 (Low, never sent) | High for those three |
| `sales-build` | First full-time AE, SDR or BDR roles posted, or a jump | Public ATS feeds (counts only) | With the weekly scan | Sales 0.35, RevOps 0.2; a jump also People and Enablement 0.15 | High for Sales once the team page is read |
| `team-build` | A burst of full-time hires in a function | Public ATS feeds (counts only) | With the weekly scan | Marketing, Technology, Finance, People, Customer Success (`TEAM_PRIORS`) | Medium |
| `arrival` | A new full-time leader on the team page | Leadership pages | Daily, as `departure` | Sales arrival: RevOps 0.25, Enablement 0.15; Marketing arrival: RevOps 0.15 | High for RevOps once the team page is read |
| `headcount` | Size band rose | Company facts, noted daily by the radar run | Daily | People only (rule 9) | High once the team page is read |
| `gap` | No leader of the function on a recent team page | Leadership pages | Daily | Finance, Marketing, Sales, Technology, Operations, People (`GAP_FUNCTIONS`) where the stage's share is 10% or more | Medium (never High, capped) |
| `tenure` | A fractional seat reached 12 or 19 months | Member contributions | Calendar | Own function | Medium (0.18, 0.12) |
| `rehire` | A fractional seat ended 3 to 24 months ago | Member contributions | Calendar | Own function (0.15), or a function a rule names after it | Medium |

Other jobs that feed the signals without being one: About texts (daily 09:00 UTC, 500 companies: who a company sells to, its model and motion, read for the ideal client fit), the website finder (daily 03:00 UTC, about 300 companies), own sites (daily 04:00 UTC, 200 fractionals' firm sites, for their published email only).

### 1.2 What members' own tools and contributions add

| Source | What it does for signals today |
|---|---|
| Seats members add, end months, facts | The `adjacent`, `seat`, `tenure` and `rehire` kinds, and the ideal client fit (industry, size, revenue, how it sells) |
| "A full-time leader is in place" reports (`State.leaderReports`) | Cut signals: a full-time leader of the member's function holds a signal under Medium (`FT_PENALTY`, `FT_CAP`) |
| Google (Calendar, Contacts, Gmail metadata) | Warmth: ranks companies where the member knows someone higher (`warmthMultiplier`, up to 1.6x). Never makes a signal |
| LinkedIn connections file, contacts file | Warm paths and Today's "way in". Never makes a signal |
| Granola | Meeting notes for drafts and proposals, and finding fractionals in the member's network (`lib/fractionalSignals.ts`). Never a company signal |
| Pods | Pod-mates' contacts as warm paths, when both agree. Never a company signal |
| Career feed roles, full-time included (`State.careerRoles`) | Each role with its function, a leader flag and the posting's cues (first hire, reports to the CEO or founders). Read by the company page's read (`lib/read`). **No Crystal Ball kind reads it** |

### 1.3 Scoring: what "high intent" is today

- Score = likelihood x timing x fit, with penalties (`scoreFor`). Bands: High at 0.25 or more, Medium at 0.10, Low under that, nothing under 0.015 (`HIGH_AT`, `MEDIUM_AT`, `SCORE_FLOOR`).
- Caps: a full-time leader of the member's function known there holds `departure`, `seat`, `adjacent`, `tenure`, `rehire`, `arrival`, `team-build` and `headcount` under Medium. A company whose team page nobody read in 90 days holds `adjacent`, `sales-build`, `tenure`, `rehire`, `arrival`, `team-build` and `headcount` under High. `gap` is never High.
- Age: a signal keeps its band for 30 days, is at most Medium to 90 days, then Low (`bandByAge`).
- The morning run (`lib/radar/index.ts`): High and Medium events not sent before, at most 5 companies a day (`RADAR_DAY_MAX`). When fewer than 2 companies come from events, the strongest standing states fill the day to 2, with the why-now "Still a good time:" (`pickDaily`). A company is not repeated within 30 days unless something new happened.
- Today's moves (`lib/movesView.ts`, `lib/moves.ts pickMoves`): the top 3 companies of that day's list (1 on Free), an open role in the member's function first, then the best way in, then the band. Crystal Ball's list is the same rows with Today's moves on top (`crystalList`).

### 1.4 Why non-GTM functions starve (findings)

1. Only three kinds reach High for every function: an open role, an ended seat and a leader departure. Open roles are scarce, ended seats depend on members, and departures only show for leaders team pages list (mostly C-level: Sales, Marketing, Finance, Technology, Operations, People, Product, Legal).
2. Funding is High for Finance, Marketing and Sales only. For the other 13 functions a raise scores 0.08: Low, never sent.
3. The kinds built for other functions (`team-build`, `tenure`, `rehire`, `gap`) top out at Medium. `arrival` and `headcount` reach High only for RevOps and People, and only where the team page was read.
4. The team page read is a master switch: without it, most kinds are capped under High. Coverage of leadership page reads is worth tracking with this audit.
5. Members whose function is Other, who have none on file, or who have no ideal client get nothing at all: `matchWhy` returns nothing for them. They are counted under "Not ready".
6. An open role first seen before the run's 7-day look-back, never sent to a member who already has Crystal Ball history, comes back only on a thin day (fewer than 2 companies from events). The made-up seed shows it: one Sales member's supply is 3 high-intent companies, today shows 1.
7. The biggest unused asset is `State.careerRoles`: full-time roles in every function, with a leader flag and cues, already fetched every week. No Crystal Ball kind reads it.

## 2. The matrix

Rows are the 17 functions. "Have" means a Crystal Ball kind reads it and can reach the member; "partial" means the data is read or kept but no signal reaches this function, or only below Medium; "missing" means neither. Signal ids are explained in the catalogue (2.2). The same rows are in `lib/radar/matrix.ts`, and `scripts/test-signal-coverage.mts` checks them (every source permitted, no licensed dataset, every kind real).

### 2.1 By function

| Function | Precursors of a fractional need | Have, can reach High | Have, Medium or warming only | Partial | Missing |
|---|---|---|---|---|---|
| Sales | Founder still selling, first AE and SDR hires, a raise, a sales leader leaving, PE ownership, a marketing leader hired first | `open-role`, `ended-seat`, `leader-departure`, `funding`, `sales-build` | `adjacent-hire`, `leader-gap`, `tenure`, `rehire` | `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `pe-portfolio-add`, `partner-program` |
| Marketing | A raise, a technical founder's first GTM hire, a CMO leaving, a launch, PE ownership | `open-role`, `ended-seat`, `adjacent-hire`, `leader-departure`, `funding` | `team-build`, `leader-gap`, `tenure`, `rehire` | `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `pe-portfolio-add`, `newsroom-events` |
| RevOps | A new sales leader, a sales hiring push, a CRM move, marketing that can't be traced to revenue | `open-role`, `ended-seat`, `adjacent-hire`, `leader-arrival` | `sales-build`, `tenure`, `rehire` | `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `gtm-ai-build`, `platform-migration`, `plg-motion` |
| Customer Success | A CS team being hired, first CS manager seats, renewals and retention roles, a new CRO or CEO | `open-role`, `ended-seat` | `team-build`, `tenure`, `rehire` | `adjacent-hire`, `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `first-managers`, `leader-change-all` |
| Partnerships | A partner program or marketplace listing, a first partner manager, a new CRO | `open-role`, `ended-seat` | `tenure`, `rehire` | `adjacent-hire`, `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `leader-change-all`, `newsroom-events`, `partner-program` |
| Growth | A move to self-serve or a free trial, growth and lifecycle roles, a raise | `open-role`, `ended-seat` | `adjacent-hire`, `tenure`, `rehire` | `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `plg-motion`, `case-study-client`, `member-need`, `connection-moved` | `leader-change-all` |
| Product Marketing | A product launch or new line, a pricing change, a new CPO, positioning roles | `open-role`, `ended-seat` | `tenure`, `rehire` | `adjacent-hire`, `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `newsroom-events`, `case-study-client`, `member-need`, `connection-moved` | `leader-change-all`, `plg-motion` |
| Enablement | A sales hiring push, first sales managers, a new sales leader | `open-role`, `ended-seat` | `adjacent-hire`, `leader-arrival`, `tenure`, `rehire` | `leader-departure`, `funding`, `sales-build`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `rapid-hiring`, `first-managers`, `gtm-ai-build`, `newsroom-events` |
| AI GTM | First GTM engineer or AI SDR roles, automation in GTM postings, an AI-titled seat at $20M+ | `open-role`, `ended-seat` | `adjacent-hire`, `tenure`, `rehire` | `leader-departure`, `funding`, `leader-seat-posted`, `first-seats-posted`, `gtm-ai-build`, `case-study-client`, `member-need`, `connection-moved` | none |
| Technology | A CTO or technical founder leaving, a platform migration, a first security review (SOC 2, ISO 27001), an engineering team being hired | `open-role`, `ended-seat`, `leader-departure` | `adjacent-hire`, `team-build`, `leader-gap`, `tenure`, `rehire` | `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `newsroom-events`, `trust-compliance`, `platform-migration` |
| Finance | Fundraising, a second raise, an acquisition, controller or FP&A hiring with no CFO, investor reporting, PE ownership, an ERP project | `open-role`, `ended-seat`, `adjacent-hire`, `leader-departure`, `funding` | `team-build`, `leader-gap`, `tenure`, `rehire` | `leader-seat-posted`, `first-seats-posted`, `second-raise`, `case-study-client`, `member-need`, `connection-moved` | `rapid-hiring`, `pe-portfolio-add`, `newsroom-events`, `regulated-exposure`, `platform-migration` |
| Operations | Multi-location or new country expansion, an acquisition, a CEO change, rapid hiring, an ops leader gap, PE ownership | `open-role`, `ended-seat`, `leader-departure` | `adjacent-hire`, `leader-gap`, `tenure`, `rehire` | `funding`, `leader-seat-posted`, `first-seats-posted`, `leader-change-all`, `case-study-client`, `member-need`, `connection-moved` | `rapid-hiring`, `first-managers`, `pe-portfolio-add`, `newsroom-events`, `regulated-exposure`, `platform-migration` |
| People | Rapid hiring, crossing 25 to 50 people, the first management layer, restructuring, PE ownership | `open-role`, `ended-seat`, `adjacent-hire`, `leader-departure`, `headcount` | `team-build`, `leader-gap`, `tenure`, `rehire` | `funding`, `sales-build`, `leader-seat-posted`, `first-seats-posted`, `rapid-hiring`, `case-study-client`, `member-need`, `connection-moved` | `first-managers`, `pe-portfolio-add`, `newsroom-events` |
| Product | First PM or designer hired by a founder, a CPO leaving, a launch, a new CEO | `open-role`, `ended-seat`, `leader-departure` | `tenure`, `rehire` | `adjacent-hire`, `funding`, `leader-seat-posted`, `first-seats-posted`, `leader-change-all`, `case-study-client`, `member-need`, `connection-moved` | `newsroom-events` |
| Legal | Regulatory exposure, international expansion, an acquisition, contract and compliance hiring with no counsel, a first security review | `open-role`, `ended-seat`, `leader-departure` | `adjacent-hire`, `tenure`, `rehire` | `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `newsroom-events`, `trust-compliance`, `regulated-exposure` |
| Executive | A CEO or founder change, PE ownership, an acquisition, a chief of staff or integrator search | `open-role`, `ended-seat` | `tenure`, `rehire` | `adjacent-hire`, `funding`, `leader-seat-posted`, `first-seats-posted`, `case-study-client`, `member-need`, `connection-moved` | `leader-departure`, `leader-change-all`, `pe-portfolio-add`, `newsroom-events` |
| Other | None: Crystal Ball has no function to match | none | none | none | none |

Status per signal per function comes from `lib/radar/matrix.ts` (`SIGNALS`, `matrixByFunction()`). "Have" means the detector runs today and the function is named by its rule or prior. "Partial" means the data is collected but the function only gets the generic prior, or the detector covers a subset (for example team pages only for the functions we read). "Missing" means no detector and no data.

Counts per function (have / partial / missing, out of 29 signals; a signal that does not apply to a function is left out):

| Function | Have | Partial | Missing |
|---|---|---|---|
| Sales | 9 | 5 | 2 |
| Marketing | 9 | 5 | 2 |
| RevOps | 7 | 7 | 3 |
| Customer Success | 5 | 8 | 2 |
| Partnerships | 4 | 8 | 3 |
| Growth | 5 | 8 | 1 |
| Product Marketing | 4 | 9 | 2 |
| Enablement | 6 | 8 | 4 |
| AI GTM | 5 | 8 | 0 |
| Technology | 8 | 6 | 3 |
| Finance | 9 | 6 | 5 |
| Operations | 7 | 7 | 6 |
| People | 9 | 8 | 3 |
| Product | 5 | 8 | 1 |
| Legal | 6 | 6 | 3 |
| Executive | 4 | 7 | 4 |
| Other | 0 | 0 | 0 |

The weakest functions for High-capable signals are Executive (open role and ended seat only), Partnerships and Product Marketing (four each). Legal reaches High only through roles, ended seats and departures.

### 2.2 Signal catalogue

Every source below is public and permitted, or contributed by members. None uses Apollo, ZoomInfo, Crunchbase or purchased contact data (`BANNED_SOURCES` in `lib/radar/matrix.ts`, checked by the suite). All crawling goes through `lib/about/fetch.ts`, which honors robots.txt. Rules decide first; a model is asked only when the rules leave a case ambiguous, and never invents a fact.

| Signal | Source | Needs | Today | Detector | High-intent threshold | Requests a day |
|---|---|---|---|---|---|---|
| `open-role`: Open fractional or interim role in the function | Fractional job boards, Careers / ATS feeds | public web | have (`role`) | Rules: the weekly scan's work signal (fractional, interim, part-time leadership) and the title's function | Still listed on its last read, posted in the last 60 days: always High (ROLE_P) | 60 |
| `ended-seat`: A fractional seat in the function just ended | Member contributions | peer | have (`seat`) | A member records the end month or Ended | Ended in the last 6 months, not to a full-time hire: High (SEAT_P) | 0 |
| `adjacent-hire`: A fractional leader hired in a function that usually comes first | Member contributions, Fractional websites | peer | have (`adjacent`) | The research's 16 transition rules by stage and ownership, moved by Merlin's own transitions | Inside the rule's window, the team page read: High only on a strong rule; a thin-prior function at most Medium | 0 |
| `leader-departure`: A leader of the function gone from the company's own team page | Leadership pages | public web | have (`departure`) | Rules: the same team page read OK twice, the title's function and level | Gone in the last 2 months, no full-time replacement on the page: High (0.55) | 2800 |
| `funding`: Raised money (SEC Form D, $1M or more) | SEC EDGAR | public web | have (`funding`) | Rules: the day's Form D index, matched by name and place, a fund or merger left out | In the last 6 months: High for Finance, Marketing and Sales; Low for the rest (never sent) | 200 |
| `sales-build`: First full-time sales hires posted, or a jump in them | Careers / ATS feeds | public web | have (`sales-build`) | Rules: AE, SDR and BDR titles counted on each read of the feed | From none to some, or up 2 in 30 days: High for Sales once the team page is read; Medium for the rest | 0 |
| `team-build`: A burst of full-time hires in the function | Careers / ATS feeds | public web | have (`team-build`) | Rules: individual titles per function counted on each read of the feed | Up 2 or more in 30 days: Medium at most (0.15 to 0.2) | 0 |
| `leader-arrival`: A new full-time leader in a function whose arrival brings this one | Leadership pages | public web | have (`arrival`) | Rules: the same team page read OK twice, ARRIVAL_PRIORS (a new CRO brings RevOps and enablement help) | In the last 6 months: High for RevOps after a new sales leader (0.25) | 0 |
| `headcount`: Size band rose to where the next seat usually comes | About, pricing, locations, trust pages, Member contributions | public web | have (`headcount`) | Rules: the employee band as it changes | Into 51 to 200 people: High for People (rule 9, 0.3) once the team page is read | 0 |
| `leader-gap`: No leader of the function on the team page, at a stage where one is usual | Leadership pages | public web | have (`gap`) | Rules: a team page read in the last 90 days, the stage's share of seats | A state, never High: warming | 0 |
| `tenure`: A fractional seat in the function reached typical tenure | Member contributions | peer | have (`tenure`) | Calendar: 12 and 19 months in (the median and average of ended seats) | Medium at most: building | 0 |
| `rehire`: The company hired a fractional before | Member contributions | peer | have (`rehire`) | Calendar: a seat that ended 3 to 24 months ago | Medium at most: building | 0 |
| `leader-seat-posted`: A full-time leader seat in the function posted on the company's own board | Careers / ATS feeds | public web | have (`leader-seat`, wave 1) | Rules: State.careerRoles already keeps each role's function and leader flag (Head, VP, Director, Chief); no model | Still listed, posted in the last 45 days, and no full-time leader of the function on the team page or the posting reports to the CEO: High (an interim or fractional bridge) | 0 (build 2 d) |
| `first-seats-posted`: First seats in the function posted, reporting to the founder (a controller, a first PM, a contract manager, a first recruiter) | Careers / ATS feeds | public web | have (`first-seats`, wave 1) | Rules: careerRoles' posting cues (first hire, reports to the CEO or founders) and per-function title lists; no model | The cue in the posting's own words, posted in the last 45 days, no leader of the function known: High | 0 (build 2 d) |
| `rapid-hiring`: Open roles on the company's own board jump (rapid hiring) | Careers / ATS feeds | public web | have (`rapid-hiring`, wave 1) | Rules: careerRoles' count across functions compared read to read | Up 10 or more and by half in 30 days, no People leader on the team page: High for People; Medium for the rest | 0 (build 1 d) |
| `first-managers`: First manager or team lead seats posted (the first management layer) | Careers / ATS feeds | public web | have (`first-managers`, wave 1) | Rules: manager titles in a function where only individual roles were listed before | Two or more manager seats in 60 days, no People leader: High for People; Medium for Enablement and Operations | 0 (build 2 d) |
| `gtm-ai-build`: GTM engineer, AI SDR or GTM automation roles posted | Careers / ATS feeds | public web | have (`gtm-ai`, wave 1) | Rules: functionOf already reads these titles as AI GTM in careerRoles | The first such role in the last 45 days at a company with a sales team: High for AI GTM; Medium for RevOps | 0 (build 1 d) |
| `leader-change-all`: Leadership change in any function, the CEO and founders included | Leadership pages | public web | have (`leader-change`, wave 1) | Rules: keep CEO and founder changes the team page read already sees (classifyTitle drops them now), and more arrival pairs (a new CEO brings Operations and Finance, a new CPO brings Product Marketing, a new CRO brings Partnerships) | Seen on two reads of the same page, in the last 60 days: High for Executive and Operations after a CEO change; Medium for the pairs | 0 (build 2 d) |
| `pe-portfolio-add`: Newly listed on a PE or growth investor's portfolio page | PE / investor portfolios | public web | missing | Rules: a weekly read of about 400 firms' portfolio pages, new names matched by website domain; sets ownership PE-backed, which every prior already reads (rules 13 and 14) | New on the page in the last 90 days, matched by domain: High for Finance (rule 13, 0.5 to 0.65 in 0 to 3 months); Medium for Sales, Marketing, People, Operations | 60 (build 5 d) |
| `newsroom-events`: Acquisition, new location or country, launch, or restructuring on the company's own newsroom | Newsroom, About, pricing, locations, trust pages | public web | partial | Rules on release titles and first lines (acquires, merges with, opens, expands to, launches, restructuring); a model only for the titles the rules can't place, expected under 5% | Dated in the last 60 days on the company's own newsroom, the company the actor: High for the function the event names (Finance, Operations, People and Legal after an acquisition; Operations, People and Legal after a new country; Product Marketing after a launch); else Medium | 300 (build 5 d) |
| `trust-compliance`: A security or compliance program starts (a trust page, SOC 2, ISO 27001 or HIPAA claim, GRC roles) | About, pricing, locations, trust pages, Careers / ATS feeds | public web | have (`trust`, wave 1) | Rules: a /security or /trust page read once a quarter, the claim's words; GRC and security titles in careerRoles | A first claim or a first GRC role in the last 60 days, B2B, $1M or more revenue, no security leader on the team page: High for Technology (rule 11, a CISO); Medium for Legal | 80 (build 3 d) |
| `regulated-exposure`: Regulated work in the company's own words (HIPAA, FDA, lending, insurance, money transmission, data protection) | About, pricing, locations, trust pages | public web | have (`regulated`, wave 1) | Rules: regime word lists on the About text Merlin already keeps; a model only for the ambiguous mentions | A state, warming alone; High for Legal only with an expansion, acquisition or raise in the last 90 days and no general counsel on the team page | 0 (build 2 d) |
| `platform-migration`: Postings name a migration or implementation (ERP, CRM move, replatform, data warehouse) | Careers / ATS feeds | public web | have (`migration`, wave 1) | Rules: system names and migration words in posting text (the feeds return it; Merlin keeps titles only today) | Two postings, or one leader posting, naming it in the last 45 days: High for Technology, RevOps (a CRM move) and Finance (an ERP) | 0 (build 3 d) |
| `partner-program`: A partner program or marketplace listing launched, or a first partner manager posted | About, pricing, locations, trust pages, Careers / ATS feeds | public web | have (`partner-program`, wave 1) | Rules: a /partners page appearing, partner titles in careerRoles | First seen in the last 60 days, no partnerships leader: High for Partnerships; Medium for Sales | 40 (build 3 d) |
| `plg-motion`: Self-serve or a free trial added to the pricing page | About, pricing, locations, trust pages | public web | have (`plg`, wave 1) | Rules: the sales motion About already reads (lib/about/sells.ts), compared read to read | Changed to product-led in the last 90 days with a growth or lifecycle role posted: High for Growth; Medium for Product Marketing | 20 (build 2 d) |
| `second-raise`: A second raise in 18 months, or an amended Form D raising the amount | SEC EDGAR | public web | have (`second-raise`, wave 1) | Rules: the raises Merlin keeps, per company | $5M or more in all, no CFO on the team page: High for Finance (investor reporting) | 0 (build 1 d) |
| `case-study-client`: A fractional's site or a public case study names the company as a client | Fractional websites, Public case studies | public web | partial | Rules: client names and logos on the sites own-sites already reads, matched by domain; an admin confirms before it counts as a seat | A seat at Medium confidence; it feeds adjacent, ended-seat and rehire signals, never High on its own | 200 (build 4 d) |
| `member-need`: A member reports a need they heard (they asked me for a CFO), as a fact without the person | Member contributions | peer | have (`member-need`, wave 1) | A member says so (pass a lead, a fact on the record), earning a credit as any fact does | Said in the last 30 days: Medium; High once a second member confirms it or a posting matches | 0 (build 3 d) |
| `connection-moved`: Someone the member knows took a new leadership seat (their own connections) | Member connections | peer | have (`connection-moved`, wave 1) | Rules: a new title or company in the member's own connections file or contacts, compared import to import; theirs alone, never shared | A decision maker's title, new company in the last 90 days: High for that member only | 0 (build 3 d) |
| `stale-seat`: A full-time leader seat posted and still open past 60 days | Careers / ATS feeds | public web | have (`stale-seat`, wave 1) | Rules: the same careerRoles leader role seen on reads 60 days or more apart | Medium; feeds the RevOps seat | 0 |
| `seat-need-revops`: A RevOps leader seat taking shape (composite) | Careers / ATS feeds, Leadership pages, SEC EDGAR, Member contributions | public web | have (`seat-need`, RevOps, wave 1) | Rules: raise plus GTM build, a new sales leader plus analyst roles, junior ops without a leader, PLG plus first AEs; PE paths P1 to P3 and hold age when ownership data exists | High on a strong path with no RevOps leader listed; held at Medium with a full-time RevOps role open or an unconfirmed read | 0 |
| `seat-need-sales`: A sales leader seat taking shape (composite, paths A to G) | Careers / ATS feeds, Leadership pages, SEC EDGAR, About pages, Merlin's headcount read | public web | have (`seat-need`, Sales, wave 1) | Rules: leader gone, founder still selling, sellers with no leader, raise with no leader, an Integrator or EOS words, a motion shift, early revenue; stacks A+C, B+E, D+A | High on a path with the seller count known; Medium when the count is unknown; suppressed by a successor, a CRO hire, distress or a strategic sale | 0 |
| `seat-need-marketing`: A marketing leader seat taking shape (composite, paths M-A to M-F) | About pages (homepage tools and site diffs), Careers / ATS feeds, Leadership pages, SEC EDGAR | public web | have (`seat-need`, Marketing, wave 1) | Rules: tags for CMO, demand gen, brand and PMM, marketing ops and ABM mapped to picker functions; a sales seat 60 to 270 days earlier boosts it; a moved connection boosts it for that member | High on a strong path; suppressed by a marketing leader hired or posted, layoffs, a sale | 0 |
| `homepage-stack`: Marketing tools and contact-sales marks on the homepage, compared read to read | About pages | public web | have (wave 1 input) | Rules: tag and script names in the homepage HTML already fetched; no extra request | Input to the marketing seat only | 0 |
| `dept-headcount`: People per department and recent sales hires (Merlin's headcount read) | Merlin's headcount read | Firecrawl (Merlin's approved paid tool) | have (wave 1, off by default) | Two lookups per shortlisted company, refreshed every 30 days; a member's newer sales team size fact wins | Input to the sales seat and a rapid-hiring variant (3 or more recent sales hires: Medium) | up to RN_HEADCOUNT_DAILY (100) |
| `pricing-change`: A price or packaging change | About, pricing pages | public web | missing (needs an earlier pricing read kept) | Rules on two pricing reads | Feeds sales path F | 20 |
| `seller-departure`: Sellers leaving the team page | Leadership pages | public web | missing | Rules on two team page reads below leader level | Feeds the sales seat | 0 |
| `category-shock`: A competitor raise, sale or price cut in the category | SEC EDGAR, Newsroom | public web | missing | Rules on peer companies by category | Medium | 0 |

Peer versus public (before the first wave): 23 of the 29 signals come from the public web (company sites, careers feeds, job boards, newsrooms, SEC EDGAR, investor portfolio pages). Six rest on member contributions. Four exist today and read the seats members record: `ended-seat`, `adjacent-hire`, `tenure` and `rehire`. Two are new: `member-need` (a member records that a company told them it needs a function they don't serve) and `connection-moved` (a member's own uploaded connection changes seat). Connection data stays private to the member who uploaded it; only the fact that a company has a signal is used, never who told us.

## 3. Measuring coverage

`dailyCoverage(seed, state, now, opts)` in `lib/radar/coverage.ts` is pure: it reads the seed and state, writes nothing, and gives the same answer twice. For each signed-in member it rebuilds the morning run's day (`pickDaily`, `RADAR_DAY_MAX`, the member's sent and shown memory from before today) and sorts each company into one tier:

- **High**: an open role, or a signal scored High (at least 0.25) after every cap. Only High counts toward the goal.
- **Building**: a Medium event, or a calendar state (tenure, rehire) still in its window.
- **Warming**: a standing state the run shows to fill the day. Never counted as high intent.

It reports, per function and in total: members, ready members, members covered (at least 2 High), share, members short, missing High opportunities, members who reach 2 with building and warming, members whose full supply (with no memory and no daily limit) would cover them, tier counts and High by kind. Members who cannot be scored are listed as not ready: no function, function Other, or an empty ideal client.

Run it on production (read-only, counts only, no names or ids):

```
RN_DATA_DIR=<data dir> RN_INTEL_SEED=<seed> npx tsx scripts/audit-signal-coverage.mts [--now ISO] [--no-funding] [--json]
```

The suite is `scripts/test-signal-coverage.mts` (registered in `scripts/test-all.sh` as `signal-coverage`). It builds a made-up seed of 24 members across every function and 12 companies, and checks tiers, the day, sums, purity, the matrix rules and the script's output.

### 3.1 Results on the made-up seed

The made-up seed has 7 events in the window (funding 1, sales build 1, adjacent hire 1, departure 2, arrival 1, headcount 1) and 10 standing states.

| Function | Members | Covered | Short | Missing High | Reach 2 with fallback | Supply covers |
|---|---|---|---|---|---|---|
| Sales | 4 | 2 | 2 | 3 | 2 | 3 |
| Marketing | 2 | 2 | 0 | 0 | 2 | 2 |
| Finance | 2 | 2 | 0 | 0 | 2 | 2 |
| RevOps | 2 | 0 | 2 | 4 | 0 | 0 |
| Technology | 1 | 0 | 1 | 1 | 1 | 0 |
| People | 1 | 0 | 1 | 2 | 1 | 0 |
| Operations | 1 | 0 | 1 | 2 | 0 | 0 |
| Other | 2 | 0 | 2 | 4 | 0 | 0 |
| Each other function (8) | 1 each | 0 | 1 each | 2 each | 0 | 0 |
| **All** | **24** | **6** | **18** | **34** | **9** | **7** |

Six of 24 members (25%) are covered; six of the 21 ready members. Not ready: 1 with no function, 1 Other, 1 with an empty ideal client. Across the made-up seed: 16 High, 10 building, 3 warming.

Finding: one Sales member with an older unsent role is not shown it, because the run fills standing states only when fewer than 2 events qualify. Supply would cover that member. This is the run's behavior, measured faithfully, not changed here.


### 3.2 After the first wave

The suite's section 8 adds two made-up companies per function to the same seed (a careers leader seat and a first seat, a team page read twice, a CEO arrival and an Executive need a member reported) and counts again.

| Function | Before | After |
|---|---|---|
| Sales | 2 of 4 | 3 of 4 |
| Marketing | 2 of 2 | 2 of 2 |
| Finance | 2 of 2 | 2 of 2 |
| RevOps | 0 of 2 | 2 of 2 |
| Each one-member function (12) | 0 of 1 | 1 of 1 |
| Other | 0 of 2 | 0 of 2 |
| **All** | **6 of 24 (16 High)** | **21 of 24 (59 High)** |

Every ready member is covered after. The three left are not ready: Other, no function and an empty ideal client.

Still missing, and what each needs: PE ownership and deal data (a writer of `State.pe`; the PE paths stay dormant until then), newsroom events, pricing reads kept for a diff, seller departures below leader level, category shocks, and case studies. Department headcount is built but off by default (`RN_HEADCOUNT=1`), capped at `RN_HEADCOUNT_DAILY`.

## 4. Gap plan

### 4.1 Method

For each signal to build and each function where it is partial or missing:

```
unblocked += short members x min(1, new High per member per day / missing High per short member)
cost       = build days + requests per day / 500
score      = unblocked / cost
```

`new High per member per day` is a planning estimate recorded per signal (`build.perMemberDay`). `rankGaps()` in `lib/radar/matrix.ts` computes it; the audit script prints it.

Member mix in production: run the audit script each morning for a week and average the members, short and missing columns per function. Overlap between signals is not deduplicated, so the ranking is an upper bound; after each build, rerun the script and rerank on the measured gain, not the estimate. The made-up seed weights every function, so its ranking is a method check, not the production order.

### 4.2 Ranking on the made-up seed

| Rank | Signal | Score | Build days | Requests a day |
|---|---|---|---|---|
| 1 | `leader-seat-posted` | 1.767 | 2 | 0 |
| 2 | `first-seats-posted` | 1.325 | 2 | 0 |
| 3 | `rapid-hiring` | 0.300 | 1 | 0 |
| 4 | `connection-moved` | 0.294 | 3 | 0 |
| 5 | `newsroom-events` | 0.268 | 5 | 300 |
| 6 | `leader-change-all` | 0.263 | 2 | 0 |
| 7 | `case-study-client` | 0.201 | 4 | 200 |
| 8 | `gtm-ai-build` | 0.200 | 1 | 0 |
| 9 | `member-need` | 0.147 | 3 | 0 |
| 10 | `first-managers` | 0.100 | 2 | 0 |

Then platform migration, PE portfolio add, trust and compliance, partner program, self-serve motion, regulated exposure and second raise.

The top three cost no new requests: they read `State.careerRoles`, the full-time roles the careers scan already collects for every function, which no Crystal Ball kind reads today. That is the biggest lever in the plan.

### 4.3 Top 5 to build

**1. Leader seat posted (`leader-seat-posted`)**
- Source: careers and ATS feeds already read (`State.careerRoles`, roles with the leader flag).
- Detector: rules. A full-time leader role in the function (VP, Head of, Director, Chief) posted in the last 30 days. A company hiring that leader full time needs interim cover now. Boost when the posting cues say it reports to the founder or is the first in the function.
- Threshold: posted in 30 days, still listed, company inside the member's ideal client. High.
- Test plan: made-up careerRoles with leader, non-leader, stale and closed roles across all 16 functions; check only fresh, listed leader roles in the member's function score High, and that coverage rises for those functions. Coordinate with the job classification work, which owns role functions.

**2. First seats posted (`first-seats-posted`)**
- Source: `State.careerRoles` posting cues (`first`, `founder`, `team`).
- Detector: rules. The first role in a function at a company with no leader for it, or a founder-led team posting its first hires. A fractional leader sets up the function.
- Threshold: at least one first-in-function role in 45 days and no known leader of that function. High; Medium when only the team cue is present.
- Test plan: companies with and without a known leader; first-cue and team-cue postings; check the gap rule and the band.

**3. Rapid hiring (`rapid-hiring`)**
- Source: `State.careerRoles` counts per company across two scans.
- Detector: rules. Open roles rise by at least 5 and by half or more between weekly scans. Serves People, Operations, Finance and Enablement.
- Threshold: both conditions, two consecutive scans. High for People and Operations, Medium for the others.
- Test plan: series of scans with steady, rising, spiking then falling counts; check only sustained rises count and stale scans are ignored.

**4. Connection moved (`connection-moved`)**
- Source: member-uploaded LinkedIn connections and Google contacts, already stored, private to the member.
- Detector: rules. A connection's title or company changes into a leader seat at a company inside the member's ideal client. The new leader often brings in a fractional, and the member has a warm path.
- Threshold: a change seen in the last 30 days at an ideal client company. High for that member only.
- Test plan: two snapshots of connections; check a move is found, a member sees only their own connections, and nothing about the connection reaches any other member.

**5. Newsroom events (`newsroom-events`)**
- Source: company newsroom and press pages, permitted by robots.txt, about 300 requests a day.
- Detector: rules first (acquisition, new market or country, product launch, new chief named), a model only to classify a release the rules leave ambiguous.
- Threshold: a dated release in the last 30 days that matches a rule for the function. Acquisition and new chief: High for Finance, Operations, Legal and Executive; launch: Medium for Marketing and Product Marketing.
- Test plan: fixture pages for each event type plus noise (awards, events, hiring), an undated page and a page blocked by robots.txt; check bands, that blocked pages are never fetched and that ambiguous pages never become High without a matching rule.

### 4.4 Honest fallback

When a member has fewer than 2 High opportunities in a day:

1. Show Building companies (Medium events and calendar states) as they are, under their real label.
2. Fill with Warming companies: standing states labeled "Still a good time" or Warming. They are never counted as high intent, never styled as High and never moved above a High card.
3. Offer the journey action that creates supply for that member: add a company you know is hiring, upload connections, widen the ideal client, or pick a closer function for members on Other.
4. Never invent a signal and never relabel a weak one. If there is nothing, the day says so.

The coverage function measures this directly: `covered` counts High only, and `withFallback` counts members who reach 2 with Building and Warming.

## 5. Guardrails

- Public and permitted sources only, fetched through `lib/about/fetch.ts`, which honors robots.txt and site terms.
- No Apollo, ZoomInfo, Crunchbase or purchased contact data. `data/universe-crunchbase.json` is synthetic, unused and stays out.
- Rules first; a model only for ambiguous cases, and never as the only evidence for High.
- Connection and member data stay private to the member who gave them.
- This phase changes nothing members see. The coverage code and script only read.
