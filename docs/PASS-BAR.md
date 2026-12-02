# Merlin pass bar for paid launch

Merlin takes paying customers only when every line below reads **pass**. Each line says how it is measured, where it
stands today and who checks it. Status as of 2 December 2026, on branch `chk-persona` (base f6dea27 plus the persona
fixes), from runs on a made-up seed and from Railway's own numbers for the live `table` service (environment `pilot`).

| # | Bar | How it is measured | Status today | Who checks |
|---|-----|--------------------|--------------|------------|
| 1 | Every suite green in CI on the commit that ships | `.github/workflows/ci.yml` (scripts/test-ci.sh runs all of scripts/test-all.sh) on the deployed SHA | **Fail.** CI failed on f6dea27 (this branch's base) and passed on e44ac4d, the deployed branch's head. This branch isn't pushed yet | Engineer on deploy |
| 2 | Journeys and personas green | `journey` and `personas` suites in test-all.sh | **Pass.** journey 267 of 267, personas 10 of 10 (5 personas × desktop 1440 and iPhone 13) | Engineer on deploy |
| 3 | Zero open P0 and P1 issues | The readiness audit's issue log plus each persona run's `findings.json` (broken promises count as P1) | **Fail.** Still open: the sign-up email isn't proven on live (P0), Crystal Ball shows 0 on day one after onboarding promised companies (P1), the seat form says names cost a credit (P1) | Owner |
| 4 | Time to first value, in taps from a cold start | `findings.json` `timeToFirstValue.taps`, worst of desktop and iPhone. Targets: new member 14, trial with a file 10, Pro back after a week 5, Close proposal 6, contributor 10 | **Fail.** 11, 11 (iPhone; 9 on desktop), 2, 5, 12. Over target: the trial on iPhone and the contributor's seat form | Product |
| 5 | Homepage LCP at most 1.2 s at the 75th percentile on mobile, at most 1.0 s in the lab (iPhone 13, 4x CPU, fast 3G) | Field: browser data from the live site. Lab: Playwright's LCP observer on a production build | **Pass (lab).** 0.82 s throttled iPhone, 0.16 s unthrottled. The owner's live reading is about 0.8 s. No field data is collected yet | Engineer |
| 6 | Accessibility: zero serious or critical axe-core violations on every primary page | `journey` suite, journey X | **Pass.** None serious, none critical | Engineer |
| 7 | Server errors (5xx) at most 0.1% of requests over 7 days; 4xx under 10% | Railway http-requests for `table`, 168 hours | **Pass.** 0 of 7,169 requests were 5xx; 4xx 8.6% (618) | Engineer, weekly |
| 8 | Uptime at least 99.9% over 30 days | An outside monitor on `/api/health` every minute | **Unknown.** No outside monitor is set up, and Railway reports no uptime figure | Engineer to set up |
| 9 | Backup restore drill passed in the last 30 days | Restore the latest backup into a scratch environment, boot it, and check member, ledger and pipeline counts against live | **Fail.** No drill on record. Railway volume backups: none, no schedule. App backups go to bucket `tp-backups` (lib/backup.ts) | Owner and engineer |
| 10 | Stripe end to end in test mode | Real Stripe test keys: trial to paid, top-up, cancel, failed card, webhook replay, each read back in Plan and billing | **Unknown.** The billing, journey and persona suites pass against a fake Stripe only | Engineer |
| 11 | Storage under 70% of the volume | Railway disk usage for `table` against its volume size | **Pass.** 159 MB of 500 MB (32%, peak 34% in 24 h) | Engineer, weekly |
| 12 | Copy guard green: no em dashes, no AI or tool words (Claude, Clay, AI) in member-facing text | `ui3`, `skin`, `legal` suites, plus the persona copy scan | **Fail.** The suites pass (258, 203, 63), but the persona scan finds "Claude" and "Clay" in the Evidence Bank, the company page and the note sheet, which the suites don't read | Product |
| 13 | Privacy rules hold | California: `california`. Non-US: `leaders`, `ownsites` (names only for US companies). Opt-out: `names` (Remove my name). No export: `rates-credits`, `prices`. Nothing sent without a tap: journey C, personas 2 and 4 | **Pass.** california 10, leaders 120, names 148, rates-credits 66, journey and personas green. `california` now runs in CI (it didn't before) | Owner |

**Launch rule.** All 13 lines read pass on the same SHA, and nobody has changed that SHA since. A line that is
unknown counts as fail.

**Rerun:** `rm -rf .next && npx tsc --noEmit && npm run build && npm run test:all`. With `PERSONA_OUT=<dir>`,
the persona findings and screenshots are kept there.
