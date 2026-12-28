# Merlin: connector directory listings

Submission text for the Claude connector directory and the ChatGPT app directory. The owner submits these; nothing here is sent automatically.

## Shared details

- **Name:** Merlin
- **Developer:** Revenue Nomad
- **Connector URL:** https://merlin.revenuenomad.com/api/mcp (streamable HTTP)
- **Sign-in:** OAuth 2.1 with PKCE, in the browser. Dynamic client registration and Client ID Metadata Documents are both supported. No API key.
- **Website:** https://merlin.revenuenomad.com
- **Privacy policy:** https://merlin.revenuenomad.com/privacy
- **Terms:** https://merlin.revenuenomad.com/terms
- **Support:** hello@revenuenomad.com
- **Logo:** `plugin/merlin/assets/merlin-icon-512.png` (512 by 512 PNG). Wordmark: `public/brand/merlin-wordmark.png`.
- **Category:** Productivity (sales and business development)
- **Plans:** works for members on Merlin's trial, Pro and Close plans.

## Short description (under 80 characters)

Find, prep and win fractional clients: who is hiring, your way in, what to charge.

## Long description

Merlin is a data exchange for fractional operators: sales, marketing, RevOps, customer success, finance and technology leaders who work with several companies at once. Members share what they know about fractional work and see which companies hire fractionals, for which seat, who held each seat, what it paid and which fractional roles are open now.

With Merlin connected, your assistant can:

- Find your next clients: companies hiring in your function right now, and those that hired fractionals in other functions but not yours yet, each with why it fits and your best way in.
- Prep a call: the company's facts, its fractional history, the people who decide, your history with them, a rate band and questions to ask.
- Draft outreach in your own saved writing voice, with a Gmail draft link when the address is visible to you. You send it yourself.
- Turn a call into a proposal draft (Close plan and the trial), matched to your case studies.
- Tell you what to charge, from pooled rate benchmarks set against your own rate.
- Brief you each morning on your moves, your pipeline and what changed this week.

Merlin asks before it spends a credit, and nothing is ever sent without your tap.

## Example prompts

1. Which companies are hiring a fractional sales leader right now, and what is my best way in at each?
2. Prep me for my call with Northwind Analytics on Thursday.
3. Draft a short first note to the decision maker at Northwind Analytics in my voice.
4. What should I charge for a fractional RevOps seat at a $5M to $20M SaaS company?
5. Run my Merlin morning brief.
6. Turn my last call with Northwind Analytics into a proposal draft. Do not send it.

(Northwind Analytics is a made-up example.)

## Tools

Read: `find_clients`, `prep_meeting`, `draft_outreach`, `weekly_changes`, `search_companies`, `find_company`, `get_company`, `list_open_roles`, `rate_benchmarks`, `ways_in`, `todays_moves`, `my_pipeline`, `my_account`, `my_voice`, proposals and evidence readers.
Write (only when the member asks): add a fact, a person or a seat they held; follow a company; saved searches; pipeline updates; proposal drafts.
Spend (asks first, every time): `unlock`.
Send (asks first, every time): sending a proposal or contract for signature; referring a company to a peer.

Every tool is marked read only or not, and spending and sending always wait for the member's yes.

## Privacy summary

Consistent with https://merlin.revenuenomad.com/privacy ("Your own AI assistant"):

- Your assistant uses Merlin's tools as you, after you allow it, and gets only what those tools return to you: what you would see in the Merlin app, with the same locks and credits.
- What your assistant's provider does with those answers is set by your own account with that provider. Merlin itself sends words of yours to Anthropic only after you say yes to that use.
- Your assistant can save things to Merlin for you if you ask: conclusions about your network, or your writing voice. Merlin refuses email text. Only you see what it saved.
- Merlin never sells what is private to you: your contacts, calendar, pipeline, notes, clients, prices, calls, messages or files. We never sell a list of people. A member opens the work email or phone of people they pick, with credits.
- Merlin never lets your data train anyone's models.
- Merlin keeps a log of what your assistant did (the tool, when, credits and outcome; never what it asked or what came back), which you can see in Agent access.
- You can see and disconnect every assistant you added in the Merlin app at any time. An assistant unused for 30 days is signed out.
- People in California are shown without name or email, and people outside the US, in California or who opted out are never sent anywhere.

## Test account

Reviewers need a Merlin account on the trial. Request one at hello@revenuenomad.com; the owner creates it before submitting.

## Where to submit

- **Claude:** Anthropic's connector directory submission form (linked from Claude's help center under remote MCP connectors).
- **ChatGPT:** the OpenAI developer platform, Apps and plugins submission, with the files in `plugin/merlin/` (`plugin.json`, `mcp.json`, `skills/`, `assets/`).
