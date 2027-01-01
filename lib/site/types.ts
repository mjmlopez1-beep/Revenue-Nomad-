/**
 * What a website builder has to do for Merlin, one file each (./webflow.ts), and what Merlin keeps of a connected website
 * (State.proof.by[member].site). The member's alone: never in admin, the export, an email or a log. Its keys are sealed, never shown
 * again, and gone when they disconnect or close their account.
 */
import type { Outcome } from "./menuScript";

export const CONNECTS = ["webflow", "wordpress", "lovable", "wix"] as const;
export type BuilderKey = (typeof CONNECTS)[number];

export interface SiteRef {
  id: string;
  name: string;
  /** Its public address, and every host it has. */
  url: string;
  hosts: string[];
}
/** What Merlin put there: enough to change it, find it and take it out. */
export interface Put {
  /** Where the menu link leads. */
  url: string;
  /** The code's versions at the builder. */
  marks: Record<string, string>;
  /** Who visits is counted too, by this key of theirs (lib/visitors). */
  track?: string;
}
export interface SiteConn {
  builder: BuilderKey;
  /** Sealed (lib/google/crypto.ts). */
  keys: string;
  /** Other keys of the same builder this member gave, sealed: ended with `keys`, never before (SiteBuilder.whole). */
  also?: string[];
  at: string;
  /** More than one website came back: they pick. */
  pick?: SiteRef[];
  site?: SiteRef;
  put?: Put;
  /** Merlin published it, or they said they will. */
  upAt?: string;
  later?: true;
  /** The check under way: a code used once, kept scrambled. */
  look?: { h: string; at: string };
  /** Why Merlin's link can't go in, so it is theirs to add: their plan takes no code, no menu found, a Case studies of their own, an account that may not change the menu. */
  no?: ByHandWhy;
  /** Merlin's line for that website, where the builder doesn't take it from outside: theirs to paste. */
  line?: { key: string; saw?: true };
  /** What a real look at the public website found last. */
  saw?: { r: Outcome; at: string };
  /** A change the builder was asked for, where it writes the website's code itself. `lines`: read, and theirs to accept. */
  draft?: { way: "in" | "out"; id: string; msg: string; at: string; url: string; track?: string; line?: string; lines?: ChangedLine[] };
  /** What they accepted, to ask for it to go again. */
  lines?: ChangedLine[];
  /** The builder ended the connection while something of Merlin's is there: the key is no good, and the website is not forgotten. */
  ended?: true;
  /** The link is out of the code: the next publish takes it off the website and ends the connection. */
  out?: true;
}
/** One whole line of the website's code. */
export interface ChangedLine {
  file: string;
  line: string;
}

/** Something a builder changed that Merlin did not ask for. `add`: false: a line taken away. Null: `line` says itself what it is (a file made or renamed, a part that can't be read). */
export interface MoreLine extends ChangedLine {
  add: boolean | null;
}

/** A website Merlin can't connect: they add the link and the line themselves. */
export interface SiteBuilt {
  /** A key of ./hand.ts HAND, or the name they typed. Null: they don't know. */
  b: string | null;
  at: string;
  /** Their website's address, without the https. */
  site: string;
  /** Asked once. "yes": one alert, the day Merlin can connect it. */
  alert?: "yes" | "no";
  /** That alert: in the bell, and by email (or the day it was clear no email goes). */
  told?: string;
  mailed?: string;
  /** The key of Merlin's line for this website (lib/visitors). */
  track?: string;
  /** What the last look found. `link: "said"`: Merlin can't read the menu, and they said it is there. */
  saw?: { link: "yes" | "no" | "blind" | "said"; line: boolean | null; at: string };
}

export const BY_HAND = ["plan", "none", "same", "role", "more"] as const;
export type ByHandWhy = (typeof BY_HAND)[number];
/** Why a builder did not do it. `plan`: the member's plan there doesn't allow it. `role`: their account there may not. `more`: it changed more than it was asked. `key`: the connection ended. */
export type SiteWhy = ByHandWhy | "credits" | "key" | "busy" | "refused" | "down";
export class SiteProblem extends Error {
  constructor(
    public why: SiteWhy,
    public status = 0,
    /** With "more": all of it, to show the member. Never kept. */
    public more: MoreLine[] = [],
  ) {
    super(`website: ${why} ${status}`);
  }
}

/** The menu part alone, so a builder can change how it adds the link and nothing else. */
export interface MenuPart {
  /** How the link is seen: "script" adds it when a page opens, "page" is in the page itself. */
  seen: "script" | "page";
  code(url: string, origin: string): string;
}
export interface SiteBuilder {
  key: BuilderKey;
  name: string;
  /** What is saved there is public at once: the link waits for the member's press, there is nothing to publish, and it takes no line unless its `menu` is a script. */
  live?: true;
  /** The app Merlin registered there is set up. */
  ready(): boolean;
  /** A page made with it. */
  spot(html: string): boolean;
  /** The builder's own page that asks for the member's yes. `keep` comes back to `keys`, sealed with the state. */
  ask(o: { state: string; back: string; site: string }): Promise<{ url: string; keep?: string }>;
  /** The yes, for keys. Null: it isn't one. */
  keys(q: URLSearchParams, back: string, keep?: string): Promise<string | null>;
  sites(keys: string): Promise<SiteRef[]>;
  /** The menu link, and the line that says who visits when there is one. Not public until a publish. */
  put(keys: string, site: SiteRef, o: { url: string; origin: string; line: string | null; /** What Merlin put there before. */ was?: Record<string, string> }): Promise<Record<string, string>>;
  /** Only ever from the member's own press. */
  publish(keys: string, site: SiteRef): Promise<void>;
  /** Everything Merlin added, and nothing else. Public after a publish. */
  takeOut(keys: string, site: SiteRef, put: Put): Promise<void>;
  /** A builder that writes the code itself: asked for a draft, which the member reads before it is accepted. Each start is their own press. `look`: null while it is written. */
  draft?: {
    start(keys: string, site: SiteRef, o: { way: "in"; url: string; line: string | null } | { way: "out"; lines: readonly ChangedLine[] }): Promise<{ id: string; msg: string }>;
    look(keys: string, site: SiteRef, d: { id: string; msg: string }, want: { way: "in"; url: string; line: string | null } | { way: "out"; lines: readonly ChangedLine[] }): Promise<ChangedLine[] | null>;
    accept(keys: string, site: SiteRef, d: { id: string }): Promise<void>;
    reject(keys: string, site: SiteRef, d: { id: string }): Promise<void>;
  };
  /** Keys that end soon, for new ones. Null: these still hold. */
  fresh?(keys: string): Promise<string | null>;
  /** Ending one key there may end every key the same person gave. So another one of theirs is kept beside the one in use, and ends with it. */
  whole?: true;
  /** Merlin's access ends there. */
  end(keys: string): Promise<boolean>;
  /** Not there: the builder's own menu is changed. */
  menu?: MenuPart;
}
