/**
 * A template from a proposal that already won (RN_P3_TEMPLATES), with nothing typed:
 *
 *   readTemplate3   the uploaded file, read here on this server (lib/proposals/reader). The file itself is never kept.
 *                   What comes back is the member's own words with the old client taken out. When Merlin is not sure
 *                   whose proposal it was, it asks first and keeps nothing. No outside service sees any of it, unless
 *                   RN_P3_SECOND is on and the member said yes: then Anthropic reads its words once, addresses and
 *                   phone numbers taken out (secondLook.ts).
 *   startKind3      one of Merlin's six kinds, through the same check
 *   keepTemplate3   "Looks right": the template is saved with what the member tapped, and their stories go to their
 *                   Evidence Bank as private drafts
 *
 * One old client's name left behind is worse than ten words of the member's own taken out. So nothing is saved while the
 * reader still finds the old client in the words that stay, and a name put back is checked against the old client's
 * (kept as salted hashes until the template is saved, 7 days at most).
 */
import { createHash, randomBytes } from "crypto";
import { evidenceOpen, saveCase } from "../../evidence/store";
import { EVIDENCE_LIMITS, EvidenceProblem } from "../../evidence/types";
import { loadState, tableInternals as T } from "../../table";
import { NotRead, readDoc } from "../reader/index";
import { plainRole } from "../reader/names";
import type { PriceChoice } from "../reader/price";
import { templateOf, type TemplateRead } from "../reader/template";
import { ProposalProblem, proposalInternals as PI } from "../store";
import { p3TemplatesFor } from "./flag";
import { READY } from "./ready";
import { secondLook } from "./secondLook";
import type { AGREE_READ } from "./secondReads";
import { P3_OFF, p3Internals } from "./server";
import { choiceWords, offerWords } from "./priceSay";
import { TPL_CHARS_MOST, TPL_PACKS_MOST, TPL_PENDING_DAYS, TPL_TEMPLATES_MOST, blocksOf, changed, cleanPacks, cleanPrice, pendingParts, slimLibrary, takenWords, withRates, type TplChanges } from "./tpl";
import { SELLS_NAME, TPL_SELLS, type Client3, type P3Library, type PendingPart, type PendingTemplate, type PriceRead, type SavedTemplate, type TplFrom, type TplPack, type TplSells } from "./types";

const { who, rid, line, pageOf } = p3Internals;
/** Files are read two at a time on the whole server, and a few may wait. */
const TPL_READING_MOST = 2;
const TPL_WAITING_MOST = 6;
const TPL_STORIES_MOST = 8;
let reading = 0;
const waiting: (() => void)[] = [];
async function oneAtATime<R>(work: () => Promise<R>): Promise<R> {
  if (reading >= TPL_READING_MOST) {
    if (waiting.length >= TPL_WAITING_MOST) throw new ProposalProblem("Merlin is reading a few files. Try again in a minute.", 429);
    await new Promise<void>((go) => waiting.push(go));
  } else reading++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else reading--;
  }
}

/** One amount that could be their price. For the member's own screen only: `line` is the file's line it stands in, and is never kept. */
export interface PriceTap {
  say: string;
  price: PriceRead;
  line: string;
}
/** One row of the check screen. For the member's own screen only: `gone` still says the old client's words. */
export interface CheckRow {
  title: string;
  from: TplFrom;
  /** Their words as they will be kept, or would be if they keep a part that is written new each time. */
  body: string;
  /** What came out. `l`: this line goes back with one tap, once its names are theirs. */
  gone: { text: string; names: string[]; why: string; l?: number }[];
  /** Written new each time, but their own words can stay instead. */
  spare?: true;
  /** Too long to keep. */
  long?: true;
  /** The part with their price. `body`: their own rules on paying, which stay. */
  price?: true;
}
export interface TemplateCheck {
  /** "" while Merlin asks whose proposal it was: nothing is kept then. */
  id: string;
  source: "file" | "merlin";
  sells: TplSells;
  role: string;
  price: PriceRead | null;
  priceSay: string;
  /** Two or three packages the client picks from, each with its own price. */
  packs: TplPack[];
  /** "Which one is your price?": asked when the file gives no price, or more than one that could be it. Nothing is saved before the answer. */
  asksPrice: boolean;
  /** The amounts to pick from. None: the file gave no price at all. */
  prices: PriceTap[];
  /** Their own rules on paying, kept under the price. */
  rules: string;
  rows: CheckRow[];
  /** "1 client, 4 prices, 6 dates". */
  taken: string;
  /** The old client, so the member can see Merlin has the right one. Never kept. */
  client: string | null;
  stories: string[];
  /** Their stories can go to the Evidence Bank on their plan. */
  bank: boolean;
  /** People and companies named in the words that stay. */
  still: string[];
  /** "Who was this for?": up to four names to tap. */
  ask: string[];
  /** Asked once, before a closer reader sees the words. Nothing was sent yet, and nothing is kept. */
  agree?: typeof AGREE_READ;
}

