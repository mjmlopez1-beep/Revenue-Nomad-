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

Merlin was built without opening Cloudflare's own pages, so a button may have a slightly different name there.

1. Buy a new domain, for this only. Members' records will point at it for good, so its name can never change.
2. Cloudflare, **Add a domain**: that domain, on the Free plan. Put the two nameservers Cloudflare shows where the domain was bought.
3. In that domain, **DNS, Records, Add record**, twice, with the orange cloud on:
   `AAAA` `fallback` `100::` and `CNAME` `*.pages` `fallback.<domain>`
4. **SSL/TLS, Custom Hostnames, Enable**. As **Fallback Origin** type `fallback.<domain>`.
5. **Workers & Pages, Create Worker**: paste `docs/proof-worker.js`. In its **Settings, Variables and Secrets** add
   `MERLIN` = `https://merlin.revenuenomad.com` and the secret `KEY` = a long random password.
6. The worker's **Settings, Domains & Routes, Add, Route**: `*/*`, zone: that domain.
7. **My Profile, API Tokens, Create Custom Token**: permission **Zone, SSL and Certificates, Edit**; zone resources **Include, Specific zone**, that domain.
8. Railway, Merlin's service, **Variables**:

| Name | Value |
| --- | --- |
| `RN_PROOF_TARGET` | `pages.<domain>` |
| `RN_PROOF_EDGE_KEY` | the password of step 5 |
| `RN_PROOF_CF_ZONE` | the Zone ID on the domain's Overview |
| `RN_PROOF_CF_TOKEN` | the token of step 7 |
| `RN_PROOF_DOMAINS` | `1`, last |

100 addresses are included, then $0.10 a month each, from Cloudflare's plans page as a search showed it.
Railway's own domains are no way to do this: Pro has 20 a service by default.

## Who asked

The worker sends Merlin the address it is for and the reader's own address, with the key. Without the right key those headers are read
by nothing: a request can't pass for another member's address, or for another visitor (`scripts/test-proof.mts`).
