# Steps in other apps: the monthly check

Merlin tells members how to do things in other apps: LinkedIn's data download, adding Merlin to Claude and ChatGPT, Claude Code, Cursor, Google's consent screen, a Granola or Fathom API key, a Slack webhook. Those apps move their menus, and the steps go stale.

Every such step lives in one module, `lib/externalSteps.ts`. Each app has:

- `steps`, and any other lines the UI shows, word for word,
- `helpUrl`, the vendor's own help page that documents those steps (and `alsoUrls` when one page doesn't cover them all),
- `lastVerified`, the day the steps were last compared with that page (YYYY-MM-DD),
- `note`, only when the last check couldn't confirm everything.

`scripts/test-external-steps.mts` (the `external-steps` suite in `scripts/test-all.sh`) fails when:

- an app's `lastVerified` is more than 45 days old,
- an app has no help page,
- a file in `app/` or `lib/` spells out another app's menu words itself ("Settings & Privacy", "Add custom connector", "Incoming Webhooks", "API Access" and the rest) instead of reading them from the module,
- a page that shows the steps stops reading the module.

So once a month, or as soon as the suite fails on age, do the check below.

## The check, app by app

For each app in `EXTERNAL_APPS`:

1. **Open the help page.** Read `helpUrl` (and `alsoUrls`) in a browser, or fetch it. Read the vendor's own page, never a third party's guide. If the page moved, search the vendor's help center for the same task and update `helpUrl`.
2. **Compare.** Go through each step the module has, in order. Check every menu name, button label and page name against the help page, exactly as the vendor writes it (for example "Plugins" and "Add custom MCP server" in ChatGPT). Then walk the steps in the app itself whenever you can. **What a real account shows wins over the help page**: the owner's own screens on 2026-12-04 showed LinkedIn's "Download your data" (the help page says "Get a copy of your data") and Claude's connectors under Plugins (the help page says Customize). When the two differ, name both in the step ("Customize or Plugins", "some accounts say ...") and say so in `note`.
3. **Update what changed.** Edit the strings in `lib/externalSteps.ts`, keeping Merlin's style: short, plain steps, "Pick" for a tap, no em dashes, the app's own words for its own menus. Change only what the vendor changed. If a page that shows the steps needs a new line, add it to the module and read it from there.
4. **Bump `lastVerified`** to today's date for every app you checked, changed or not. Add a `note` when part of it couldn't be confirmed (a page that refuses automated reads, a redirect), and remove the note once it can be.
5. **Run the checks.** `npx tsx scripts/test-external-steps.mts`, `npx tsx scripts/test-copy.mts`, and the suites that read the steps (`conn-cards`, `agent-plg`, `granola`, `setup-connect`, `evidence-page`).
6. **Commit** with each change and its source URL in the message.

## Where each app's steps show

| App | Module export | Pages |
| --- | --- | --- |
| LinkedIn | `LINKEDIN` | Connect your network and Warm Paths (`lib/paths/types.ts` `EXPORT_STEPS`), the full archive (`lib/linkedin/types.ts` `EXPORT_HOW`), Home's journey (`LINKEDIN_EXPORT_URL`), "I asked for it" |
| Claude | `CLAUDE` | Settings, Connections (`app/post/agent/kinds.ts` `APP_STEPS`), Agent access, Use Merlin in Claude, set-up's Build your ideal client, Build this for me, the public connector page |
| ChatGPT | `CHATGPT` | the same pages as Claude |
| Claude Code | `CLAUDE_CODE` | Agent access, Use Merlin in Claude |
| Cursor | `CURSOR` | Agent access, Use Merlin in Claude |
| Google | `GOOGLE` | Settings, Connections (what Google's consent screen asks) |
| Granola | `GRANOLA` | Integrations, Settings, Connections, the error messages (`lib/granola/types.ts`), Data flows |
| Fathom | `FATHOM` | Settings, Connections, the error messages (`lib/calls/fathom.ts`) |
| Slack | `SLACK` | Integrations (making the webhook), the error messages (`lib/notify`) |

## Pages that refuse automated reads

linkedin.com refuses scripted reads. Read it in a browser, or search for the help article's exact title and read the text search results quote from linkedin.com/help, and say so in `note`.