const key = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const hash = (salt: string, k: string) => createHash("sha256").update(`${salt}:${k}`).digest("hex").slice(0, 24);
/** The old client's names, so that nobody can read them back: each spelling, and each of its words that is a name by itself. */
function marksOf(old: string[], salt: string): string[] {
  const all = new Set<string>();
  for (const n of old) for (const k of [key(n), ...n.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w) && !plainRole(w)).map(key)]) if (k.length >= 3) all.add(hash(salt, k));
  return [...all].slice(0, 400);
}
/** Does this name hold the old client's? Every run of its words is looked at. */
function marked(name: string, p: Pick<PendingTemplate, "salt" | "marks">): boolean {
  const w = name.split(/[\s/&,.-]+/).filter(Boolean).slice(0, 12);
  const marks = new Set(p.marks);
  for (let i = 0; i < w.length; i++) for (let k = i + 1; k <= w.length; k++) {
    const x = key(w.slice(i, k).join(""));
    if (x.length >= 3 && marks.has(hash(p.salt, x))) return true;
  }
  return marks.has(hash(p.salt, key(name)));
}

/** "Founder, Tran Advisory" names their own firm. Only a title that says it is theirs: "Fractional CMO at Birchwell" may name a client. */
export function firmInTitle(title: string): string {
  const m = title.match(/\b(?:co-?founder|founder|owner|principal|managing (?:partner|director|member)|president)\b[^,|@·]*?(?:\s*[,|@·]\s*|\s+(?:at|of)\s+)(?:the\s+)?(\p{Lu}[^,|@·]{2,60})/iu);
  const firm = m?.[1].trim() ?? "";
  return firm && !/^(?:fractional|interim|former|ex-|advis[eo]r|board|speaker|author|host)\b/i.test(firm) ? firm : "";
}
const old = (at: string, nowMs: number) => nowMs - Date.parse(at) > TPL_PENDING_DAYS * 86_400_000;
/** What waited too long goes, everyone's, whenever a library is written. */
function sweep(all: Record<string, P3Library>, nowMs: number): void {
  for (const l of Object.values(all)) if (l.pending && old(l.pending.at, nowMs)) delete l.pending;
}
/** Changes one member's library, and drops what waited too long. */
async function write<R>(token: string | null, nowMs: number, fn: (l: P3Library, now: string) => R): Promise<R> {
  const { seed } = await gate(token);
  return T.mutate((s) => {
    const me = PI.memberOf(seed, s, token);
    const all = (s.p3lib ??= {});
    sweep(all, nowMs);
    return fn((all[me.id] ??= { blocks: [], templates: [] }), new Date(nowMs).toISOString());
  });
}
async function gate(token: string | null) {
  const w = await who(token);
  if (!p3TemplatesFor(w.me.email)) throw new ProposalProblem(P3_OFF, 404);
  return w;
}

