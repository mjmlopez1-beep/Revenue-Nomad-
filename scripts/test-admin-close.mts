/**
 * Close an account, for admins (lib/adminClose.ts, lib/orphanCompanies.ts, lib/account.ts closeAccount,
 * app/api/admin/close-account, app/post/AdminCloseAccount.tsx):
 *  - the route: 403 for a member who isn't an admin, signed out, and an admin seeing it as a member;
 *  - search: admins only, by email or name, each row with name, email, plan, join date and seats;
 *  - refusals on the server: never the admin's own account, never another admin's (this route and /api/account);
 *  - close then restore: signed out now, in the closed list with its purge date, back with Restore, nothing else changed;
 *  - the companies only this member added: counted on the confirm step; kept unless the admin ticks the box; with it
 *    ticked, only those go, and every company another member touched or that came from the seed or the scan stays;
 *  - logs carry counts only.
 * In process, on a made-up seed. Every person and company here is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-adminclose-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const BASE = "https://post.example.com";

const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" } });
const companies = [co("c_acme", "Acme Robotics"), co("c_birch", "Birchway Health")];
const engagements = [
  { id: "e_ana_acme", companyId: "c_acme", verified: false, fields: { source: "Member success story", operator: "Ana Ruiz", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } },
  { id: "e_theo_birch", companyId: "c_birch", verified: false, fields: { source: "Member success story", operator: "Theo Park", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2024-01", status: "Active", end: "Ongoing" } },
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const members = [M("mem_ana", "Ana Ruiz", "Fractional VP Sales"), M("mem_theo", "Theo Park", "Fractional CMO"), M("mem_admin", "Ada Admin", "Admin"), M("mem_admin2", "Abe Admin", "Admin")];
members[2].email = "admin-ac@example.com";
members[3].email = "admin2-ac@example.com";
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] }));

const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const prof = (fn: string, title: string) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP });
const JO = "mem_jordan";
const v = (value: string, by: string, extra: Record<string, unknown> = {}) => ({ value, by, at: ago(5 * DAY), status: "live", ...extra });
const deal = (id: string, companyId: string) => ({
  id, companyId, stage: "reach", channel: "email", to: { kind: "company" }, source: "record", dates: { reach: ago(3 * DAY) }, via: {}, due: null, follow: 0, lastOut: ago(3 * DAY), seen: {}, notes: [], log: [],
});
// Jordan joined; the companies he added, each touched (or not) by someone or something else.
const jCos = ["c_jo_solo", "c_jo_two", "c_jo_fact", "c_jo_seat", "c_jo_pipe", "c_jo_follow", "c_jo_seedfact", "c_jo_scan", "c_jo_unlock"];
const added = (id: string, by = JO) => ({ id, name: `${id.slice(2).replace(/_/g, " ")} Inc`, by, at: ago(9 * DAY) });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [
      { memberId: JO, delta: 1, reason: "fill", ref: "c_jo_solo.industry", at: ago(5 * DAY) },
      { memberId: "mem_theo", delta: -1, reason: "unlock", ref: "c_jo_unlock.identity", at: ago(4 * DAY) },
    ],
    companies: [...jCos.map((id) => added(id)), added("c_theo_own", "mem_theo")],
    engagements: [
      { id: "e_jo_solo", companyId: "c_jo_solo", by: JO, at: ago(9 * DAY) },
      { id: "e_theo_jo", companyId: "c_jo_seat", by: "mem_theo", at: ago(8 * DAY) },
    ],
    contacts: [{ id: "p_jo_solo", engagementId: null, companyId: "c_jo_solo", by: JO, at: ago(9 * DAY) }],
    values: {
      "c_jo_solo.industry": v("SaaS", JO),
      "c_jo_solo.about": v("Makes made-up widgets.", "website"),
      "e_jo_solo.role": v("Fractional CRO", JO),
      "e_jo_solo.function": v("Sales", JO),
      "e_jo_solo.operator": v("Jordan Blake", JO, { memberId: JO }),
      "p_jo_solo.name": v("Pat Example", JO),
      "c_jo_two.industry": v("Fintech", JO),
      "c_jo_fact.industry": v("SaaS", JO),
      "c_jo_fact.hq": v("Austin, TX", "mem_theo"),
      "e_theo_jo.role": v("Fractional CMO", "mem_theo"),
      "c_jo_seedfact.industry": v("SaaS", "seed"),
      "c_jo_scan.industry": v("SaaS", "scan"),
      "c_jo_unlock.industry": v("SaaS", JO),
      // A fact Jordan added at a seed company: that company is never his to remove.
      "c_acme.linkedin": v("https://www.linkedin.com/company/acme-robotics-example", JO),
    },
    unlocks: { "c_acme.identity": ["mem_ana", "mem_theo"], "c_birch.identity": ["mem_ana", "mem_theo"], "c_jo_unlock.identity": ["mem_theo"], "c_jo_solo.identity": [JO] },
    verifications: {},
    follows: { [JO]: ["c_jo_solo", "c_acme"], mem_theo: ["c_jo_follow"] },
    pipeline: { [JO]: { entries: [deal("d_jo_solo", "c_jo_solo"), deal("d_jo_acme", "c_acme")], intros: [] }, mem_theo: { entries: [deal("d_theo_pipe", "c_jo_pipe")], intros: [] } },
    about: { companies: { c_jo_solo: { at: ago(4 * DAY), status: "ok" } }, lastRun: null },
    seen: { mem_ana: ago(HOUR), mem_theo: ago(HOUR), mem_admin: ago(HOUR), [JO]: ago(HOUR) },
    profiles: { mem_ana: prof("Sales", "Fractional VP Sales"), mem_theo: prof("Marketing", "Fractional CMO"), mem_admin: { onboarded: true }, [JO]: prof("Sales", "Fractional CRO") },
    members: [{ id: JO, name: "Jordan Blake", email: "jordan.blake@example.com", title: "Fractional CRO", token: "tok-jordan", at: "2026-10-02T15:00:00.000Z" }],
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-ac@example.com,admin2-ac@example.com",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING", "RN_OWNSITES", "RESEND_API_KEY"]) delete process.env[k];
const sent: string[] = [];
globalThis.fetch = (async (url: unknown) => {
  sent.push(String(url));
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

/** The state as plain JSON, with the parts a close and a restore are meant to change taken out. */
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function rest(s: unknown, drop: (x: J) => void = () => undefined): J {
  const x = JSON.parse(JSON.stringify(s)) as J;
  delete x.closures;
  delete x.signins;
  for (const m of x.members ?? []) if (m.id === JO) delete m.token;
  drop(x);
  return x;
}
/** Top-level parts that differ, and the first difference under each. */
function diff(a: J, b: J): string[] {
  const out: string[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k);
  return out;
}

