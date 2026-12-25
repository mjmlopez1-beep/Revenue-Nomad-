/**
 * A made-up world of the live size for the connector's benches: 12,000 companies, a state of about 24 MB, 25 members with
 * Claude connected (Free, trial, Pro, Ultra), an admin, one with a very big contact file. Every name is made up.
 * Run with the working folder in the copy to measure (ROOT).
 */
import { createHash, createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const ROOT = process.cwd();
export const arg = (k: string, d: number) => ((i) => (i >= 0 ? Number(process.argv[i + 1] ?? d) : d))(process.argv.indexOf(k));
export const str = (k: string, d = "") => ((i) => (i >= 0 ? process.argv[i + 1] ?? d : d))(process.argv.indexOf(k));
export const has = (k: string) => process.argv.includes(k);
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
export const bearerOf = (id: string) => `tpat_madeup_${id}_0000000000`;

/** `ACTIVE[k]`'s plan: 0 Free (trial over), 1 trial, 2 Pro, and Ultra for every third of the Pro ones. */
export const planOf = (k: number): "free" | "trial" | "pro" | "ultra" => (k % 3 === 0 ? "free" : k % 3 === 1 ? "trial" : k % 9 === 5 ? "ultra" : "pro");

/** Which of the world's people (p_pf<i>) members never see, and why: the same numbers for whoever asks about them. */
export const hiddenWhy = (i: number): "place" | "yes" | "person_location" | "asked" | null => (i % 17 === 3 ? "place" : i % 29 === 5 ? "yes" : i % 31 === 7 ? "person_location" : i % 23 === 9 ? "asked" : null);
/**
 * People on nobody's record (lib/table.ts Graph.hidden): in California by their own place on file, by an import's yes, by a profile
 * link they share with one, by their name on a seat there; and people who asked for their name to go. Members had typed something
 * about some of them, and paid to open some.
 */
function hiddenPeople(seed: any, st: any, ACTIVE: { id: string }[], x: { nameKey: (n: string) => string; secret: string; iso: (d: number) => string }) {
  const P = seed.contacts as { id: string; engagementId: string; fields: Record<string, string> }[];
  const seat = new Map<string, any>(seed.engagements.map((e: any) => [e.id, e]));
  // Past seats that carry the name of the person at that company, who is in California: the seat keeps its place and loses the name.
  for (const e of seed.engagements) {
    const k = e.id.startsWith("e_pfp") ? Number(e.id.slice(5)) : -1;
    if (k % 34 !== 4) continue;
    const j = Number(e.companyId.slice(4));
    P[j].fields.location = "Fresno, California";
    Object.assign(e, { holderFrom: "public profile", holderKey: `pk_past${j}` });
    e.fields.operator = P[j].fields.name;
  }
  P.forEach((p, i) => {
    const why = hiddenWhy(i), co = `c_pf${i}`;
    if (i % 3 === 0) p.fields.email = `ceo${i}@perfco${i}.example`;
    if (why === "place") p.fields.location = "San Diego, CA";
    else if (why === "yes") p.fields.california = "yes";
    else if (why === "person_location") p.fields.person_location = "Oakland, California, United States";
    else if (i % 13 === 2 && !p.fields.location) p.fields.location = "Austin, Texas, United States";
    // The same person on one more record, which says nothing of where they are.
    if (!why && i % 97 === 11) p.fields.linkedin = P[i - ((((i - 3) % 17) + 17) % 17)]?.fields.linkedin ?? p.fields.linkedin;
    // Their name from a public profile on the seat there.
    const e = seat.get(p.engagementId);
    if (why === "place" && i % 2 && e && !e.fields.source.startsWith("Member")) Object.assign(e, { holderFrom: "public profile", holderKey: `pk_ca${i}` }), (e.fields.operator = p.fields.name);
    if (why === "asked") ((st.leadersRemoved ??= {})[co] ??= []).push(createHmac("sha256", x.secret).update(`leader:${co}:${x.nameKey(p.fields.name)}`).digest("base64url").slice(0, 20));
    if (!why) return;
    const m = ACTIVE[i % ACTIVE.length].id, n = ACTIVE[(i + 7) % ACTIVE.length].id;
    if (i % 5 === 0) st.values[`${p.id}.phone`] = { value: `+1 512 555 0${100 + (i % 900)}`, by: m, at: x.iso(-3), status: "live" };
    if (i % 7 === 0) {
      st.unlocks[`${p.id}.linkedin`] = [n];
      st.ledger.push({ memberId: n, delta: -1, reason: "unlock", ref: `${p.id}.linkedin`, at: x.iso(-4) });
    }
  });
}

/** `net`: some members have Google connected (Calendar, Contacts, Gmail headers), as members do. */
export async function connWorld(o: { companies: number; heavy?: number; li?: number; billing?: boolean; about?: boolean; net?: boolean }) {
  const { makeWorld, productionShape } = await import(path.join(ROOT, "scripts/perf-world.mts"));
  const F = await import(path.join(ROOT, "lib/tableFields.ts"));
  const N = o.companies;
  const W: any = makeWorld({ companies: N, history: true });
  productionShape(W);
  const pick = (xs: readonly string[], k: number) => xs[k % xs.length];
  const stateAt = path.join(W.dataDir, "intel.json");
  const seed = JSON.parse(readFileSync(W.seedFile, "utf8")), st = JSON.parse(readFileSync(stateAt, "utf8"));
  const now = Date.now();
  const iso = (days: number) => new Date(now + days * 86_400_000).toISOString();
  // Production's shape: 1.6 seats a company, companies that differ in what they sell, to whom and where.
  const seats = Math.round(N * 1.6);
  const extra = seed.engagements.filter((e: any) => e.id.startsWith("e_pfp")), other = seed.engagements.filter((e: any) => !e.id.startsWith("e_pfp"));
  seed.engagements = [...other, ...extra.slice(0, Math.max(0, seats - other.length))];
  seed.companies.forEach((c: any, i: number) => Object.assign(c.fields, {
    industry: pick(F.RN_INDUSTRIES, i * 7), hq: `Town ${(i * 13) % 900}, ${pick(["TX", "CO", "MA", "NC", "WA", "IL", "CA", "NY", "FL", "GA"], i * 3)}`,
    employees: pick(F.RN_EMPLOYEES, i * 5), revenue: pick(F.RN_REVENUE, (i / 3) | 0), sellsTo: [pick(F.RN_INDUSTRIES, i * 11), pick(F.RN_INDUSTRIES, i * 17 + 3)].join("; "),
    customerSize: pick(F.CUSTOMER_SIZES, i), businessModel: pick(F.BUSINESS_MODELS, (i / 2) | 0), dealSize: pick(F.RN_DEAL_SIZES, (i / 5) | 0), salesCycle: pick(F.RN_SALES_CYCLES, (i / 7) | 0),
    ...(i % 9 === 4 ? { revenue: undefined } : {}), ...(i % 11 === 3 ? { industry: undefined } : {}),
  }));
  // Open roles with a posted day in the last weeks, so "newest" and "since days" have something to say.
  for (const e of seed.engagements) if (e.id.startsWith("e_pfo")) { const i = Number(e.id.slice(5)); Object.assign(e.fields, { postedAt: iso(-(1 + (i % 60))).slice(0, 10), rate: i % 2 ? "$8k/mo" : undefined, hours: i % 4 ? undefined : "15" }); }
  const ids = new Set(seed.engagements.map((e: any) => e.id));
  for (const k of ["values", "unlocks", "verifications"]) for (const x of Object.keys(st[k])) if (x.startsWith("e_") && !ids.has(x.split(".")[0])) delete st[k][x];
  // An About for each, as the site reads leave them: facts in the state (production's 24 MB file is mostly these).
  if (o.about !== false) {
    st.about = { companies: {}, lastRun: null };
    seed.companies.forEach((c: any, i: number) => {
      st.values[`${c.id}.about`] = { value: `Perfco ${i} Labs helps teams of ${10 + (i % 90)} run their work in ${pick(F.RN_INDUSTRIES, i)}. `.repeat(8).trim(), by: "website", at: iso(-10), status: "live" };
      st.about.companies[c.id] = { s: "filled", at: iso(-10), domain: `perfco${i}.example`, sellsAt: iso(-10), sellsOk: true, marks: { title: `Perfco ${i}`, h1: "Made up" }, stack: { tools: ["hubspot", "segment"], at: iso(-10) } };
    });
  }
  const ACTIVE = W.ACTIVE as { id: string; name: string; email: string; token: string }[];
  const ADMIN = W.members[201];
  st.paths ??= {}; st.pipeline ??= {}; st.follows ??= {}; st.voice ??= {}; st.connector = { clients: [], grants: [], alerts: {}, agent: {}, log: {} };
  const FIRST = W.FIRST as string[];
  const rowsOf = (n: number, tag: string) => Array.from({ length: n }, (_, i) => ({ f: FIRST[i % 16], l: `Conn${tag}pf${i}`, u: `perf-h${tag}-${i}`, p: ["CEO", "VP Sales", "CFO", "Engineer"][i % 4], d: `20${10 + (i % 14)}-0${1 + (i % 9)}-11`, c: i % 3 === 0 ? `Perfco ${(i * 7919) % N} Labs` : `Elsewhere Co ${i}` }));
  const csvOf = (n: number, tag: string) => Array.from({ length: n }, (_, i) => ({ n: `${FIRST[(i + 5) % 16]} Csv${tag}pf${i}`, t: ["Head of Sales", "COO", "Founder"][i % 3], ...(i % 2 ? { e: `csv${tag}.${i}@perfco${(i * 6101) % N}.example` } : { c: `Perfco ${(i * 6101) % N} Labs` }) }));
  const held = seed.engagements.filter((e: any) => e.fields.operator && !e.fields.source?.startsWith("Member"));
  // With networks: seat holders with a name of their own, as real ones have (the perf world has 128 names for all of them).
  const { letters } = await import(path.join(ROOT, "scripts/dice.mjs"));
  if (o.net) held.forEach((e: any, i: number) => (e.fields.operator = `${(W.FIRST as string[])[i % 16]} Seat${letters(i)}pf`));
  const dayAt = (n: number) => iso(-n).slice(0, 10);
  /** A member's Google network: `cos` companies from the calendar, twice as many from their contacts, as many from Gmail, and people at no company. */
  const netOf = (k: number, cos: number) => {
    const person = (src: string, i: number, j: number, c: number) => {
      // One in seven is someone who holds a seat somewhere, by the name on it.
      const seat = (i + j) % 7 === 3 ? held[(k * 101 + i * 17 + j) % held.length] : null;
      const e = `n${k}.${i}.${j}@perfco${c}.example`;
      return { key: e, email: e, name: seat ? seat.fields.operator : `${FIRST[(i + j) % 16]} Net${k}pf${i}x${j}`, title: seat ? `Fractional ${seat.fields.function} Lead` : ["CEO", "VP Sales", "CFO", "Head of People", "Account Executive"][(i + j) % 5], meetings: src === "calendar" ? 1 + ((i + j) % 9) : 0, emails: src === "gmail" ? 2 + ((i + j) % 40) : 0, ...(src === "gmail" ? { sent: 1 + ((i + j) % 9), received: 1 + ((i + j) % 7), both: (i + j) % 3 !== 0 } : {}), ...(src === "contacts" ? { saved: true, org: `Perfco ${c} Labs` } : {}), first: dayAt(300 + ((i * 7 + j) % 400)), last: dayAt(1 + ((i * 11 + j) % 290)), src: [src] };
    };
    const source = (src: string, n: number, per: number, shift: number) => ({
      at: iso(-0.1),
      companies: Object.fromEntries(Array.from({ length: n }, (_, i) => {
        const c = (k * 53 + shift + i * 13) % N;
        const people = Array.from({ length: per }, (_, j) => person(src, i, j, c));
        return [`c_pf${c}`, { domain: `perfco${c}.example`, people, meetings: src === "calendar" ? 4 + (i % 9) : 0, emails: src === "gmail" ? 9 + (i % 30) : 0, contacts: src === "contacts" ? per : 0, first: dayAt(400), last: dayAt(1 + (i % 200)), months: [dayAt(60).slice(0, 7), dayAt(120).slice(0, 7)] }];
      })),
      unmatched: 900, real: 140,
      loose: Array.from({ length: 300 }, (_, i) => ({ ...person(src, i + 5000, 1, N + i), domain: `elsewhere${i}.example` })),
    });
    return { google: { token: "made-up", email: `net${k}@example.com`, scopes: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/contacts.readonly"], connectedAt: iso(-30), syncedAt: iso(0), status: "ok" }, found: iso(-29), cal: source("calendar", cos, 3, 0), con: source("contacts", cos * 2, 2, 5), gm: source("gmail", cos, 2, 11) };
  };
  const stages = ["reach", "sent", "replied", "meeting", "proposal"];
  [...ACTIVE, ADMIN].forEach((m, k) => {
    const plan = planOf(k);
    if (m !== ADMIN) st.billing.members[m.id] = plan === "free" ? { trialStartedAt: iso(-40), trialEndsAt: iso(-26) } : plan === "trial" ? { trialStartedAt: iso(-3), trialEndsAt: iso(11) } : { proUntil: iso(20), interval: "month", tier: plan === "ultra" ? "close" : "pro" };
    st.seen[m.id] = new Date(now - 60_000).toISOString();
    (st.visitDays ??= {})[m.id] = { n: 3, last: new Date(now).toISOString().slice(0, 10) };
    st.profiles[m.id] = { ...(st.profiles[m.id] ?? { onboarded: true, fractionals: true, function: "Sales" }), icp: { industries: [0, 1, 2].map((j) => pick(F.RN_INDUSTRIES, k * 5 + j * 9)), employees: [pick(F.RN_EMPLOYEES, k), pick(F.RN_EMPLOYEES, k + 1)], revenue: [pick(F.RN_REVENUE, k)], countries: ["United States"] } };
    st.connector.grants.push({ id: `tpg_madeup${k}`, memberId: m.id, clientId: "tpc_madeup", clientName: "Claude", resource: null, scope: "table", createdAt: iso(-20), lastUsedAt: new Date(now).toISOString(), access: [{ hash: sha(bearerOf(m.id)), exp: iso(1) }], refresh: { hash: sha(`r${m.id}`), exp: iso(30) } });
    st.connector.alerts[m.id] = [
      { id: `al_a${k}`, name: "Sales roles", function: "Sales", createdAt: iso(-9) },
      { id: `al_b${k}`, name: "SaaS in Texas", industry: [pick(F.RN_INDUSTRIES, k)], hq: "Texas", createdAt: iso(-8) },
      { id: `al_c${k}`, name: "Friendly finance", function: "Finance", employees: [pick(F.RN_EMPLOYEES, k + 1)], fractionalFriendly: true, createdAt: iso(-7) },
    ];
    st.connector.log[m.id] = Array.from({ length: 600 }, (_, i) => ({ at: new Date(now - (600 - i) * 1_800_000).toISOString(), t: pick(["search_companies", "get_company", "list_open_roles", "my_account"], i), o: "ok", a: "Claude" }));
    const heavy = o.heavy === k;
    st.paths[m.id] = { linkedin: { at: iso(-2), rows: rowsOf(heavy ? o.li ?? 30_000 : 600 + 40 * k, `${k}`), skipped: 0 }, ...(heavy ? { csv: { at: iso(-2), rows: csvOf(Math.round((o.li ?? 30_000) / 3), `${k}`), skipped: 0 } } : {}), imports: [iso(-2)] };
    if (o.net && [0, 1, 2, 5, 8].includes(k)) (st.network ??= {})[m.id] = netOf(k, Math.min(Math.floor(N / 14), heavy ? 600 : 150));
    st.follows[m.id] = Array.from({ length: 12 }, (_, i) => `c_pf${(k * 311 + i * 97) % N}`);
    const deals = heavy ? 200 : 12;
    st.pipeline[m.id] = { entries: Array.from({ length: deals }, (_, i) => {
      const d = iso(-(1 + (i % 9))), stage = stages[i % 5];
      return { id: `pl_h${k}_${i}`, companyId: `c_pf${(k * 101 + i * 37) % N}`, stage, channel: "email", to: { name: `${FIRST[i % 16]} Deal${i}`, role: "CEO" }, source: "record", dates: Object.fromEntries(stages.slice(0, 1 + (i % 5)).map((x) => [x, d])), via: Object.fromEntries(stages.slice(0, 1 + (i % 5)).map((x) => [x, "you"])), due: iso(i % 7).slice(0, 10), follow: 0, lastOut: d, seen: { seats: [] }, notes: [{ at: d, text: "Spoke to them" }], log: [{ at: d, text: "Target: you added it from a list" }], createdAt: d, updatedAt: d };
    }), intros: [] };
    if (k % 2) st.voice[m.id] = { greeting: "Hi {first},", signoff: "Best,", name: "first", length: "short", formality: "casual", contractions: true, exclamations: "never", emoji: false, opener: "direct", phrases: ["quick one"], at: iso(-5), by: "claude" };
  });
  hiddenPeople(seed, st, ACTIVE, { nameKey: (await import(path.join(ROOT, "lib/personName.ts"))).nameKey, secret: W.env("http://127.0.0.1:4760").RN_ID_SECRET, iso });
  writeFileSync(W.seedFile, JSON.stringify(seed));
  writeFileSync(stateAt, JSON.stringify(st));
  const size = readFileSync(stateAt).length / 1e6;
  const env = { ...W.env("http://127.0.0.1:4760"), RN_DATA_DIR: W.dataDir, RN_SLOW: "off", RN_LEADERS: "off", RN_ABOUT: "off", RN_ADMIN_EMAILS: ADMIN.email, ...(o.net ? { RN_GOOGLE: "1", RN_GOOGLE_CLIENT_ID: "made-up", RN_GOOGLE_CLIENT_SECRET: "made-up", RN_GOOGLE_KEY: Buffer.from("made-up-google-key-0000000000001").toString("base64") } : {}), ...(o.billing === false ? { RN_BILLING: "", STRIPE_SECRET_KEY: "", RN_CREDIT_SALES: "" } : {}) } as Record<string, string>;
  return { ...W, ACTIVE, ADMIN, env, size, seats: seed.engagements.length, people: seed.contacts.length } as any;
}

const STAT = `/proc/self/task/${process.pid}/schedstat`;
let statOk = true;
try { statOk = Number(readFileSync(STAT, "utf8").split(" ")[0]) > 0; } catch { statOk = false; }
if (!statOk) console.log("NOTE: no schedstat here, so processor time is the clock's");
const cpuMs = () => (statOk ? Number(readFileSync(STAT, "utf8").split(" ")[0]) / 1e6 : performance.now());
/** The thread's own processor time, cheap enough to read at every turn of the loop. */
const turnCpu = () => {
  const f = (process as unknown as { threadCpuUsage?: () => { user: number; system: number } }).threadCpuUsage;
  if (!f) return cpuMs();
  const c = f.call(process);
  return (c.user + c.system) / 1000;
};
export type Hold = { from: number; ms: number; cpu: number };
/** How often the loop went round so far. */
const rounds = () => (performance.nodeTiming as unknown as { uvMetricsInfo?: { loopCount: number } }).uvMetricsInfo?.loopCount ?? 0;
/**
 * The longest turns of the loop while `f` runs: wall, and the thread's own CPU (the fair one on a shared machine). Read at
 * every turn, not by a timer: on a virtual machine a timer's own (coarse) clock can stand still for 100 ms while the loop
 * goes round, and the turns in between read as one hold. With nothing to do it looks every 5 ms.
 */
export async function watch<T>(f: () => Promise<T>): Promise<{ v: T; wall: number; cpu: number; holds: Hold[] }> {
  let last = performance.now();
  let lastCpu = turnCpu();
  let lastRound = rounds();
  let on = true;
  let quiet = 0;
  let asleep = false;
  let missed = 0;
  const holds: Hold[] = [];
  const see = () => {
    const n = performance.now();
    const c = turnCpu();
    const l = rounds();
    if (n - last > 15) {
      if (!asleep || l - lastRound <= 2) holds.push({ from: last, ms: n - last, cpu: c - lastCpu });
      else missed++;
    }
    quiet = n - last < 0.3 ? quiet + 1 : asleep && n - last < 7 ? quiet : 0;
    last = n;
    lastCpu = c;
    lastRound = l;
  };
  const turn = () => {
    if (!on) return;
    see();
    asleep = quiet > 5;
    if (asleep) setTimeout(turn, 5);
    else setImmediate(turn);
  };
  setImmediate(turn);
  const t0 = performance.now();
  const c0 = turnCpu();
  try {
    const v = await f();
    const wall = performance.now() - t0;
    see();
    holds.sort((a, b) => b.cpu - a.cpu);
    if (missed) console.log(`   (${missed} times the timer that wakes the measuring was late while the loop went round)`);
    return { v, wall, cpu: turnCpu() - c0, holds };
  } finally {
    on = false;
  }
}

/** The CPU profile of `f`, and what ran inside its longest turns (by the app's own function names). */
export async function profiled<T>(f: () => Promise<T>, tops = 2): Promise<{ v: T; wall: number; cpu: number; holds: Hold[]; why: string[]; all: string }> {
  const { Session } = await import("node:inspector/promises");
  const ses = new Session();
  ses.connect();
  await ses.post("Profiler.enable");
  await ses.post("Profiler.setSamplingInterval", { interval: 400 });
  await ses.post("Profiler.start");
  // The profile's clock is the machine's own monotonic one (hrtime), in microseconds.
  const hr0 = Number(process.hrtime.bigint() / 1000n) - performance.now() * 1000;
  const r = await watch(f);
  const { profile } = (await ses.post("Profiler.stop")) as any;
  ses.disconnect();
  const node = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]));
  const up = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const why = r.holds.slice(0, tops).map((h) => {
    const by = new Map<string, number>();
    const self = new Map<string, number>();
    let t = profile.startTime;
    const from = hr0 + h.from * 1000;
    const to = from + h.ms * 1000;
    let all = 0;
    let n0 = 0;
    let gap = 0;
    for (let i = 0; i < profile.samples.length; i++) {
      t += profile.timeDeltas[i];
      if (t < from || t > to) continue;
      const d = profile.timeDeltas[i] / 1000;
      n0++;
      gap = Math.max(gap, d);
      const seen = new Set<string>();
      const leaf = node.get(profile.samples[i])!;
      if (leaf.callFrame.functionName === "(idle)") continue;
      all += d;
      const ln = leaf.callFrame.functionName || "(anonymous)";
      self.set(ln, (self.get(ln) ?? 0) + d);
      for (let n: number | undefined = leaf.id; n !== undefined; n = up.get(n)) {
        const fr = node.get(n)!.callFrame;
        if (!fr.url.includes("/lib/") && !fr.url.includes("/app/")) continue;
        const k = `${fr.functionName || "(anonymous)"}@${fr.url.split("/").slice(-2).join("/").replace(/\?.*$/, "")}`;
        if (!seen.has(k)) seen.add(k), by.set(k, (by.get(k) ?? 0) + d);
      }
    }
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ");
    const leafs = [...self].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ");
    return `${Math.round(h.ms)} ms (${Math.round(h.cpu)} cpu, ${Math.round(all)} sampled in ${n0}, longest gap ${Math.round(gap)}): ${top} | self: ${leafs}`;
  });
  // The whole run: what the thread did, by the app's own function names (a name counts all it calls).
  const by = new Map<string, number>();
  let busy = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const leaf = node.get(profile.samples[i])!;
    if (leaf.callFrame.functionName === "(idle)") continue;
    const d = profile.timeDeltas[i] / 1000;
    busy += d;
    const seen = new Set<string>();
    if (leaf.callFrame.functionName === "(garbage collector)") by.set("(garbage collector)", (by.get("(garbage collector)") ?? 0) + d);
    for (let n: number | undefined = leaf.id; n !== undefined; n = up.get(n)) {
      const fr = node.get(n)!.callFrame;
      if (!fr.url.includes("/lib/") && !fr.url.includes("/app/")) continue;
      const k = `${fr.functionName || "(anonymous)"}@${fr.url.split("/").slice(-2).join("/").replace(/\?.*$/, "")}`;
      if (!seen.has(k)) seen.add(k), by.set(k, (by.get(k) ?? 0) + d);
    }
  }
  const all = `${Math.round(busy)} ms in all: ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ")}`;
  return { ...r, why, all };
}
export const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.95) - 1)] ?? 0;

/** A world made before (mkworld.mts), in a folder of its own for this run. */
export async function openWorld(from: string) {
  const { cpSync, mkdtempSync, linkSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const M = JSON.parse(readFileSync(path.join(from, "meta.json"), "utf8"));
  const dir = mkdtempSync(path.join(tmpdir(), "rn-conn-"));
  const dataDir = path.join(dir, "data"), seedFile = path.join(dir, "seed.json");
  cpSync(path.join(from, "data"), dataDir, { recursive: true });
  linkSync(path.join(from, "seed.json"), seedFile);
  return { ...M, dir, dataDir, seedFile, env: { ...M.env, RN_DATA_DIR: dataDir, RN_INTEL_SEED: seedFile } } as any;
}
