# Scheduled task: Merlin morning brief

**Name:** Merlin morning brief
**When:** Every weekday at 8am, in the member's own time zone
**Schedule rule (for apps that take one):** `RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=8;BYMINUTE=0`

**Prompt:**

> Every weekday at 8am: run the Merlin morning brief. Use the morning-brief skill: my moves today, my pipeline and follow-ups due, what changed this week at companies I follow and in my saved searches, new open roles in my function, then the three moves I should make first. Read only. Do not unlock, add or send anything.

## How to set it up

- **ChatGPT:** ask "Every weekday at 8am, run my Merlin morning brief" in a chat with Merlin connected. ChatGPT offers to make it a scheduled task.
- **Claude:** where scheduled tasks are available, create one with the prompt above and the weekday 8am schedule. Merlin must be connected in that workspace.
- **Claude Code:** run the prompt from a scheduled job of your own with Merlin added (`claude mcp add --transport http merlin https://merlin.revenuenomad.com/api/mcp`).

The brief only reads. Anything that spends a credit or sends still waits for the member.
