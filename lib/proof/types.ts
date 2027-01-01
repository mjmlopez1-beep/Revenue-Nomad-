/**
 * What Merlin keeps for the pages a member makes public (RN_CASE_PAGES), in State.proof. Theirs alone until a page is published:
 * never in admin, another member's view, the export, an email or a log. Closing the account deletes all of it.
 */
import type { EvidenceCase } from "../evidence/types";
import type { SiteBuilt, SiteConn } from "../site/types";
import type { MenuLink } from "./menu";
import type { Lead } from "../visitors/lead";

export const LETTERS = [
  { k: "modern", t: "Modern" },
  { k: "classic", t: "Classic" },
  { k: "bold", t: "Bold" },
] as const;
export type Letters = (typeof LETTERS)[number]["k"];

export interface Mark {
  /** A picture as a data link. */
  src: string;
  /** Wider than it is high by enough to hold a name: the name isn't written beside it. */
  wide?: true;
}
/** The member's own company, asked once and shown on every page of theirs. */
export interface Company {
  name: string;
  site: string;
  logo: Mark | null;
  /** For a dark ground. Without one the light logo sits on white there. */
  dark: Mark | null;
  c: string;
  a: string;
  letters: Letters;
  /** "I work under my own name": the company is kept and shown nowhere. */
  solo?: true;
  at: string;
}

/** What a page leaves out. All of it shows unless the member says so. */
export interface Hides {
  client?: true;
  quote?: true;
  chart?: true;
  photo?: true;
}
export const HIDES = ["client", "quote", "chart", "photo"] as const;

/** One case study's public page. */
export interface CasePub {
  caseId: string;
  slug: string;
  /** The address holds the client's name. */
  named: boolean;
  on: boolean;
  /** First published, and last. */
  at: string;
  upAt: string;
  hide: Hides;
  /** Taken down by an admin after a report: only an admin lets it back. */
  held?: true;
  /** The case study as it was when the member pressed Publish. A later change waits for them to press it again. */
  snap: EvidenceCase;
}

/** What clients said on the member's own Revenue Nomad profile, kept only while they show it here (./nomad.ts). */
export interface NomadKeep {
  url: string;
  count: number;
  /** `co`: the client it is about, so a client the member hides takes theirs along. Never shown. */
  quotes: { text: string; by: string; title: string; co: string }[];
  /** Which jobs on the profile are theirs: the page can hold another person's. */
  jobs: { company: string; start: string | null }[];
  /** Last read, and last asked when Revenue Nomad did not answer. */
  at: string;
  tried?: string;
}
/** Someone who sent the form on a public page, with what the pages alone need. Kept until the member deletes it or closes their account, on every plan. */
export interface StoredLead extends Lead {
  /** The case study they wrote from. Null: the Proof page. */
  caseId: string | null;
  /** What the lead did to the deal, for Undo: what changed (lib/pipeline.ts undoTap), or that the lead made it. */
  undo?: { from: string | null; prev?: string; post?: string };
  /** The member took the move back. */
  undone?: true;
  /** Its company and its deal were worked out. Until then the daily jobs try again. */
  settled?: true;
  /** Sent so fast, or without the page's own mark, that a program may have; or one of many from one address. It is a lead all the same. */
  doubt?: true;
  /** Past the day's limit: a lead like any other, but its company is not added for everyone. */
  over?: true;
  /** When it was joined to a company whose record is locked for the member. */
  shut?: string;
  /** The member was told of it, by itself or with others (lib/visitors/tell.ts). */
  told?: true;
}
/** The member's own address (./domains.ts). */
export interface OwnHost {
  name: string;
  /** Random: in the record that says it is theirs, and in Merlin's own name for it. */
  code: string;
  at: string;
  /** Since when it is theirs and opens. Links use it from then on. */
  okAt?: string;
  seenAt?: string;
  saw?: { cname: boolean; txt: boolean };
  /** When a record was first missing. */
  goneAt?: string;
  /** Merlin asked Cloudflare to answer for it, and its id there (./front.ts). */
  asked?: true;
  /** The member said the records are there. */
  told?: true;
  front?: string;
}
/** The Proof page: every public case study on one page. */
export interface HomePub {
  on: boolean;
  at: string;
  upAt: string;
  /** Written by the member. Without them, Merlin's own (./seam.ts pitchOf, askOf). */
  head?: string;
  rn?: NomadKeep;
  held?: true;
}

/** What Merlin offers beside the pages: the Proof page, the Talk button, and Case studies in their website's menu. */
export const OFFERS = ["home", "talk", "site"] as const;
export type Offer = (typeof OFFERS)[number];
export interface ProofBook {
  /** /proof/<slug>: fixed at the first publish. */
  slug?: string;
  company?: Company;
  /** Their website's menu, as they saved it (./menu.ts). */
  menu?: { links: MenuLink[]; at: string };
  home?: HomePub;
  pages: CasePub[];
  /** Case studies the member put first, the first one first. The rest follow by date. */
  order?: string[];
  /** Offers they said Not now to. None is made again. */
  no?: Offer[];
  /** Newest first. Never behind a plan. */
  leads?: StoredLead[];
  /** Messages refused because the list was full: how many, and when last. Never whose. Gone when the member makes room. */
  full?: { n: number; at: string };
  /** What each "Delete likely spam" took, until it is gone for good (`binMs`). Shown to nobody, counted nowhere. */
  bin?: { at: string; leads: StoredLead[] }[];
  /** When leads were told by themselves in the last day, and when the rest were last told together. */
  told?: { own: string[]; all?: string };
  host?: OwnHost;
  /** Their website, connected (lib/site). */
  site?: SiteConn;
  /** What their website is built on, as they said, and whether they want to hear when Merlin can connect it (lib/site/built.ts). */
  built?: SiteBuilt;
  /** Case study addresses given up (./address.ts spent). */
  spent: string[];
}

export const REPORTS = [
  { k: "false", t: "Something on it is not true" },
  { k: "permission", t: "It uses my name or logo without permission" },
  { k: "other", t: "Something else" },
] as const;
export type ReportWhy = (typeof REPORTS)[number]["k"];
/** Why and when, and which page. Never who. */
export interface ProofReport {
  id: string;
  path: string;
  why: ReportWhy;
  at: string;
  status: "open" | "kept" | "removed";
}

export interface ProofState {
  by: Record<string, ProofBook>;
  /** Members' addresses given up by a closed account. */
  spent: string[];
  reports: ProofReport[];
  /** Addresses to take away at Cloudflare: gone from here, and tried until it says so. */
  off?: { name: string; id?: string }[];
}

export const PROOF_LIMITS = { name: 60, head: 90, logo: 90_000, reports: 500, rn: 2, leadsDay: 200, shutDay: 25,
  /** The newest leads kept whole. An older one that is answered gives up its deal's Undo and nothing else. */
  leadsWhole: 1000,
  /**
   * From here a new doubtful lead is refused. The places left are for people who have not written: one email address, one company's
   * website and one network each get only a few of them, so nobody can take the place of the next person.
   */
  leadsDoubt: 4000,
  lastEmail: 2, lastSite: 5, lastNet: 5,
  /** How long what "Delete likely spam" took can come back. The jobs that look for it run many times an hour, so it is gone within the 24 hours the member is told. */
  binMs: 23 * 3_600_000,
  /** From here every new one is. Only an attack gets this far, and what is kept is never dropped for it. */
  leads: 5000,
} as const;
