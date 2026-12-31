/** Every word of People and Seats as tables or cards (RN_TABLES2): the owner's approved drawings, Dec 31, 2026. */
import type { PeopleScope, PeopleView } from "../../people/peopleModel";

export const C = { mint: "#d8edbd", lime: "#e9ef8f", blue: "#bfe1e6", peach: "#f7caa9", gold: "#f8d27c", rose: "#f4c5cd", sand: "#efece1" } as const;
export const FN_C: Record<string, string> = { Sales: C.mint, Marketing: C.peach, Finance: C.blue, RevOps: C.lime };

export const T = {
  cards: "Cards",
  table: "Table",
  tools: "Tools",
  columns: "Columns",
  save: "Save view",
  sort: "Sort",
  all: "All",
  lists: "Your lists",
  size: "Company size",
  clear: "Clear filters",
  setAside: "Set aside",
  contacts: "In your contacts",
  noOne: "No one yet",
  hiddenName: "Name hidden",
  hiddenSub: "Unlock the company to see",
  after: "After you unlock",
  oneStep: (n: number) => (n === 1 ? "1 person can introduce you" : `${n} people can introduce you`),
  waysIn: (n: number) => (n === 1 ? "1 way in" : `${n} ways in`),
  noName: "No name yet",
  going: "Still going",
  open: "Open role",
  onPro: "On Pro",
  unlock: "Unlock",
  unlockCo: "Unlock company",
  unlockName: "Unlock name",
  write: "Write",
  writeNote: "Write a note",
  getEmail: "Get email",
  addEmail: "Add email",
  view: "View",
  isYou: "Is this you?",
  edit: "Edit seat",
} as const;

export interface Head {
  k: string;
  l: string;
  /** Shown before the member picks: always, on a wide screen only, or when picked. */
  d: "on" | "wide" | "off";
  /** Never sorts. */
  flat?: true;
}
export const PEOPLE_HEADS: readonly Head[] = [
  { k: "company", l: "Company", d: "on" },
  { k: "relationship", l: "What they decide", d: "on" },
  { k: "know", l: "How you know them", d: "on" },
  { k: "contact", l: "Contact", d: "on" },
  { k: "linkedin", l: "LinkedIn", d: "wide" },
  { k: "pipe", l: "Pipeline", d: "wide" },
  { k: "last", l: "Last contact", d: "on" },
];
export const SEAT_HEADS: readonly Head[] = [
  { k: "role", l: "Seat", d: "on" },
  { k: "operator", l: "Held by", d: "on" },
  { k: "type", l: "Type", d: "wide" },
  { k: "status", l: "Status", d: "off" },
  { k: "start", l: "Started", d: "on" },
  { k: "end", l: "Ended", d: "on" },
  { k: "reason", l: "Why they hired", d: "on" },
  { k: "hours", l: "Hours", d: "on" },
  { k: "rate", l: "Rate", d: "on" },
  { k: "source", l: "Added by", d: "wide" },
  { k: "posting", l: "Job posting", d: "off", flat: true },
];

export const PEOPLE_TABS: { k: PeopleView; l: string }[] = [
  { k: "dm", l: "Decision Makers" },
  { k: "hired", l: "Hired a Fractional" },
  { k: "known", l: "People I Know" },
  { k: "all", l: "Everyone" },
];
export type PeopleSig = "known" | "step" | "email" | "nopipe";
export const PEOPLE_SIGS: { k: PeopleSig; l: string; c: string }[] = [
  { k: "known", l: "You know them", c: C.mint },
  { k: "step", l: "One step away", c: C.lime },
  { k: "email", l: "Email on file", c: C.blue },
  { k: "nopipe", l: "Not in pipeline", c: C.peach },
];
export const PEOPLE_ORDER: { k: number; l: string }[] = [
  { k: 0, l: "Who you know" },
  { k: 1, l: "Last contact" },
  { k: 2, l: "Name" },
];
export const SIZES: { k: "s1" | "s2" | "s3"; l: string }[] = [
  { k: "s1", l: "1 to 50 people" },
  { k: "s2", l: "51 to 200 people" },
  { k: "s3", l: "201 or more people" },
];
export const SCOPES: { k: PeopleScope; l: string }[] = [
  { k: "all", l: "All companies" },
  { k: "ideal", l: "Your ideal client" },
  { k: "pipe", l: "In your pipeline" },
];

export type SeatTab2 = "all" | "ended" | "repeat" | "mine";
export const SEAT_TABS: { k: SeatTab2; l: string }[] = [
  { k: "all", l: "All Seats" },
  { k: "ended", l: "Recently Ended" },
  { k: "repeat", l: "Hired More Than Once" },
  { k: "mine", l: "Your Seats" },
];
export type SeatSig = "hired" | "going" | "rate" | "noname";
export const SEAT_SIGS: { k: SeatSig; l: string; c: string }[] = [
  { k: "hired", l: "Recently hired", c: C.mint },
  { k: "going", l: "Still going", c: C.lime },
  { k: "rate", l: "Rate shown", c: C.gold },
  { k: "noname", l: "No name yet", c: C.blue },
];
export type SeatList = "all" | "ideal" | "unlocked" | "following";
export const SEAT_LISTS: { k: SeatList; l: string }[] = [
  { k: "all", l: "All companies" },
  { k: "ideal", l: "Your ideal client" },
  { k: "unlocked", l: "Companies you opened" },
  { k: "following", l: "Companies you follow" },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-11" as "in November", with its year when that is not this one. */
export const inMonth = (v: string | null, now = new Date()): string => {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(v ?? "");
  if (!m) return "";
  const year = Number(m[1]) === now.getUTCFullYear() ? "" : ` ${m[1]}`;
  return m[2] ? ` in ${MONTHS[Number(m[2]) - 1]}${year}` : ` in ${m[1]}`;
};
/** "$9,000 / month" as "$9,000/mo". */
export const rateShort = (v: string): string => v.replace(/\s*(?:\/|per|an?)\s*month\b/i, "/mo").replace(/\s*(?:\/|per|an?)\s*hour\b/i, "/hr").replace(/\s*(?:\/|per|an?)\s*day\b/i, "/day").replace(/\s*(?:\/|per|an?)\s*week\b/i, "/wk");
export const firstName = (n: string): string => n.trim().split(/\s+/)[0] || n;
export const plain = (n: number, one: string, many: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
