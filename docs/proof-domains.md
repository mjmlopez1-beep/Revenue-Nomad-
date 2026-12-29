# Members' own addresses for their Proof page

`proof.theirsite.com` shows a member's Proof page and case studies, served by Merlin (`lib/proof/domains.ts`, `lib/proof/host.ts`).
Off until `RN_PROOF_DOMAINS=1`, on top of `RN_CASES=1` and `RN_CASE_PAGES=1`.

## What a member does, once

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `proof` | `m<their code>.<RN_PROOF_TARGET>` |
| TXT | `_merlin.proof` | `merlin=<their code>` |

The CNAME leads to a name of ours, one for each member. What stands behind that name can change without the member.
The TXT record says the address is theirs. Merlin then opens the address over https and looks for the same code. Links use the
address only after that. Merlin looks again each day and drops an address after two days without its records.

## The settings on Merlin

- `RN_PROOF_TARGET`: the name members point at, for example `pages.<our domain>`. **It can never change later.** Every member's record holds it.
- `RN_PROOF_EDGE_KEY`: 24 or more random characters, only with Cloudflare. The worker sends it, so nobody else can say which address a request is for.

## Way A: Cloudflare for SaaS

From what Cloudflare's documentation says in search results (its site could not be opened where this was written; check each step there first):
100 addresses are included on the Free, Pro and Business plans, then $0.10 a month for each, up to 50,000.

1. Pick the domain for `RN_PROOF_TARGET` and put it on Cloudflare. A domain bought for this alone leaves revenuenomad.com's own records as they are.
2. SSL/TLS, Custom Hostnames: turn on Cloudflare for SaaS.
3. DNS: add a proxied `AAAA` record `fallback` with the value `100::`. Under Custom Hostnames make `fallback.<domain>` the fallback origin.
4. DNS: add a proxied `CNAME` record `*.pages` with the value `fallback.<domain>`.
5. Workers: create a worker with `docs/proof-worker.js`. Set `MERLIN` to `https://merlin.revenuenomad.com` and the secret `KEY` to a new random value.
6. Worker routes on this domain: `*/*` to that worker.
7. Railway, Merlin's service, Variables: `RN_PROOF_TARGET=pages.<domain>`, `RN_PROOF_EDGE_KEY=<the same value>`, `RN_PROOF_DOMAINS=1`.
8. For each member's address: Custom Hostnames, Add, their address, HTTP validation. The admin list of addresses says which are new.

Step 8 is by hand today. Cloudflare can take it from Merlin with a key limited to custom hostnames; that is not built.

## Way B: Railway's own domains

Railway gives each address its own CNAME value **and its own TXT record**, and says both are required. Its limit is 20 addresses a service on
Pro, as given by the coordinator (not confirmed at the source here).

1. Put the domain for `RN_PROOF_TARGET` where its records can be changed one by one.
2. Railway, Variables: `RN_PROOF_TARGET=pages.<domain>`, `RN_PROOF_DOMAINS=1`.
3. For each member's address: Railway, Merlin's service, Settings, Networking, Custom Domain: add the address. Railway shows a CNAME value and a TXT record.
4. In our domain add `CNAME m<their code>.pages` with Railway's CNAME value.
5. In Merlin's admin list put Railway's TXT record on that address. The member sees it as a third record to add.

**Try step 4 with one address of our own first.** Railway may accept only a CNAME straight to its own value. If it refuses ours in between, Way B
would need every member to change their record at the move to Way A.

## Moving from B to A

1. Set up Way A, steps 1 to 6, with the same `RN_PROOF_TARGET`.
2. Add every address under Custom Hostnames and wait until each is active. A TXT validation is needed for this step alone if there may be no gap at all.
3. Set `RN_PROOF_EDGE_KEY` on Railway.
4. Replace the `m<code>.pages` records with the one `*.pages` record.
5. Remove the addresses from Railway.

No member changes anything. Railway's TXT record in their domain does no harm and can stay.
