/**
 * "Can Merlin's emails name people you know?" (owner, Dec 22, 2026; lib/policy/names.ts, lib/cadence/own.ts): until a member says
 * yes, nothing from their Google account is in a scheduled email.
 *
 *   npx tsx scripts/test-email-names.mts      exits 1 on any failure
 *
 * Home's made-up world (scripts/homeLoopWorld.mts), every email caught, no network. The proof is a comparison, not a word list: with
 * Google connected and no yes, each of the four emails is byte for byte (subject, preview, text, HTML; a link's own time stamp aside) the one the same member would
 * get had they never connected Google. And with a yes it differs, so the comparison can fail.
 *
 *  1. Nobody is asked before Privacy 1.8 is in effect, with the switches off, or without Google's contacts.
 *  2. Four emails, a member with only Google, only LinkedIn and both: before asking, after Not now, after yes.
 *  3. Another member's Google never reaches them.
 *  4. The answer: what is kept, asked once, off at once, also for an email being built; gone with Google, asked again on a new one.
 *  5. The state an email is made from is never kept, and the caches it shares read none of what it changes.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { joinedWith18 } from "./policyOn.mts";
import { ID, TOK, WORLD_UNSET, deal, worldEnv, writeWorld } from "./homeLoopWorld.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROOT = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE = "https://post.example.com";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1500)}`);
};

/** Each email's moment in New York: Monday 7 AM, Sunday 6 PM, the first and the third Wednesday 9 AM. */
const MON = Date.parse("2027-01-04T12:05:00Z");
const WHEN = { crystal: MON, weekly: Date.parse("2027-01-10T23:05:00Z"), podpicks: Date.parse("2027-01-06T14:05:00Z"), toinvite: Date.parse("2027-01-20T14:05:00Z") } as const;
type Kind = keyof typeof WHEN;
const KINDS = Object.keys(WHEN) as Kind[];
let now = MON;
Date.now = () => now;
const dir = mkdtempSync(path.join(tmpdir(), "rn-names-"));
writeWorld(dir, MON);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_ADMIN_EMAILS: "loop-long@example.com" });
delete process.env.RN_DIGEST;

type Mail = { to: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
let onSend: (() => Promise<void>) | null = null;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== "https://api.resend.com/emails") return new Response("{}", { status: 200 });
  const b = JSON.parse(String(init?.body));
  mails.push({ to: b.to[0], subject: b.subject, text: b.text, html: b.html });
  await onSend?.();
  return new Response('{"id":"x"}', { status: 200 });
}) as typeof fetch;

