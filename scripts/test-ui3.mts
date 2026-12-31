/**
 * Checks of the new design behind RN_UI3 (lib/ui3.ts, app/post/ui3). No browser, no server:
 * lib/table.ts runs in process on a made-up seed in a temporary data dir, with fetch replaced, so
 * nothing leaves the machine.
 *
 *   npx tsx scripts/test-ui3.mts      exits 1 on any failure
 *
 * Covered:
 *   - the flag: unset and off send nothing of the new design, and the current look's places are as
 *     before (?p=network is Warm paths in the new look); optin offers the switch to admins only, keeps
 *     their choice and refuses everyone else; on is everyone's, with no switch; it rides on RN_UI2;
 *   - Saved and Hidden companies, kept on the profile through the settings action, cleaned and capped;
 *   - with the flag on the shell is the new one: TradingPost draws ui3/Frame's nav, top bar and tab
 *     bar in place of the new look's, and every page the brief names is built;
 *   - the fit: seven traits from facts on file, bands from the count, nothing matched without them;
 *   - the copy: no em dashes, no AI words and no percentages in the new design's own words.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-ui3-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const companies = Array.from({ length: 6 }, (_, k) => ({
  id: `c_uithree${k}`,
  fields: { name: `Uithree Co ${k}`, website: `uithree${k}.example`, industry: "SaaS", employees: "51–200", revenue: "$1M–$5M", hq: "Austin, TX" },
}));
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_adm", name: "Ada Uithree", email: "admin-ui3@example.com", title: "Fractional VP Sales", token: "tok-adm-ui3" },
    { id: "mem_mem", name: "Mo Uithree", email: "mo.ui3@example.com", title: "Fractional VP Sales", token: "tok-mem-ui3" },
  ],
  companies,
  engagements: [{ id: "e_ui3_0", companyId: "c_uithree0", verified: false, fields: { source: "Seat scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(3_600_000)])),
    profiles: { mem_adm: { function: "Sales", onboarded: true }, mem_mem: { function: "Sales", onboarded: true } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: "admin-ui3@example.com",
});
for (const k of ["RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_UI2", "RN_UI3"]) delete process.env[k];
globalThis.fetch = (async () => new Response("ok", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

async function main() {
  const u3 = await import("../lib/ui3");
  const t = await import("../lib/table");
  const { parsePlace } = await import("../app/post/place");

  /* ---------- the flag, as pure functions ---------- */
  check("RN_UI3 unset: off", u3.ui3Mode() === "off");
  for (const v of ["off", "0", "no", "yes", "ON2", ""]) {
    process.env.RN_UI3 = v;
    check(`RN_UI3=${JSON.stringify(v)}: off`, u3.ui3Mode() === "off");
  }
  process.env.RN_UI3 = "optin";
  check("RN_UI3=optin", u3.ui3Mode() === "optin");
  process.env.RN_UI3 = " On ";
  check("RN_UI3=on (spaces and case aside)", u3.ui3Mode() === "on");
  delete process.env.RN_UI3;
  const adm = { admin: true, ui2: true };
  const mem = { admin: false, ui2: true };
  check("off: Me carries nothing of it, even with a choice on the profile", JSON.stringify(u3.ui3Me({ ui3: true, ui3Saved: ["c_x123"] }, adm, "off")) === "{}");
  check("optin: nothing for a member who isn't an admin", JSON.stringify(u3.ui3Me({ ui3: true }, mem, "optin")) === "{}");
  check("optin: an admin is offered the switch, off until chosen", JSON.stringify(u3.ui3Me({}, adm, "optin")) === JSON.stringify({ ui3: false, ui3Optin: true }));
  check("optin: an admin's choice is kept", u3.ui3Me({ ui3: true }, adm, "optin").ui3 === true);
  check("on: everyone, no switch", u3.ui3Me({}, mem, "on").ui3 === true && u3.ui3Me({}, mem, "on").ui3Optin === undefined);
  check("it rides on the new look: RN_UI2 off is RN_UI3 off", JSON.stringify(u3.ui3Me({}, { admin: true, ui2: false }, "on")) === "{}");
  const s1 = u3.ui3Setting({ ui3: true }, {}, mem, "optin");
  check("optin: a member who isn't an admin is refused", !!s1 && "refused" in s1);
  const s2 = u3.ui3Setting({ ui3: true }, {}, adm, "optin");
  check("optin: an admin turns it on", !!s2 && "profile" in s2 && s2.profile.ui3 === true && !/—/.test(s2.message));
  const s3 = u3.ui3Setting({ ui3: false }, { ui3: true }, adm, "optin");
  check("optin: and back to the current design", !!s3 && "profile" in s3 && s3.profile.ui3 === undefined);
  check("on: the switch is refused in plain words", (u3.ui3Setting({ ui3: true }, {}, adm, "on") as { refused?: string })?.refused === "The new design is on for everyone now.");
  check("off: the switch is refused", "refused" in (u3.ui3Setting({ ui3: true }, {}, adm, "off") ?? {}));
  check("anything else is not the new design's", u3.ui3Setting({ digest: true }, {}, adm, "on") === null);

  /* ---------- Saved and Hidden ---------- */
  const sv = u3.ui3Setting({ ui3Save: { id: "c_abc123", on: true } }, {}, mem, "on");
  check("Save keeps a company in Saved", !!sv && "profile" in sv && sv.profile.ui3Saved?.join() === "c_abc123");
  const sv2 = u3.ui3Setting({ ui3Save: { id: "c_abc123", on: false } }, { ui3Saved: ["c_abc123"] }, mem, "on");
  check("and takes it out again", !!sv2 && "profile" in sv2 && sv2.profile.ui3Saved === undefined);
  const hd = u3.ui3Setting({ ui3Hide: { id: "c_def456", on: true } }, { ui3Hidden: ["c_def456"] }, mem, "on");
  check("Hide keeps a company once", !!hd && "profile" in hd && hd.profile.ui3Hidden?.join() === "c_def456");
  check("an id that is no public id is refused", "refused" in (u3.ui3Setting({ ui3Hide: { id: "../etc", on: true } }, {}, mem, "on") ?? {}));
  check("Save is refused while the flag is off", "refused" in (u3.ui3Setting({ ui3Save: { id: "c_abc123", on: true } }, {}, mem, "off") ?? {}));
  const many = Array.from({ length: u3.UI3_LIST_MAX + 20 }, (_, k) => `c_many${k}`);
  check("the lists are capped", u3.ui3Me({ ui3Saved: many, ui3Hidden: ["bad id", "c_ok1234"] }, mem, "on").ui3Saved!.length === u3.UI3_LIST_MAX && u3.ui3Me({ ui3Hidden: ["bad id", "c_ok1234"] }, mem, "on").ui3Hidden!.join() === "c_ok1234");

  /* ---------- through the server (lib/table.ts) ---------- */
  const was = { ui2: process.env.RN_UI2, ui3: process.env.RN_UI3 };
  try {
    delete process.env.RN_UI3;
    const off = await t.buildView("tok-adm-ui3");
    check("RN_UI3 unset: nothing of the new design is sent, to an admin either", off.me!.ui3 === undefined && off.me!.ui3Optin === undefined && off.me!.ui3Saved === undefined && off.me!.ui3Hidden === undefined);
    check("RN_UI3 unset: the new look is as it was", off.me!.ui2 === true);
    const refused = await t.perform("tok-adm-ui3", { type: "settings", ui3: true } as never).then(() => null, (e: Error) => e.message);
    check("RN_UI3 unset: turning it on is refused", refused === "The new design isn't open yet.", refused);
    process.env.RN_UI3 = "optin";
    const a1 = await t.buildView("tok-adm-ui3");
    const m1 = await t.buildView("tok-mem-ui3");
    check("optin: the admin is offered it, off until chosen", a1.me!.ui3 === false && a1.me!.ui3Optin === true);
    check("optin: a member sees nothing of it", m1.me!.ui3 === undefined && m1.me!.ui3Optin === undefined);
    const mref = await t.perform("tok-mem-ui3", { type: "settings", ui3: true } as never).then(() => null, (e: Error) => e.message);
    check("optin: a member can't turn it on", !!mref);
    await t.perform("tok-adm-ui3", { type: "settings", ui3: true } as never);
    const a2 = await t.buildView("tok-adm-ui3");
    check("optin: Try the new design turns it on, kept on the profile", a2.me!.ui3 === true && Array.isArray(a2.me!.ui3Saved));
    // Saved and Hidden take a company's public id as the view gives it (F36: an id that is not on Merlin is refused).
    const ids = a2.companies.map((c) => c.id);
    const [saveId, hideId] = [ids[2], ids[3]];
    check("the view gives the fixture companies' public ids", ids.length === companies.length && !!saveId && !!hideId && !ids.includes("c_uithree2"), ids);
    await t.perform("tok-adm-ui3", { type: "settings", ui3Save: { id: saveId, on: true } } as never);
    await t.perform("tok-adm-ui3", { type: "settings", ui3Hide: { id: hideId, on: true } } as never);
    const a3 = await t.buildView("tok-adm-ui3");
    check("Saved and Hidden come back on Me", a3.me!.ui3Saved!.join() === saveId && a3.me!.ui3Hidden!.join() === hideId, [a3.me!.ui3Saved, a3.me!.ui3Hidden]);
    for (const bad of ["c_nosuchco999", "c_uithree2", "../etc"]) {
      const why = await t.perform("tok-adm-ui3", { type: "settings", ui3Save: { id: bad, on: true } } as never).then(() => null, (e: Error) => e.message);
      check(`Save of a company that isn't on Merlin (${bad}) is refused in plain words`, why === "That company isn't on Merlin. Refresh the page and try again.", why);
    }
    const a3b = await t.buildView("tok-adm-ui3");
    check("...and nothing was kept", a3b.me!.ui3Saved!.join() === saveId);
    const out = await t.perform("tok-adm-ui3", { type: "settings", ui3Save: { id: "c_nosuchco999", on: false } } as never).then(() => null, (e: Error) => e.message);
    check("taking out an id that is not on Merlin is allowed (a stale one can go)", out === null, out);
    process.env.RN_UI3 = "on";
    const m2 = await t.buildView("tok-mem-ui3");
    check("on: everyone, and no switch", m2.me!.ui3 === true && m2.me!.ui3Optin === undefined);
    process.env.RN_UI2 = "off";
    const m3 = await t.buildView("tok-mem-ui3");
    check("on, with the new look rolled back: nothing of the new design", m3.me!.ui3 === undefined && m3.me!.ui2 === undefined);
  } finally {
    if (was.ui2 === undefined) delete process.env.RN_UI2;
    else process.env.RN_UI2 = was.ui2;
    if (was.ui3 === undefined) delete process.env.RN_UI3;
    else process.env.RN_UI3 = was.ui3;
  }

  /* ---------- places: flag off is unchanged ---------- */
  const v = await t.buildView("tok-mem-ui3");
  const me = v.me!;
  check("flag off: ?p=network opens Warm paths in the new look, as before", parsePlace(me, "?p=network", new Set(), undefined, { ui2: true }).p === "warm");
  check("flag off: the old look keeps ?p=network", parsePlace(me, "?p=network", new Set(), undefined, {}).p === "network");
  // My Network is part of Warm Paths (owner, 2026-12-11): its links, emails and bells open the one page.
  check("flag on: ?p=network opens Warm Paths (one page now)", parsePlace(me, "?p=network", new Set(), undefined, { ui2: true, ui3: true }).p === "warm");
  check("flag on: Google's return still opens Settings", parsePlace(me, "?p=network&google=connected", new Set(), undefined, { ui2: true, ui3: true }).p === "settings");
  for (const [q, p] of [["?p=radar", "radar"], ["?p=getin", "warm"], ["?p=pipeline", "pipeline"], ["?p=proposals", "proposals"], ["?p=messages", "messages"], ["?p=evidence", "evidence"], ["?p=alerts", "alerts"]] as const)
    check(`flag on: ${q} opens ${p}, as with it off`, parsePlace(me, q, new Set(), undefined, { ui2: true, ui3: true }).p === p && parsePlace(me, q, new Set(), undefined, { ui2: true }).p === p);

  /* ---------- the shell, read as source ---------- */
  const tp = read("app/post/TradingPost.tsx");
  check("TradingPost loads the new design on its own (a lazy module)", /nextDynamic\(\(\) => (retryImport\(\(\) => )?import\("\.\/ui3\/Frame"\)/.test(tp));
  check("the new look's rail, tab bar and More are drawn only without the new design", /navSide && ui2 && !ui3 && \(\s*<Rail/.test(tp) && /!navSide && ui2 && !ui3 && <TabBar2/.test(tp) && /moreOpen && !navSide && ui2 && !ui3 && \(\s*<MoreSheet2/.test(tp));
  check("with it on: the forest nav, the top bar, the phone bar and the tab bar", /navSide && ui3 && <Ui3Frame part="nav"/.test(tp) && /<Ui3Frame part="top"/.test(tp) && /ui3 && !navSide && <Ui3Frame part="mtop"/.test(tp) && /!navSide && ui3 && <Ui3Frame part="tabbar"/.test(tp));
  check("ui3 is only ever on with Me.ui3 and the new look", /const ui3 = ui2 && !!me\.ui3;/.test(tp));
  check("the account menu offers the switch only with Me.ui3Optin", /me\.ui3Optin \? \[\{ group: "The new design"/.test(tp));
  const head = read("app/post/ui3/head.ts");
  check("My Network is no page of its own: Warm Paths holds it", !/UI3_BUILT[^\n]*"network"/.test(head));
  for (const k of ["home", "crystal", "targets", "company", "warm"]) check(`the new design's ${k} page is built`, new RegExp(`UI3_BUILT[^\\n]*"${k}"`).test(head));
  const shell = read("app/post/ui3/Shell.tsx");
  // Owner audit 2026-12-11: the group is Explore, so "Find" is a page in the menu and never also a heading.
  check("the menu is one list of six places, with no group headings (owner, Dec 22, 2026)", /\[\.\.\.groups\.main, \.\.\.groups\.work\]\.map/.test(shell) && !/m-nav-sec">\{title\}/.test(shell.split("export function Ui3More")[0]));
  check("the nav has no Find heading beside its Find page", !/sec\("Find"/.test(shell));
  for (const k of ["pipeline", "alerts", "proposals", "contracts", "evidence", "fractionals", "messages", "people", "engagements", "hiring", "settings", "credits", "rates", "agent", "metrics"])
  check(`every page stays reachable: ${k}`, new RegExp(`\\b${k}\\b`).test(read("app/post/ui3/navGroups.ts").split("UI3_GROUP_KEYS")[1] ?? "") && /group\(UI3_GROUP_KEYS\./.test(shell));
  const css = read("app/post/ui3/ui3.css") + read("app/post/ui3/shell.css") + read("app/post/ui3/pages.css");
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const sels = [...rules.matchAll(/([^{}@]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((s) => s && !/^(from|to|\d+%)$/.test(s));
  // A selector list, split at its own commas (not those inside :is() or :where()).
  const splitTop = (s: string) => {
    const out: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of s) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) (out.push(cur), (cur = ""));
      else cur += ch;
    }
    return [...out, cur];
  };
  const leaks = sels.flatMap((s) => splitTop(s).map((x) => x.trim())).filter((x) => x && !/(^|\s|:where\()\.ui3\b|^\.ui3|\.u3p\b|\.u3\b|tp-app\.ui3|:has\(\.tp-app\.ui3\)|^:root/.test(x));
  check("every style of the new design is scoped under .ui3 (nothing reaches the current look)", leaks.length === 0, leaks.slice(0, 8));
  // Class names the current look's CSS also uses: each needs its undo in pages.css (found by building My Network in dark mode).
  for (const [cls, prop] of [["nw-list", "background: transparent"], ["nw-row", "margin-top: 0"], ["nw-co", "padding: 0"], ["wp-bar", "border-bottom: 0"]] as const)
    check(`.${cls} (also the current look's) is reset in the new design`, new RegExp(`\\.u3p \\.${cls} \\{[^}]*${prop}`).test(css));
  const pkg = read("package.json");
  const fonts = read("app/post/ui3/fonts.ts");
  check("the brand's fonts are bundled (Plus Jakarta Sans, Young Serif for the wordmark), no Google Fonts link", /@fontsource-variable\/plus-jakarta-sans"/.test(pkg) && /@fontsource\/young-serif"/.test(pkg) && /plus-jakarta-sans\/wght\.css/.test(fonts) && /young-serif\/400\.css/.test(fonts) && !/fonts\.googleapis/.test(css + shell + fonts));
  check("the old faces are gone: no Fraunces or Geist loaded or named in the design", !/fraunces|geist/i.test(css + fonts));

  /* ---------- the fit, split in two: criteria of the ideal client on file, and the buying signals apart ---------- */
  const { deriveAll } = await import("../app/post/model");
  const { fit7, fitFor, bandOf, fitCount, FIT_TIP } = await import("../app/post/ui3/model");
  const infos = deriveAll(v.companies);
  const i0 = infos.find((x) => x.c.engagements.length > 0) ?? infos[0];
  check("the made-up seed's companies reach the fit", !!i0, infos.map((x) => x.c.id));
  const none = fitFor(i0, { icp: null, function: "Sales" });
  check("no ideal client: nothing is asked, nothing is counted, and the buying signals still read", none.traits.length === 0 && none.n === 0 && none.of === 0 && none.asked === 0 && none.signals.length === 4 && fitCount(none) === "Set your ideal client to see fit", none);
  const full = fitFor(i0, { icp: { industries: ["SaaS"], employees: ["51–200"], revenue: ["$1M–$5M"], countries: ["United States"] }, function: "Sales" });
  check("a matching ideal client and a past Sales hire: the criteria that match are on, and the hire is a buying signal, not a criterion", full.traits.find((x) => x.key === "industries")!.on && full.traits.find((x) => x.key === "employees")!.on && full.signals.find((x) => x.key === "yourFn")!.on && !full.traits.some((x) => (x.key as string) === "yourFn"), full);
  check("the count is of the criteria on file: one not on file is listed, never counted", full.of === full.traits.filter((x) => !x.unknown).length && full.n === full.traits.filter((x) => x.on).length && full.traits.filter((x) => x.unknown).every((x) => x.value === "Not on file" && !x.on));
  const more = fitFor(i0, { icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [], motion: ["PLG"], dealSize: ["$150K+"] }, function: "Sales" });
  // Changed (owner audit 2026-12-03): the count is out of every criterion asked, so one not on file is counted as not matched yet (2 of 4).
  check("a criterion nobody has added a fact for is Not on file, and counts as not matched yet", more.traits.find((x) => x.key === "motion")?.unknown === true && more.traits.find((x) => x.key === "motion")?.fact === "motion" && more.of === 4 && more.n === 2 && more.asked === 4, more);
  check("the member's own client is never scored", ((f) => !!f.client && f.traits.length === 0 && f.of === 0)(fitFor(i0, { icp: { industries: ["SaaS"], employees: [], revenue: [], countries: [] }, function: "Sales", clients: [{ id: i0.c.id, current: true, words: "Your client since Feb 2025" }] })));
  check("the older name reads the same fit", fit7 === fitFor);
  // Audit 2026-12-09: one change to the view froze the page for a second or two, because every company's fit, row and
  // open role was worked out again in one go. Each is kept per record now, and the first pass runs in slices.
  {
    const M = await import("../app/post/model");
    const W = await import("../lib/viewWire");
    const icpA = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };
    const meA = { icp: icpA, function: "Sales" };
    check("speed: a company's fit is worked out once for the same ideal client, and again when the ideal client changes", fitFor(i0, meA) === fitFor(i0, meA) && fitFor(i0, { icp: { ...icpA }, function: "Sales" }) === fitFor(i0, meA) && fitFor(i0, { icp: { ...icpA, industries: ["Fintech"] }, function: "Sales" }) !== fitFor(i0, meA) && fitFor(i0, { icp: icpA, function: "Finance" }) !== fitFor(i0, meA));
    check("speed: a company's match to the ideal client is kept per record, by what the ideal client says", M.icpParts(icpA as never, i0.c) === M.icpParts({ ...icpA } as never, i0.c) && M.icpParts({ ...icpA, employees: [] } as never, i0.c) !== M.icpParts(icpA as never, i0.c) && M.icpKeyOf(icpA as never) === M.icpKeyOf({ ...icpA } as never));
    const packed = W.packView(JSON.parse(JSON.stringify(v)));
    const whole = W.unpackView(JSON.parse(JSON.stringify(packed)));
    const sliced = await W.unpackViewInSlices(JSON.parse(JSON.stringify(packed)));
    check("speed: a view unpacked in slices is the view unpacked in one go", JSON.stringify(sliced) === JSON.stringify(whole) && whole.companies.length === v.companies.length);
    await M.deriveInSlices(v.companies, 1, v.me);
    check("speed: deriving in slices leaves the same records the lists read", M.deriveAll(v.companies).every((x, k) => x === infos[k]));
    const rootSrc = read("app/Root.tsx");
    check("speed: the first full download is derived in slices and lands as a transition; an action's answer stays at once", /deriveInSlices\(v\.companies, undefined, v\.me\)/.test(rootSrc) && /startTransition\(land\)/.test(rootSrc) && /await unpackViewInSlices\(j\)/.test(read("app/ui/shared.tsx")));
    check("speed: a list that only needs its rows does not count every filter's choices", /placeRows[\s\S]{0,200}listCore\(infos, me, place, off, true\)/.test(read("app/post/place.ts")));
  }
  check("bands are words from the share of known criteria matched", bandOf(4, 4) === "Strong opportunity" && bandOf(3, 4) === "Strong opportunity" && bandOf(2, 4) === "Good opportunity" && bandOf(1, 4) === "Worth watching" && bandOf(2, 2) === "Good opportunity" && bandOf(0, 0) === "Worth watching");
  // The ring reads as criteria matched out of every part the ideal client asks (DATA-2, owner decision 2026-12-10: "4 of 9", lib/idealClient.ts fitCountWords; a lookalike counts traits), never a chance of winning: a "fit" caption, its count in its name, and which match, which don't and which are not on file.
  const parts = read("app/post/ui3/parts.tsx");
  check("the fit ring: a fit caption, its name says what is on file, and its popover lists each criterion and the buying signals apart", /m-fit-cap">fit</.test(parts) && /fitCountWords\(\{ matched: f\.n, known: 1, asked: Math\.max\(f\.asked \?\? of, of\) \}\)/.test(parts) && /`\$\{f\.n\} of \$\{of\} traits match`/.test(parts) && /Not matched: /.test(parts) && /Not on file: /.test(parts) && /Buying signals/.test(parts) && /not a chance of winning/.test(parts) && /fit\.traits\.map/.test(parts) && /fit\.signals\.map/.test(parts));
  check("the member's own client shows its words where the ring would be", /if \(fit\.client\) return <ClientTag/.test(parts));
  // Changed (owner audit 2026-12-03): a fact not on file is not matched yet (the count is out of every criterion asked).
  check("the tooltip says a fact not on file is not matched yet, with no percentage", /not on file is not matched yet/i.test(FIT_TIP) && !/%|percent|of 7/.test(FIT_TIP));
  for (const f of ["app/post/ui3/Targets.tsx", "app/post/ui3/Company.tsx", "app/post/ui3/Crystal.tsx", "app/post/ui3/Home.tsx", "app/post/ui3/Network.tsx", "app/post/ui3/data.ts"]) check(`${f} no longer counts out of seven`, !/of 7|fit\.n >= \d/.test(read(f)));

  /* ---------- the acceptance test's findings (2026-11-25): one source, every surface agrees ---------- */
  {
    const M = await import("../app/post/ui3/model");
    type WR = import("../lib/paths/types").WarmRow;
    const wr = (x: Partial<WR>): WR => ({ id: "c1", name: "Open Co", facts: "", locked: false, fit: 2, fitWords: [], odds: "Low", hiringNow: false, ball: false, list: null, best: 40, way: "Good path", band: null, src: "fellow", via: "Through Tess", direct: false, person: null, people: [], fresh: null, zone: "go", x: 60, y: 60, onMap: true, plan: false, rank: 1, ...x }) as WR;
    // F7: one warm-path list and count; a locked company's way in is counted apart, the same in the count and the list.
    const wv = { rows: [wr({ id: "a", best: 70, odds: "Low", fit: 2, rank: 1 }), wr({ id: "b", best: 20, odds: "High", hiringNow: true, fit: 4, rank: 2 }), wr({ id: "c", locked: true, name: null, rank: 3 }), wr({ id: "d", src: "direct", via: "A cold note to their CEO", rank: 4 })] } as unknown as import("../lib/paths/types").WarmView;
    const wl = M.warmList(wv);
    check("F7: one warm list: locked companies and cold notes are not in it, and the count is its length", wl.map((r) => r.id).join() === "b,a" && M.lockedWarm(wv) === 1, wl.map((r) => r.id));
    // F4: the next move favours a company that needs the member (hiring, then odds, then fit) over a warmer path to a quiet one.
    check("F4: the next move is the company hiring for the member, ahead of a warmer path to one with no sign of need", wl[0].id === "b");
    // The sidebar reads the one layered number instead (rel21, lib/paths/types.ts warmPathsTotal): checked in test-warmpaths.
    for (const f of ["app/post/ui3/Home.tsx", "app/post/ui3/Warm.tsx"])
      check(`F7: ${f} reads the one warm list (warmList, or warmTotal built on it), never its own filter`, /warm(List|Total)\(/.test(read(f)) && !/rows\.filter\(isWarm\)|\.filter\(\(r\) => isWarm\(r\) && !r\.locked/.test(read(f)));
    // My Network's next move is gone (owner, 2026-12-11: Home has it); it still never filters warm paths its own way.
    check("F7: app/post/ui3/Network.tsx never filters warm paths its own way (its next move is Home's)", !/rows\.filter\(isWarm\)|\.filter\(\(r\) => isWarm\(r\) && !r\.locked/.test(read("app/post/ui3/Network.tsx")) && !/function NextMove\(/.test(read("app/post/ui3/Network.tsx")));
    // F19: the person the member knows who decides is never asked for an intro to themself.
    check("F19: someone in between: Ask Tess", M.askOf({ direct: false, hiringNow: true, src: "google" }, "Tess").l === "Ask Tess");
    check("F19: the member knows who decides: Write to them, never an intro", M.askOf({ direct: true, hiringNow: true, src: "linkedin" }, "Ana").l === "Write to Ana" && M.askOf({ direct: true, hiringNow: false, src: "google" }).l === "Write a note");
    check("F19: a cold note is Write to them", M.askOf({ direct: true, hiringNow: true, src: "direct" }, "Dana").l === "Write to Dana");
    const net = read("app/post/ui3/Network.tsx");
    check("F19: My Network's action for someone who decides is Write to them, and its menu never offers them an intro", /if \(x\.dm\) return x\.demand \? \{ \.\.\.write, k: "discuss" \} : write;/.test(net) && /a\.k !== "intro" && !\(x\.i && peerLine\(seatOfName\(x\.i, x\.p\.name\)\)\) && x\.demand && !x\.dm/.test(net));
    // F6: Crystal Ball's purple feed has no posted role; a row with only a role is not in it.
    const rows = [
      { id: "r1", kinds: ["role"], lines: ["New open role: VP Sales"], sigs: [{ kind: "role", line: "New open role: VP Sales" }], h: [0, 1] },
      { id: "r2", kinds: ["role", "adjacent"], lines: ["New open role: VP Sales", "Hired a fractional CFO 1 month ago"], notes: ["", "Medium"], sigs: [{ kind: "adjacent", line: "Hired a fractional CFO 1 month ago" }, { kind: "role", line: "New open role: VP Sales" }], h: [0, 1] },
      { id: "r3", kinds: ["adjacent"], lines: ["Hired a fractional CFO 2 months ago"] },
    ] as unknown as import("../lib/radar/types").RadarRow[];
    const pr = M.predicted(rows);
    check("F6: a row with only a posted role leaves the predicted feed; a mixed row keeps only its predicted signals", pr.map((r) => r.id).join() === "r2,r3" && pr[0].kinds.join() === "adjacent" && pr[0].lines.join() === "Hired a fractional CFO 1 month ago" && pr[0].notes!.join() === "Medium" && pr[0].sigs!.every((g) => g.kind !== "role") && pr[0].h === undefined, pr);
    check("F6: My Network reads Crystal Ball through predicted()", /predicted\(/.test(read("app/post/ui3/Network.tsx")));
    // Owner audit (2026-12-02): Crystal Ball's own page counts open roles, the strongest signal (and What Merlin watches with it).
    check("Crystal Ball's page lists open roles too, never stripped to Hiring now", !/predicted\(/.test(read("app/post/ui3/Crystal.tsx")));
    // F8: a locked company is described by its free facts.
    const lockedCo = { c: { hidden: true, shownName: null, name: "", cells: { industry: { s: "value", v: "Fintech" }, employees: { s: "value", v: "11–50" }, revenue: { s: "value", v: "$5M–$20M" }, hq: { s: "value", v: "Austin, TX" } } } } as never;
    check("F8: a locked company reads as its facts, never a bare Locked company", M.coTitle(lockedCo) === "A Fintech company" && M.coFacts(lockedCo) === "11–50 people · $5M–$20M · Austin, TX", [M.coTitle(lockedCo), M.coFacts(lockedCo)]);
    const home = read("app/post/ui3/Home.tsx");
    // Changed (the daily loop, owner Dec 21, 2026): Home's day names no locked company: "This company", with its free facts.
    check("F8: Home describes a locked pick by its facts, never by name", /name \?\? "This company"/.test(read("lib/dayList.ts")) && /facts: name \? null :/.test(read("lib/dayList.ts")) && /\{p\.facts (\?|&&)/.test(read("app/post/ui3/HomeLoop.tsx")));
    const cb = read("app/post/ui3/Crystal.tsx");
    // Changed (owner, 2026-12-11): the lanes are gone; the top rows and the cards still describe a locked company by its facts.
    check("F8: Crystal Ball's top rows and cards say a locked company's facts", /const name = row\.name \?\? coTitle\(i\)/.test(cb) && /coFacts\(i\)/.test(cb));
    // F9, F23, F5 on Crystal Ball.
    check("F9: Explore on Free's first move says it opens free (Open it free; Unlock free with the new Home)", /crystalButton\(c\.me, undefined, row\.id\)/.test(cb) && /c\.me\.crystal === "one" \? \(c\.me\.home4 \? "Unlock free" : cb\.label\) : CO_ACT_WORDS\.open/.test(cb));
    check("F23: no 'by how likely' anywhere in the new design", !/how likely/i.test(["Crystal.tsx", "Home.tsx", "Network.tsx", "Warm.tsx", "Targets.tsx", "Company.tsx"].map((f) => read(`app/post/ui3/${f}`)).join("\n")));
    check("F5: New this week is when a signal happened (its own day), never the day Merlin listed it", /fresh: \(row\.sigs \?\? \[\]\)\.some\(\(g\) => sigIsNew\(g, today\)\)/.test(cb) && !/fresh: !!row\.day/.test(cb) && !/whenLong/.test(cb));
    const co = read("app/post/ui3/Company.tsx");
    check("F5: the company's history says a hire or a posting once (Crystal Ball's same event skipped)", /\["departure", "gap", "adjacent", "rehire", "funding", "second-raise", "seat", "tenure"\]\.includes\(g\.kind\) \|\| \(g\.kind === "role" && posted\.has/.test(read("app/post/ui3/company/Cards.tsx")));
    // F17: one hiring count: the card, the chip, the tile and Opportunities read TRow.hire (the member's function).
    const tg = read("app/post/ui3/Targets.tsx");
    check("F17: Who's hiring for my expertise, the Hiring now chip and the tile all count TRow.hire", /k: "hiring", l: "Hiring now", ic: "brief", f: \(r\) => r\.hire/.test(tg) && /hiring: hiringOf\(infos, me\)\.companies/.test(read("app/post/ui3/targetsModel.ts")) && /counts\?\.hiring/.test(tg) && /tile === "hiring"\) xs = xs\.filter\(\(r\) => r\.hire\)/.test(read("app/post/ui3/targetsModel.ts")));
    check("F17: Opportunities put hiring in the member's function first", /Number\(b\.hire\) - Number\(a\.hire\)/.test(read("app/post/ui3/targetsModel.ts")));
    // F1 in the pages: the band only from RouteLink.rel; F28 headline; F32 one fellow count; F33 who you know.
    const wp = read("app/post/ui3/Warm.tsx");
    check("F1: Warm Paths says a band only from rel, else how the two are connected (the relationship map, 2026-12-13: its strength chip reads rel only, never band)", (((/l0\.rel \?/.test(wp) || (/howWords\(route\?\.links\[0\]\)/.test(wp) && /l\.rel \? `\$\{l\.rel\} relationship/.test(read("app/post/ui3/model.ts")))) && !/\.band\} relationship/.test(wp) && /\{l\.rel && \(/.test(wp)) || (/<RelMap/.test(wp) && !/\.band\} relationship/.test(wp) && /l0\.rel === "Strong" \|\| l0\.rel === "Good"/.test(read("app/post/ui3/relmapModel.ts")) && !/\.band\b/.test(read("app/post/ui3/relmapModel.ts") + read("app/post/ui3/RelMap.tsx")))));
    // Changed (Dec 24, 2026): the relationship graph is gone. No page drew it since the relationship map took its place (relmapModel.ts, above).
    check("F1: no second graph of the same people is left", !existsSync(path.join(root, "app/post/ui3/Graph.tsx")) && !/\.gr-/.test(read("app/post/ui3/pages.css")));
    check("F28: the headline never reads 'the company at <company>', and a cold route is not 'closer than you think'", !/"the company" :/.test(wp) && /cold \? "Start with a direct note\."/.test(wp));
    check("F32: My Network's card, chip and line count fellow fractionals one way", /fellow: !!p\.member,/.test(net) && /k: "member", l: "Fellow fractionals", f: \(x\) => x\.fellow/.test(net) && !/plural\(warm\.directory/.test(net));
    check("F33: the company page never calls a fellow fractional someone the member knows", /r\.src === "fellow" \? n\.sub \?\? "A fellow fractional" : wayLine\(r\)/.test(read("app/post/ui3/company/pageModel.ts")) && !/Nobody yet, but you're connected/.test(co));
  }

  /* ---------- Phase 2 (p2nav): navigation, Plan and billing, Import contacts, Crystal Ball's scale, Companies, Warm Paths ---------- */
  {
    const ng = await import("../app/post/ui3/navGroups");
    const { ui3Current } = await import("../app/post/ui3/current");
    const G = ng.UI3_GROUP_KEYS;
    // 1. Seats, Hiring now, People and Rate benchmarks are in the sidebar under Find; Your seats under Work; the gear keeps settings and the account.
    check("P2.1 People and Seats are views of Companies, Role posted Crystal Ball's, Rate benchmarks Pipeline's (owner, Dec 22, 2026)", ng.PARENT.people === "companies" && ng.PARENT.engagements === "companies" && ng.PARENT.hiring === "radar" && ng.PARENT.rates === "pipeline", ng.PARENT);
    check("P2.1 Your seats lives in Settings, with Evidence Bank, Workflows and Agent access", ["yourseats", "evidence", "alerts", "agent"].every((k) => ng.PARENT[k] === "settings"));
    check("P2.1 the gear keeps account items only: Plan and credits, Settings, Pilot metrics; Find is retired (owner 2026-12-15)", G.more.join(",") === "plan,settings,metrics" && !(G.main as readonly string[]).includes("find") && (G.work as readonly string[]).includes("contracts"), G.more);
    check("P2.1 every item is in one place only", ((all) => all.length === new Set(all).size)([...G.main, ...G.work, ...G.more, ...Object.keys(ng.PARENT)]));
    check("P2.1 labels are the pages' titles", ng.UI3_LABEL.engagements === "Seats" && ng.UI3_LABEL.hiring === "Role posted" && ng.UI3_LABEL.people === "People" && ng.UI3_LABEL.rates === "Rate benchmarks" && ng.UI3_LABEL.yourseats === "Your seats" && ng.UI3_LABEL.alerts === "Workflows" && ng.UI3_LABEL.billing === "Plan and billing" && ng.UI3_LABEL.credits === "Credits and usage");
    check("P2.1 the sidebar marks Your seats and Plan and billing on their own pages, Seats and Hiring now on the table", ui3Current("seats", "companies", "all", false, "engagements") === "yourseats" && ui3Current("billing", "companies", "all", false, "credits") === "billing" && ui3Current("table", "engagements", "all", false, "engagements") === "engagements" && ui3Current("table", "engagements", "hiring", false, "hiring") === "hiring" && ui3Current("rates", "companies", "all", false, "rates") === "rates");
    // Audit 2026-12-09: the top bar's search.
    const tpSrc = read("app/post/TradingPost.tsx");
    check("search: a company opened from the top bar's search sits under Companies, never under the page the member was on", ui3Current("today", "companies", "all", true, null, null) === "companies" && ui3Current("today", "companies", "all", true, null, "today") === "today" && /openCompany\(id, key, true\);/.test(tpSrc) && /RecordPage && drawer && !drawer\.searched \? \(drawer\.over \?\? drawer\.returnTo \?\? null\) : null/.test(tpSrc));
    check("search: words typed and never searched leave the box when the member moves on", /const placeKey = `\$\{onScreen\}\|\$\{drawer\?\.id \?\? ""\}\|\$\{tab\}\|\$\{recordType\}`;/.test(tpSrc) && /if \(!drawer\) setGq\(query\);/.test(tpSrc));
    const cur9 = await import("../app/post/ui3/current");
    check("search: the browser tab names an open company as its page does (the trial names a locked one), and says Locked company only for one with no name to show", cur9.recordTitle({ hidden: false, name: "Quill" }) === "Quill" && cur9.recordTitle({ hidden: true, shownName: "Quill", name: "" }) === "Quill" && cur9.recordTitle({ hidden: true, name: "" }) === "Locked company" && /recordOpen && drawerInfo \? recordTitle\(drawerInfo\.c\) :/.test(tpSrc));
    check("search: the top bar's box keeps room for its own words", /\.ui3 \.m-top \.m-search \{ min-width: min\(348px, 46vw\); \}/.test(read("app/post/ui3/fixes.css")));
    // Audit 2026-12-09: layout.
    const fx = read("app/post/ui3/fixes.css");
    const ppl = read("app/post/people/People.tsx");
    check("audit: People on a phone with nobody to list says so and offers the same ways on as a wide screen", /const emptyList = \(/.test(ppl) && (ppl.match(/\bemptyList\b/g) ?? []).length === 3 && /!listed\.length \? \(\s*<>\s*\{emptyList\}[\s\S]{0,200}<ConnectPanel variant="inline"/.test(ppl));
    check("audit: Workflows' Made for you wraps under a long name", /\.ui3 \.w3-wf \.al-name-l \{ flex-wrap: wrap; row-gap: 2px; \}/.test(fx));
    check("audit: on a phone the floating add button has room under Seats and Hiring now", /\.tp-app\.tp-navbar :is\(\.sp-phone, \.hn-phone\):has\(> \.tp-fab\) \{ padding-bottom: calc\(80px \+ env\(safe-area-inset-bottom\)\); \}/.test(fx) && /\.tp-app\.tp-navbar \.tp-main-page\.wb-host:has\(> \.tp-fab\) \{ padding-bottom: calc\(80px \+ env\(safe-area-inset-bottom\)\) !important; \}/.test(fx));
    check("audit: People, Seats, Hiring now, Your seats and the full table take the page's gutter (the checkbox column is never cut at the sidebar), and the name none of its own", /\.tp-app\.ui3 \.tp-main-page\.lt\.wb-host:not\(\.u3p\) \{ padding-left: var\(--m-sp-5\) !important; padding-right: var\(--m-sp-5\) !important; \}/.test(fx) && /\.tp-app\.ui3\.tp-phone \.tp-main-page\.lt\.wb-host:not\(\.u3p\),[^{]*\{ padding-left: var\(--m-sp-2\) !important; padding-right: var\(--m-sp-2\) !important; \}/.test(fx) && /\.wb-host:not\(\.u3p\) \.lt-title-own \{ padding-left: 0; padding-right: 0; \}/.test(fx));
    check("audit: Hiring now says its name on a phone, and Your seats says it once", /<p className="hn2-eyebrow">Hiring now<\/p>\s*<h1 className="hn2-h1"/.test(read("app/post/hiring/HiringNow.tsx")) && /\{tab !== "mine" && <h1 className="lt-title lt-title-own">Seats/.test(read("app/post/seatsPage/SeatsPage.tsx")));
    check("audit: on a phone a dialog's round buttons, a company's Watch and Share, and set-up's chips are 44 by 44", /\.tp-app\.ui3\.tp-phone \.m-sheet button\.m-iconbtn, \.tp-app\.ui3\.tp-phone \[role="dialog"\] button\.m-iconbtn, \.tp-app\.ui3\.tp-phone \.cv-sec button\.m-iconbtn \{ width: 44px; height: 44px; min-width: 44px; \}/.test(fx) && /@media \(max-width: 720px\) \{\s*\.as-pick \{ min-height: 44px; \}/.test(read("app/onboard/auto.css")));
    const shell = read("app/post/ui3/Shell.tsx");
    check("P2.1 the shell draws its groups from UI3_GROUP_KEYS (sidebar and gear), and More from PHONE_MORE", /group\(UI3_GROUP_KEYS\.main\)/.test(shell) && /group\(UI3_GROUP_KEYS\.work\)/.test(shell) && /group\(UI3_GROUP_KEYS\.more\)/.test(shell) && /PHONE_MORE\.map/.test(shell));
    check("P2.1 the phone keeps four tabs and More: Pipeline takes Pods' place (owner, Dec 22, 2026)", ng.PHONE_TABS.join() === "today,radar,companies,pipeline" && ["warm", "messages", "pods", "settings"].every((k) => ng.PHONE_MORE.some((x) => x.keys.includes(k))));
    check("P2.1 Plan and billing is listed only while billing is live", /if \(key === "billing" && !billing\) return null/.test(shell) && /useUi3Groups\(p\.nav2 \?\? \[\], p\.current \?\? null, hrefOf, !!c\.me\.plan, !!c\.me\.cases\)/.test(read("app/post/ui3/Frame.tsx")));
    const tp = read("app/post/TradingPost.tsx");
    check("P2.1 the tab and breadcrumb say Workflows at ?p=alerts, Plan and billing at ?p=billing (the URLs unchanged)", /UI3_TITLE: Partial<Record<Page, string>> = \{ alerts: "Workflows"/.test(tp) && /billing: "Plan and billing", pipeline: "Pipeline"/.test(tp) && /onScreen !== "billing"/.test(tp));
    check("P2.1 one name for saving a view with its alert: Save as alert (the box and the buttons), and Save view for one no email can follow", /title=\{plain \? "Save view" : existing \? "Your alert" : "Save as alert"\}/.test(read("app/post/Hunt.tsx")) && !/"Save this view"/.test(read("app/post/Hunt.tsx") + tp) && /\{currentView \? "Your alert" : "Save as alert"\}/.test(tp));
    // 2. Plan and billing is its own page; Credits and usage stays separate; Settings › Plan links to it.
    const cu = read("app/post/credits/CreditsUsage.tsx");
    check("P2.2 ?p=billing draws Plan and billing (the plans, not the credits tabs)", /const billingPage = page === "billing" && !!plan/.test(cu) && /if \(billingPage\)\s*return \(\s*<div className="cnu-page cnu-billing" data-page="billing">[\s\S]{0,400}\{plansPanel\}/.test(cu));
    check("P2.2 Credits and usage has no Plans tab, and its plan buttons open Plan and billing", /const tabs = CREDIT_TABS\.filter\(\(t\) => t !== "plans"\)/.test(cu) && !/setTab\("plans"\)/.test(cu) && /const toBilling = \(\) => c\.openPage\("billing"\)/.test(cu));
    check("P2.2 Settings › Plan: a Plan and billing button, and its note points there", /c\.openPage\("billing"\)\}>\s*Plan and billing/.test(read("app/post/settings/SettingsPage.tsx")) && /Changing, pausing or ending it is in Plan and billing\./.test(read("app/post/settings/SettingsPage.tsx")));
    // 3. Import contacts: a picker of three, started in place.
    const im = await import("../app/post/ui3/importModel");
    check("P2.3 the picker's three: Google, LinkedIn file, Contacts file", im.IMPORT_SOURCES.map((x) => x.name).join(",") === "Google,LinkedIn file,Contacts file");
    const st = { googleOn: true, googleReady: true, googleConnected: false, li: { rows: 3, matched: 2 }, csv: null };
    check("P2.3 each row says what it holds now", im.importStatus("linkedin", st) === "3 LinkedIn connections, 2 at companies on Merlin" && im.importStatus("csv", st) === "Any list with a name and a company, like a Google Contacts CSV" && im.importStatus("google", st) === "Contacts and calendar, read-only" && im.importStatus("google", { ...st, googleConnected: true }) === "Connected" && im.importStatus("google", { ...st, googleOn: false }) === "Not on for Merlin yet");
    const nw = read("app/post/ui3/Network.tsx");
    const ip = read("app/post/ui3/ImportPicker.tsx");
    // Owner audit 2026-12-03: the empty list with no filter on has its own Import contacts too (three in all), each the picker.
    check("P2.3 Warm Paths' Connect actions open the picker, never the Settings table", !/openPage\("settings"\)/.test(nw) && (nw.match(/setImporting\(true\)/g) ?? []).length >= 2 && /<ImportPicker onClose=/.test(nw) && /start=\{importing === true \? undefined : importing\}/.test(nw));
    // Tester report 2026-12-12: the dialog's title follows the source on screen, and Google's own panel names the CSV route.
    const cpSrc = read("app/post/network/ConnectPanel.tsx");
    check("P2.3 the picked dialog titles itself by the source shown, so a CSV never reads LinkedIn file", /IMPORT_SOURCES\.find\(\(x\) => x\.k === \(shown \?\? pick\)\)/.test(ip) && /onSource=\{setShown\}/.test(ip) && /const setSrc = \(k: SourceKey\) => \(setSrcNow\(k\), onSource\?\.\(k\)\)/.test(cpSrc));
    check("P2.3 Google's panel offers Or upload a Google Contacts CSV, which switches to the contacts file", /GOOGLE_CSV_WORDS = "Or upload a Google Contacts CSV"/.test(cpSrc) && /<GoogleAct google=\{google\} onCsv=\{\(\) => setSrc\("csv"\)\} \/>/.test(cpSrc));
    check("P2.3 a pick starts in place: Google's one pop-up, a file's picker in the panel, or that exact Settings row", /return startGoogle\(\)/.test(ip) && /<ConnectPanel key=\{pick\} start=\{pick\} variant="inline" autoPick=\{pick !== "google"\}/.test(ip) && /openSettings\(c\.openPage, "conn", k\)/.test(ip));
    // 8. Warm Paths before any import: seat-holder routes first; its Import contacts is the same picker.
    const wp = read("app/post/ui3/Warm.tsx");
    check("P2.8 Warm Paths' Import contacts is the picker too (its first view, Network.tsx WarmHome, draws it)", !/openPage\("settings"\)/.test(wp) && /<WarmHome\b/.test(wp) && /<ImportPicker onClose=/.test(nw));
    check("P2.8 before any import it lists the past fractionals Merlin knows", /beforeImportWays\(fits\.map\(\(r\) => r\.i\), myFn, 5\)/.test(wp) && /data-past-routes/.test(wp) && (/!rows\.length && !id && (!lockedN && )?pastRoutes\.length > 0/.test(wp) || /!lockedN && pastRoutes\.length > 0/.test(wp) && /\{noPaths && past\}/.test(nw)));
    // 5. Crystal Ball: one scale, Today means today, no stray period, a date said once.
    const rt = await import("../lib/radar/types");
    const cm = await import("../app/post/crystal/crystalModel");
    // The messaging audit (2026-12-06, item 4): the one scale is "Likely: High / Medium / Low".
    check("P2.5 the legend, word for word", rt.STRENGTH_LEGEND === "Likely: High, soon. Medium, signs adding up. Low, one sign so far." && read("app/post/ui3/Crystal.tsx").includes("{STRENGTH_LEGEND}</span>"));
    check("P2.5 one scale: High, Medium, Low, said \"Likely: High\"", rt.STRENGTH_WORD.High === "High" && rt.STRENGTH_WORD.Medium === "Medium" && rt.STRENGTH_WORD.Low === "Low" && rt.likelyWord("Medium") === "Likely: Medium" && cm.strengthOf({ band: "Medium", sigs: [] }, "2026-12-02").word === "Medium");
    check("P2.5 the chip and the old table say the one scale, never likelihood", /\{LIKELIHOOD_WORD\[band\]\}/.test(read("app/ui/system.tsx")) && !/\$\{band\} likelihood/.test(read("app/ui/system.tsx")) && /You get an email when a High or Medium company moves\./.test(read("app/post/crystal/CrystalBall.tsx")) && !/Hiring odds/.test(read("app/post/network/Ways.tsx")));
    check("P2.5 emails too: no 'likelihood', the scale's word", !/likelihood</.test(read("lib/radar/format.ts")) && /likelyWord\(c\.band\)/.test(read("lib/radar/format.ts")));
    check("P2.5 no stray period in front of a row's line", cm.sigLine(". Hired a fractional CFO", "") === "Hired a fractional CFO" && cm.sigLine("· Raised $4M", "Nov 20") === "Raised $4M, Nov 20" && cm.sigParts(". Hired a fractional CFO · why").what === "Hired a fractional CFO");
    check("P2.5 a date reads once, capitalised", cm.sigLine("Hired a fractional Marketing leader in Jun 2026", "Jun 1") === "Hired a fractional Marketing leader in Jun 2026" && cm.sigLine("New open role: Fractional CFO", "Jun 1") === "New open role: Fractional CFO, Jun 1" && cm.sigLine("New open role: Fractional CFO", "Today") === "New open role: Fractional CFO, today");
    const day = "2026-12-02";
    const tr = [{ id: "a", sigs: [{ at: day }] }, { id: "b", sigs: [{ at: "2026-06-01" }] }];
    check("P2.5 Today shows only today's signals", cm.todayOnly(tr, day).rows.map((r) => r.id).join() === "a" && !cm.todayOnly(tr, day).none);
    check("P2.5 with none today: the latest, and it says so", cm.todayOnly([tr[1]], day).rows.length === 1 && cm.todayOnly([tr[1]], day).none && rt.NO_SIGNALS_TODAY === "No new signals today. These are the latest." && /\{NO_SIGNALS_TODAY\}/.test(read("app/post/ui3/Crystal.tsx")) && /view\?\.range === "today" \? todayOnly/.test(read("app/post/ui3/Crystal.tsx")));
    // 7. Companies: an opened company keeps its row, marked; Open free is one request.
    const md = await import("../app/post/ui3/model");
    const L = ["a", "b", "c", "d"].map((id) => ({ id }));
    const resorted = [L[1], L[2], L[3], L[0]];
    check("P2.7 an opened company keeps its row after the list sorts again", md.keepPlace(resorted, (r) => r.id, new Map([["a", 0]])).map((r) => r.id).join("") === "abcd" && md.keepPlace(resorted, (r) => r.id, new Map()).map((r) => r.id).join("") === "bcda");
    const tg = read("app/post/ui3/Targets.tsx");
    check("P2.7 it is marked, and Open free is disabled after one click (one request, one toast)", /tg-opened/.test(tg) && /disabled=\{opening\}/.test(tg) && /if \(opening\) return;/.test(tg) && /\.u3p \.m-tr\.tg-opened/.test(read("app/post/ui3/pages.css")));
    // 8. One route a person; the step plan.
    const rs = [
      { between: 0, type: "Direct connection", nodes: [{ label: "You" }, { label: "Dana Reyes" }] },
      { between: 0, type: "Direct outreach", nodes: [{ label: "You" }, { label: "Dana Reyes" }] },
      { between: 1, type: "Warm intro", nodes: [{ label: "You" }, { label: "Casey" }, { label: "Dana Reyes" }] },
    ];
    check("P2.8 no duplicate routes: Direct connection and Direct outreach to the same person are one", md.oneRoutePerTarget(rs).map((r) => r.type).join(",") === "Direct connection,Warm intro");
    check("P2.8 Warm Paths drops the duplicate; the company page lists each person once (peopleRows)", /oneRoutePerTarget\(way\.data\?\.routes \?\? \[\]\)/.test(wp) && /const had = by\.get\(k\)/.test(read("app/post/ui3/company/pageModel.ts")));
    const ways = read("lib/paths/ways.ts");
    check("P2.8 the step plan, word for word", /DIRECT_PLAN = \["Send the note today", "Follow up in 3 business days", "No reply\? Ask their past fractional"\]/.test(ways) && !/You send \$\{t\} a short note/.test(ways));
  }

  /* ---------- the copy ---------- */
  const files = [...readdirSync(path.join(root, "app/post/ui3")).filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => `app/post/ui3/${f}`), "lib/ui3.ts"];
  for (const f of files) {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // Words a member reads: string literals and JSX text.
    const strings = [...src.matchAll(/"([^"\\\n]{3,})"|`([^`]{3,})`|>([^<>{}\n]{3,})</g)].map((m) => m[1] ?? m[2] ?? m[3]).filter((s) => /[A-Za-z]{3}/.test(s) && !/^[a-z0-9-]+$/.test(s) && !/^(m|u3|ui3|wp|nw|cv|tg|op|lk|gr|rv|tm|fc|h)-/.test(s));
    const words = strings.join("\n");
    check(`${f}: no em dashes`, !/—/.test(words));
    const ai = words.match(/\b(insights?|leverag\w*|seamless\w*|empower\w*|actionable|unlock(s|ed|ing)? (your|the power|potential))\b/gi);
    check(`${f}: no AI words`, !ai, ai);
    const pct = words.split("\n").filter((s) => /\d\s?%|\bpercent/i.test(s) && !/^(\d+%|calc|translate|[\d. ]+%)/.test(s.trim()) && !/width|height|translate|calc\(/.test(s));
    check(`${f}: no percentages`, pct.length === 0, pct);
  }
}

try {
  await main();
} catch (e) {
  failures++;
  console.log("FAIL threw:", e);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
