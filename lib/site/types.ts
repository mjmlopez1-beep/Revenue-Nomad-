/**
 * What a website builder has to do for Merlin, one file each (./webflow.ts), and what Merlin keeps of a connected website
 * (State.proof.by[member].site). The member's alone: never in admin, the export, an email or a log. Its keys are sealed, never shown
 * again, and gone when they disconnect or close their account.
 */
import type { Outcome } from "./menuScript";

export const CONNECTS = ["webflow"] as const;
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
  /** Their plan there takes no code: the link is theirs to add. */
  no?: "plan";
  /** What a real look at the public website found last. */
  saw?: { r: Outcome; at: string };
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

/** Why a builder did not do it. `plan`: the member's plan there doesn't allow it. `key`: the connection ended. */
export type SiteWhy = "plan" | "key" | "busy" | "refused" | "down";
export class SiteProblem extends Error {
  constructor(
    public why: SiteWhy,
    public status = 0,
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
  /** The app Merlin registered there is set up. */
  ready(): boolean;
  /** A page made with it. */
  spot(html: string): boolean;
  /** The builder's own page that asks for the member's yes. */
  ask(o: { state: string; back: string }): string;
  /** The yes, for keys. Null: it isn't one. */
  keys(q: URLSearchParams, back: string): Promise<string | null>;
  sites(keys: string): Promise<SiteRef[]>;
  /** The menu link, and the line that says who visits when there is one. Not public until a publish. */
  put(keys: string, site: SiteRef, o: { url: string; origin: string; line: string | null }): Promise<Record<string, string>>;
  /** Only ever from the member's own press. */
  publish(keys: string, site: SiteRef): Promise<void>;
  /** Everything Merlin added, and nothing else. Public after a publish. */
  takeOut(keys: string, site: SiteRef): Promise<void>;
  /** Merlin's access ends there. */
  end(keys: string): Promise<boolean>;
  menu: MenuPart;
}
