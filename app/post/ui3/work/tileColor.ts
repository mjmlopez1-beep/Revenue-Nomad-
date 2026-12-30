/** A company's own color, picked by its name (CoTile.tsx, session/art.tsx). */
/** A company name as one key: lowercase letters and digits, without a trailing Inc, LLC, Ltd, Co or Corp. */
export const coKey = (name: string | null | undefined): string =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[,.]?\s+(inc|llc|ltd|limited|co|corp|corporation|company|gmbh|plc)\.?$/, "")
    .replace(/[^a-z0-9]+/g, "");

/** The drawings' twelve. The order and the number below give the drawings' own companies the colors they were drawn in. */
const COLORS = ["#A6522B", "#B23A5B", "#5B3FA8", "#1B6E8C", "#12343B", "#3A4A9A", "#44606B", "#C2701C", "#3E7A36", "#5E6B1F", "#7A3B69", "#1F4E9E"];
const START = 12938099;
/** A small white letter needs a darker orange to be read. */
const SMALL: Record<string, string> = { "#C2701C": "#A85E14" };
/** Nobody is named yet: "?" on gray. */
const NOBODY = "#5B6B66";

export function tileColor(name: string, s = 42): string {
  const key = coKey(name) || name.trim();
  if (!key || key === "?") return NOBODY;
  let n = START;
  for (const c of key) n = Math.imul(n ^ c.codePointAt(0)!, 16777619);
  n ^= n >>> 15;
  const color = COLORS[(n >>> 0) % COLORS.length];
  return s < 32 ? (SMALL[color] ?? color) : color;
}
