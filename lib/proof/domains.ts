/**
 * A member's own web address for their Proof page: proof.theirsite.com (RN_PROOF_DOMAINS; owner, Dec 29, 2026). Free, on every plan.
 * Merlin serves the pages there, so Unpublish, a hidden name and a closed account work there at once too.
 *
 * The member adds two records where their domain is kept. The first points the address at a name of Merlin's (host.ts targetFor), the
 * second says it is theirs, so nobody else can take an address that still points here. Then Merlin opens the address itself and looks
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
import { bookFor, bookIn } from "./core";
import { proofDomainsOn } from "./flag";
import { CHECK, targetFor } from "./host";
import type { OwnHost } from "./types";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const readBoth = async () => ((seed, s) => ({ seed, s }))(...(await Promise.all([loadSeed(), loadState()])));
/** The words before the domain itself: "proof" of proof.quillfern.com. */
const partOf = (host: string) => host.slice(0, -registrable(host).length - 1);
export interface HostView {
  name: string;
  /** Merlin opened it and it is theirs: links use it. */
  ok: boolean;
  /** As their domain's own page asks for them. `ok`: found, null: not looked at yet. */
  records: { type: "CNAME" | "TXT"; name: string; value: string; ok: boolean | null }[];
  /** One sentence on what is missing. */
  say: string | null;
}
/** What Merlin looks up, so a suite can answer in its place. */
export interface Look {
  txt(name: string): Promise<string[] | null>;
  cname(name: string): Promise<string[] | null>;
  open(url: string): Promise<string | null>;
}
const real = (): Look => {
  const r = new Resolver({ timeout: 4000, tries: 2 });
  // Null: no answer. Empty: the answer is that there is none.
  const none = (e: unknown) => (["ENODATA", "ENOTFOUND"].includes((e as { code?: string }).code ?? "") ? [] : null);
  return {
    txt: (n) => r.resolveTxt(n).then((x) => x.map((p) => p.join("")), none),
    cname: (n) => r.resolveCname(n).then((x) => x.map((y) => y.toLowerCase().replace(/\.$/, "")), none),
    open: async (u) => ((p) => (p.ok ? p.html : null))(await fetchPageAt(u, { timeoutMs: 6000, maxBytes: 4096 })),
  };
};

const txtName = (h: string) => `_merlin.${h}`;
const txtValue = (code: string) => `merlin=${code}`;
export function hostView(h: OwnHost | undefined): HostView | null {
  const to = h && targetFor(h.code);
  if (!h || !to) return null;
  const p = partOf(h.name);
  return {
    name: h.name, ok: !!h.okAt, say: h.okAt ? null : (h.say ?? null),
    records: [
      { type: "CNAME", name: p, value: to, ok: h.saw ? h.saw.cname : null },
      { type: "TXT", name: `_merlin.${p}`, value: txtValue(h.code), ok: h.saw ? h.saw.txt : null },
      ...(h.edge ? [{ type: "TXT" as const, name: h.edge.name.endsWith(`.${registrable(h.name)}`) ? h.edge.name.slice(0, -registrable(h.name).length - 1) : h.edge.name, value: h.edge.value, ok: null }] : []),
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
  if (!targetFor("x")) throw new EvidenceProblem("Your own address isn’t ready on Merlin yet.", 503);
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
    if (b.host?.name !== name) b.host = { name, code: randomBytes(8).toString("hex"), at: iso(nowMs) };
    return { host: hostView(b.host) };
  });
}
export async function dropHost(token: string | null): Promise<{ host: null }> {
  return T.mutate((s, seed) => {
    delete bookIn(s, caseParts.meOf(seed, s, token).id)?.host;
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
async function settle(memberId: string, code: string, by: Look, nowMs: number): Promise<void> {
  const h0 = bookIn(await loadState(), memberId)?.host;
  if (!h0 || h0.code !== code) return;
  const r = await look(h0, by);
  await T.mutate((s) => {
    const b = bookIn(s, memberId);
    const h = b?.host;
    if (!b || !h || h.code !== code) return;
    h.seenAt = iso(nowMs);
    h.saw = { cname: !!r.cname, txt: !!r.txt };
    if (r.txt && r.open) {
      // Theirs, by the record. Whoever had it before has it no more.
      for (const x of Object.values(s.proof?.by ?? {})) if (x !== b && x.host?.name === h.name) delete x.host!.okAt;
      h.okAt ??= iso(nowMs);
      delete h.goneAt, delete h.say;
      return;
    }
    if (r.txt === false || r.cname === false) {
      h.goneAt ??= iso(nowMs);
      if (h.okAt && nowMs - Date.parse(h.goneAt) >= DAY * 0.9) delete h.okAt;
    } else if (r.txt && r.cname) delete h.goneAt;
    h.say = r.txt === null ? "Your domain didn’t answer. Check again in a few minutes." : !r.txt && !r.cname ? "Merlin can’t see either record yet. New records can take an hour." : !r.txt ? "Merlin can’t see the TXT record yet." : !r.cname ? "Merlin can’t see the CNAME record yet." : "Both records are right. The address opens within an hour.";
  });
}
export async function checkHost(token: string | null, by: Look = real(), nowMs = Date.now()): Promise<{ host: HostView | null }> {
  const { seed, s } = await readBoth();
  const me = caseParts.meOf(seed, s, token);
  const h = bookIn(s, me.id)?.host;
  if (!h) throw new EvidenceProblem("Add your address first.", 404);
  await settle(me.id, h.code, by, nowMs);
  return hostFor(token);
}
/** Daily, and every look of the jobs for one added today and not open yet. */
export async function hostTick(nowMs = Date.now(), by: Look = real()): Promise<void> {
  if (!proofDomainsOn()) return;
  const s = await loadState();
  const due = Object.entries(s.proof?.by ?? {}).filter(([, b]) => b.host && nowMs - Date.parse(b.host.seenAt ?? "1970") > (b.host.okAt || nowMs - Date.parse(b.host.at) > 3 * DAY ? DAY * 0.9 : 10 * 60_000));
  for (const [id, b] of due.slice(0, 20)) await settle(id, b.host!.code, by, nowMs);
}

/* ---------- an admin's: what the host in front needs for each address ---------- */

export interface HostRow {
  id: string;
  name: string;
  /** Merlin's own name for it, to point at the host in front. */
  target: string;
  ok: boolean;
  at: string;
  edge: OwnHost["edge"] | null;
}
export async function hosts(): Promise<HostRow[]> {
  const s = await loadState();
  return Object.values(s.proof?.by ?? {}).flatMap((b) => (b.host ? [{ id: b.host.code, name: b.host.name, target: targetFor(b.host.code) ?? "", ok: !!b.host.okAt, at: b.host.at, edge: b.host.edge ?? null }] : [])).sort((a, b) => b.at.localeCompare(a.at));
}
/** The record the host in front wants in the member's domain (Railway gives one for each address). Empty: none any more. */
export async function setEdge(id: unknown, name: unknown, value: unknown): Promise<boolean> {
  const [n, v] = [name, value].map((x) => String(x ?? "").trim().slice(0, 300));
  if ((n || v) && (!/^[a-z0-9_.-]+$/i.test(n) || !/^[\x21-\x7e ]+$/.test(v))) return false;
  return T.mutate((s) => {
    const h = Object.values(s.proof?.by ?? {}).find((b) => b.host?.code === id)?.host;
    if (!h) return false;
    if (n && v) h.edge = { name: n, value: v };
    else delete h.edge;
    return true;
  });
}