const roleOf = (name: string) => (name === "My proposal" ? "" : line(name, 60));
/** What the file says it costs, as the check shows it: one price, packages, or the amounts to pick from. */
function pricesIn(t: Pick<TemplateRead, "price" | "prices">): { price: PriceRead | null; packs: TplPack[]; taps: PriceTap[] } {
  const all = t.prices.flatMap((x: PriceChoice) => {
    const price = cleanPrice(x.price);
    return price ? [{ ...x, price }] : [];
  });
  const named = all.length > 1 && all.every((x) => x.name);
  // The page holds three packages. With more of them, the member says which one is their price.
  if (named && all.length <= TPL_PACKS_MOST) return { price: all.find((x) => x.pick)?.price ?? null, packs: cleanPacks(all), taps: [] };
  const price = all.length ? null : cleanPrice(t.price);
  return { price, packs: [], taps: price ? [] : all.slice(0, 4).map((x) => ({ say: x.name ? `${line(x.name, 60)}, ${choiceWords(x.price)}` : choiceWords(x.price), price: x.price, line: x.line.replace(/ \| /g, ": ").slice(0, 200) })) };
}
function checkOf(p: PendingTemplate, t: TemplateRead | null, bank: boolean, taps: PriceTap[] = []): TemplateCheck {
  return {
    id: p.id,
    source: p.source,
    sells: p.sells,
    role: p.role ?? "",
    price: p.price,
    priceSay: offerWords(p),
    packs: p.packs ?? [],
    asksPrice: !!p.unpriced,
    prices: taps,
    rules: p.parts.filter((x) => x.kind === "investment").map((x) => withRates(x.body, x.rates)).filter(Boolean).join("\n"),
    rows: p.parts.map((x, i) => {
      const part = t?.parts[i];
      let l = 0;
      const gone = (part?.gone ?? []).map((g) => {
        const back = x.lines?.[l]?.text === g.text && x.lines[l].n === g.names.length ? l++ : undefined;
        return { text: g.text, names: g.theirs ? [] : g.names, why: g.why, ...(back !== undefined ? { l: back } : {}) };
      });
      // A first page is called what it is: its own title is the old file's name.
      return { title: x.kind === "cover" ? "Opening" : x.title, from: x.from, body: withRates(x.body, x.rates) || x.spare || "", ...(x.kind === "investment" ? { price: true as const } : {}), gone, ...(x.spare && x.from === "new" ? { spare: true as const } : {}), ...((x as { long?: true }).long || part?.long ? { long: true as const } : {}) };
    }),
    taken: t ? takenWords(t.taken) : "",
    client: t?.client ?? null,
    stories: p.stories.map((s) => s.title),
    bank,
    still: t?.still ?? [],
    ask: [],
  };
}

/**
 * The member's own proposal, read into a template that waits for "Looks right". `client`: their answer to "Who was this for?", or "" for
 * none of the names shown. `say`: their "yes" or "no" to a closer reader, when Merlin asked.
 */
