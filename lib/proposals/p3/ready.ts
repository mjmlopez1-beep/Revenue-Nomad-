/**
 * Merlin's own six kinds of proposal (RN_P3_TEMPLATES), for a member with no old one to upload. Each holds the parts a
 * client reads, in the order they ask: what they said, what changes, how the work runs, what it costs, how it ends.
 *
 * The words are plain and fit any seat (sales, marketing, finance, people, operations). They hold no price, no result and
 * no client: the price is the member's, the proof comes from their Evidence Bank, and what the client said is written
 * new each time. Pure data. scripts/test-p3-template.mts reads every line of it.
 */
import type { BlockKind, TplFrom, TplSells } from "./types";

export interface ReadyPart {
  title: string;
  kind: BlockKind;
  from: TplFrom;
  body?: string;
  /** The small label over it on the page, for a part the page has no name for. */
  label?: string;
}
export interface ReadyKind {
  sells: TplSells;
  /** What it is, in a few words, on its card. */
  line: string;
  parts: ReadyPart[];
}

const cover: ReadyPart = { title: "Cover", kind: "cover", from: "new" };
const heard: ReadyPart = { title: "What you told me", kind: "heard", from: "new" };
const proof: ReadyPart = { title: "Where this has worked before", kind: "proof", from: "match" };
const you: ReadyPart = { title: "Who you work with", kind: "operator", from: "new" };
const price: ReadyPart = { title: "The price", kind: "investment", from: "new" };
const sign: ReadyPart = { title: "Say yes", kind: "accept", from: "sign" };
const yours = (title: string, kind: BlockKind, lines: string[], label?: string): ReadyPart => ({ title, kind, from: "yours", body: lines.join("\n"), ...(label ? { label } : {}) });

