# Fresh-eyes walkthroughs

A release gate the owner approved: someone who has never seen Merlin plays a new fractional with one goal,
and reports every point where they hesitated, guessed or got lost. Each screen is judged against the four
questions in CLAUDE.md: is it easy, is it simple, is it foolproof, is it beautiful. **Confusion blocks a release
the way a bug does.**

It has two parts.

1. **Capture** (deterministic, no model, runs in CI as a smoke check): `scripts/fresh-eyes.mjs` walks each goal
   in `scripts/fresh-eyes/goals/*.mjs` in a real browser, on desktop (1440 x 900) and on an iPhone 13, and writes
   what the member saw and did at every step.
2. **Judge** (people or Claude agents, never in CI): reads only the capture and this page, and writes findings.

## Running the capture

The server is the usual test server on the made-up seed, with the goals' members added to its state:

```bash
T=<a scratch folder>
node scripts/make-test-seed.mjs $T/seed.json
node scripts/test-journey.mjs --state $T/seed.json $T/state.json
node scripts/fresh-eyes.mjs --state $T/seed.json $T/state.json      # adds the goals' members
mkdir -p $T/data && cp $T/state.json $T/data/intel.json
npx next build
# Start the server with the env block in scripts/test-all.sh's fresh-eyes line (the new look, billing against a
# fake Stripe, email and Google against the fakes the capture serves on the --mock port), then:
node scripts/fresh-eyes.mjs --base http://localhost:<port> --seed $T/seed.json --mock <mock port> --out $T/capture
```

`--goals a,b` runs some goals, `--devices desktop` or `--devices iphone` one device. Every company, person and
email in a capture is made up.

### What a capture holds

```
capture/
  index.json                      every walk: goal, device, steps, whether the walk reached its goal
  <goal id>/index.json            the goal, the persona, and per device every step (below)
  <goal id>/<device>/NN.png       the screen as the member saw it (the viewport)
  <goal id>/<device>/NN-full.png  the whole page, for what sat below the fold
  <goal id>/<device>/NN.txt       the visible text of the main area, and of any open dialog (which has focus)
```