export async function readTemplate3(token: string | null, fileName: unknown, bytes: Uint8Array, client?: string | null, nowMs = Date.now(), say?: string | null): Promise<TemplateCheck> {
  const { s, me } = await gate(token);
  PI.buildGate(s, me.id, nowMs);
  const lib = s.p3lib?.[me.id];
  const site = me.email.split("@")[1]?.toLowerCase() ?? "";
  const own = { people: [me.name], firms: [...new Set([firmInTitle(PI.titleOf(s, me)), ...(lib?.templates ?? []).map((x) => x.firm ?? "")].filter(Boolean))], sites: site ? [site] : [] };
  const answered = client === undefined || client === null ? null : line(client, 120);
  const { doc, rules } = await oneAtATime(async () => {
    try {
      const doc = await readDoc(line(fileName, 200) || "file", Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      return { doc, rules: templateOf(doc, own, answered) };
    } catch (e) {
      if (e instanceof NotRead) throw new ProposalProblem(e.message, 422);
      throw e;
    }
  });
  const bank = evidenceOpen(s, me.id, nowMs);
  const asks = (ask: string[]): TemplateCheck => ({ id: "", source: "file", sells: rules.sells, role: "", price: null, priceSay: "", packs: [], asksPrice: false, prices: [], rules: "", rows: [], taken: "", client: null, stories: [], bank, still: [], ask });
  // A closer reader goes over it first, if the member said it may: it mostly finds who the client was. It can take a while, so no other file waits for it.
  const look = await secondLook(token, { doc, own, client: answered }, rules, say, nowMs);
  if (look.agree) return { ...asks([]), agree: look.agree };
  const t = look.template;
  if (t.ask.length) return asks(t.ask.slice(0, 4));
  if (!t.parts.some((p) => p.body || p.from !== "yours")) throw new ProposalProblem("Merlin found no sections in that file. Try the Word or PDF you sent.", 422);
  // The reader takes the old client out of every line that stays. If one is still there, nothing is kept.
  if (t.left.length) throw new ProposalProblem("Merlin couldn't take the client out of that file. Try the Word file, or pick another one.", 422);
  const salt = randomBytes(12).toString("base64url");
  const role = roleOf(t.name);
  const { price, packs, taps } = pricesIn(t);
  const pending: PendingTemplate = {
    id: rid("pt"),
    at: new Date(nowMs).toISOString(),
    source: "file",
    name: SELLS_NAME[t.sells],
    ...(role ? { role } : {}),
    sells: t.sells,
    price,
    ...(packs.length ? { packs } : {}),
    ...(price || packs.length ? {} : { unpriced: true as const }),
    parts: pendingParts(t),
    stories: t.stories.slice(0, TPL_STORIES_MOST).map((x) => ({ title: line(x.title, EVIDENCE_LIMITS.title), body: x.body.slice(0, EVIDENCE_LIMITS.answer), ...(x.quote ? { quote: x.quote.slice(0, EVIDENCE_LIMITS.quote) } : {}), ...(x.said ? { said: line(x.said, 160) } : {}), ...(x.client ? { client: line(x.client, 120) } : {}) })),
    ...(t.maker ? { firm: line(t.maker, 80) } : {}),
    salt,
    marks: marksOf(t.old, salt),
  };
  const out = checkOf(pending, t, bank, taps);
  await write(token, nowMs, (l) => void (l.pending = pending));
  return out;
}

/** One of Merlin's kinds, ready to check: its words are the member's to keep, and their own stories and price come in later. */
export async function startKind3(token: string | null, kind: unknown, nowMs = Date.now()): Promise<TemplateCheck> {
  const { s, me } = await gate(token);
  PI.buildGate(s, me.id, nowMs);
  const k = READY.find((x) => x.sells === kind);
  if (!k) throw new ProposalProblem("Pick one of the six kinds.");
  const parts: PendingPart[] = k.parts.map((p) => ({ title: p.title, called: p.title, label: p.label ?? "", kind: p.kind, from: p.from, body: p.body ?? "" }));
  const pending: PendingTemplate = { id: rid("pt"), at: new Date(nowMs).toISOString(), source: "merlin", name: SELLS_NAME[k.sells], sells: k.sells, price: null, parts, stories: [], salt: randomBytes(12).toString("base64url"), marks: [] };
  await write(token, nowMs, (l) => void (l.pending = pending));
  return checkOf(pending, null, evidenceOpen(s, me.id, nowMs));
}

const GONE = "That upload isn't here anymore. Upload it again.";
const ASK_PRICE = "Say what you charge first, or leave it blank.";
function changesOf(raw: unknown): TplChanges {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const nums = (v: unknown) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 400).slice(0, 400);
  const from = Object.fromEntries(Object.entries(r.from && typeof r.from === "object" ? r.from : {}).filter(([k, v]) => /^\d{1,3}$/.test(k) && (v === "yours" || v === "new"))) as Record<number, "yours" | "new">;
  const back = (Array.isArray(r.back) ? r.back : []).slice(0, 400).flatMap((b) => {
    const q = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    const names = (Array.isArray(q.names) ? q.names : []).map((x) => line(x, 80)).filter(Boolean).slice(0, 8);
    return Number.isInteger(q.p) && Number.isInteger(q.l) && names.length ? [{ p: Number(q.p), l: Number(q.l), names }] : [];
  });
  return {
    ...((TPL_SELLS as readonly unknown[]).includes(r.sells) ? { sells: r.sells as TplSells } : {}),
    from,
    off: nums(r.off),
    back,
    drop: (Array.isArray(r.drop) ? r.drop : []).map((x) => line(x, 120)).filter(Boolean).slice(0, 60),
    ...(r.price !== undefined ? { price: cleanPrice(r.price) } : {}),
    ...(r.packs !== undefined ? { packs: cleanPacks(r.packs) } : {}),
  };
}

