/**
 * A template from a proposal that already won (RN_P3_TEMPLATES), with nothing typed:
 *
 *   readTemplate3   the uploaded file, read here on this server (lib/proposals/reader). The file itself is never kept.
 *                   What comes back is the member's own words with the old client taken out. When Merlin is not sure
 *                   whose proposal it was, it asks first and saves nothing. No outside service sees any of it, unless
 *                   RN_P3_SECOND is on and the member said yes: then Anthropic reads its words once, addresses and
 *                   phone numbers taken out (secondLook.ts).
 *   answerTemplate3 their answer to a question on the way ("Who was this for?"), from what was read a moment ago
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
import { aside } from "../../apart/files";
import { NotRead } from "../reader/index";
import { plainRole } from "../reader/names";
import type { PriceChoice } from "../reader/price";
import { sentences, type TemplateRead } from "../reader/template";
import { ProposalProblem, proposalInternals as PI } from "../store";
import { p3TemplatesFor } from "./flag";
import { READY } from "./ready";
import { secondLook, type Got } from "./secondLook";
import { secondOn, type AGREE_READ } from "./secondReads";
import type { FileRead } from "../reader/second";
import { P3_OFF, p3Internals } from "./server";
import { choiceWords, offerWords } from "./priceSay";
import { TPL_CHARS_MOST, TPL_PACKS_MOST, TPL_PENDING_DAYS, TPL_TEMPLATES_MOST, blocksOf, changed, cleanPacks, cleanPrice, namesOpen, pendingParts, slimLibrary, takenWords, withRates, linesOf, type ShownLine, type TplChanges } from "./tpl";
import { SELLS_NAME, TPL_SELLS, type Client3, type P3Library, type PendingPart, type PendingTemplate, type PriceRead, type SavedTemplate, type TplFrom, type TplPack, type TplSells } from "./types";

const { who, rid, line, pageOf } = p3Internals;
/** Too many files at once, on the whole server. */
export const READING = "Merlin is reading a few files. Try again in a minute.";
/** Files are read two at a time on the whole server, and a few may wait. */
const TPL_READING_MOST = 2;
const TPL_WAITING_MOST = 6;
const TPL_STORIES_MOST = 8;
let reading = 0;
const waiting: (() => void)[] = [];
async function oneAtATime<R>(work: () => Promise<R>): Promise<R> {
  if (reading >= TPL_READING_MOST) {
    if (waiting.length >= TPL_WAITING_MOST) throw new ProposalProblem(READING, 429);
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

/** The reader and its rules run in a process of their own (lib/apart): a file made to never end is stopped there after 10 seconds. */
const tooSlow = (who: string) => ({ late: () => new NotRead("That file took too long to read. Try the Word file, or a shorter PDF."), full: () => new ProposalProblem(READING, 429), who });

/**
 * What was read from a file, while the member answers one question about it, so that a phone sends the file once. In this server's memory and
 * nowhere else: never in the store, a file, a log or an error. It still names the old client. So it is there for the member who sent it only,
 * under a key nobody can guess, one each, and it is gone when they answer, when they start over, and after five minutes at the latest.
 * Gone already, or never kept because the server holds enough: the page sends the file again, and nobody is asked anything twice.
 */
export const TPL_HELD_MS = 5 * 60_000;
/** Letters of one reading, and of all of them together. */
export const TPL_HELD_MOST = { one: 1_500_000, all: 12_000_000 };
/** What one file was read into. */
type ReadFile = FileRead["doc"];
/** What waits: the file's words, and what a closer reader said of them, so nothing is sent twice for one upload. */
interface Held {
  doc: ReadFile;
  got?: Got;
}
const held = new Map<string, Held & { key: string; size: number; ends: ReturnType<typeof setTimeout> }>();
function letGo(member: string): void {
  const h = held.get(member);
  if (h) clearTimeout(h.ends), held.delete(member);
}
function hold(member: string, doc: ReadFile, ms = TPL_HELD_MS, got?: Got): string | undefined {
  letGo(member);
  const size = JSON.stringify(doc).length + (got ? JSON.stringify(got).length : 0);
  let all = size;
  for (const h of held.values()) all += h.size;
  if (size > TPL_HELD_MOST.one || all > TPL_HELD_MOST.all) return undefined;
  const key = randomBytes(24).toString("base64url");
  const ends = setTimeout(() => held.get(member)?.key === key && held.delete(member), ms);
  ends.unref?.();
  held.set(member, { key, doc, size, ends, ...(got ? { got } : {}) });
  return key;
}
function take(member: string, key: unknown): Held | null {
  const h = held.get(member);
  if (!h || typeof key !== "string" || h.key !== key) return null;
  letGo(member);
  return { doc: h.doc, ...(h.got ? { got: h.got } : {}) };
}
/** For the suite: how many readings wait, and one put there for less than five minutes. */
export const tplHeld = { count: () => held.size, hold, take: (member: string, key: unknown): ReadFile | null => take(member, key)?.doc ?? null };

/** One amount that could be their price. For the member's own screen only: `line` is the file's line it stands in, and is never kept. */
export interface PriceTap {
  say: string;
  price: PriceRead;
  line: string;
  /** What it is as a package, when their client may be the one who picks. */
  pack?: TplPack;
}
/** One row of the check screen. For the member's own screen only: `gone` still says the old client's words. */
export interface CheckRow {
  title: string;
  from: TplFrom;
  /** Their words as they will be kept, or would be if they keep a part that is written new each time. */
  body: string;
  /** What came out. `l`: this line goes back with one tap. */
  gone: { text: string; names: string[]; why: string; l?: number; at?: number; s?: number; pack?: true }[];
  /** The words that stay, or would, line by line: one tap takes a line out. */
  lines?: ShownLine[];
  /** Lines that stay, though a word in them may be about the old client. One tap takes each out. */
  doubt?: { at: number; s?: number; text: string; word: string }[];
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
  /** No closer reader went over it (they said no, none was left, or it did not answer): the page says to check every line, and marks none as safe. */
  alone?: true;
  /** With a question: what to answer with, so the file isn't sent again. Missing, or too late: the page sends the file with the answer. */
  key?: string;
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
  // Each amount has a name, and there are two or three: the client may be the one who picks.
  const some = all.length <= TPL_PACKS_MOST && all.every((x) => x.called) ? cleanPacks(all.map((x) => ({ ...x, name: x.called }))) : [];
  const taps = all.slice(0, 4).map((x, i): PriceTap => {
    const name = line(x.name ?? x.called ?? "", 60);
    return { say: `${name ? `${name}, ` : ""}${choiceWords(x.price)}`, price: x.price, line: x.line.replace(/ \| /g, ": ").slice(0, 200), ...(some.length === all.length && some.length > 1 ? { pack: some[i] } : {}) };
  });
  return { price, packs: [], taps: price ? [] : taps };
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
        const back = x.lines?.[l]?.text === g.text ? l++ : undefined;
        // A name that may be the old client's never goes back in: the line does, with a blank where the name stood.
        return { text: g.text, names: namesOpen(g) && !g.names.some((n) => marked(n, p)) ? g.names : [], why: g.why, ...(back !== undefined ? { l: back, at: g.at, ...(g.s !== undefined ? { s: g.s } : {}) } : {}), ...(g.pack ? { pack: true as const } : {}) };
      });
      const words = withRates(x.body, x.rates);
      const lines = words.split("\n").map((q) => q.replace(/^(?:## |- )/, ""));
      const doubt = x.from === "yours" && x.body ? (part?.doubt ?? []).map((d) => ({ ...d, text: (d.s === undefined ? lines[d.at] : sentences(lines[d.at] ?? "")[d.s]) ?? d.text })) : [];
      // A first page is called what it is: its own title is the old file's name.
      const tap = x.body ? linesOf(x.body, x.rates) : linesOf(x.spare ?? "", undefined);
      return {
        ...(doubt.length ? { doubt } : {}),
        ...(tap.length ? { lines: tap } : {}),
        title: x.kind === "cover" ? "Opening" : x.title, from: x.from, body: words || x.spare || "", ...(x.kind === "investment" ? { price: true as const } : {}), gone, ...(x.spare && x.from === "new" ? { spare: true as const } : {}), ...((x as { long?: true }).long || part?.long ? { long: true as const } : {}) };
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
  letGo(me.id);
  const doc = await oneAtATime(async () => {
    try {
      return await aside("readDoc", [line(fileName, 200) || "file", Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)], tooSlow(me.id));
    } catch (e) {
      if (e instanceof NotRead) throw new ProposalProblem(e.message, 422);
      throw e;
    }
  });
  return made(token, { s, me }, doc, client, nowMs, say);
}
/** Too late to answer from memory: the page sends the file with the same answer, and says nothing about it. */
export const READ_AGAIN = 410;
/** Their answer to the question before: the same reading, with the client they named or the "yes" or "no" they said. */
export async function answerTemplate3(token: string | null, a: { key?: unknown; client?: unknown; say?: unknown }, nowMs = Date.now()): Promise<TemplateCheck> {
  const { s, me } = await gate(token);
  PI.buildGate(s, me.id, nowMs);
  const h = take(me.id, a.key);
  if (!h) throw new ProposalProblem("Pick your file once more.", READ_AGAIN);
  return made(token, { s, me }, h.doc, typeof a.client === "string" ? a.client : null, nowMs, typeof a.say === "string" ? a.say : null, h.got);
}
/** They started over: what was read is gone at once. */
export async function forgetTemplate3(token: string | null): Promise<{ ok: true }> {
  const { me } = await gate(token);
  letGo(me.id);
  return { ok: true };
}
async function made(token: string | null, { s, me }: Pick<Awaited<ReturnType<typeof gate>>, "s" | "me">, doc: ReadFile, client: string | null | undefined, nowMs: number, say?: string | null, before?: Got): Promise<TemplateCheck> {
  const lib = s.p3lib?.[me.id];
  const site = me.email.split("@")[1]?.toLowerCase() ?? "";
  const own = { people: [me.name], firms: [...new Set([firmInTitle(PI.titleOf(s, me)), ...(lib?.templates ?? []).map((x) => x.firm ?? "")].filter(Boolean))], sites: site ? [site] : [] };
  const answered = client === undefined || client === null ? null : line(client, 120);
  let rules: TemplateRead;
  try {
    rules = await aside("templateOf", [doc, own, answered], tooSlow(me.id));
  } catch (e) {
    if (e instanceof NotRead) throw new ProposalProblem(e.message, 422);
    throw e;
  }
  const bank = evidenceOpen(s, me.id, nowMs);
  const asks = (ask: string[]): TemplateCheck => ({ id: "", source: "file", sells: rules.sells, role: "", price: null, priceSay: "", packs: [], asksPrice: false, prices: [], rules: "", rows: [], taken: "", client: null, stories: [], bank, still: [], ask });
  /** A question on the way: the reading waits in memory for the answer. */
  const wait = (c: TemplateCheck, got?: Got): TemplateCheck => {
    const key = hold(me.id, doc, TPL_HELD_MS, got);
    return key ? { ...c, key } : c;
  };
  // A closer reader goes over it first, if the member said it may: it mostly finds who the client was. It can take a while, so no other file waits for it.
  const look = await secondLook(token, { doc, own, client: answered }, rules, say, nowMs, before);
  if (look.agree) return wait({ ...asks([]), agree: look.agree });
  const t = look.template;
  if (t.ask.length) return wait(asks(t.ask.slice(0, 4)), look.got);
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
  const out: TemplateCheck = { ...checkOf(pending, t, bank, taps), ...(secondOn() && !look.read ? { alone: true as const } : {}) };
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
    return Number.isInteger(q.p) && Number.isInteger(q.l) ? [{ p: Number(q.p), l: Number(q.l), names }] : [];
  });
  const cut = (Array.isArray(r.cut) ? r.cut : []).slice(0, 400).flatMap((b) => {
    const q = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    return [q.p, q.at].every((n) => Number.isInteger(n) && Number(n) >= 0) ? [{ p: Number(q.p), at: Number(q.at), ...(Number.isInteger(q.s) && Number(q.s) >= 0 ? { s: Number(q.s) } : {}) }] : [];
  });
  return {
    ...((TPL_SELLS as readonly unknown[]).includes(r.sells) ? { sells: r.sells as TplSells } : {}),
    from,
    off: nums(r.off),
    back,
    cut,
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
    const sells = c.sells ?? p.sells;
    // One price in place of the packages: they are gone, unless they came with it.
    const packs = c.packs ?? (c.price !== undefined ? [] : (p.packs ?? []));
    const price = packs.length ? (packs.find((x) => x.pick)?.price ?? null) : c.price !== undefined ? c.price : p.price;
    // With packages nobody knows which price the client takes, so the price said in their own words is a blank again.
    const mine = changed(p.parts, c, (name) => marked(name, p), packs.length ? null : price);
    if (!mine.length) throw new ProposalProblem("Keep at least one section.");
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
