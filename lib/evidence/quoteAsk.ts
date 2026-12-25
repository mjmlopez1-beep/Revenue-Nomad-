/**
 * A case study with no quote yet: a short, ready-to-send note asking the client contact for one. A draft only. Merlin
 * never sends it: the member copies it or opens it in their own email and sends it themselves. Pure, no I/O.
 *
 *   quoteAsk(c, me)   { to, subject, body, mailto }: to the person named on the case when there is one, else the most
 *                     senior title they worked with ("your CEO"), else nobody named ("Hi,"). The result is the
 *                     member's own numbers as typed, never anything added.
 */
import { withUnit } from "./types";

export interface QuoteAskIn {
  client: { name?: string | null; label: string };
  role: string;
  title: string;
  quote: { by?: string; title?: string } | null;
  workedWith: { title: string }[];
  outcomes: { k: string; before: string; after: string; unit?: string }[];
  took: string;
}

export interface QuoteAsk {
  /** Who the note is to, as the member reads it: "Dana Park", "the CEO", or null. */
  to: string | null;
  subject: string;
  body: string;
  /** Opens the member's own email with the note in it, no address filled: they pick who it goes to and press send. */
  mailto: string;
}

const flat = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").trim();
const isBlank = (x: string) => /^\[[^\]]*\]$/.test(x);
const SENIOR = /\b(ceo|founder|president|coo|cro|cmo|cfo|vp|head|chief|owner|partner|director)\b/i;

export function quoteAsk(c: QuoteAskIn, me: { name: string }): QuoteAsk {
  const by = flat(c.quote?.by);
  const named = by && !isBlank(by) ? by : "";
  const first = named.split(" ")[0] ?? "";
  const titles = c.workedWith.map((w) => flat(w.title)).filter((t) => t && !isBlank(t));
  const title = flat(c.quote?.title) && !isBlank(flat(c.quote?.title)) ? flat(c.quote?.title) : titles.find((t) => SENIOR.test(t)) ?? "";
  const to = named || (title ? `the ${title.replace(/^the\s+/i, "")}` : null);
  const client = flat(c.client.name) || "your team";
  const seat = flat(c.role) ? ` as your ${flat(c.role).replace(/^(?:a|an|the)\s+/i, "")}` : "";
  const o = c.outcomes.find((x) => flat(x.k) && flat(x.before) && flat(x.after) && !isBlank(flat(x.after)));
  const took = flat(c.took) && !isBlank(flat(c.took)) ? ` in ${flat(c.took).replace(/^in\s+/i, "")}` : "";
  const k = o ? (/^[A-Z]{2,}/.test(flat(o.k)) ? flat(o.k) : flat(o.k).replace(/^./, (x) => x.toLowerCase())) : "";
  const result = o ? `${k} went from ${withUnit(flat(o.before), o.unit)} to ${withUnit(flat(o.after), o.unit)}${took}` : "";
  const myFirst = flat(me.name).split(" ")[0] || "";
  const lines = [
    first ? `Hi ${first},` : "Hi,",
    "",
    `I'm writing up a few short case studies, and my work with ${client}${seat} is one I'd like to share.${result ? ` The result I'd mention: ${result}.` : ""}`,
    "",
    "Would you write one or two sentences about working together? I'll show you exactly how it reads before I use it anywhere.",
    "",
    "Thank you,",
    myFirst,
  ];
  const body = lines.join("\n").replace(/\n+$/, "");
  const subject = "A quick favor: a line about our work together";
  return { to, subject, body, mailto: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}