export interface KeptTemplate {
  /** What it sells and keeps, without the words. */
  template: SavedTemplate;
  /** The page it makes, for the picture of it. */
  page: Client3;
  priceSay: string;
  /** How many of their stories are now private drafts in the Evidence Bank. */
  stories: number;
  library: P3Library;
}
/** "Looks right": saved, with what they tapped. The upload is gone from Merlin the moment it is. */
export async function keepTemplate3(token: string | null, a: { id?: unknown; changes?: unknown }, nowMs = Date.now()): Promise<KeptTemplate> {
  const { s, me } = await gate(token);
  const c = changesOf(a.changes);
  const kept = await write(token, nowMs, (l, now) => {
    const p = l.pending;
    if (!p || p.id !== a.id) throw new ProposalProblem(GONE, 409);
    // A price nobody confirmed is never saved, and never left out without a word.
    if (p.unpriced && c.price === undefined && !c.packs?.length) throw new ProposalProblem(ASK_PRICE, 409);
    if (l.templates.length >= TPL_TEMPLATES_MOST) throw new ProposalProblem(`You have ${TPL_TEMPLATES_MOST} templates, the most there is. Remove one first.`, 409);
    const mine = changed(p.parts, c, (name) => marked(name, p));
    if (!mine.length) throw new ProposalProblem("Keep at least one section.");
    const sells = c.sells ?? p.sells;
    // One price in place of the packages: they are gone, unless they came with it.
    const packs = c.packs ?? (c.price !== undefined ? [] : (p.packs ?? []));
    const price = packs.length ? (packs.find((x) => x.pick)?.price ?? null) : c.price !== undefined ? c.price : p.price;
    const blocks = blocksOf(mine);
    const long = blocks.reduce((n, b) => n + (b.body?.length ?? 0), 0);
    if (long > TPL_CHARS_MOST * 1.5) throw new ProposalProblem("That's more than one template holds. Set a long section to New each time.");
    const firm = p.firm && !(c.drop ?? []).some((d) => key(d) === key(p.firm!)) ? p.firm : undefined;
    const t: SavedTemplate = { id: rid("lt"), name: SELLS_NAME[sells], blocks, at: now, sells, ...(price ? { price } : {}), ...(packs.length ? { packs } : {}), ...(p.role ? { role: p.role } : {}), source: p.source, ...(firm ? { firm } : {}) };
    l.templates.unshift(t);
    delete l.pending;
    return { t, stories: p.stories };
  });
  let stories = 0;
  if (kept.stories.length && evidenceOpen(s, me.id, nowMs)) {
    for (const x of kept.stories) {
      const [by, title] = /@|https?:/i.test(x.said ?? "") ? [] : (x.said ?? "").split(/,\s*/);
      try {
        await saveCase(token, { title: x.title, ...(x.client ? { clientName: x.client, clientNamed: false } : {}), answers: { did: x.body }, ...(x.quote ? { quote: { text: x.quote, by: by ?? "", title: title ?? "" } } : {}), status: "draft" }, {}, nowMs);
        stories++;
      } catch (e) {
        // A full bank, or a plan without one: the template is saved either way, and the count says how many went in.
        if (!(e instanceof EvidenceProblem)) throw e;
        if (e.status !== 400) break;
      }
    }
  }
  return shown(token, kept.t, stories);
}
async function shown(token: string | null, t: SavedTemplate, stories: number): Promise<KeptTemplate> {
  const { seed, s, me } = await who(token);
  const l = s.p3lib?.[me.id] ?? { blocks: [], templates: [] };
  return { template: slimLibrary({ blocks: [], templates: [t] }, true).templates[0], page: pageOf(seed, s, me, t), priceSay: offerWords(t), stories, library: slimLibrary(l, true) };
}
/** One they saved earlier, to look at. */
export async function openTemplate3(token: string | null, id: unknown): Promise<KeptTemplate> {
  const { s, me } = await gate(token);
  const t = s.p3lib?.[me.id]?.templates.find((x) => x.id === id);
  if (!t) throw new ProposalProblem("That one isn't in your library anymore.", 409);
  return shown(token, t, 0);
}
