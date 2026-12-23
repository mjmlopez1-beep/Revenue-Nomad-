import { fileLine } from "@/lib/countRules";
import type { WarmLayerCounts } from "@/lib/paths/types";
import { GOOGLE_FROM, googleAddedWords, type KnownCounts } from "../network/googleAdded";

/** My Network's Connect your network picker, as data (ImportPicker.tsx draws it): the three sources and what each holds now. */
export type ImportSource = "google" | "linkedin" | "csv";
/**
 * Warm Paths with no warm path yet: the one supporting line, naming what to bring in. On Free the payoff rides on the
 * same line (a company you know someone at opens free), never a second line (short cards: one line, 12 words at most).
 */
export const CONNECT_WHAT = "Connect Google or upload your LinkedIn connections to see who you know.";
export const CONNECT_WHAT_FREE = "Connect Google or upload your LinkedIn connections. Know someone? It opens free.";

/** The picker's three rows, in order, with their short names (the same as Settings › Connections). */
export const IMPORT_SOURCES: readonly { k: ImportSource; name: string; icon: "google" | "linkedin" | "csv" }[] = [
  { k: "google", name: "Google", icon: "google" },
  { k: "linkedin", name: "LinkedIn file", icon: "linkedin" },
  { k: "csv", name: "Contacts file", icon: "csv" },
];

/**
 * What a source holds for the member, for its row: "Connected", "12 people, 4 at companies on
 * Merlin", or what it takes ("Connect in one step", "Not on for Merlin yet").
 */
export function importStatus(k: ImportSource, x: { googleOn: boolean; googleReady: boolean; googleConnected: boolean; li: { rows: number; matched: number } | null; csv: { rows: number; matched: number } | null }): string {
  if (k === "google") return !x.googleOn ? "Not on for Merlin yet" : x.googleConnected ? "Connected" : x.googleReady ? "Contacts and calendar, read-only" : "Not set up on Merlin yet";
  const info = k === "linkedin" ? x.li : x.csv;
  if (info) return fileLine(k, info.rows, info.matched);
  return k === "linkedin" ? "Connections.csv from your own export" : "Any list with a name and a company, like a Google Contacts CSV";
}


/** What each source is called where Warm Paths says where its paths come from. */
const SOURCE_WORDS: Record<ImportSource, string> = { google: GOOGLE_FROM, linkedin: "your LinkedIn file", csv: "your contacts file" };
/** What to do for more, per source. */
const ADD_WORDS: Record<ImportSource, string> = { google: "connect Google", linkedin: "add your LinkedIn file", csv: "add a contacts file" };
const andList = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * Warm Paths' one line on where its paths come from and what to connect for more (owner beta 2026-12-04: the page looked
 * like it never updated, and its count was unexplained). `fit`: companies that fit the member with a warm path they can act
 * on (the list Warm Paths shows). `locked`: companies with a way in that are not opened yet. `fellows`: paths through
 * fellow fractionals on Merlin, which need nothing connected. `knownCos`: companies on Merlin where the member knows
 * someone, all of them (My Network lists every one). `google`: what Google added (network/googleAdded.ts); with Google the
 * only source, the line says exactly that, the same words and counts as Home, Settings and My Network.
 */
export function warmSourceLine(src: { google: boolean; linkedin: number | null; csv: number | null }, n: { fit: number; total?: WarmLayerCounts | null; locked?: number; fellows?: boolean; knownCos?: number; google?: KnownCounts | null }): { line: string; missing: ImportSource[] } {
  const on: ImportSource[] = [];
  if (src.google) on.push("google");
  if (src.linkedin) on.push("linkedin");
  if (src.csv) on.push("csv");
  const missing = IMPORT_SOURCES.map((x) => x.k).filter((k) => !on.includes(k));
  const from = [...on.map((k) => SOURCE_WORDS[k]), ...(n.fellows ? ["fellow fractionals on Merlin"] : [])];
  const num = (x: number) => x.toLocaleString("en-US");
  const locked = n.locked ?? 0;
  const head = n.fit
    ? `${num(n.fit)} ${n.fit === 1 ? "company that fits you has" : "companies that fit you have"} a way in${locked ? `, and ${num(locked)} more ${locked === 1 ? "waits" : "wait"} until you open ${locked === 1 ? "it" : "them"}` : ""}`
    : locked
      ? `Your contacts and connections open a way into ${num(locked)} ${locked === 1 ? "company" : "companies"} you haven't opened yet`
      : "No ways in yet";
  const where = from.length ? `, from ${andList(from)}.` : ".";
  const more = !missing.length ? " Every source is connected: new paths show as your network grows." : on.length ? ` ${((x) => x.charAt(0).toUpperCase() + x.slice(1))(andList(missing.map((k) => ADD_WORDS[k])))} for more.` : " Connect Google, your LinkedIn file or a contacts file to find them.";
  if (n.google && on.length === 1 && on[0] === "google") {
    const fellows = n.fellows ? " Fellow fractionals on Merlin open more ways in." : "";
    return { line: `${googleAddedWords(n.google)}${fellows}${more}`, missing };
  }
  // rel22: the one layered number (GET /api/paths' warm, the sidebar's and the map's), told first; the part still locked after it.
  if (n.total) {
    const t = n.total.paths, h = n.total.held;
    const lead = t ? `${num(t)} ${t === 1 ? "company has" : "companies have"} a way in${where}` : `No ways in yet${where}`;
    const wait = t && h ? ` ${h === t ? (t === 1 ? "It waits" : "They all wait") : `${num(h)} of them ${h === 1 ? "waits" : "wait"}`} until you open ${h === 1 ? "it" : "them"}.` : "";
    const allT = n.knownCos && n.knownCos > t ? ` You have contacts or connections at ${num(n.knownCos)} companies in all.` : "";
    return { line: `${lead}${wait}${more}${allT}`, missing };
  }
  const all = n.knownCos && n.knownCos > n.fit + locked ? ` You have contacts or connections at ${num(n.knownCos)} companies in all.` : "";
  return { line: `${head}${where}${more}${all}`, missing };
}
