/** My Network's Connect your network picker, as data (ImportPicker.tsx draws it): the three sources and what each holds now. */
export type ImportSource = "google" | "linkedin" | "csv";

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
  const ppl = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;
  if (k === "google") return !x.googleOn ? "Not on for Merlin yet" : x.googleConnected ? "Connected" : x.googleReady ? "Contacts and calendar, read-only" : "Not set up on Merlin yet";
  const info = k === "linkedin" ? x.li : x.csv;
  if (info) return `${ppl(info.rows)}, ${info.matched.toLocaleString("en-US")} at companies on Merlin`;
  return k === "linkedin" ? "Connections.csv from your own export" : "Any list with a name and a company";
}