async function main() {
  const t = await import("../lib/table");
  const A = await import("../lib/account");
  const AC = await import("../lib/adminClose");
  const O = await import("../lib/orphanCompanies");
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/admin/close-account/route");
  const accountRoute = await import("../app/api/account/route");
  const pub = t.tableInternals.pubId;
  const ADMIN = "tok-mem_admin";
  const req = (method: "GET" | "POST", o: { token?: string; asMember?: boolean; body?: unknown; q?: string; url?: string } = {}) =>
    new NextRequest(`${BASE}${o.url ?? "/api/admin/close-account"}${o.q !== undefined ? `?q=${encodeURIComponent(o.q)}` : ""}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.7",
        cookie: [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; "),
      },
      ...(o.body ? { body: JSON.stringify(o.body) } : {}),
    });
  const post = async (body: unknown, token: string | undefined = ADMIN, asMember = false) => {
    const r = await route.POST(req("POST", { token, body, asMember }));
    return { status: r.status, j: (await r.json()) as J };
  };
  const get = async (o: { q?: string; token?: string; asMember?: boolean } = {}) => {
    const r = await route.GET(req("GET", { token: o.token ?? ADMIN, q: o.q, asMember: o.asMember }));
    return { status: r.status, j: (await r.json()) as J };
  };
  const companyIds = async () => (await t.loadState()).companies.map((c) => c.id).sort();
  const start = rest(await t.loadState());
  const startCos = await companyIds();

  console.log("\nWho can use it");
  for (const [label, token] of [["a member who isn't an admin", "tok-mem_ana"], ["signed out", ""]] as const) {
    const g = await route.GET(req("GET", { token, q: "jordan" }));
    const l = await route.GET(req("GET", { token }));
    const p = await post({ op: "close", memberId: pub(JO), confirm: true }, token);
    const pv = await post({ op: "preview", memberId: pub(JO) }, token);
    const rs = await post({ op: "restore", memberId: pub(JO) }, token);
    check(`${label}: 403 on search, the list, preview, close and restore`, [g.status, l.status, p.status, pv.status, rs.status].every((x) => x === 403) && Object.keys(p.j).join() === "error", [g.status, l.status, p.status, pv.status, rs.status]);
  }
  const asM = await post({ op: "close", memberId: pub(JO), confirm: true }, ADMIN, true);
  check("an admin seeing it as a member: 403, search too", asM.status === 403 && /as a member/.test(asM.j.error) && (await get({ q: "jordan", asMember: true })).status === 403, asM);
  check("the lib refuses a member who isn't an admin", await AC.searchMembers("tok-mem_ana", "jordan").then(() => false, (e: Error) => e.message === AC.NOT_ADMIN));
  check("nothing closed by those", !(await t.loadState()).closures?.[JO]);

  console.log("\nFind the member");
  const s1 = await get({ q: "jord" });
  const jo = (s1.j.members as J[]).find((m) => m.memberId === pub(JO));
  check("by the start of a name: Jordan, with email, plan, join date and seats", s1.status === 200 && !!jo && jo.name === "Jordan Blake" && jo.email === "jordan.blake@example.com" && jo.plan === "free" && jo.joined === "2026-10-02T15:00:00.000Z" && jo.seats === 1 && jo.refused === null, s1.j);
  const byMail = await get({ q: "JORDAN.BLAKE@example.com" });
  check("by email, in any case", byMail.j.members.length === 1 && byMail.j.members[0].memberId === pub(JO), byMail.j);
  check("one letter: nothing yet", (await get({ q: "j" })).j.members.length === 0);
  check("no match: an empty list", (await get({ q: "zzqx" })).j.members.length === 0);
  check("a seed member has no join date: the first member list", (await get({ q: "ana ruiz" })).j.members[0]?.joined === null);
  const admins = (await get({ q: "admin" })).j.members as J[];
  const self = admins.find((m) => m.memberId === pub("mem_admin"));
  const other = admins.find((m) => m.memberId === pub("mem_admin2"));
  check("the admin's own row and another admin's say why they can't be closed", /your own account/.test(self?.refused ?? "") && /is an admin/.test(other?.refused ?? ""), admins);
  check("never more than SEARCH_MAX rows", (await get({ q: "a" + "" })).j.members.length <= AC.SEARCH_MAX);

  console.log("\nRefused on the server");
  const before = JSON.stringify(rest(await t.loadState()));
  const own = await post({ op: "close", memberId: pub("mem_admin"), confirm: true });
  check("the admin's own account: 403", own.status === 403 && /your own account/.test(own.j.error), own);
  const adm = await post({ op: "close", memberId: pub("mem_admin2"), confirm: true });
  check("another admin's account: 403", adm.status === 403 && /is an admin/.test(adm.j.error), adm);
  check("the confirm step refuses both too", (await post({ op: "preview", memberId: pub("mem_admin") })).status === 403 && (await post({ op: "preview", memberId: pub("mem_admin2") })).status === 403);
  const viaAccount = await accountRoute.POST(req("POST", { url: "/api/account", token: ADMIN, body: { op: "close", confirm: true, memberId: pub("mem_admin2") } }));
  const viaAccountSelf = await accountRoute.POST(req("POST", { url: "/api/account", token: ADMIN, body: { op: "close", confirm: true, memberId: pub("mem_admin") } }));
  check("and through /api/account, the other way in", viaAccount.status === 403 && viaAccountSelf.status === 403, [viaAccount.status, viaAccountSelf.status]);
  check("the lib refuses both (closeAccount)", await A.closeAccount(ADMIN, { memberId: pub("mem_admin2") }).then(() => false, () => true));
  check("without confirm: refused", (await post({ op: "close", memberId: pub(JO) })).status === 400);
  const s2 = await t.loadState();
  check("nothing changed: no closure, both admins still sign in", JSON.stringify(rest(s2)) === before && !s2.closures?.mem_admin && !s2.closures?.mem_admin2 && (await t.memberForToken(ADMIN))?.id === "mem_admin" && (await t.memberForToken("tok-mem_admin2"))?.id === "mem_admin2");

  console.log("\nCompanies only this member added");
  const orphans = O.orphanCompanies(await t.loadState(), await t.loadSeed(), JO).sort();
  check("only the two nobody else touched count", JSON.stringify(orphans) === JSON.stringify(["c_jo_solo", "c_jo_two"]), orphans);
  check("another member's own company never counts for Jordan", !O.orphanCompanies(await t.loadState(), await t.loadSeed(), JO).includes("c_theo_own"));
  const pv = await post({ op: "preview", memberId: pub(JO) });
  check("the confirm step says how many: 2, with the purge date", pv.status === 200 && pv.j.companies === 2 && pv.j.member.name === "Jordan Blake" && Math.abs(Date.parse(pv.j.purgeAt) - (Date.now() + 30 * DAY)) < HOUR, pv.j);
  const pvAna = await post({ op: "preview", memberId: pub("mem_ana") });
  check("a member who added none: 0", pvAna.status === 200 && pvAna.j.companies === 0, pvAna.j);

  console.log("\nClose, then restore (companies kept)");
  const logs: string[] = [];
  const log0 = console.log;
  console.log = (...a: unknown[]) => {
    logs.push(a.map(String).join(" "));
  };
  const closed = await post({ op: "close", memberId: pub(JO), confirm: true });
  console.log = log0;
  const s3 = await t.loadState();
  check("closed: 200, by an admin, with a 30-day purge date", closed.status === 200 && s3.closures?.[JO]?.by === "admin" && closed.j.removed === 0 && /Jordan Blake's account is closed/.test(closed.j.message), closed.j);
  check("signed out at once: the old token stops working", (await t.memberForToken("tok-jordan")) === null);
  check("the box unticked: every company stays", JSON.stringify(await companyIds()) === JSON.stringify(startCos));
  check("the log has counts only: no name, no email", logs.some((l) => /companies removed with it: 0/.test(l)) && !logs.some((l) => /Jordan|Blake|jordan\.blake/i.test(l)), logs);
  check("only the closure and the sign-out changed", diff(start, rest(s3)).length === 0, diff(start, rest(s3)));
  const list = await get();
  const row = (list.j.closed as J[]).find((x) => x.memberId === pub(JO));
  check("the closed list has Jordan: name, closed and purge dates", list.status === 200 && !!row && row.name === "Jordan Blake" && Date.parse(row.purgeAt) - Date.parse(row.at) === 30 * DAY, list.j);
  check("search no longer finds a closed account", (await get({ q: "jordan" })).j.members.length === 0);
  const again = await post({ op: "close", memberId: pub(JO), confirm: true });
  check("closing it twice is refused", again.status === 403, again);
  const back = await post({ op: "restore", memberId: pub(JO) });
  const s4 = await t.loadState();
  check("Restore brings it back", back.status === 200 && /can sign in again/.test(back.j.message) && !s4.closures?.[JO], back.j);
  check("  out of the closed list, found by search again", !(await get()).j.closed.some((x: J) => x.memberId === pub(JO)) && (await get({ q: "jordan" })).j.members.length === 1);
  const newTok = (await t.memberByEmail("jordan.blake@example.com"))?.token;
  check("  signs in with the new token, the old one stays dead", !!newTok && newTok !== "tok-jordan" && (await t.memberForToken(newTok))?.id === JO && (await t.memberForToken("tok-jordan")) === null);
  check("  round trip: nothing else in the state changed", diff(start, rest(s4)).length === 0, diff(start, rest(s4)));
  check("  restoring one that isn't closed is refused", (await post({ op: "restore", memberId: pub(JO) })).status === 403);

  console.log("\nClose with the companies only this member added");
  const anaBefore = JSON.stringify({ p: s4.profiles.mem_ana, t: s4.profiles.mem_theo, f: s4.follows.mem_theo, d: s4.pipeline?.mem_theo, l: s4.ledger });
  const withCos = await post({ op: "close", memberId: pub(JO), confirm: true, removeCompanies: true });
  const s5 = await t.loadState();
  check("closed, and 2 companies came off", withCos.status === 200 && withCos.j.removed === 2 && /2 companies only they added came off Merlin/.test(withCos.j.message), withCos.j);
  const left = await companyIds();
  check("the two orphans are gone, every other company stays", JSON.stringify(left) === JSON.stringify(startCos.filter((c) => c !== "c_jo_solo" && c !== "c_jo_two")), left);
  check("kept: another member's fact, seat, pipeline deal, follow and unlock, a seed fact, a scan fact", ["c_jo_fact", "c_jo_seat", "c_jo_pipe", "c_jo_follow", "c_jo_unlock", "c_jo_seedfact", "c_jo_scan"].every((c) => left.includes(c)));
  check("their seat, person and facts are gone too; facts elsewhere stay", !s5.engagements.some((e) => e.id === "e_jo_solo") && !s5.contacts.some((p) => p.id === "p_jo_solo") && !Object.keys(s5.values).some((k) => /^(c_jo_solo|c_jo_two|e_jo_solo|p_jo_solo)\./.test(k)) && s5.values["c_jo_fact.hq"]?.by === "mem_theo" && s5.values["c_acme.linkedin"]?.by === JO);
  check("the website read, his follow, his deal and his unlock there go; the seed company's stay", !s5.about?.companies.c_jo_solo && JSON.stringify(s5.follows[JO]) === JSON.stringify(["c_acme"]) && s5.pipeline?.[JO]?.entries.map((e) => e.companyId).join() === "c_acme" && !s5.unlocks["c_jo_solo.identity"] && !!s5.unlocks["c_acme.identity"]);
  check("seed companies untouched", (await t.loadSeed()).companies.length === 2 && left.includes("c_theo_own"));
  check("other members' data untouched, his credit history too", JSON.stringify({ p: s5.profiles.mem_ana, t: s5.profiles.mem_theo, f: s5.follows.mem_theo, d: s5.pipeline?.mem_theo, l: s5.ledger }) === anaBefore);
  const expect = rest(start, (x) => {
    x.companies = x.companies.filter((c: J) => c.id !== "c_jo_solo" && c.id !== "c_jo_two");
    x.engagements = x.engagements.filter((e: J) => e.id !== "e_jo_solo");
    x.contacts = x.contacts.filter((p: J) => p.id !== "p_jo_solo");
    for (const part of [x.values, x.unlocks]) for (const k of Object.keys(part)) if (/^(c_jo_solo|c_jo_two|e_jo_solo|p_jo_solo)\./.test(k)) delete part[k];
    delete x.about.companies.c_jo_solo;
    x.follows[JO] = ["c_acme"];
    x.pipeline[JO].entries = x.pipeline[JO].entries.filter((e: J) => e.companyId !== "c_jo_solo");
  });
  check("nothing else in the state changed", diff(expect, rest(s5)).length === 0, diff(expect, rest(s5)));
  await post({ op: "restore", memberId: pub(JO) });
  check("restored after: the account is back, the removed companies stay gone", !(await t.loadState()).closures?.[JO] && !(await companyIds()).includes("c_jo_solo"));
  check("the box is only offered when there are some (0 now)", (await post({ op: "preview", memberId: pub(JO) })).j.companies === 0);

  console.log("\nThe panel");
  const ui = src("app/post/AdminCloseAccount.tsx");
  check("one box: Member's email or name, suggestions as you type", ui.includes("Member&apos;s email or name") && /q: want/.test(ui));
  check("confirm in the page, no confirm() dialog: Close account and Keep it", !/\bconfirm\(/.test(ui.replace(/confirm: true/g, "")) && ui.includes(">\n          Close account\n") && ui.includes("Keep it"));
  check("the opt-in box is unticked by default and only shown with companies to remove", /useState\(false\)/.test(ui) && /p\.companies > 0 &&/.test(ui) && ui.includes("only this member added"));
  check("it says what happens: signed out now, removed on the date, an admin can restore", ui.includes("is signed out now.") && ui.includes("data is removed on") && ui.includes("An admin can restore the account before then."));
  check("no em dashes, and Merlin never says we", !/—/.test(ui) && !/\b[Ww]e\b/.test(ui.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
  check("it sits beside Test members in Pilot metrics", /<TestMembers \/>[\s\S]{0,400}<CloseAccounts \/>/.test(src("app/post/Admin.tsx")));
  check("nothing was sent anywhere", sent.length === 0, sent);

  console.log(`\n${passes} passed, ${failures} failed`);
  done(failures ? 1 : 0);
}

function done(code: number): never {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  process.exit(code);
}

main().catch((e) => {
  console.error(e);
  done(1);
});
