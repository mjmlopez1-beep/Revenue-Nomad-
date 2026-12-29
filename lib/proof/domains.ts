/**
 * A member's own web address for their Proof page: proof.theirsite.com (RN_PROOF_DOMAINS; owner, Dec 29, 2026). Free, on every plan.
 * Merlin serves the pages there, so Unpublish, a hidden name and a closed account work there at once too.
 *
 * The member adds two records where their domain is kept. The first points the address at a name of Merlin's (host.ts targetFor), the
 * second says it is theirs, so nobody else can take an address that still points here. Then Merlin adds the
 * address at Cloudflare (front.ts), opens it itself and looks
 * for this member's own code: only when that comes back over https is the address used in any link. Checked daily (lib/jobs.ts); two
 * days in a row without the records and it is dropped. No answer from the network is no reason.
 */
import { Resolver } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { fetchPageAt, registrable } from "../about/fetch";
import { caseParts } from "../evidence/store";
import { EvidenceProblem } from "../evidence/types";
import { hostOf } from "../companyDirectory";
import { publicBase } from "../links";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { bookFor, bookIn, letHostGo, proofOf } from "./core";
import { proofDomainsOn } from "./flag";
import { cloudflare, frontReady, type Front } from "./front";
import { CHECK, targetFor } from "./host";
import type { OwnHost } from "./types";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** Everything the owner sets up once is there (docs/proof-domains.md). */
export const hostsReady = (): boolean => !!targetFor("x") && frontReady() && (process.env.RN_PROOF_EDGE_KEY ?? "").trim().length >= 24;
const readBoth = async () => ((seed, s) => ({ seed, s }))(...(await Promise.all([loadSeed(), loadState()])));
/** The words before the domain itself: "proof" of proof.quillfern.com. */
const partOf = (host: string) => host.slice(0, -registrable(host).length - 1);
export interface HostView {
  name: string;
  /** "add": the member's turn. "wait": Merlin's or their domain's. "live": it opens, and every link uses it. */
  state: "add" | "wait" | "live";
  /** As their domain's own page asks for them. `ok`: Merlin sees it. */
  records: { type: "CNAME" | "TXT"; name: string; value: string; ok: boolean }[];
}
/** What Merlin looks up, so a suite can answer in its place. */
export interface Look {
  txt(name: string): Promise<string[] | null>;
  cname(name: string): Promise<string[] | null>;
  open(url: string): Promise<string | null>;
  front: Front;
}
const real = (): Look => {
  const r = new Resolver({ timeout: 4000, tries: 2 });
  // Null: no answer. Empty: the answer is that there is none.
  const none = (e: unknown) => (["ENODATA", "ENOTFOUND"].includes((e as { code?: string }).code ?? "") ? [] : null);
  return {
    txt: (n) => r.resolveTxt(n).then((x) => x.map((p) => p.join("")), none),
    cname: (n) => r.resolveCname(n).then((x) => x.map((y) => y.toLowerCase().replace(/\.$/, "")), none),
    open: async (u) => ((p) => (p.ok ? p.html : null))(await fetchPageAt(u, { timeoutMs: 6000, maxBytes: 4096 })),
    front: cloudflare(),
  };
};

const txtName = (h: string) => `_merlin.${h}`;
const txtValue = (code: string) => `merlin=${code}`;
export function hostView(h: OwnHost | undefined): HostView | null {
  const to = h && targetFor(h.code);
  if (!h || !to) return null;
  const p = partOf(h.name);
  return {
    name: h.name, state: h.okAt ? "live" : h.saw?.cname || h.saw?.txt || h.told ? "wait" : "add",
    records: [
      { type: "CNAME", name: p, value: to, ok: !!h.okAt || !!h.saw?.cname },
      { type: "TXT", name: `_merlin.${p}`, value: txtValue(h.code), ok: !!h.okAt || !!h.saw?.txt },
    ],
  };
}
/** The member with this address, once it is theirs. */
export const slugAt = (s: State, host: string): string | null => Object.values(s.proof?.by ?? {}).find((b) => b.host?.okAt && b.host.name === host)?.slug ?? null;
/** What an address answers at /merlin-check: the code of everyone who says it is theirs. The record in their domain decides who. */
export const codesAt = (s: State, host: string): string[] => Object.values(s.proof?.by ?? {}).flatMap((b) => (b.host?.name === host ? [b.host.code] : []));

