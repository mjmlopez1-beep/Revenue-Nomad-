# Members' own addresses for their Proof page

`proof.theirsite.com` shows a member's Proof page and case studies. Merlin serves them; Cloudflare holds the addresses and their
certificates (`lib/proof/domains.ts`, `front.ts`, `host.ts`, `docs/proof-worker.js`). Off until `RN_PROOF_DOMAINS=1`, on top of
`RN_CASES=1` and `RN_CASE_PAGES=1`, and until every setting below is there.

## What a member does, once

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `proof` | `m<their code>.<RN_PROOF_TARGET>` |
| TXT | `_merlin.proof` | `merlin=<their code>` |

They see one of three states: Add these two records, Waiting for your records, Live. Merlin does the rest:

1. The TXT record says the address is theirs. Only then does Merlin add it at Cloudflare.
2. Merlin opens the address over https and looks for the same code. Only then do links use it.
3. Merlin looks again each day. Two days without the records and the address is dropped.
4. An address taken off, or a closed account, is removed at Cloudflare too. A removal that fails is tried again until it works.

## What only the owner can do, once

Steps 3 and 6 are as Cloudflare's own page "Workers as your fallback origin" has them (updated 2026-11-08). The rest was built without
opening Cloudflare's pages, so a button may have a slightly different name there.

1. Buy a new domain, for this only. Members' records will point at it for good, so its name can never change.
2. Cloudflare, **Add a domain**: that domain, on the Free plan. Put the two nameservers Cloudflare shows where the domain was bought.
3. In that domain, **DNS, Records, Add record**, twice, with the orange cloud on:
   `AAAA` `fallback` `100::` and `CNAME` `*.pages` `fallback.<domain>`
4. **SSL/TLS, Custom Hostnames, Enable**. As **Fallback Origin** type `fallback.<domain>`.
5. **Workers & Pages, Create Worker**: paste `docs/proof-worker.js`. In its **Settings, Variables and Secrets** add
   `MERLIN` = `https://merlin.revenuenomad.com` and the secret `KEY` = a long random password.
6. The worker's **Settings, Domains & Routes, Add, Route**: `*/*`, zone: that domain. This one route takes the members' addresses too.
   Never add a second route in this domain, above all none with the worker set to None (see "A member who uses Cloudflare themselves").
7. **My Profile, API Tokens, Create Custom Token**: permission **Zone, SSL and Certificates, Edit**; zone resources **Include, Specific zone**, that domain.
8. Railway, Merlin's service, **Variables**:

| Name | Value |
| --- | --- |
| `RN_PROOF_TARGET` | `pages.<domain>` |
| `RN_PROOF_EDGE_KEY` | the password of step 5 |
| `RN_PROOF_CF_ZONE` | the Zone ID on the domain's Overview |
| `RN_PROOF_CF_TOKEN` | the token of step 7 |
| `RN_PROOF_DOMAINS` | `1`, last |

NOT CONFIRMED on Cloudflare's own page: 100 addresses are included, then $0.10 a month each. A search showed it. Look at the price and
the limits before step 1.
Railway's own domains are no way to do this: Pro has 20 a service by default.

## A member who uses Cloudflare themselves

With the orange cloud on at their side, a member's records work as they are and they change nothing. Merlin sees no CNAME there, so it goes
by the TXT record and by opening the address.

Cloudflare then matches this domain's routes against the name their record points at (`m<code>.pages.<domain>`), and no longer against
`proof.theirsite.com`. `*/*` matches both. A route for this domain's own names with no worker would take these members away from it, and
their readers would get error 522. The worker reads the member's address from the request itself, never from that name.

If such a member sees error 522: look at the routes of step 6 first. Turning the orange cloud off for `proof` at their side gets them
going meanwhile.

## Who asked

The worker sends Merlin the address it is for and the reader's own address, with the key. Without the right key those headers are read
by nothing: a request can't pass for another member's address, or for another visitor (`scripts/test-proof.mts`).
