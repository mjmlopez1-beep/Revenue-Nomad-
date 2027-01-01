# Merlin: connector directory listings

The words both directories get, for the Claude connector directory and ChatGPT's plugin directory. The owner submits; nothing here is sent automatically. `scripts/test-mcp-directory.mts` checks the tools and the package against both directories' rules.

## Shared details

- **Name:** Merlin
- **Developer:** Revenue Nomad
- **Connector URL:** https://merlin.revenuenomad.com/api/mcp (streamable HTTP)
- **Sign-in:** OAuth 2.1 with PKCE, in the browser. Dynamic client registration and Client ID Metadata Documents are both supported. No API key.
- **Website:** https://merlin.revenuenomad.com
- **How to use it, and support:** https://merlin.revenuenomad.com/connector
- **Privacy policy:** https://merlin.revenuenomad.com/privacy
- **Terms:** https://merlin.revenuenomad.com/terms
- **Support email:** hello@revenuenomad.com
- **Logo:** `plugin/merlin/assets/merlin-icon-512.png` (512 by 512 PNG).
- **Category:** Productivity
- **What a member needs:** a Merlin account with agent access.

## Short descriptions

- ChatGPT, 30 characters at most: Fractional roles and clients
- Claude, 200 characters at most: For fractional leaders: see which companies are hiring fractionals now, who held each seat and what it paid, your way in, and what to charge.

## Long description

ChatGPT: the `longDescription` in `plugin/merlin/plugin.json`. There a locked fact is opened in the Merlin app, not from the chat.

Claude: the same text (2,000 characters at most, and it fits), with one sentence changed, because `unlock` is there. In place of "Some facts are locked for your account. Merlin says so, and you open them in the Merlin app, not from the chat." it says: "Some facts are locked. Merlin says how many of your credits a fact takes and waits for your yes."

## Example prompts

1. Which companies are hiring a fractional sales leader right now, and what is my best way in at each?
2. Prep me for my call with Northwind Analytics on Thursday.
3. Draft a short first note to the decision maker at Northwind Analytics in my voice.
4. What should I charge for a fractional RevOps seat at a $5M to $20M SaaS company?
5. Run my Merlin morning brief.

(Northwind Analytics is a made-up example.)

## Tools

- **Read:** `find_clients`, `prep_meeting`, `weekly_changes`, `search_companies`, `get_company`, `list_open_roles`, `rate_benchmarks`, `ways_in`, `todays_moves`, `my_pipeline`, `my_saved_searches`, `my_account`, `my_voice`, `my_network`, `list_evidence`, `match_evidence`, `list_peers`, `leads_passed_to_me`.
- **Read, with a small note kept:** `find_company` counts toward a daily limit. `draft_outreach` keeps which company a case study was used for.
- **Write, only when the member asks:** a fact, a person or a seat they held; following a company; saved searches (`alerts`); pipeline changes; case studies, the writing voice, the network and set-up.
- **Spend, asks first every time:** `unlock`. Claude only. ChatGPT is not offered it unless `RN_MCP_OPENAI_UNLOCK` is 1 on the server (left out, or anything else, is off).
- **Send, asks first every time:** `pass_lead` refers a company to a peer, or by one email to someone not on Merlin.

A tool that is not open to members yet (Proposals, Contracts) is not listed at all.

## Rules the wording keeps

- A tool says what it returns or saves, from what the member gives it, and its limits. It never says where the assistant should look: not its memory, past chats, files or another connector. The request a member copies may say so, in the member's own words.
- No tool, name or listing carries a price, a plan or a trial. For ChatGPT no answer sells or links to plans or credits. Merlin picks those words where it writes them (`lib/mcp/apps.ts`), so what a member or a company wrote is never changed.
- Every tool sets its title and its read-only, destructive and open-world hints.

## Privacy summary

Consistent with https://merlin.revenuenomad.com/privacy ("Claude or ChatGPT, if you connect it"):

- The assistant uses Merlin as the member, after they allow it, and gets what they would see in Merlin, with the same locks and credits.
- What the assistant's provider does with those answers is set by the member's own account with that provider. Merlin itself sends words of a member to Anthropic only after they say yes to that use.
- It can save things to Merlin when the member asks. Merlin refuses email text.
- Merlin never sells what is private to you: your contacts, calendar, pipeline, notes, clients, prices, calls, messages or files. We never sell a list of people. A member opens the work email or phone of people they pick, with credits.
- Merlin never lets a member's data train anyone's models.
- Merlin keeps a log for 90 days of which tool ran, when and what it cost, never what was asked or answered.
- The member can switch off any tool, or disconnect the assistant, on Agent access.

## The package

`npx tsx scripts/plugin-zip.mts <file.zip>` checks `plugin/merlin` and writes the ZIP for OpenAI's upload.
