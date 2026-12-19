# Merlin plugin

Merlin is a data exchange for fractional operators, by Revenue Nomad. This plugin connects Merlin to Claude and ChatGPT and adds six skills for the jobs members ask for most.

- Connector: `https://merlin.revenuenomad.com/api/mcp` (streamable HTTP, OAuth sign-in in the browser; no key to paste)
- Support: hello@revenuenomad.com
- Privacy: https://merlin.revenuenomad.com/privacy

## Skills

| Skill | What it does | Merlin tools |
| --- | --- | --- |
| `morning-brief` | Today's moves, pipeline, this week's changes and new roles, then three moves | `todays_moves`, `my_pipeline`, `weekly_changes`, `list_open_roles` |
| `find-clients` | Companies to go after, ranked, with why each fits and the way in | `find_clients`, `search_companies`, `list_open_roles`, `ways_in` |
| `prep-call` | One brief for a call: facts, seats, people, ways in, rate, questions | `prep_meeting`, `find_company` |
| `call-to-proposal` | A call to a proposal draft; stops before sending | `list_granola_calls`, `draft_proposal_from_call`, `match_evidence`, `update_pipeline`, `get_proposal` |
| `what-to-charge` | The rate band for a seat against the member's own rate | `my_account`, `rate_benchmarks` |
| `give-back` | Facts, seats and people the member knows, shown first, then added | `my_account`, `add_my_seat`, `add_company_fact`, `add_person` |

A daily scheduled-task template is in `scheduled/morning-brief.md`.

## Rules every skill keeps

- Merlin asks before it spends a credit. Nothing is sent without the member's tap.
- A locked company is described by its facts, never named or guessed.
- No invented facts, names or numbers: only what Merlin's tools return.
- Merlin never reads the words of an email.

## Install

**Claude Code**

```
/plugin marketplace add mjmlopez1-beep/Revenue-Nomad-
/plugin install merlin@revenue-nomad
```

Or the connector alone: `claude mcp add --transport http merlin https://merlin.revenuenomad.com/api/mcp`

**Claude (claude.ai and desktop):** Customize or Plugins, then Connectors, + Add, Add custom connector, paste the connector address, Continue, then Add. The skills come with the directory listing once Merlin is listed.

**ChatGPT:** go to chatgpt.com/plugins, pick the plus button, then Add custom MCP server. Name it Merlin, paste the address under Connection, choose OAuth, tick "I understand and want to continue", then Create as a plugin.

## Files

| File | For |
| --- | --- |
| `.claude-plugin/plugin.json` | Claude Code plugin manifest |
| `.mcp.json` | Claude Code: the remote server (`type: http`) |
| `plugin.json` | Portable manifest (agent-plugins.org schema 1.0.0) with the ChatGPT interface under `extensions."com.openai"` |
| `mcp.json` | Portable server config (`streamable-http`, OAuth with dynamic client registration) |
| `skills/<name>/SKILL.md` | The six skills, each with `name` and `description` frontmatter |
| `assets/merlin-icon-512.png` | Logo, 512 by 512 |
| `../../.claude-plugin/marketplace.json` | Claude Code marketplace at the repo root |
| `../../.agents/plugins/marketplace.json` | ChatGPT repo marketplace |

## What is not certain yet

- **ChatGPT format.** Written to OpenAI's plugin docs (developers.openai.com/plugins/build/plugins) as of December 2026: the portable `plugin.json` and `mcp.json` with the `com.openai` extension, and `.agents/plugins/marketplace.json`. The field names under `extensions."com.openai".interface` and the accepted `category` values may change; check them before submitting.
- **Scheduled tasks.** Neither Claude nor ChatGPT documents a plugin file for a scheduled task. `scheduled/morning-brief.md` is a template the member (or a skill) uses to create one by hand.
- **Merlin also accepts** Client ID Metadata Documents as well as dynamic client registration, so either OAuth client mode works.
- **Plan.** Assistant access is for Merlin's trial, Pro and Close plans.