export const READY: readonly ReadyKind[] = [
  {
    sells: "retainer",
    line: "The same fee every month",
    parts: [
      cover,
      heard,
      { title: "What will be different", kind: "outcomes", from: "new" },
      yours("The first 90 days", "plan", [
        "## Days 1 to 30: learn how you work",
        "- I talk with every person on the team, one at a time.",
        "- I read the numbers you already have and tell you what they say.",
        "- We agree on the three things to fix first.",
        "## Days 31 to 60: fix the first thing",
        "- The first fix is running, and written down.",
        "- One weekly meeting starts, with one page of numbers.",
        "- You see what moved and what didn't.",
        "## Days 61 to 90: hand it to your team",
        "- The other two fixes are running.",
        "- Someone on your team can run each one without me.",
        "- We decide what the next 90 days are for.",
      ]),
      yours("How a week works", "how", [
        "- Set days: You know which days I work for you. On those days I answer within the hour.",
        "- One meeting: 30 minutes with you. What moved, what is stuck, what I need from you.",
        "- One page on Friday: The numbers, the decisions we made, and what happens next week.",
      ]),
      yours("What you get", "custom", [
        "- I lead the work and the people who do it, as part of your team.",
        "- I am in your meetings, your tools and your chat.",
        "- Everything I build for you is written down, so it stays when I go.",
      ], "The work"),
      yours("What it doesn't include", "custom", [
        "- Software, ads and hiring fees. You pay those directly.",
        "- Work for another company you own.",
        "- A full-time seat. When you need one, I help you fill it.",
      ], "Limits"),
      yours("What I need from you", "custom", [
        "- One person who decides, and answers within a day.",
        "- A login to your tools and your numbers in week one.",
        "- 30 minutes a week, kept.",
      ], "Your part"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- After the first term we go month to month.",
        "- What I make for you is yours once it is paid for.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
  {
    sells: "audit",
    line: "An audit, then a monthly fee",
    parts: [
      cover,
      heard,
      yours("Part 1: the audit", "custom", [
        "- I talk with the people who do the work and the people who depend on it.",
        "- I check your numbers against what is happening.",
        "- I look at your tools, your meetings and what is written down.",
      ], "First"),
      yours("What you have at the end of it", "custom", [
        "- A short list of what is wrong, worst first, with what each one costs you.",
        "- What to fix, in which order, and who should do it.",
        "- One hour with you to go through it.",
        "- It is yours to keep. Do it with me, with your team, or with someone else.",
      ], "The report"),
      yours("Part 2: the work", "plan", [
        "## Month 1",
        "- We start with the first fix on the list.",
        "- One weekly meeting, with one page of numbers.",
        "## Month 2",
        "- The second fix, while the first one is handed to your team.",
        "## Month 3",
        "- The third fix.",
        "- We look at the list again and decide what is still worth doing.",
      ]),
      yours("You decide in between", "custom", [
        "- Part 2 starts only when you say so.",
        "- If the audit says you don't need me, I will tell you.",
      ], "Your choice"),
      yours("What I need from you", "custom", [
        "- One person who gets me what I ask for within a day.",
        "- A login to your tools before we start.",
        "- An hour each with the people closest to the problem.",
      ], "Your part"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- The audit has one price, whatever I find.",
        "- The monthly work can stop at the end of any month.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
  {
    sells: "project",
    line: "One price for one job",
    parts: [
      cover,
      heard,
      { title: "What you will have", kind: "outcomes", from: "new" },
      yours("How we get there", "plan", [
        "## Step 1: agree",
        "- We write down what done means, in one page, before I start.",
        "## Step 2: build",
        "- You see it early and rough, then again when it is close.",
        "- You tell me what to change each time.",
        "## Step 3: hand over",
        "- It works, your team can use it, and it is written down.",
        "- I stay close for two weeks in case something breaks.",
      ]),
      yours("What is in the price", "custom", [
        "- Everything in the steps above, until it is done.",
        "- Two rounds of changes at each look.",
        "- A short guide your team can follow without me.",
      ], "The work"),
      yours("What changes the price", "custom", [
        "- A new piece of work that is not in this proposal.",
        "- A third round of changes.",
        "- I tell you the cost first. Nothing is added until you say yes.",
      ], "Limits"),
      yours("What I need from you", "custom", [
        "- One person who decides.",
        "- An answer within two days when I show you something.",
        "- What you already have on this, before we start.",
      ], "Your part"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- Half is paid to start and half when it is done.",
        "- It is yours once it is paid for.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
  {
    sells: "advisory",
    line: "A few hours a month",
    parts: [
      cover,
      heard,
      yours("What you can bring me", "custom", [
        "- A decision you want a second opinion on.",
        "- A plan, a hire or a budget to look over before you commit.",
        "- A person on your team who needs someone to learn from.",
      ], "Use it for"),
      yours("How the hours work", "how", [
        "- One call: We set it for the same day each month, and you bring the questions.",
        "- In between: Send me a message. I answer within one working day.",
        "- Before a big day: Send me the deck, the offer or the numbers. I read it and write back.",
      ]),
      yours("What it doesn't include", "custom", [
        "- Doing the work itself. I tell you what I would do, and your team does it.",
        "- Hours that carry over. What isn't used this month is gone.",
      ], "Limits"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- Month to month. Stop at the end of any month.",
        "- Extra hours only when you ask for them.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
  {
    sells: "cover",
    line: "Until they hire",
    parts: [
      cover,
      heard,
      yours("The first two weeks", "plan", [
        "## Week 1: take over",
        "- I meet the team on day one, together and then one by one.",
        "- I take over the meetings that already exist.",
        "- I write down everything that is due in the next 30 days.",
        "## Week 2: show you where things stand",
        "- Every open decision has a name and a day.",
        "- You get one page: what is fine, what is late, what worries me.",
      ]),
      yours("While I hold the seat", "custom", [
        "- I run the team, its meetings and its numbers.",
        "- I make the decisions the seat makes, and bring you the big ones.",
        "- I keep the plan you have. I change it only when you ask me to.",
      ], "The work"),
      yours("Finding the right person", "custom", [
        "- I help you write what the job really is.",
        "- I meet the last three people and tell you what I think.",
        "- When they start, I stay two weeks to hand it over.",
      ], "The hire"),
      yours("What I need from you", "custom", [
        "- Tell the team who I am and what I decide, before day one.",
        "- A login to everything the last person used.",
        "- 30 minutes with you, twice a week, for the first month.",
      ], "Your part"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- We go month to month until the new person starts.",
        "- You choose who you hire. I am paid the same either way.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
  {
    sells: "sprint",
    line: "90 days on one goal",
    parts: [
      cover,
      heard,
      { title: "The one goal", kind: "outcomes", from: "new" },
      yours("90 days, in three parts", "plan", [
        "## Days 1 to 30: find where it breaks",
        "- I look at where it breaks, with the people it breaks for.",
        "- We pick one number to move, and write down where it is today.",
        "## Days 31 to 60: fix the first thing",
        "- We change one thing at a time, so we know what worked.",
        "- Every Friday you see the number.",
        "## Days 61 to 90: hand it to your team",
        "- What worked becomes how your team does it.",
        "- Someone on your team owns the number from here.",
      ]),
      yours("On day 90", "custom", [
        "- You have the number, before and after.",
        "- You have what we did, written down, so your team can repeat it.",
        "- We stop, or we agree on something new. Nothing renews by itself.",
      ], "How it ends"),
      yours("What it doesn't include", "custom", [
        "- A second goal. We write it down for later.",
        "- Software, ads and hiring fees. You pay those directly.",
      ], "Limits"),
      yours("What I need from you", "custom", [
        "- One goal that matters more than the others.",
        "- One person on your team, a few hours a week.",
        "- An answer within a day when I am stuck.",
      ], "Your part"),
      proof,
      you,
      price,
      yours("Terms", "terms", [
        "- One price for the 90 days, paid in three parts.",
        "- What I make for you is yours once it is paid for.",
        "- What you tell me stays private, during the work and after it.",
      ]),
      sign,
    ],
  },
];
/** What each kind is, in a few words. */
export const SELLS_LINE = Object.fromEntries(READY.map((k) => [k.sells, k.line])) as Record<TplSells, string>;