const LINK = "2026-12-01T00:00:00.000Z";
const CON = "https://www.googleapis.com/auth/contacts.readonly";
const CAL = "https://www.googleapis.com/auth/calendar.events.readonly";
const GM = "https://www.googleapis.com/auth/gmail.metadata";
/** Everything the Google fixture says, by name: none of it may be in an email before a yes. */
const GOOGLE_ONLY = ["Googlemade", "Nadia", "Gustavo", "Contactmade", "Calla", "Guestmade", "Galen", "Headermade", "goo-contactmail.co"];
const person = (name: string, title: string, src: string, x: Any = {}) => {
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@goo-contactmail.co`;
  return { key: email, email, name, title, meetings: 0, saved: src === "contacts", src: [src], first: "2025-01-02", last: "2026-12-20", ...x };
};
const src = (companies: Any, loose: Any[] = []) => ({ at: "2026-12-30T00:00:00.000Z", companies, unmatched: loose.length, real: loose.length + 1, loose });
/** A Google account that knows someone at every company Crystal Ball could pick, the CEO on file, two fractionals, and the member's likely pod. */
const googleNet = (peers: { name: string; email: string }[]) => ({
  google: { token: "sealed", email: "own@example.com", scopes: [CON, CAL, GM], connectedAt: LINK, status: "ok" },
  con: src(
    {
      c_lpnorthwind: { contacts: 2, people: [person("Gretel Googlemade", "Chief Executive Officer", "contacts"), person("Tom Marshmade", "CEO", "contacts")] },
      c_lpmapleton: { contacts: 1, people: [person("Gustavo Contactmade", "Founder", "contacts"), ...peers.map((p) => ({ ...person(p.name, "Fractional CMO", "contacts"), key: p.email, email: p.email }))] },
    },
    [person("Gretel Finmade", "Fractional CFO", "contacts"), person("Gustavo Opsmade", "Fractional COO", "contacts")],
  ),
  cal: src({ c_lpcobaltrob: { meetings: 14, upcoming: 1, months: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"], first: "2026-08-01", last: "2026-12-29", people: [person("Calla Guestmade", "CEO", "calendar", { meetings: 14 })] } }),
  gm: src({ c_lpmapleton: { emails: 30, outAt: "2026-12-29T10:00:00.000Z", inAt: "2026-12-30T10:00:00.000Z", outFirstAt: "2026-11-01T10:00:00.000Z", first: "2026-11-01", last: "2026-12-30", people: [person("Galen Headermade", "CEO", "gmail", { emails: 30 })] } }),
});
/** The member's file: who holds what is up to it alone. The CEO on file is in Google too, so what rests on both still shows. */
const FILE = {
  at: "2026-12-20T00:00:00.000Z", skipped: 0,
  rows: [
    { f: "Tom", l: "Marshmade", c: "Northwind Labs", p: "CEO", d: "2023-03-04", u: "tom-made-up" },
    { f: "Lina", l: "Filemade", c: "Nowhere Made Up", p: "Fractional CFO", d: "2022-02-02", u: "lina-made-up", e: "lina@file-mail.co" },
    { f: "Gretel", l: "Finmade", c: "Nowhere Made Up", p: "Fractional CFO", d: "2022-02-02", u: "gretel-made-up", e: "gretel.finmade@goo-contactmail.co" },
    { f: "Marcus", l: "Halemade", c: "Nowhere Made Up", p: "Fractional CMO", d: "2022-02-02", u: "marcus-made-up", e: "marcus.loop@example.com" },
    { f: "Owen", l: "Blakemade", c: "Nowhere Made Up", p: "Fractional CFO", d: "2022-02-02", u: "owen-made-up", e: "owen.loop@example.com" },
  ],
};

async function main() {
  const C = await import("../lib/cadence/run.ts");
  const G = await import("../lib/google/index.ts");
  const O = await import("../lib/cadence/own.ts");
  const N = await import("../lib/policy/names.ts");
  const t = await import("../lib/table.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const mutate = (f: (s: Any) => void) => T.mutate((s) => void f(s as unknown as Any));
  const NEW = "loop-new@example.com";
  await S();
  const start = JSON.parse(JSON.stringify(await t.loadState())) as Any;
  const put = async (f: (s: Any) => void) =>
    mutate((s) => {
      const d = structuredClone(start);
      for (const k of Object.keys(s)) if (!(k in d)) delete s[k];
      Object.assign(s, d);
      s.grow = { invites: [], cap: {}, pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {} };
      f(s);
      joinedWith18(s, Object.values(ID));
    });
  type Has = "google" | "linkedin" | "both" | "none";
  const peers = [{ name: "Marcus Halemade", email: "marcus.loop@example.com" }, { name: "Nadia Floresmade", email: "nadia.loop@example.com" }];
  const yes = (link = LINK) => ({ ok: true, at: new Date(MON).toISOString(), v: "1.8", link });
  /** NEW with these sources; `answer`: what they said. */
  const world = (has: Has, answer?: boolean) =>
    put((s) => {
      s.paths = { ...s.paths };
      if (has === "linkedin" || has === "both") s.paths[ID.NEW] = { linkedin: structuredClone(FILE) };
      else delete s.paths[ID.NEW];
      s.network = {};
      // Marcus has them in a file; they have Marcus wherever this world says: "You already know each other", found that week.
      s.paths.mem_loop_marcus = { linkedin: { at: FILE.at, skipped: 0, rows: [{ f: "Avery", l: "Loopmade", c: "Nowhere Made Up", p: "Fractional CRO", d: "2022-02-02", u: "avery-made-up", e: NEW }] } };
      if (has !== "none") s.grow.pairs = [{ a: ID.NEW, b: "mem_loop_marcus", at: new Date(WHEN.weekly - DAY).toISOString(), ...(has === "google" ? {} : { files: true }) }];
      if (has === "google" || has === "both") {
        s.network[ID.NEW] = googleNet(peers);
        // What earlier reads of their Google left elsewhere: a deal Gmail opened.
        s.pipeline[ID.NEW].entries.push({ ...deal("plnewg", "c_lpbrightline", "sent", MON, { ago: 3, to: { name: "Galen Headermade", role: "CEO" }, source: "gmail" }), via: { sent: "gmail" } });
      }
      // Two roles found the week the weekly email covers.
      for (const [id, d] of [["c_lpnorthwind", 2], ["c_lpfernhill", 3]] as const) Object.assign(s.scan.roles[id], { firstSeen: new Date(WHEN.weekly - d * DAY).toISOString(), postedAt: new Date(WHEN.weekly - d * DAY).toISOString() });
      if (answer !== undefined) s.grow.nameOk = { [ID.NEW]: { ...yes(), ok: answer } };
    });
  let looks = 0;
  // Each look a second before the last one: the run keeps "nothing to say" for an hour on, and every world is a new member.
  const mailOf = async (kind: Kind) => {
    mails.length = 0;
    now = WHEN[kind] + 20 * 60_000 - ++looks * 1000;
    await C.scheduledEmails(BASE, now);
    const m = mails.filter((x) => x.to === NEW);
    if (m.length > 1) check(`(one ${kind} email at most)`, false, m.map((x) => x.subject));
    return m[0] ?? null;
  };
  /** A link's own time and the signature over it change with every email; where it goes doesn't. */
  const timeless = (x: string) => x.replace(/&(amp;)?x=[\w-]+&(amp;)?t=[\w-]+/g, "");
  const raw = (m: Mail | null) => (m ? `${m.subject}\n${m.text}\n${m.html}` : "");
  const same = (a: Mail | null, b: Mail | null) => timeless(JSON.stringify(a && [a.subject, a.text, a.html])) === timeless(JSON.stringify(b && [b.subject, b.text, b.html]));
  const diff = (a: Mail | null, b: Mail | null) => {
    if (!a || !b) return { a: a?.subject ?? null, b: b?.subject ?? null };
    const x = timeless(a.text).split("\n"), y = timeless(b.text).split("\n");
    return { subjects: [a.subject, b.subject], a: x.filter((l) => !y.includes(l)).slice(0, 6), b: y.filter((l) => !x.includes(l)).slice(0, 6) };
  };

  /* ---------- 1 ---------- */
  console.log("\n1. When the question is there");
  const meOf = async () => (await t.buildView(TOK.NEW)).me! as unknown as Any;
  {
    await world("google");
    now = MON;
    check("switches off: not asked, no switch in Settings", (await meOf()).names === undefined);
    const no = await t.perform(TOK.NEW, { type: "settings", names: true } as never).then(() => "saved", (e: Error) => e.message);
    check("and an answer isn't taken", no !== "saved" && !(await S()).grow.nameOk, no);
    process.env.RN_EMAIL_CADENCE = "1";
    process.env.RN_INVITE_MONTHLY = "1";
    const was = structuredClone((await S()).grow.agreed[ID.NEW]);
    await mutate((s) => void delete s.grow.agreed[ID.NEW]);
    check("a member who joined before Privacy 1.8: not asked", (await meOf()).names === undefined);
    await mutate((s) => void (s.grow.agreed[ID.NEW] = { ...was, how: "switch" }));
    check("nor with names on in their pods", (await meOf()).names === undefined);
    await mutate((s) => void (s.grow.nameOk = { [ID.NEW]: yes() }));
    check("and a yes kept some other way counts for nothing", !O.mayNameGoogle(await t.loadSeed(), await t.loadState(), ID.NEW));
    await mutate((s) => ((s.grow.agreed[ID.NEW] = was), void delete s.grow.nameOk));
    check("one who joined with it: asked, the switch off", JSON.stringify((await meOf()).names) === '{"on":false,"ask":true}', (await meOf()).names);
    await mutate((s) => void (s.network[ID.NEW].google.scopes = [CAL]));
    check("without Google's contacts there is nothing to ask", (await meOf()).names === undefined);
    await world("linkedin");
    check("nor without Google", (await meOf()).names === undefined);
  }

  /* ---------- 2 ---------- */
  console.log("\n2. Four emails, three members");
  const got: Record<string, Mail | null> = {};
  const never = ["Calla", "Guestmade", "Galen", "Headermade", "goo-contactmail"];
  for (const kind of KINDS) {
    for (const [has, answer] of [["none"], ["linkedin"], ["google"], ["google", false], ["google", true], ["both"], ["both", false], ["both", true]] as [Has, boolean?][]) {
      await world(has, answer);
      got[`${kind} ${has} ${answer ?? "unasked"}`] = await mailOf(kind);
    }
    const g = (x: string) => got[`${kind} ${x}`];
    for (const [has, bare] of [["google", "none"], ["both", "linkedin"]] as const)
      for (const a of ["unasked", "false"])
        check(`${kind}, ${has === "google" ? "only Google" : "Google and LinkedIn"}, ${a === "false" ? "Not now" : "not asked yet"}: the very email they would get without Google, subject, preview, text and HTML`, same(g(`${has} ${a}`), g(`${bare} unasked`)), diff(g(`${has} ${a}`), g(`${bare} unasked`)));
    const before = ["google unasked", "google false", "both unasked", "both false"].map((x) => raw(g(x))).join("\n");
    check(`${kind}: nothing Google alone knows is in it`, !GOOGLE_ONLY.some((n) => before.includes(n)), GOOGLE_ONLY.filter((n) => before.includes(n)));
    const after = [g("google true"), g("both true")];
    check(`${kind}: after yes, no address, no meeting, nothing from Gmail or a calendar`, after.every((m) => !never.some((n) => raw(m).includes(n)) && !/@[a-z0-9-]+\.[a-z]|\bmeetings?\b|\bmet\b|calendar|gmail|google/i.test(m ? `${m.subject}\n${m.text}` : "")), after.map((m) => m?.text.slice(0, 600)));
  }
  check("only Google and no yes: no \"fractionals to invite\" email that month", got["toinvite google unasked"] === null && got["toinvite google false"] === null);
  check("with a yes it names them", /Gretel Finmade/.test(got["toinvite google true"]?.text ?? "") && /Gustavo Opsmade/.test(got["toinvite google true"]?.text ?? ""), got["toinvite google true"]?.text);
  check("someone in both shows on the strength of the LinkedIn file, before any yes", /Gretel Finmade/.test(got["toinvite both unasked"]?.text ?? "") && !/Gustavo/.test(got["toinvite both unasked"]?.text ?? ""), got["toinvite both unasked"]?.text);
  // A connection never in touch is no one they know (lib/paths/ties.ts), so the file alone says nothing here. A thread in their own LinkedIn messages does.
  check("Crystal Ball: the CEO they met is known only after a yes, in Google alone and in both", ["google", "both"].every((h) => /You know the CEO directly/.test(got[`crystal ${h} true`]?.text ?? "") && ["unasked", "false"].every((a) => !/You know/.test(got[`crystal ${h} ${a}`]?.text ?? ""))) && !same(got["crystal google true"], got["crystal none unasked"]), { both: got["crystal both unasked"]?.text.slice(0, 700), yes: diff(got["crystal google true"], got["crystal none unasked"]) });
  for (const has of ["linkedin", "both"] as const) {
    await world(has);
    await mutate((s) => void (s.paths[ID.NEW].lix = { at: FILE.at, uses: ["warm"], warm: [{ profileSlug: "tom-made-up", sent: 6, received: 5, first: "2026-03-01", last: "2026-12-10" }] }));
    const m = await mailOf("crystal");
    check(`Crystal Ball, ${has === "both" ? "Google and LinkedIn" : "LinkedIn"}: the CEO they message on LinkedIn is known from their own file, before any yes`, /You know the CEO directly/.test(m?.text ?? "") && !GOOGLE_ONLY.some((n) => raw(m).includes(n)), m?.text.slice(0, 700));
  }
  check("the weekly email's map counts a member matched in uploaded files, never one matched in Google, yes or not", same(got["weekly google true"], got["weekly none unasked"]) && !same(got["weekly linkedin unasked"], got["weekly none unasked"]), [diff(got["weekly google true"], got["weekly none unasked"]), diff(got["weekly linkedin unasked"], got["weekly none unasked"])]);
  check("each of the four was really sent to someone here", KINDS.every((k) => got[`${k} linkedin unasked`]), KINDS.filter((k) => !got[`${k} linkedin unasked`]));

  /* ---------- 3 ---------- */
  console.log("\n3. Another member's Google");
  for (const kind of ["crystal", "weekly", "toinvite"] as const) {
    await world("linkedin");
    await mutate((s) => ((s.network = { [ID.LONG]: googleNet([{ name: "Avery Loopmade", email: NEW }]) }), void (s.grow.nameOk = { [ID.LONG]: yes() })));
    const m = await mailOf(kind);
    check(`${kind}: another member's yes and their Google change nothing in this member's`, same(m, got[`${kind} linkedin unasked`]), diff(m, got[`${kind} linkedin unasked`]));
  }

  /* ---------- 4 ---------- */
  console.log("\n4. The answer");
  {
    await world("google");
    now = MON;
    const r = await t.perform(TOK.NEW, { type: "settings", names: false } as never);
    const no = (await S()).grow.nameOk[ID.NEW];
    check("Not now is kept: the answer, when, the policy version, the connection", JSON.stringify(no) === JSON.stringify({ ok: false, at: new Date(MON).toISOString(), v: (await import("../lib/policy/core")).POLICY.version, link: LINK }), { r, no });
    check("and it isn't asked again; Settings has the switch, off", JSON.stringify((await meOf()).names) === '{"on":false}');
    now = MON + 40 * DAY;
    check("not weeks later either", (await meOf()).names.ask === undefined);
    now = MON + HOUR;
    await t.perform(TOK.NEW, { type: "settings", names: true } as never);
    check("turned on in Settings: kept, with its own time", (await S()).grow.nameOk[ID.NEW].ok === true && (await S()).grow.nameOk[ID.NEW].at === new Date(MON + HOUR).toISOString() && (await meOf()).names.on === true);
    await t.perform(TOK.NEW, { type: "settings", names: false } as never);
    check("turned off: at once", !O.mayNameGoogle(await t.loadSeed(), await t.loadState(), ID.NEW));

    // Off while an email is being built: it is made on a yes, the no lands before it goes.
    for (const kind of KINDS) {
      await world("google", true);
      mails.length = 0;
      now = WHEN[kind] + 20 * 60_000 - ++looks * 1000;
      const run = C.scheduledEmails(BASE, now);
      await mutate((s) => void (s.grow.nameOk[ID.NEW].ok = false));
      await run;
      const late = mails.filter((m) => m.to === NEW);
      check(`${kind}: turned off while it is being built, nothing from Google goes`, late.every((m) => same(m, got[`${kind} none unasked`])), late.map((m) => m.text.slice(0, 400)));
    }
    check("asked again right before it goes, for every email made with Google", /still:/.test(read("lib/cadence/run.ts")) && /still:/.test(read("lib/inviteMonthly.ts")) && /o\.still\(await loadSeed\(\), await loadState\(\)\)/.test(read("lib/cadence/send.ts")));

    await world("google", true);
    now = MON;
    await G.disconnectAll(TOK.NEW);
    check("Google disconnected: the yes is gone", !(await S()).grow.nameOk?.[ID.NEW]);
    await world("google", true);
    await mutate((s) => void ((s.network[ID.NEW].google.status = "reconnect"), (s.network[ID.NEW].google.goneAt = new Date(MON).toISOString())));
    check("access removed at Google: the yes no longer counts, and nothing is asked", !N.nameYes(await S(), ID.NEW) && (await meOf()).names === undefined);
    await world("google", true);
    await mutate((s) => void (s.network[ID.NEW].google.connectedAt = "2027-01-04T10:00:00.000Z"));
    check("connected again: asked anew, off until they say yes", JSON.stringify((await meOf()).names) === '{"on":false,"ask":true}' && !O.mayNameGoogle(await t.loadSeed(), await t.loadState(), ID.NEW));
    check("a connection starts with no answer in the code too", (read("lib/google/index.ts").match(/forgetNames\(/g) ?? []).length >= 3);
  }

  /* ---------- 5 ---------- */
  console.log("\n5. What an email is made from is never kept");
  {
    await world("google");
    await mailOf("crystal");
    const s = await S();
    check("their Google, the deal Gmail opened and what they agreed to are as they were", !!s.network[ID.NEW]?.con && s.pipeline[ID.NEW].entries.some((e: Any) => e.id === "plnewg") && s.grow.agreed[ID.NEW]?.v === "1.8");
    const seed = await t.loadSeed();
    const own = await O.ownRead(seed, s as never, T.memberIndex(seed, s as never).byId.get(ID.NEW)!, MON);
    check("made from a state of its own, without their Google", own.google === false && own.s !== (s as never) && !(own.s as unknown as Any).network?.[ID.NEW] && !!s.network[ID.NEW]);
    const inside = await own.in(async () => (await t.loadState()) === own.s);
    check("everything read inside is that state, and nothing outside is", inside && (await t.loadState()) !== own.s);
    check("the member's own view still has their Google", (await G.networkView(TOK.NEW, MON))?.connected !== false);
    const { passes } = await t.quietReads();
    const parts: string[] = [...t.ASIDE_PARTS];
    check("the caches it shares with the real state read none of what it changes", parts.length >= 6 && !passes.some((p) => parts.includes(p)), { passes, parts });
  }


  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
