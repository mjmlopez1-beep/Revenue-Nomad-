/**
 * A hidden client's spellings and the scrub that takes them out of words the member typed (Evidence Bank). Pure, with no
 * outside package, so lib/table.ts (the proof list) can use it without loading the drafting code.
 */
/** Words in many companies' names: never scrubbed on their own. */
const GENERIC = new Set(
  "health care healthcare clinic clinics group groups software systems system labs partners capital solutions services service learning freight global international technologies technology media digital data cloud bank banking financial finance energy foods food supply works studio studios holdings industries consulting logistics medical dental education network networks marketing sales company ventures brands home homes care center centers north south east west american national united first city county state real estate insurance legal law design creative analytics security robotics automation health systems management advisors advisory foundation school schools university college academy hospital hospitals pharma bio therapeutics energy power solar motors auto retail store stores shop market markets trade trading products product platform apps labs works".split(" "),
);
const LEGAL = /\s*,?\s+(inc|inc\.|llc|l\.l\.c\.|ltd|ltd\.|limited|co|co\.|corp|corp\.|corporation|company|gmbh|plc|pbc)$/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The spellings of a client that must not show while it is hidden: its name, without "The" or "Inc.", and its website. */
export function clientSpellings(name?: string, site?: string): string[] {
  const out = new Set<string>();
  const n = String(name ?? "").replace(/\s+/g, " ").trim();
  if (n) {
    out.add(n);
    const bare = n.replace(/^the\s+/i, "").replace(LEGAL, "").trim();
    if (bare) out.add(bare);
  }
  const host = String(site ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  if (host) {
    out.add(host);
    // The site's own name too ("northwindclinics" in northwindclinics.example).
    const stem = host.split(".")[0];
    if (stem.length >= 5) out.add(stem);
  }
  // Each distinctive word of the name on its own ("Northwind" in Northwind Clinics), but not a word any company might use.
  for (const w of n.replace(/^the\s+/i, "").replace(LEGAL, "").split(/[\s,&/+-]+/)) if (w.length >= 4 && /^[A-Z0-9]/.test(w) && !GENERIC.has(w.toLowerCase())) out.add(w);
  return [...out].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length);
}
/** A text with every spelling of the client replaced by "the client". `as`: "a client", on a page about somebody else. */
export function scrubClient(text: string, spellings: string[], as: "the client" | "a client" = "the client"): string {
  let t = String(text ?? "");
  // "Northwind Clinics: sales off the founder's desk" reads "Sales off the founder's desk", not "The client: ...".
  for (const s of spellings) {
    const lead = new RegExp(`^\\s*${esc(s)}\\s*:\\s*`, "i");
    if (lead.test(t)) {
      t = t.replace(lead, "");
      t = t.charAt(0).toUpperCase() + t.slice(1);
      break;
    }
  }
  for (const s of spellings) t = t.replace(new RegExp(`(^|[^A-Za-z0-9])${esc(s)}(?=$|[^A-Za-z0-9])`, "gi"), (_m, pre: string) => `${pre}${as}`);
  // "the client's" stays; a sentence that now starts with "the client" starts with a capital.
  return t.replace(as === "a client" ? /(^|[.!?]\s+)a client/g : /(^|[.!?]\s+)the client/g, (_m, pre: string) => `${pre}${as === "a client" ? "A client" : "The client"}`);
}

/** Every text in a value goes through `t`, however deep, but under these keys: a part added to a page later is cleaned without anyone remembering to. */
export function everyText<V>(v: V, t: (x: string) => string, but: readonly string[] = []): V {
  if (typeof v === "string") return t(v) as V;
  if (Array.isArray(v)) return v.map((x) => everyText(x, t)) as V;
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, but.includes(k) ? x : everyText(x, t)])) as V;
}
