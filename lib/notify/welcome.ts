/**
 * Set-up's step 4 (Connect Slack, mockups S1 to S3): the one welcome message, posted the moment Slack connects from set-up,
 * to the member's own Slack only (a direct message: a shared channel waits for their yes and gets no welcome). It shows
 * today's top pick, the first of Merlin's first three (lib/firstThree.ts, through lib/movesView.ts movesFor), with its
 * reason and one link back to Merlin. Daily picks then follow Crystal Ball's own schedule (lib/radar).
 *
 * Free rules: a company still locked for the member is described by its free facts, never named, and opens in Merlin.
 * Pure: the caller hands the pick in (lib/notify/index.ts finishSlackApp).
 */
import { links, type Alert } from "./format";

/** The pick as the welcome reads it: the member's own move (lib/moves.ts Move), nothing more. */
export interface WelcomePick {
  /** The company's public id, as the member's table has it. */
  id: string;
  /** The name where the member may see it, else null (locked: described, never named). */
  name: string | null;
  hidden: boolean;
  /** "SaaS · 51–200 · Austin, TX", the free facts. */
  facts: string;
  /** The signal, a clause after the name ("lost its VP Sales in November"). */
  signal?: string | null;
  /** What happened and why now, one sentence. */
  why: string;
}

export const WELCOME_HEADLINE = "Your first daily pick";
export const WELCOME_FOOTER = "Your picks arrive here each morning, and you can change them in Merlin's Settings.";

const capFirst = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const sentence = (v: string) => {
  const t = capFirst(v.trim().replace(/\s+/g, " "));
  return !t ? "" : /[.!?]$/.test(t) ? t : `${t}.`;
};

/** The welcome post. No pick today: the same short hello, saying when the picks come. */
export function welcomeAlert(base: string, pick: WelcomePick | null): Alert {
  const home = links.home(base);
  if (!pick)
    return { kind: "test", count: 1, headline: "Merlin is connected", lines: [WELCOME_FOOTER], url: home, footer: WELCOME_FOOTER };
  const named = !pick.hidden && !!pick.name;
  const title = named ? pick.name! : "A company that fits you";
  // S3: "Northwind Labs", then "Lost its VP Sales in November." The name is said once, as the link.
  const text = sentence(pick.signal || pick.why);
  const note = named ? [pick.signal ? sentence(pick.why) : "", pick.facts].filter(Boolean).join(" ") : pick.facts;
  const url = named ? links.company(base, pick.id) : home;
  return {
    kind: "test",
    count: 1,
    headline: WELCOME_HEADLINE,
    lines: [`${title}. ${text}`.trim()],
    url,
    button: "Open in Merlin",
    footer: WELCOME_FOOTER,
    entries: [
      {
        title,
        ...(named && url ? { link: url } : {}),
        text,
        ...(note ? { note } : {}),
        button: { text: "Open in Merlin", url },
      },
    ],
  };
}