Each step in `<goal id>/index.json` has: `address`, `tabTitle`, `dialog` (the open dialog's name, or null),
`headings`, `messages` (toasts and live messages), `controls` (every visible button, link, tab and field with
its `label`, `role`, `where` it sits: main, dialog, navigation, `size` in CSS px, `inView` above the fold,
`selected`, `disabled`, `value`), `sidewaysScrollPx`, `errors` (page errors and server 5xx), and `action`:

| action.kind | meaning |
|---|---|
| `open address` | typed an address or opened an email link (only where a real member would) |
| `read` | stopped to read; `why` says what the member was looking for |
| `click` / `type` | pressed or typed; `label` is the control's text; `why` is the member's reason |
| `looked-for (not there, moved on)` | the member looked for something (`lookedFor`) and it was not on screen |
| `stuck` | the member looked for the next thing and could not find it; the walk ends there |
| `end` | the last screen; `why` says whether the goal was reached |

`foundBy` says how the control was found: `first thing looked for`, or `fallback N of M`, which means the
most obvious words were not there and the member had to try other words. `note` on a click says it was not
pressable as it stood (covered, or only after pointing at it). The step's screenshot and text are the screen
**before** the action: the screen the member decided on.

The script that drives the walk knows where things are, a newcomer does not. **Never treat the script's choice
as proof the screen was clear.** Judge each screen on its own.

## Judging a capture

### Rules

- Read only the capture folder and this page. **Never read the source code**, the tests, the commit history or
  other docs. A newcomer has none of that.
- Play the persona in `<goal id>/index.json`: their goal (`goal`, and `goalDetail` per device when present),
  who they are, their plan. They know their own work. They know nothing about Merlin, its words (credits,
  seats, Crystal Ball, warm paths, unlock) or its pages.
- Go step by step, desktop first, then the iPhone. For each step open `NN.png` (and `NN-full.png` when the
  answer could be below the fold), read `NN.txt`, and scan `controls`.
- Data is made up ("Qaco18", names ending in "qa", "example" addresses). Never report the made-up names as
  confusing. Do report the shape around them (five identical rows, a name cut off, a missing name).

### For every step, answer three questions

1. **What does a first-time member think the next action is?** Say it in their words, before looking at what
   the script pressed.
2. **Did the screen answer it?** Yes (one obvious control, plainly named, in view), partly (it is there, but
   below the fold, under other words, one of several that look alike, or named in Merlin's own words), or no.
3. **Is anything on this screen confusing, wrong, or in the way?** Each one is a finding.

### What counts as a finding

Hesitation, guessing or getting lost, judged against CLAUDE.md's product principles:

- **Easy**: the next step is not the biggest, plainest thing on screen; it is below the fold; the member must
  hunt through navigation; a tap target is under 44 px on the phone; a control only works on hover.
- **Simple**: more than one thing claims to be next; words that explain nothing; the same thing said twice; a
  word only Merlin uses, unexplained at the moment it matters; a screen asking for something before showing
  the payoff.
- **Foolproof**: a button that does nothing or something else than it says; a price, count or promise that
  disagrees with another screen (free here, credits there); two buttons that could mean save (Done and Save);
  a dead end; a limit that bites silently; an error.
- **Beautiful**: overlapping or cut-off text, rows that all read the same, cramped or crowded layout,
  sideways scrolling, clashing emphasis.
- **Copy rules** (CLAUDE.md): an em dash; an AI or tool word (AI, Claude, ChatGPT, Clay, LLM) outside the
  places a member connects or uses their own tool; Merlin saying "we"; vague subtext; not naming the exact thing.

`looked-for` and `stuck` steps are strong evidence: say whether a newcomer would have found another way.

### Severity

| severity | use it when |
|---|---|
| `blocks` | a newcomer cannot reach the goal, or would reasonably give up, or would do something they did not intend (spend, send, discard their input). Blocks the release. |
| `confuses` | a newcomer gets there, but hesitates, guesses or backtracks; or the screen says something that contradicts another screen. Blocks the release unless the owner waives it. |
| `polish` | the goal is unaffected but the screen fails one of the four questions in a small way (spacing, wording, emphasis). Does not block. |

When unsure between two, pick the higher one and say why in `why`.

### Scoring each screen

Once per distinct screen (an address plus an open dialog counts as its own screen), score each of the four
questions 1 to 5. 5: nothing to fix. 4: polish only. 3: one confusing point. 2: several, or the next step is
hard to find. 1: a newcomer is stuck here. Give one line of why for any score under 5.

### Output

Write one JSON document per goal, valid against the schema below, and nothing else. The caller merges them.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Fresh-eyes findings for one goal",
  "type": "object",
  "required": ["goal", "reachedGoal", "summary", "steps", "screens", "findings"],
  "properties": {
    "goal": { "type": "string", "description": "the goal id" },
    "reachedGoal": {
      "type": "object",
      "description": "would a newcomer reach the goal, per device (your judgment, not the script's)",
      "properties": { "desktop": { "enum": ["yes", "with effort", "no"] }, "iphone": { "enum": ["yes", "with effort", "no"] } }
    },
    "summary": { "type": "string", "description": "two or three sentences: how the walk felt for a newcomer" },
    "steps": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["device", "step", "expectedNext", "answered"],
        "properties": {
          "device": { "enum": ["desktop", "iphone"] },
          "step": { "type": "integer" },
          "expectedNext": { "type": "string", "description": "what a first-time member thinks the next action is, in their words" },
          "answered": { "enum": ["yes", "partly", "no"] },
          "note": { "type": "string" }
        }
      }
    },
    "screens": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["screen", "device", "easy", "simple", "foolproof", "beautiful"],
        "properties": {
          "screen": { "type": "string", "description": "a short name, e.g. \"Warm Paths, before any import\"" },
          "device": { "enum": ["desktop", "iphone", "both"] },
          "steps": { "type": "array", "items": { "type": "integer" } },
          "easy": { "type": "integer", "minimum": 1, "maximum": 5 },
          "simple": { "type": "integer", "minimum": 1, "maximum": 5 },
          "foolproof": { "type": "integer", "minimum": 1, "maximum": 5 },
          "beautiful": { "type": "integer", "minimum": 1, "maximum": 5 },
          "why": { "type": "string" }
        }
      }
    },
    "findings": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["id", "severity", "question", "screen", "device", "steps", "quote", "what", "why", "fix"],
        "properties": {
          "id": { "type": "string", "description": "<goal id>-<n>" },
          "severity": { "enum": ["blocks", "confuses", "polish"] },
          "question": { "enum": ["easy", "simple", "foolproof", "beautiful", "copy"] },
          "screen": { "type": "string" },
          "device": { "enum": ["desktop", "iphone", "both"] },
          "steps": { "type": "array", "items": { "type": "integer" }, "minItems": 1 },
          "screenshot": { "type": "string", "description": "path inside the capture, e.g. invite-friend/iphone/04.png" },
          "quote": { "type": "string", "description": "the confusing text exactly as on screen, or \"(none)\" for a missing thing" },
          "what": { "type": "string", "description": "what a newcomer thinks or does here" },
          "why": { "type": "string", "description": "why it hurts, tied to the four questions or CLAUDE.md" },
          "fix": { "type": "string", "description": "a concrete suggested change, in member-facing words where it is copy" }
        }
      }
    }
  }
}
```

One problem seen on both devices is one finding with `device: "both"`. Repeat a finding across goals only
when it hurts that goal in its own way; the caller removes duplicates.

### Do not

- Fix anything, or suggest fixes in code. Fixes are member-facing changes in words a designer can act on.
- Count a step as fine because the script found the control. `foundBy: fallback` and `note` say otherwise.
- Report made-up data as a problem, or report what the capture cannot show (speed, animation) as fact.

## Adding a goal

Add `scripts/fresh-eyes/goals/NN-<id>.mjs`. The first goal file's header describes the shape: the goal in the
member's words, the persona, their plan, two made-up seed members (desktop, iPhone) and their starting state,
and the walk, where every press carries the member's reason and the words they would look for, most obvious
first. A walk never opens an address a member would not type, and never reads the page's code.
