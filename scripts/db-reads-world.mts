/**
 * A made-up state for the reads' suite and bench (scripts/test-db-reads.mts, scripts/bench-db-reads.mts): `size` 1 is
 * production's (about 58,000 rows). Every name, company and text is made up. Each member's private words carry their own
 * mark (`mark(id)`), so a row that reaches the wrong member is seen in the answer.
 */
type Obj = Record<string, any>;
export const mark = (id: string) => `<<${id}>>`;

export function makeState(size = 1, seed = 5) {
  let x = seed;
  const rnd = (n: number) => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
  };
  const n = (k: number) => Math.max(12, Math.round(k * size));
  const members = Array.from({ length: n(280) }, (_, i) => `mem_r${i}`);
  const who = () => members[rnd(members.length)];
  let t = 0;
  const at = () => new Date(Date.UTC(2026, 0, 1) + t++ * 1000).toISOString();
  const s: Obj = {
    companies: [], engagements: [], contacts: [], members: [], values: {}, unlocks: {}, verifications: {}, ledger: [], profiles: {}, follows: {},
    pipeline: {}, inbox: {}, conversations: [], signals: [], seen: {}, moves: {}, flags: { starterFloor: 25 }, billing: { members: {}, events: [], payments: [], ended: [] }, scan: { roles: {} },
  };
  const COMPANIES = n(5000);
  /** Two companies in five are in the state; the rest only in the (made-up) seed, with facts members added about their seats. */
  const companyOf = (i: number) => `c_${i}`;
  for (let i = 0; i < COMPANIES; i++) {
    const c = companyOf(i);
    if (i % 5 < 2) s.companies.push({ id: c, by: who(), at: at(), name: `Unitco ${i}` });
    for (let k = 0; k < (i % 50 === 0 ? 12 : 1 + rnd(2)); k++) s.engagements.push({ id: `e_${i}_${k}`, companyId: c, by: rnd(4) ? "scan" : who(), at: at(), ...(rnd(2) ? { source: "Seat scan" } : {}) });
    if (rnd(2)) s.contacts.push({ id: `p_${i}`, engagementId: rnd(2) ? `e_${i}_0` : null, companyId: rnd(3) ? c : undefined, by: who(), at: at() });
  }
  const entities = [...s.companies.map((c: Obj) => c.id), ...s.engagements.map((e: Obj) => e.id), ...s.contacts.map((p: Obj) => p.id), ...Array.from({ length: n(1500) }, (_, i) => `seed_e_${i}`)];
  const FIELDS = ["website", "about", "rate", "hours", "end", "operator", "role", "email", "phone", "name", "title"];
  const fact = (by: string): Obj => ({ value: `${mark(by)} fact ${t}`, by, at: at(), status: rnd(25) ? "live" : rnd(2) ? "reported" : "removed", ...(rnd(30) ? {} : { reporters: [who()] }) });
  for (let k = 0; k < n(14_000); k++) s.values[`${entities[rnd(entities.length)]}.${FIELDS[rnd(FIELDS.length)]}`] = fact(rnd(3) ? who() : "scan");
  const keys = Object.keys(s.values);
  for (let k = 0; k < n(13_000); k++) {
    const l = (s.unlocks[keys[rnd(keys.length)]] ??= []);
    const m = who();
    if (!l.includes(m)) l.push(m);
  }
  for (let k = 0; k < n(4000); k++) {
    const l = (s.verifications[keys[rnd(keys.length)]] ??= []);
    const m = who();
    if (!l.includes(m)) l.push(m);
  }
  const line = (m: string): Obj => ({ memberId: m, delta: rnd(4) - 1, reason: ["fill", "unlock", "verify"][rnd(3)], ref: keys[rnd(keys.length)], at: at() });
  for (let k = 0; k < n(16_000); k++) s.ledger.push(line(who()));
  for (const m of members) {
    s.members.push({ id: m, name: mark(m), email: `${m}@unit.example`, at: at() });
    s.profiles[m] = { onboarded: !!rnd(4), headline: `${mark(m)} headline`, at: at() };
    if (rnd(5)) s.follows[m] = Array.from({ length: rnd(60) }, () => companyOf(rnd(COMPANIES)));
    if (rnd(4)) s.pipeline[m] = { entries: Array.from({ length: rnd(40) }, (_, i) => ({ id: `d_${m}_${i}`, companyId: companyOf(rnd(COMPANIES)), stage: "sent", seen: {}, note: mark(m), log: [] })), intros: [] };
    if (rnd(4)) s.inbox[m] = Array.from({ length: rnd(50) }, (_, i) => ({ id: `n_${i}`, at: at(), kind: "seat", line: `${mark(m)} line ${i}`, href: "/", ...(rnd(2) ? { read: true } : {}) }));
  }
  const talk = (): Obj => {
    const a = who();
    let b = who();
    while (b === a) b = who();
    return { id: `v_${s.conversations.length}_${t}`, a, b, about: { companyId: companyOf(rnd(COMPANIES)), engagementId: "" }, messages: Array.from({ length: 1 + rnd(6) }, (_, i) => ({ id: `m${i}`, by: rnd(2) ? a : b, at: at(), text: `talk ${mark(a)}${mark(b)}` })), readAt: { a: at() }, status: "open", createdAt: at() };
  };
  for (let k = 0; k < n(800); k++) s.conversations.push(talk());
  for (let k = 0; k < n(4000); k++) s.signals.push({ memberId: who(), name: "wall", where: `w${k}`, at: at() });

  /** One change by a random member, written as an action writes it: on a draft (lib/cow.ts). Returns the member. */
  const change = (d: Obj, m = who()): string => {
    switch (rnd(13)) {
      case 0:
        d.follows[m] = [...(d.follows[m] ?? []), companyOf(rnd(COMPANIES))];
        break;
      case 1:
        if (d.follows[m]) d.follows[m].splice(0, 1);
        else d.follows[m] = [];
        break;
      case 2:
        d.ledger.push(line(m));
        break;
      case 3:
        // The history cut from the front, and a line rewritten where it stands.
        if (d.ledger.length > 20) d.ledger.splice(0, 3);
        d.ledger[rnd(d.ledger.length)].why = "undone";
        break;
      case 4: {
        const k = keys[rnd(keys.length)];
        const l: string[] = d.unlocks[k] ?? (d.unlocks[k] = []);
        const i = l.indexOf(m);
        if (i >= 0) l.splice(i, 1);
        else l.push(m);
        d.ledger.push(line(m));
        break;
      }
      case 5:
        // Text jsonb cannot hold as it is: half a character, a NUL.
        d.values[`${entities[rnd(entities.length)]}.${FIELDS[rnd(FIELDS.length)]}`] = { ...fact(m), ...(rnd(3) ? {} : { value: `${mark(m)} odd \ud800 \u0000` }) };
        break;
      case 6:
        delete d.values[keys[rnd(keys.length)]];
        break;
      case 7:
        (d.profiles[m] ??= {}).headline = `${mark(m)} again ${t++}`;
        break;
      case 8:
        d.pipeline[m] = { entries: [...(d.pipeline[m]?.entries ?? []), { id: `d_${m}_${t++}`, companyId: companyOf(rnd(COMPANIES)), stage: "reach", seen: {}, note: mark(m), log: [] }], intros: [] };
        break;
      case 9:
        (d.inbox[m] ??= []).unshift({ id: `n_${t}`, at: at(), kind: "seat", line: `${mark(m)} new${rnd(4) ? "" : " \udc00"}`, href: "/" });
        break;
      case 10:
        if (rnd(2) || !d.conversations.length) d.conversations.push(talk());
        else d.conversations[rnd(d.conversations.length)].messages.push({ id: `m${t}`, by: "x", at: at(), text: `more${rnd(4) ? "" : " \ud800"}` });
        break;
      case 11: {
        const i = rnd(COMPANIES);
        d.engagements.push({ id: `e_new_${t}`, companyId: companyOf(i), by: m, at: at() });
        d.contacts.push({ id: `p_new_${t}`, engagementId: `e_new_${t}`, by: m, at: at() });
        break;
      }
      default:
        if (d.engagements.length) d.engagements.splice(rnd(d.engagements.length), 1);
    }
    return m;
  };
  return { state: s, members, companies: Array.from({ length: COMPANIES }, (_, i) => companyOf(i)), rnd, change, seedSeats: (i: number) => [`seed_e_${i % n(1500)}`, `seed_e_${(i * 7) % n(1500)}`] };
}
