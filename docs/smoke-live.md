# Live smoke after a deploy

`.github/workflows/smoke.yml` runs `scripts/smoke-live.mjs` against https://merlin.revenuenomad.com:

- after a deploy (a successful GitHub deployment to production, or a `repository_dispatch` of type `deployed`),
- every 6 hours,
- and by hand (Actions, Live smoke, Run workflow).

## What it checks

Public, with no account: `/api/health`, the landing page (also in a browser, with no console errors), `/connector`, `/privacy` and a service icon from `/api/logo/svc/google`.

Signed in as the test account: the session signs in (`GET /api/table?today=1`), then Home, Connections (`?p=settings&sec=connections`), Warm Paths (`?p=warm`), My Network (`?p=network`) and one company record (`?c=`, the first company the account's Today names) each load in Chromium with no 5xx and no console or page errors. `/api/logo/<company>` must serve an image for at least one of those companies (204 means that company has no logo, so it tries the next).

Every page and call is timed. A page slower than 10 seconds fails (`MERLIN_SMOKE_MAX_MS`), and anything over 3 seconds is marked slow in the run's summary.

## What it never does

- It only sends GET requests. It clicks, types and submits nothing.
- In the browser, every request that is not GET or HEAD is stopped before it leaves. A page that would save something when it opens can't, so no credit is spent, nothing is sent and nothing is written. The summary lists any request it stopped.
- It never asks Merlin to find a company by name, which counts toward a daily limit, and never opens a link that acts (sign-in links, `/api/go`, unsubscribe).
- It sends the session only to https://merlin.revenuenomad.com. The address is fixed in the workflow, and the script refuses to send the session anywhere else except a server on the same machine.
- It never prints the session. GitHub also masks secrets in the logs.

Without the secret, the public checks run, the member checks are skipped with a notice, and the run passes.

## The test account

Merlin already has a flag that keeps an account out of member lists, counts and emails: a **test member** (`State.members[].test`, `lib/testMembers.ts`). A test member:

- is on no list and in no number: not in Pilot metrics, the weekly email, Peers, the Fractionals directory, Team up or invite credit (`lib/table.ts` `memberIndex`, `metricsState`, `lib/peers.ts`),
- has an address ending in `.invalid`, which can never receive mail,
- can't write to real members,
- is removed completely, with everything it added, by Delete.

So no new flag is needed. Make the smoke account a test member. Name it **Smoke Test** so Team up's name check (`looksLikeTestAccount`) also reads it as a test account.

## What the owner does, once

1. **Create the account.** Sign in to Merlin as an admin. Open **Pilot metrics** in the menu, then **Test members**. Type the name `Smoke Test`, pick the plan **Pro (test comp, no charge)** and pick **Create test member**. Pro opens every company with no credit, so the smoke never touches a credit balance or a daily open limit.
2. **Sign in as it once.** Copy the one-time sign-in link it shows. Open a private (incognito) browser window, paste the link and finish onboarding there with any answers. The smoke checks Home, so onboarding must be done.
3. **Copy the session value.** In that same private window, still on merlin.revenuenomad.com, open the browser's developer tools (Chrome: View, Developer, Developer Tools). Go to **Application**, then **Cookies**, then `https://merlin.revenuenomad.com`. Find the cookie named **`rn_table`** and copy its **Value**. That value is the test account's session. It is not a password and works only for this account.
4. **Close the private window.** Don't sign out there: signing out ends that session, and the smoke would stop signing in.
5. **Paste it into GitHub.** In the repository on GitHub, open **Settings**, then **Secrets and variables**, then **Actions**. Pick **New repository secret**. Name it `MERLIN_SMOKE_SESSION`, paste the value, and pick **Add secret**.
6. **Run it once.** Open **Actions**, pick **Live smoke** on the left, then **Run workflow**. The run's summary lists every check with its time.

## When the session stops working

The run fails with "401: the session expired or was signed out" when:

- someone picks **Sign out on other devices** as the test account,
- the test member was deleted, or
- its year of Pro ran out (sign-ins still work, but make a new Pro test member so the plan stays Pro).

Fix it: in Pilot metrics, Test members, pick **New link** for Smoke Test (or create a new one), then repeat steps 2 to 5 and paste the new value over the old secret (**Update secret**).

## After a deploy

- **Railway**: if Railway reports deployments to GitHub (it does when the service deploys from this repository), a successful deployment to the `production` environment starts the smoke by itself (`deployment_status`).
- **Any other deploy hook** can start it with one call, using a GitHub token that may run workflows on this repository:

  ```
  curl -X POST -H "Authorization: Bearer <token>" -H "Accept: application/vnd.github+json" \
    https://api.github.com/repos/<owner>/<repo>/dispatches -d '{"event_type":"deployed"}'
  ```

## Run it by hand

```
MERLIN_SMOKE_SESSION=<value> node scripts/smoke-live.mjs
```

Playwright is needed for the browser checks (`npm i -g playwright@1.63.0 && playwright install chromium`); without it they are skipped. To try the script on a local server with a made-up seed, set `MERLIN_SMOKE_URL=http://localhost:<port>` and a seed member's token.
