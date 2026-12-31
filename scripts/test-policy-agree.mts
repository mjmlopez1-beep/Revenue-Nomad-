/**
 * Who Privacy 1.8 covers (lib/policy/agree.ts; owner, Dec 23, 2026): everyone who joins from its release, and nobody who
 * joined before. What a pod-mate then reads is also in scripts/test-pods.mts and scripts/test-own-names.mts.
 *
 *   npx tsx scripts/test-policy-agree.mts      exits 1 on any failure
 *
 * Home's made-up world (scripts/homeLoopWorld.mts), a fake Google, no network, no email.
 *
 *  1. Every way of joining keeps 1.8, with RN_POD_REACH off as well. Never for an account that exists.
 *  2. A member from before: no screen, no question, no agreement; pods, counts and settings as they were.
 *  3. A pod with both kinds, both ways round; a member from before turns names on, and off again; an earlier no stays.
 *  4. Google: a connection whose button said its line is covered; one without it stays out until their own tap.
 *  5. What waits for 1.8, member by member: sending, names in emails, the monthly invites, the time zone, the lookup.
 *  6. The words beside each button, and nothing left of a notice, a screen or a later date.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import Module from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import { joinedWith18 } from "./policyOn.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const read = (p: string) => readFileSync(path.join(import.meta.dirname, "..", p), "utf8");
let now = Date.parse("2027-01-12T15:00:00Z");
Date.now = () => now;
const dir = mkdtempSync(path.join(tmpdir(), "rn-agree-"));
writeWorld(dir, now);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
const FAKE = "http://127.0.0.1:9";
Object.assign(process.env, worldEnv(dir), { RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_PODS: "1", RN_GOOGLE: "1", GOOGLE_CLIENT_ID: "client-test", GOOGLE_CLIENT_SECRET: "secret-test", RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: FAKE });
delete process.env.RN_POD_REACH;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = String(input);
  if (u.startsWith(FAKE) && /token/.test(u)) return Response.json({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid email https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/contacts.readonly" });
  return new Response("{}", { status: 200 });
}) as typeof fetch;
(globalThis as Any).React = React;
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/google/index.ts");
  const A = await import("../lib/policy/agree.ts");
  const W = await import("../lib/policy/words.ts");
  const C = await import("../lib/policy/core.ts");
  const P = await import("../lib/pods/index.ts");
  const PC = await import("../lib/pods/core.ts");
  const L = await import("../lib/paths/index.ts");
  const { claimToken } = await import("../lib/claimToken.ts");
  const { NextRequest } = await import("next/server");
  const R = await import("../app/api/table/route.ts");
  const N = await import("../app/api/table/names/route.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const mutate = (f: (s: Any) => void) => T.mutate((s) => void f(s as unknown as Any));
  const me = async (tok: string) => (await t.buildView(tok)).me as unknown as Any;
  const kept = async (id: string) => (await S()).grow?.agreed?.[id];
  const isCovered = async (id: string) => A.covered((await S()) as never, id);
  const call = async (route: { POST: (r: never) => Promise<Response> }, body: unknown, ip: string) => {
    const r = await route.POST(new NextRequest("http://localhost/api/table", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) }) as never);
    return { status: r.status, body: (await r.json()) as Any };
  };
  const front = async () => ((await (await R.GET(new NextRequest("http://localhost/api/table"))).json()) as Any).live?.agree;
  const byMail = async (m: string) => (await S()).members.find((x: Any) => x.email === m)?.id as string | undefined;
  const ways = async (tok: string) => JSON.stringify([await P.podsList(tok).catch(() => null), (await me(tok)).pods]);

  console.log("\n1. Every way of joining");
  const seat = claimToken("e_lphalcyoncfo");
  const page = await (await N.GET(new NextRequest(`http://localhost/api/table/names?t=${seat}`))).json().catch(() => ({})) as Any;
  check("RN_POD_REACH off: the sign-up form and the claim page still name the version", (await front()) === "1.18" && (await t.claimPage(seat, null)).agree === "1.18" && t.joinAgree().agree === "1.18", page);
  const inviter = T.pubId(ID.LONG);
  const code = ((await me(TOK.LONG)).inviteCode ?? inviter) as string;
  const routes: [string, unknown, unknown, string][] = [
    ["the join form", R, { join: { name: "Joina Formqa", agree: "1.18" } }, "a"],
    ["an invite link", R, { join: { name: "Joinb Inviteqa", ref: code, agree: "1.18" } }, "b"],
    ["a lead link (its join form, with who passed it)", R, { join: { name: "Joinc Leadqa", ref: code, sent: "proposal", agree: "1.18" } }, "c"],
    ["the beta link", R, { join: { name: "Joind Betaqa", beta: { src: "x" }, agree: "1.18" } }, "d"],
    ["a claim link, one seat", N, { op: "join", t: seat, name: "Joine Claimqa", agree: "1.18" }, "e"],
    ["a claim link, one tap for the seats and set-up", N, { op: "activate", t: seat, name: "Joinf Tapqa", agree: "1.18" }, "f"],
  ];
  for (const [say, route, body, k] of routes) {
    const email = `join-${k}@merlin-people.co`;
    const b = structuredClone(body) as Any;
    if (b.join) b.join.email = email;
    else b.email = email;
    const r = await call(route as never, b, `10.0.1.${k.charCodeAt(0)}`);
    const id = await byMail(email);
    const a = id ? await kept(id) : null;
    check(`${say}: a new account, the version kept with when and how`, !!id && a?.v === "1.18" && a.how === "join" && a.at === new Date(now).toISOString() && a.google.length === 0 && (await isCovered(id!)), { r, a });
  }
  // A page opened before 1.18 came out names 1.9: that is what they agreed to, and they get all of it.
  await call(R as never, { join: { name: "Joing Opentabqa", email: "join-g@merlin-people.co", agree: "1.9" } }, "10.0.1.3");
  const tab = await byMail("join-g@merlin-people.co");
  check("a sign-up page opened before 1.18: a new account that agreed to 1.9, and is covered", !!tab && (await kept(tab!))?.v === "1.9" && (await kept(tab!)).how === "join" && (await isCovered(tab!)), tab && (await kept(tab!)));
  await call(R as never, { join: { name: "Joinh Opentabqa", email: "join-h@merlin-people.co", agree: "1.10" } }, "10.0.1.4");
  const tab10 = await byMail("join-h@merlin-people.co");
  check("the same with a page that named 1.10", !!tab10 && (await kept(tab10!))?.v === "1.10" && (await isCovered(tab10!)));
  {
    // What a version decides for one member, one line each: 1.18 takes nothing from anyone and gives a new member what 1.9 gives.
    const { recordsNow } = await import("../lib/policy/steps.ts");
    const at = "2026-12-29T00:00:00Z";
    const of = (v: string | null) => ({ grow: { agreed: v ? { m: { v, at, how: "join", google: [{ link: at, at }] } } : {}, changes: {} }, network: { m: { google: { connectedAt: at } } } }) as never;
    const says = (v: string | null) => [A.covered(of(v), "m"), A.googleCovered(of(v), "m"), recordsNow(of(v), "m", Date.parse(at) + 1), recordsNow(of(v), "m", Date.parse("2027-01-01T12:00:00Z"))].join();
    check("a 1.7 member gains nothing but recorded steps from January 1, and a 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 1.17 or 1.18 member has exactly what a 1.9 member has", says(null) === "false,false,false,true" && says("1.7") === says(null) && says("1.9") === "true,true,true,true" && ["1.10", "1.11", "1.12", "1.14", "1.16", "1.17", "1.18"].every((v) => says(v) === says("1.9")), ["1.7", "1.9", "1.10", "1.11", "1.14"].map(says));
  }
  {
    // 1.18 moves nothing for anyone who was here: what each member has, by the day they joined, and from when. The days are written out, so a later version that moves one fails here.
    const { recordsNow } = await import("../lib/policy/steps.ts");
    const { typedFor } = await import("../lib/policy/keeps.ts");
    const { driveApplies } = await import("../lib/gdrive/who.ts");
    const { countsOpen, ownOpen } = await import("../lib/visitors/siteFor.ts");
    const { rnPasteFor } = await import("../lib/rnlink/pasteGate.ts");
    const live = { RN_VISITORS: "1", RN_PROFILE_LINK: "1", RN_LOOK_HOME: "1" };
    const had = process.env.RN_POD_REACH;
    process.env.RN_POD_REACH = "1";
    const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
    const DAYS = ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"];
    const has = (v: string | null) => {
      const agreed = v ? { v, at: "2026-12-29T00:00:00Z", how: "join", google: [] } : undefined;
      const s = { grow: { agreed: agreed ? { m: agreed } : {}, changes: {} } } as never;
      const who = { ownersTest: false, agreed };
      // The first of those noons it holds at, having not held a minute before; "joining" when it held already; "no" when never.
      const from = (f: (ms: number) => boolean) => (f(noon(DAYS[0]) - 60_000) ? "joining" : (DAYS.find((d) => f(noon(d)) && !f(noon(d) - 60_000)) ?? "no"));
      return [from(() => A.namesOut(s)("m")), from((ms) => recordsNow(s, "m", ms)), from((ms) => driveApplies(s, "m", ms)), from((ms) => typedFor(s, "m", ms)), from((ms) => countsOpen(who, live, ms)), from((ms) => rnPasteFor(who, live, ms)), from((ms) => ownOpen(who, live, ms))].join(" ");
    };
    const J = "joining";
    const [D1, D2, D3] = ["2027-01-01", "2027-01-02", "2027-01-03"];
    // Names in pods, steps, Drive, what they type, their website's visits, the profile link, their own network.
    const WANT: [string, (string | null)[], string[]][] = [
      ["before December 24 (1.7 or none)", [null, "1.7"], ["no", D1, D1, D2, D2, D2, D3]],
      ["before December 29 (1.9, 1.10)", ["1.9", "1.10"], [J, J, D1, D2, D2, D2, D3]],
      ["on December 29 (1.11, 1.12)", ["1.11", "1.12"], [J, J, D1, D2, D2, D2, D3]],
      ["on December 29, with 1.13", ["1.13"], [J, J, J, D2, D2, D2, D3]],
      ["on December 30, with 1.14", ["1.14"], [J, J, J, D2, D2, D2, D3]],
      ["on December 30, with 1.15", ["1.15"], [J, J, J, J, D2, D2, D3]],
      ["on December 30, with 1.16", ["1.16"], [J, J, J, J, J, J, D3]],
      ["on December 31, with 1.17", ["1.17"], [J, J, J, J, J, J, J]],
      ["from 1.18's release", ["1.18"], [J, J, J, J, J, J, J]],
    ];
    for (const [say, vs, want] of WANT) check(`joined ${say}: names in pods, steps, Drive, typed words, website visits, the profile link and their own network, each from its own day`, vs.every((v) => has(v) === want.join(" ")), vs.map(has));
    if (had === undefined) delete process.env.RN_POD_REACH;
    else process.env.RN_POD_REACH = had;
  }
  const callers = ["app/api/table/route.ts", "app/api/table/names/route.ts"].flatMap((f) => read(f).split("\n").filter((l) => /await joinMember\(/.test(l)));
  check("no caller makes an account without passing what the page named", callers.length === 3 && callers.every((l) => /(body\.join\.agree|body\.agree)\);/.test(l)), callers);
  const table = read("lib/table.ts");
  check("and one place makes an account (test members apart)", (table.match(/s\.members\.push\(m\)/g) ?? []).length === 2 && /agreeAtJoin\(s, m\.id, agreeRaw/.test(table));
  for (const [say, agree, mail] of [["without the line (a tab from before the release)", undefined, "old-a@merlin-people.co"], ["on a page that named an older version", "1.8", "old-b@merlin-people.co"], ["with a made-up answer", true, "old-c@merlin-people.co"]] as const) {
    await call(R as never, { join: { name: "Newb Joinerqa", email: mail, ...(agree === undefined ? {} : { agree }) } }, `10.0.2.${mail.length}`);
    const id = await byMail(mail);
    check(`joining ${say}: 1.8 isn't claimed for them`, !!id && !(await kept(id!)) && !(await isCovered(id!)));
  }
  await call(R as never, { join: { name: "Joini Opentabqa", email: "join-i@merlin-people.co", agree: "1.11" } }, "10.0.1.5");
  const tab11 = await byMail("join-i@merlin-people.co");
  check("...and with one that named 1.11", !!tab11 && (await kept(tab11!))?.v === "1.11" && (await isCovered(tab11!)));
  await call(R as never, { join: { name: "Joinj Opentabqa", email: "join-j@merlin-people.co", agree: "1.14" } }, "10.0.1.6");
  const tab14 = await byMail("join-j@merlin-people.co");
  check("...and with one that named 1.14", !!tab14 && (await kept(tab14!))?.v === "1.14" && (await isCovered(tab14!)));
  const there = (await t.memberById(ID.LONG))!.email!;
  await call(R as never, { join: { name: "Someone Elseqa", email: there, agree: "1.18" } }, "10.0.3.7");
  check("someone types an address that has an account: its member has agreed to nothing", !(await kept(ID.LONG)) && !(await S()).members.some((x: Any) => x.name === "Someone Elseqa"));

  console.log("\n2. A member from before");
  {
    process.env.RN_POD_REACH = "1";
    const v = await me(TOK.LONG);
    check("nothing asks them, on any visit: no screen, no question", !("agree" in v) && !("names" in v) && v.pods.names === false, Object.keys(v));
    now += 30 * 86_400_000;
    await t.buildView(TOK.LONG);
    check("and time passing is never a yes", !(await kept(ID.LONG)) && !(await isCovered(ID.LONG)) && !(await me(TOK.LONG)).pods.names);
    now -= 30 * 86_400_000;
    const r = await t.perform(TOK.LONG, { type: "settings", agree: "1.18" } as never).then(() => "ok", (e: Error) => e.message);
    check("there is no way to send an agreement from inside", !(await kept(ID.LONG)), r);
  }

  console.log("\n3. One pod, both kinds");
  {
    const seed = await t.loadSeed();
    const POD = "pod_bothkinds";
    const row = (f: string, l: string, c: string, p: string) => ({ at: new Date(now).toISOString(), skipped: 0, rows: [{ f, l, c, p, d: "2024-01-01", u: "" }] });
    const [OLD, NEWM] = [ID.LONG, ID.AWAY];
    /** LONG joined before, AWAY with 1.8; each knows one person in a file, at a company open to both. */
    const set = (f: (s: Any) => void = () => {}) =>
      mutate((s) => {
        for (const c of seed.companies) for (const id of [OLD, NEWM]) (s.unlocks[`${c.id}.identity`] ??= []).includes(id) || s.unlocks[`${c.id}.identity`].push(id);
        const p = PC.newPod(POD, "Both kinds", OLD, null, "k", new Date(now).toISOString()) as unknown as Any;
        p.members = [OLD, NEWM].map((id) => ({ ...p.members[0], id, share: id === OLD ? true : null }));
        s.pods = { list: [p], share: {} };
        s.paths = { ...s.paths, [OLD]: { linkedin: row("Olga", "Beforemade", "Juniper Grid", "CFO") }, [NEWM]: { linkedin: row("Nils", "Aftermade", "Alder Systems", "CTO") } };
        delete s.grow.agreed[OLD];
        joinedWith18(s, [NEWM]);
        f(s);
      });
    const reads = async (tok: string) => JSON.stringify([await P.podView(tok, POD), await P.reachView(tok, POD, "", ""), await P.mateView(tok, POD, T.pubId(tok === TOK.LONG ? NEWM : OLD))]).replace(/"([A-Za-z]*[aA]t|stamp|linkUntil|version)":("[^"]*"|\d+)/g, "");
    const known = (await P.podsList(TOK.LONG)) !== null;
    await set();
    const [oldReads, newReads] = [await reads(TOK.LONG), await reads(TOK.AWAY)];
    check("the member from before reads who the new one knows", known && oldReads.includes("Nils Aftermade") && oldReads.includes("CTO"));
    check("the new one reads a count of the member from before, never who", !/Olga|Beforemade/.test(newReads) && newReads.includes(T.pubId("c_lpjunipergr")), newReads.slice(0, 500));
    await set((s) => void ([s.pods.list[0].lead, s.pods.list[0].leader] = [NEWM, NEWM]));
    check("the same whoever leads it", !/Olga|Beforemade/.test(await reads(TOK.AWAY)) && (await reads(TOK.LONG)).includes("Nils Aftermade"));
    await set();
    const before = JSON.stringify([(await S()).grow.agreed[OLD] ?? null, (await S()).pods.list[0].members.find((m: Any) => m.id === OLD).share]);
    for (const [where, on] of [["Settings", (v: boolean) => t.perform(TOK.LONG, { type: "settings", podNames: v } as never)], ["the pod", (v: boolean) => P.podAct(TOK.LONG, { op: "names", on: v } as never)]] as const) {
      await on(true);
      const k = await kept(OLD);
      check(`turned on in ${where}: names show, kept as their yes to names alone`, (await reads(TOK.AWAY)).includes("Olga Beforemade") && k.how === "switch" && k.v === "1.18" && !(await isCovered(OLD)), k);
      await on(false);
      check(`off again in ${where}: the pod reads exactly what it did before, and the yes is gone whole`, (await reads(TOK.AWAY)) === newReads && JSON.stringify([(await kept(OLD)) ?? null, (await S()).pods.list[0].members.find((m: Any) => m.id === OLD).share]) === before, await kept(OLD));
    }
    check("the new member's names never moved while theirs did", (await reads(TOK.LONG)).includes("Nils Aftermade"));
    await t.perform(TOK.AWAY, { type: "settings", podNames: false } as never);
    check("the new member turns theirs off: no name, and 1.8 still covers them", !/Nils/.test(await reads(TOK.LONG)) && (await isCovered(NEWM)));
    for (const id of [OLD, NEWM]) {
      const [mine, other] = id === OLD ? [TOK.LONG, TOK.AWAY] : [TOK.AWAY, TOK.LONG];
      await set((s) => void (s.pods.list[0].members.find((m: Any) => m.id === id).share = false));
      await t.perform(mine, { type: "settings", podNames: true } as never);
      check(`${id === OLD ? "From before" : "Joined with 1.8"}: an earlier no to the pod stays a no with the switch on`, !/Olga|Nils/.test((await reads(other)).replace(id === OLD ? /Nils/g : /Olga/g, "")));
      await set();
      await t.perform(mine, { type: "settings", podNames: true } as never);
      const key = (await P.shareView(mine)).people.find((p: Any) => p.name.startsWith(id === OLD ? "Olga" : "Nils"))!.key;
      await P.podAct(mine, { op: "hide", key, on: true } as never);
      await t.perform(mine, { type: "settings", podNames: false } as never);
      await t.perform(mine, { type: "settings", podNames: true } as never);
      check(`${id === OLD ? "From before" : "Joined with 1.8"}: someone hidden stays hidden through off and on`, !(await reads(other)).includes(id === OLD ? "Olga" : "Nils"));
    }
    {
      // What a pod may read is the member's files and Google. What their own Claude saved, their messages on Merlin and a
      // name only a seat gave are for them alone, at a company nobody else on file opens and beside someone Google has too.
      const at = new Date(now).toISOString();
      const co = "c_lpalderssys";
      const holder = (await t.memberById(OLD))!.email!;
      const claude = (people: Any[]) => ({ at, companies: { [co]: { people } }, unmatched: 0, real: 0, saves: [], named: [] });
      const said = [
        { key: "n:clara savedmade", name: "Clara Savedmade", title: "Titleclaudegave", src: ["claude"], emails: 40, both: true, last: at.slice(0, 10) },
        { key: "n:gwen contactmade", name: "Gwen Contactmade", title: "Titleclaudegave", src: ["claude"], emails: 90, both: true, last: at.slice(0, 10) },
        { key: "n:nils aftermade", name: "Nils Aftermade", title: "Titleclaudegave", src: ["claude"], emails: 90, both: true, last: at.slice(0, 10) },
      ];
      const world = (withClaude: boolean, more: (s: Any) => void = () => {}) =>
        set((s) => {
          const con = { at, companies: { [co]: { people: [{ key: "gwen@alder.example", email: "gwen@alder.example", name: "Gwen Contactmade", src: ["contacts"], saved: true }, { key: holder, email: holder, src: ["contacts"], saved: true }] } }, loose: [], unmatched: 0, real: 0 };
          s.network = { ...s.network, [NEWM]: { google: { token: "x", email: "x@merlin-people.co", scopes: [], connectedAt: at }, con, ...(withClaude ? { claude: claude(said) } : {}) } };
          s.grow.agreed[NEWM].google = [{ link: at, at }];
          s.conversations = [];
          more(s);
        });
      await world(false);
      const without = await reads(TOK.LONG);
      await world(true, (s) => void (s.conversations = [{ id: "cv_agree", a: NEWM, b: OLD, messages: [{ by: NEWM, at, text: "Hello" }] }]));
      const withIt = await reads(TOK.LONG);
      const own = await L.podContactsReady(seed, (await t.loadState()) as never, (await t.memberById(NEWM))!, now);
      const names = (xs: Any[]) => xs.map((x) => x.name).sort();
      check("Google contacts and the file reach the pod by name", withIt.includes("Gwen Contactmade") && withIt.includes("Nils Aftermade"));
      check("whom their own Claude saved never does: no name, no title, no count, no better label; the pod reads what it read without it", !/Clara|Savedmade|Titleclaudegave/.test(withIt) && withIt === without, [...withIt].findIndex((c, i) => c !== without[i]) < 0 ? null : ((i) => [without.slice(i - 80, i + 200), withIt.slice(i - 80, i + 200)])([...withIt].findIndex((c, i) => c !== without[i])));
      check("the member has them all themself, a message and a seat's name included", names(own.own).includes("Clara Savedmade") && own.own.some((x) => x.src.includes("messages")) && own.own.find((x) => x.name === "Gwen Contactmade")?.title === "Titleclaudegave", names(own.own));
      check("...and the lists a pod reads have only the file and Google, never a name that came from a seat", names(own.google).join() === "Gwen Contactmade,Nils Aftermade" && names(own.files).join() === "Nils Aftermade" && own.google.every((x) => !x.src.includes("messages")), [names(own.google), names(own.files)]);
      {
        // Someone at an address with no name saved: Merlin reads a name out of it for the member alone. No pod gets the guess, nor counts them.
        const bare = (n: string, src: string[]) => ({ key: `${n}@alder.example`, email: `${n}@alder.example`, src, meetings: 6, saved: src[0] === "contacts", last: at.slice(0, 10) });
        const count = async () => {
          await mutate((s) => void (s.pods.share[NEWM] = { ...PC.shareOf(s.pods, NEWM), names: false }));
          await mutate((s) => void (s.pods.list[0].members.find((m: Any) => m.id === NEWM).share = true));
          const r = await reads(TOK.LONG);
          await mutate((s) => void delete s.pods.share[NEWM]);
          await mutate((s) => void (s.pods.list[0].members.find((m: Any) => m.id === NEWM).share = null));
          return r;
        };
        const more = (s: Any) => {
          const n = s.network[NEWM];
          n.con.companies[co].people.push(bare("sams.addr", ["contacts"]), { ...bare("dots.only", ["contacts"]), name: "dots.only" });
          n.cal = { at, companies: { [co]: { people: [bare("tess.guest", ["calendar"])], meetings: 6 } }, loose: [], unmatched: 0, real: 1 };
        };
        await world(false);
        const [namesWas, countWas] = [await reads(TOK.LONG), await count()];
        await world(false, more);
        const [namesNow, countNow] = [await reads(TOK.LONG), await count()];
        const mine = await L.podContactsReady(seed, (await t.loadState()) as never, (await t.memberById(NEWM))!, now);
        check("an address with no saved name reads as a guess to the member alone", ["Sams Addr", "Tess Guest"].every((x) => names(mine.own).includes(x)), names(mine.own));
        check("...and is left out of the pod: no guess, no address, no title", namesNow === namesWas && !/sams|addr|tess|dots/i.test(namesNow), names(mine.google));
        check("...and out of the number too, for a pod that reads a count", countNow === countWas && !/Gwen|Nils/.test(countNow) && countNow !== namesNow, [countWas.length, countNow.length]);
        check("...and What you share lists nobody a pod can't see", !/Sams|Tess|dots/.test(JSON.stringify(await P.shareView(TOK.AWAY))));

        // A name only a seat gave: Google has Dana's address and no name, and the seat Dana holds there says who it is. The member's alone.
        const at0 = (s: Any, p: Any) => {
          s.network[NEWM].con.companies.c_lphalcyon = { people: [{ key: p.email, src: ["contacts"], saved: true, ...p }] };
          (s.unlocks["e_lphalcyoncfo.operator"] ??= []).includes(NEWM) || s.unlocks["e_lphalcyoncfo.operator"].push(NEWM);
        };
        const lists = async () => L.podContactsReady(seed, (await t.loadState()) as never, (await t.memberById(NEWM))!, now);
        await world(false, (s) => at0(s, { email: "dana.loop@example.com" }));
        const [seatOnly, seatReads] = [await lists(), await reads(TOK.LONG)];
        check("a name only a seat gave: the member has Dana on their own list, the pod has neither the name nor one more person", names(seatOnly.own).includes("Dana Whitmade") && !/Dana/.test(names([...seatOnly.google, ...seatOnly.files]).join()) && !/Whitmade/.test(seatReads) && seatReads === namesWas, [names(seatOnly.own), names(seatOnly.google)]);

        // "Yes, that's them" (lib/paths/same.ts): the member said the Dana they saved holds that seat. Theirs alone.
        const saved = { email: "dw@halcyon.example", name: "Dana" };
        const same = (s: Any) => void ((s.paths[NEWM] ??= {}).same = [{ seat: "e_lphalcyoncfo", n: "dana whitmade", keys: ["g:dw@halcyon.example"], yes: true, at }]);
        await world(false, (s) => at0(s, saved));
        const before = await reads(TOK.LONG);
        await world(false, (s) => (at0(s, saved), same(s)));
        const [said, after] = [await lists(), await reads(TOK.LONG)];
        await mutate((s) => void delete s.paths[NEWM].same);
        check('"Yes, that\'s them": the member\'s own list has it, the pod reads what it read before the yes', said.own.some((x) => x.said === "e_lphalcyoncfo") && ![...said.google, ...said.files].some((x) => x.said || x.seats?.length) && after === before && !/Whitmade/.test(after), names(said.own));

        // Find who I know (RN_FINDWHO) holds what a look found in the member's record until they press Keep.
        await world(false, (s) => {
          const held = { at, companies: { [co]: { people: [{ key: "fay@alder.example", email: "fay@alder.example", name: "Fay Heldmade", title: "Titleheld", src: ["contacts"], saved: true }] } }, loose: [], unmatched: 0, real: 1 };
          s.network[NEWM].look = { at, con: held, cal: held, gm: held };
          s.network[NEWM].find = { hold: true, out: [], skip: [] };
        });
        const look = await reads(TOK.LONG);
        check("whom Find who I know found and the member hasn't kept: nothing of it reaches the pod", look === namesWas && !/Heldmade|Titleheld/.test(look));

        // An admin in the pod, looking as a member: what a pod-mate reads, no more. Outside the pod: nothing.
        await world(false);
        const PR = await import("../app/api/pods/route.ts");
        const ask = async (tok: string, q: string, as: boolean) => {
          const r = await PR.GET(new NextRequest(`http://localhost/api/pods?${q}`, { headers: { cookie: `rn_table=${tok}${as ? "; rn_as_member=1" : ""}`, "x-forwarded-for": "10.9.9.9" } }) as never);
          return { status: r.status, body: await r.text() };
        };
        const qs = [`pod=${POD}`, `reach=${POD}`, `pod=${POD}&mate=${T.pubId(OLD)}`];
        const adminWas = process.env.RN_ADMIN_EMAILS;
        const seen: Any[] = [];
        for (const tok of [TOK.AWAY, TOK.CALM]) {
          process.env.RN_ADMIN_EMAILS = (await t.memberById(tok === TOK.AWAY ? NEWM : ID.CALM))!.email!;
          for (const as of [true, false]) for (const q of qs) seen.push({ tok, as, ...(await ask(tok, q, as)) });
        }
        if (adminWas === undefined) delete process.env.RN_ADMIN_EMAILS;
        else process.env.RN_ADMIN_EMAILS = adminWas;
        check("an admin in the pod, looking as a member or not: a count from the member from before, never who", seen.filter((x) => x.tok === TOK.AWAY).every((x) => x.status === 200 && !/Olga|Beforemade/.test(x.body)), seen.map((x) => x.status));
        check("...and an admin who isn't in the pod reads nothing of it, either way", seen.filter((x) => x.tok === TOK.CALM).every((x) => x.status === 403 && !/Olga|Nils|Gwen/.test(x.body)), seen.map((x) => x.status));
        await world(true);
      }
      const listed = JSON.stringify(await P.shareView(TOK.AWAY));
      check("What you share lists exactly those", listed.includes("Gwen Contactmade") && !/Clara|Titleclaudegave/.test(listed));
      await P.podAct(TOK.AWAY, { op: "hide", key: own.own.find((x) => x.name === "Gwen Contactmade")!.key, on: true } as never);
      check("hiding someone from their own list holds, whichever source led them there", !(await reads(TOK.LONG)).includes("Gwen"));
      await mutate((s) => void ([s.network, s.conversations] = [{}, []]));
    }
    delete process.env.RN_POD_REACH;
    await set();
    check("RN_POD_REACH off: a count for both, whoever agreed", !/Olga|Nils/.test((await reads(TOK.LONG)) + (await reads(TOK.AWAY))));
    process.env.RN_POD_REACH = "1";
    await mutate((s) => void ((s.pods = { list: [], share: {} }), (s.grow.agreed = {})));
  }

  {
    // The switches show the tap at once (app/ui/instant.ts). A privacy save that is refused goes back, and its words show.
    const { podShown } = await import("../app/post/pods/PodsPage.tsx");
    const { shareShown } = await import("../app/post/pods/PodMore.tsx");
    const { Lane } = await import("../app/ui/instant.ts");
    const pod = { id: "p1", myShare: true, myNames: false, namesOn: false, askNames: true, board: { cards: [], hidden: [] } } as never;
    const after = (b: Any) => (({ myShare, myNames, namesOn, askNames }) => [myShare, myNames, namesOn, askNames].map(Number).join(""))(podShown(b)!.show(pod) as never as Any);
    check("a pod's own switches: names, sharing, a count kept and Stop sharing each show what the server will say", after({ op: "names", on: true }) === "1111" && after({ op: "names", on: false }) === "1001" && after({ op: "share", pod: "p1", on: true, names: true }) === "1110" && after({ op: "share", pod: "p1", on: true }) === "1000" && after({ op: "share", pod: "p1", on: false }) === "0000" && after({ op: "keepCount", pod: "p1" }) === "1000" && after({ op: "share", pod: "other", on: false }) === "1001");
    const page = { on: true, names: false, google: true, file: true, pods: [{ id: "p1", name: "P", share: null, names: false }], people: [], hidden: [], preview: [] } as never;
    const row = (b: Any) => JSON.stringify((shareShown(page, b) as Any).pods[0]);
    check("What you share: a yes to a count never shows as names, a yes to names does", row({ op: "share", pod: "p1", on: true, names: false }).includes('"share":true,"names":false') && row({ op: "share", pod: "p1", on: true, names: true }).includes('"share":true,"names":true') && row({ op: "share", pod: "p1", on: false, names: true }).includes('"share":false,"names":false'));
    for (const [what, lane, show, from] of [["the pod", new Lane("t-pod"), podShown({ op: "names", on: true })!.show, pod], ["What you share", new Lane("t-share"), (v: Any) => shareShown(v as never, { op: "names", on: true }), page]] as [string, Any, (v: Any) => Any, Any][]) {
      const drawn = () => JSON.stringify(lane.over(from));
      const [was, waits] = [drawn(), lane.tap({ key: "names", show, save: async () => ({ ok: false, message: "Names can't show in pods yet." }) })];
      const at = drawn();
      const r = await waits;
      check(`refused in ${what}: it shows the tap, goes back, and has the reason to say`, at !== was && drawn() === was && !r.ok && r.message === "Names can't show in pods yet.");
    }
    const [one, two, three] = ["PodsPage.tsx", "PodMore.tsx"].map((f) => read(`app/post/pods/${f}`)).concat(read("app/post/settings/SettingsPage.tsx"));
    check("and every one of them goes that way, with the server's words said when it refuses", /got = await send\(/.test(one) && /flash\.say\(\(e as Error\)\.message, true\)/.test(one) && /shareLane\.tap\(/.test(two) && /const r = await run\(body\)/.test(two) && /say\(r\.message \|\| \(r\.ok/.test(three));
  }

  console.log("\n4. Google");
  const connect = async (tok: string, said: boolean) => {
    now += 60_000;
    const st = await G.startConnect(tok, "https://post.example.com", "google", "", said);
    if (!st.ok) throw new Error("no start");
    const r = await G.finishConnect(tok, { state: st.state, code: "c", error: null }, st.state, "https://post.example.com");
    for (let i = 0; i < 200 && [ID.LONG, ID.NEW].some((x) => G.isSyncing(x)); i++) await new Promise((f) => setTimeout(f, 10));
    return r.outcome;
  };
  const googleIn = async (id: string) => A.googleCovered((await S()) as never, id);
  const podNo = async (tok: string) => ((await G.networkView(tok)) as Any)?.podNo === true;
  const podLine = async (tok: string) => ((await G.networkView(tok)) as Any)?.podLine === true;
  await mutate((s) => {
    for (const id of [ID.LONG, ID.NEW]) if (s.network) delete s.network[id];
    joinedWith18(s, [ID.NEW]);
  });
  check("from before: Connect Google says nothing about pods", !(await podLine(TOK.LONG)));
  await connect(TOK.LONG, true);
  check("and connecting agrees to nothing, even from a link that says so", !(await kept(ID.LONG)) && !(await googleIn(ID.LONG)) && !(await me(TOK.LONG)).pods.names);
  await t.perform(TOK.LONG, { type: "settings", podNames: true } as never);
  check("their own switch covers what is connected now: its words say Google included", (await googleIn(ID.LONG)) && (await me(TOK.LONG)).pods.names === true && !(await isCovered(ID.LONG)));
  await t.perform(TOK.LONG, { type: "settings", podNames: false } as never);
  check("off: Google is out with the rest", !(await kept(ID.LONG)) && !(await googleIn(ID.LONG)));
  delete process.env.RN_POD_REACH;
  check("names don't pass (RN_POD_REACH off): Connect Google says nothing about names", !(await podLine(TOK.NEW)));
  await connect(TOK.NEW, true);
  check("and a Google connected then is not covered, even from a link that says so", !(await googleIn(ID.NEW)));
  process.env.RN_POD_REACH = "1";
  check("joined with 1.8: Connect Google says the line", await podLine(TOK.NEW));
  check("a Google connected without it: the switch starts off", await podNo(TOK.NEW));
  await connect(TOK.NEW, true);
  check("connected with it: it starts on again", (await podLine(TOK.NEW)) && !(await podNo(TOK.NEW)));
  {
    const was = structuredClone((await S()).pods);
    const inPod = (m: object) => mutate((s) => void (s.pods = { ...(s.pods ?? { share: {} }), list: [{ id: "pod_no", name: "Harbor Five", leader: ID.LONG, members: [{ id: ID.LONG, at: "", share: null }, { id: ID.NEW, at: "", ...m }], invites: [], events: [], board: [], version: 1 }] }));
    const starts: boolean[] = [];
    for (const m of [{ share: null }, { share: true, named: true }, { share: true }, { share: true, named: false }, { share: false }]) {
      await inPod(m);
      starts.push(await podNo(TOK.NEW));
    }
    check("a pod they never answered, or said yes to: on. Just show how many, or nothing at all: off", starts.join() === "false,false,false,true,true", starts);
    await mutate((s) => void (s.pods = was));
  }
  check("connected from that button: covered", await googleIn(ID.NEW));
  await connect(TOK.NEW, false);
  check("connected again without the line: not covered, What you share reads it off, names stay on", !(await googleIn(ID.NEW)) && (await P.shareView(TOK.NEW)).google === false && (await me(TOK.NEW)).pods.names === true);
  await P.podAct(TOK.NEW, { op: "source", source: "google", on: true } as never);
  check("their own tap on the Google switch covers it", (await googleIn(ID.NEW)) && (await kept(ID.NEW)).how === "join");
  await mutate((s) => void (s.grow.agreed[ID.NEW].v = "1.7"));
  check("an agreement to another version covers nothing", !(await isCovered(ID.NEW)) && (await me(TOK.NEW)).pods.names === false);
  await mutate((s) => void (s.grow.agreed[ID.NEW].v = "1.8"));
  check("a yes to 1.8 still counts under 1.9, and 1.11 comes after it", (await isCovered(ID.NEW)) && (await me(TOK.NEW)).pods.names === true && C.atLeast("1.11", "1.9") && C.atLeast("1.9", "1.8") && !C.atLeast("1.7", "1.8") && !C.atLeast("1.8", "1.9") && !C.atLeast(undefined, "1.8"));
  const { purgeGrow } = await import("../lib/growCore.ts");
  const g = structuredClone((await S()).grow);
  g.agreed[ID.LONG] = structuredClone(g.agreed[ID.NEW]);
  purgeGrow(g, ID.LONG);
  check("an account closed: what they agreed to goes with it", !g.agreed[ID.LONG] && !!g.agreed[ID.NEW]);

  console.log("\n5. What waits for 1.8, member by member");
  {
    Object.assign(process.env, { RN_SEND: "1", RN_EMAIL_CADENCE: "1", RN_INVITE_MONTHLY: "1" });
    const Se = await import("../lib/send/index.ts");
    const M = await import("../lib/inviteMonthly.ts");
    const Na = await import("../lib/policy/names.ts");
    const Ca = await import("../lib/cadence/run.ts");
    const { cadenceOn } = await import("../lib/cadence/core.ts");
    await t.perform(TOK.LONG, { type: "settings", podNames: true } as never);
    const s = (await S()) as never;
    check("LONG from before has names on in pods, NEW joined with 1.8", !!A.agreementOf(s, ID.LONG) && !A.covered(s, ID.LONG) && A.covered(s, ID.NEW));
    check("sending from Gmail: 1.7 says never, so off for LONG until their own first tap (scripts/test-send.mts)", !Se.sendFor(s, ID.LONG) && Se.sendFor(s, ID.NEW) && (await Se.sendView(TOK.LONG))?.ask === true && !(await Se.sendView(TOK.NEW))?.ask);
    const refused = await Se.approve(TOK.LONG, { to: "x@example.com", subject: "a", body: "b" } as never).then(() => "sent", (e: Error) => e.message);
    const asked = await Se.startGrant(TOK.LONG, null, "/", "https://post.example.com").then(() => "asked", (e: Error) => e.message);
    check("and with no yes the server refuses the note and the permission too", refused !== "sent" && asked !== "asked" && !(await S()).outbox?.[ID.LONG]?.items?.length, [refused, asked]);
    check("Fractionals to invite: only a member of 1.8", !M.monthlyFor(s, ID.LONG) && M.monthlyFor(s, ID.NEW));
    check("names from Google in emails: a member from before is never asked, and an answer isn't taken", (await me(TOK.LONG)).names === undefined && (await t.perform(TOK.LONG, { type: "settings", names: true } as never).then(() => "saved", () => "no")) === "no" && Na.nameYes((await S()) as never, ID.LONG) === false && (await me(TOK.NEW)).names?.ask === true, [(await me(TOK.LONG)).names, (await me(TOK.NEW)).names]);
    for (const tok of [TOK.LONG, TOK.NEW]) await Ca.keepTz(tok, "America/Chicago");
    check("the browser's time zone: kept for a member of 1.8 alone", !(await S()).grow.tz?.[ID.LONG] && (await S()).grow.tz?.[ID.NEW] === "America/Chicago", (await S()).grow.tz);
    check("the emails' own clock is the switch alone, for everyone, with no date", cadenceOn() && !/\bPOLICY\b/.test(read("lib/cadence/run.ts") + read("lib/inviteMonthly.ts") + read("lib/cadence/core.ts")));
    for (const k of ["RN_SEND", "RN_EMAIL_CADENCE", "RN_INVITE_MONTHLY"]) delete process.env[k];
  }

  console.log("\n6. The words, and nothing left of the notice");
  const { JoinAgree } = await import("../app/ui/JoinAgree.tsx");
  const h = renderToStaticMarkup(React.createElement(JoinAgree, { on: "1.8" })).replace(/<[^>]+>/g, "");
  check("beside the sign-up button: what it turns on, that it can be turned off, and the policy", h === "Your pod sees names of people you know, and Merlin records the steps you take. Turn either off any time. By joining, you agree to the Privacy Policy.", h);
  check("without a version: no line", renderToStaticMarkup(React.createElement(JoinAgree, { on: undefined })) === "");
  check("each form sends the version only with its line", ["app/landing/JoinForm.tsx", "app/claim/Claim.tsx"].every((f) => /JoinAgree/.test(read(f)) && /agree/.test(read(f))));
  check("the switch says at that moment what shows, Google included, and that it can be turned off", W.NAMES_SWITCH.turnOn === "Your pods will see names of people you know, Google contacts included. Turn it off any time.", W.NAMES_SWITCH);
  check("the policy was released, no day still to come (tomorrow at most until it is live), and starts for members who were here 3 days after", C.POLICY.starts === C.startOf(C.POLICY.released) && C.POLICY.starts > C.POLICY.released && C.POLICY.starts >= C.POLICY_112.starts && !C.policyStarted(C.POLICY.released) && C.policyStarted(C.POLICY.starts) && C.POLICY.released <= new Date(Date.now() + (C.POLICY.live ? 0 : 86_400_000)).toISOString().slice(0, 10) && C.POLICY.before.version === "1.7");
  const files = ["lib", "app"].flatMap((d) => (readdirSync(path.join(import.meta.dirname, "..", d), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`));
  const left = files.filter((f) => /RN_POLICY_NOTICE|policyNotice|PolicyNotice|AgreeScreen|agreeLater|policyLive/.test(read(f)));
  check("no code can send a policy notice or show an agree screen, whatever is set", files.length > 300 && left.length === 0 && !existsSync(path.join(import.meta.dirname, "../lib/policy/notice.ts")), left);
}
main()
  .catch((e) => (check("ran to the end", false, String((e as Error)?.stack ?? e)), undefined))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