export async function hostFor(token: string | null): Promise<{ host: HostView | null }> {
  const { seed, s } = await readBoth();
  return { host: hostView(bookIn(s, caseParts.meOf(seed, s, token).id)?.host) };
}
export async function setHost(token: string | null, raw: unknown, nowMs = Date.now()): Promise<{ host: HostView | null }> {
  if (!hostsReady()) throw new EvidenceProblem("Your own address isn’t ready on Merlin yet.", 503);
  const name = hostOf(String(raw ?? "").slice(0, 200));
  const root = name ? registrable(name) : "";
  if (!name || name.length > 120) throw new EvidenceProblem("Type an address like proof.yourcompany.com.");
  if (name === root || name === `www.${root}`) throw new EvidenceProblem(`Type an address like proof.${root}.`);
  const mine = registrable(new URL(publicBase() ?? "https://merlin.revenuenomad.com").hostname);
  if (root === mine || name.endsWith(`.${(process.env.RN_PROOF_TARGET ?? "").trim().toLowerCase()}`)) throw new EvidenceProblem("Type an address on your own website.");
  return T.mutate((s, seed) => {
    const b = bookFor(s, caseParts.meOf(seed, s, token).id);
    // Two members may each say it is theirs. The record decides, so the one who has it already keeps it.
    if (Object.values(s.proof?.by ?? {}).some((x) => x !== b && x.host?.okAt && x.host.name === name)) throw new EvidenceProblem("Another member uses that address.", 409);
    if (b.host?.name !== name) letHostGo(s, b);
    b.host ??= { name, code: randomBytes(8).toString("hex"), at: iso(nowMs) };
    return { host: hostView(b.host) };
  });
}
export async function dropHost(token: string | null): Promise<{ host: null }> {
  return T.mutate((s, seed) => {
    const b = bookIn(s, caseParts.meOf(seed, s, token).id);
    if (b) letHostGo(s, b);
    return { host: null };
  });
}

/** One look at an address: its two records, then the address itself. */
async function look(h: OwnHost, by: Look): Promise<{ cname: boolean | null; txt: boolean | null; open: boolean }> {
  const to = targetFor(h.code);
  const [t, c] = await Promise.all([by.txt(txtName(h.name)), by.cname(h.name)]);
  const txt = t && t.some((x) => x.trim() === txtValue(h.code));
  // A domain kept behind another service shows no CNAME: that the address opens Merlin says the same.
  const cname = c && c.includes(to ?? "");
  const open = txt ? !!(await by.open(`https://${h.name}/${CHECK}`))?.includes(`merlin=${h.code}`) : false;
  return { txt, cname: cname || (open ? true : c === null ? null : false), open };
}
async function settle(memberId: string, code: string, by: Look, nowMs: number, asked = false): Promise<void> {
  const mine = (s: State) => ((b) => (b?.host?.code === code ? { b, h: b.host } : null))(bookIn(s, memberId));
  const h0 = mine(await loadState())?.h;
  if (!h0) return;
  // The record says it is theirs before anything is asked of Cloudflare in its name.
  let r = await look(h0, by);
  let front: string | null = null;
  if (r.txt) {
    if (!h0.asked) await T.mutate((s) => void ((x) => x && (x.h.asked = true))(mine(s)));
    front = await by.front.add(h0.name, h0.front);
    if (front && !r.open) r = await look(h0, by);
  }
  await T.mutate((s) => {
    const x = mine(s);
    // Taken off, or the account closed, while Cloudflare was asked: it goes there too.
    if (!x) return void (front && (proofOf(s).off ??= []).push({ name: h0.name, id: front }));
    const { b, h } = x;
    h.seenAt = iso(nowMs);
    h.saw = { cname: !!r.cname, txt: !!r.txt };
    if (asked) h.told = true;
    if (front) h.front = front;
    if (r.txt && r.open) {
      // Theirs, by the record. Whoever had it before has it no more, and what Cloudflare holds is this member's now.
      for (const y of Object.values(s.proof?.by ?? {})) if (y !== b && y.host?.name === h.name) delete y.host.okAt, delete y.host.asked, delete y.host.front;
      h.okAt ??= iso(nowMs);
      delete h.goneAt;
    } else if (r.txt === false || r.cname === false) {
      h.goneAt ??= iso(nowMs);
      if (h.okAt && nowMs - Date.parse(h.goneAt) >= DAY * 0.9) {
        const { name, at } = h;
        letHostGo(s, b);
        b.host = { name, code, at, seenAt: iso(nowMs), saw: { cname: !!r.cname, txt: !!r.txt }, told: true };
      }
    } else if (r.txt && r.cname) delete h.goneAt;
  });
}
/** "I added them": a look now. */
export async function checkHost(token: string | null, by: Look = real(), nowMs = Date.now()): Promise<{ host: HostView | null }> {
  const { seed, s } = await readBoth();
  const me = caseParts.meOf(seed, s, token);
  const h = bookIn(s, me.id)?.host;
  if (!h) throw new EvidenceProblem("Add your address first.", 404);
  await settle(me.id, h.code, by, nowMs, true);
  return hostFor(token);
}
/** With the jobs: every 10 minutes for one that is new, once a day after. And what must go at Cloudflare, until it is gone, with the switch off too. */
export async function hostTick(nowMs = Date.now(), by: Look = real()): Promise<void> {
  const s = await loadState();
  for (const x of (s.proof?.off ?? []).slice(0, 20)) {
    // Its next owner has it at Cloudflare already: that one stays.
    const kept = Object.values((await loadState()).proof?.by ?? {}).some((b) => b.host?.name === x.name && b.host.asked);
    if (kept || (await by.front.drop(x))) await T.mutate((d) => void (d.proof && (d.proof.off = (d.proof.off ?? []).filter((y) => y.name !== x.name || y.id !== x.id))));
  }
  if (!proofDomainsOn()) return;
  const due = Object.entries(s.proof?.by ?? {}).filter(([, b]) => b.host && nowMs - Date.parse(b.host.seenAt ?? "1970") > (b.host.okAt || nowMs - Date.parse(b.host.at) > 3 * DAY ? DAY * 0.9 : 10 * 60_000));
  for (const [id, b] of due.slice(0, 20)) await settle(id, b.host!.code, by, nowMs);
}
