import type { FirstdayLead, FirstdayPick } from "./firstdayTypes";

/** A company on the member's map. Null name: locked for them, described and never named. */
export interface SessionCo {
  id: string;
  name: string | null;
  /** "SaaS", what a locked one is called. */
  kind: string | null;
}
/** Someone the member knows at a company they can see, from their own sources. */
export interface SessionKnown {
  co: SessionCo;
  who: string;
  title: string | null;
  /** "4 meetings, last in October" */
  how: string;
}
/** A fractional on file who worked at a company the member can see. */
export interface SessionPast {
  co: SessionCo;
  who: string;
  seat: string;
}
export interface SessionPeople {
  /** off: not on this Merlin. ask: can be connected. reading: the first read runs. on: read. again: it needs connecting again. */
  google: "off" | "ask" | "reading" | "on" | "again";
  /** Google checked Merlin's app: Google leads. Off, LinkedIn does (RN_GOOGLE_VERIFIED). */
  googleFirst: boolean;
  /** What it is on while it reads. */
  stage: "calendar" | "contacts" | "gmail" | "matching" | null;
  /** Their LinkedIn file or a contacts file is in. */
  file: boolean;
  files: boolean;
  /** Asked LinkedIn, and whether the file can be ready. */
  asked: "wait" | "due" | null;
  /** One line a company, the best person there. `five`: at their first companies; else at others. */
  known: { five: boolean; n: number; rows: SessionKnown[] };
  /** True with nothing connected: who worked at their first companies, else at their own clients. */
  past: { at: "five" | "clients"; n: number; rows: SessionPast[] } | null;
}
export interface SessionView {
  five: (FirstdayPick & { kind: string | null })[];
  lead: FirstdayLead | null;
  people: SessionPeople;
  slack: { can: boolean; state: "ask" | "on" | "confirm"; channel: string | null; /** Slack accepted the first alert, about the first company. */ posted: boolean };
  /** The best fractional to invite from their own sources, not on Merlin yet. */
  invite: { id: string; name: string; line: string } | null;
  /** Their last invite. `sent`: the email went. */
  invited: { first: string | null; sent: boolean; joined: boolean } | null;
  credits: number;
  bonus: number;
}
