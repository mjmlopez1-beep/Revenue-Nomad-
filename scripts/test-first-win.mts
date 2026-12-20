/**
 * Checks of First win (PMF F1: lib/firstWin.ts, lib/firstWinView.ts, app/api/firstwin, app/post/ui3/FirstWin.tsx).
 *
 *   npx tsx scripts/test-first-win.mts                         in process on made-up companies (no server, no seed)
 *   BASE=http://localhost:PORT SEED_FILE=<made-up seed> ...    also over HTTP as the journey's made-up members, and in
 *                                                              Chromium at 390 and 1440 (FW_SHOTS=<dir> keeps screenshots)
 *
 * Covered: each of the five counts traced to its company list; the headline is the count of DISTINCT companies, never the
 * sum; a row at zero is left out; the ideal client limits (industry, size, revenue ceiling); the member's own clients,
 * hidden companies and firms never count; every state (found some, fewer than 3, none, no network); the one next step and
 * its payoff said before the ask; the three best by the opportunity order; Free's three best opened in full once, and a
 * locked company described, never named; the reveal running again on a new source; the reveal worked out fast; the copy
 * rules; the card at 390 px with nothing past the screen's edge. Every company and person is made up.
 */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import {
  firstWin,
  fwEligible,
  fwNewSource,
  fwSourceKeys,
  fwStep,
  stepPayoff,
  FW_HOW,
  FW_NONE_HEAD,
  FW_ROWS,
  FW_SHOW,
  FW_TAB,
  FW_WORKING,
  type FwCo,
  type FwIn,
  type FwSources,
  type FirstWin,
} from "../lib/firstWin";
import { EM_DASH, AI_WORD, TOOL_WORDS, TIRED } from "./copyRules.mts";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

/* ---------- made-up companies ---------- */
const ICP = {
  industries: ["SaaS"],
  employees: ["11–50", "51–200"],
  revenue: ["$5M–$20M"],
  countries: [],
};
const FIT = {
  industries: ["SaaS"],
  employees: ["11–50"],
  revenue: ["$5M–$20M"],
};
const co = (id: string, o: Partial<FwCo> = {}): FwCo => ({
  id,
  open: true,
  facts: FIT,
  hired: false,
  need: null,
  first: false,
  people: false,
  ...o,
});
const COS: FwCo[] = [
  co("c_alder", { hired: true, need: "role", people: true }), // hired, need, know
  co("c_birch", { need: "first", first: true, people: true }), // need, know, decide
  co("c_cedar", { open: false }), // peers only (locked)
  co("c_dune", {
    facts: {
      industries: ["Retail"],
      employees: ["11–50"],
      revenue: ["$5M–$20M"],
    },
    hired: true,
    need: "role",
  }), // outside the industry
  co("c_elm", { hired: true, need: "role" }), // the member's own client
  co("c_fir", { hired: true, firm: true }), // a fractional firm
  co("c_gale", { hired: true }), // hidden by the member
  co("c_hazel", { people: true }), // fits, no signal at all
  co("c_iris", {
    facts: { industries: ["SaaS"], employees: ["11–50"], revenue: ["$100M+"] },
    hired: true,
    need: "ended",
  }), // over the revenue ceiling
  co("c_juniper", {
    facts: {
      industries: ["SaaS"],
      employees: ["1,001+"],
      revenue: ["$5M–$20M"],
    },
    hired: true,
  }), // outside the size
  co("c_kiwi", { facts: {}, hired: true }), // nothing on file: no limit says yes
];
const ALL_ON: FwSources = {
  google: true,
  linkedin: true,
  csv: false,
  peers: true,
  seats: true,
  invited: true,
};
const base = (o: Partial<FwIn> = {}): FwIn => ({
  fn: "Sales",
  icp: ICP,
  cos: COS,
  own: new Set(["c_elm"]),
  hidden: new Set(["c_gale"]),
  know: new Map([
    ["c_alder", 2],
    ["c_birch", 1],
    ["c_dune", 4],
    ["c_elm", 3],
    ["c_hazel", 0],
  ]),
  decide: new Map([
    ["c_alder", 1],
    ["c_birch", 1],
    ["c_dune", 2],
  ]),
  peers: new Set(["c_cedar", "c_elm", "c_dune"]),
  sources: ALL_ON,
  seats: [{ industry: "SaaS", size: "11–50" }],
  ...o,
});
const rowIds = (fw: FirstWin, k: string) => fw.rows.find((r) => r.key === k)?.ids ?? [];
const has = (fw: FirstWin, k: string) => fw.rows.some((r) => r.key === k);

/* ---------- every count traces to its list ---------- */
const fw = firstWin(base());
check(
  "hired: the companies that hired a fractional Sales before, inside the limits",
  JSON.stringify(rowIds(fw, "hired")) === JSON.stringify(["c_alder"]),
  rowIds(fw, "hired"),
);
check("need: a live need (open role, first hire)", JSON.stringify(rowIds(fw, "need")) === JSON.stringify(["c_alder", "c_birch"]), rowIds(fw, "need"));
check("know: someone the member knows works there", JSON.stringify(rowIds(fw, "know")) === JSON.stringify(["c_alder", "c_birch"]), rowIds(fw, "know"));
check(
  "decide: who decides, at a company building the function for the first time",
  JSON.stringify(rowIds(fw, "decide")) === JSON.stringify(["c_birch"]),
  rowIds(fw, "decide"),
);
check("peers: reachable through a fractional on Merlin", JSON.stringify(rowIds(fw, "peers")) === JSON.stringify(["c_cedar"]), rowIds(fw, "peers"));
check(
  "each row's count is its list's length, said in its words",
  fw.rows.every((r) => r.text.startsWith(r.ids.length.toLocaleString("en-US")) || /^\d[\d,]* people you know work at /.test(r.text)),
  fw.rows.map((r) => r.text),
);
check(
  "know: the people count is the people behind the row",
  fw.rows.find((r) => r.key === "know")?.people === 3,
  fw.rows.find((r) => r.key === "know"),
);
check(
  "know: people and companies both said when they differ",
  fw.rows.find((r) => r.key === "know")?.text === "3 people you know work at 2 of them",
  fw.rows.find((r) => r.key === "know")?.text,
);

/* ---------- the headline is distinct, never the sum ---------- */
const sum = fw.rows.reduce((a, r) => a + r.ids.length, 0);
check(
  "headline: distinct companies across the rows",
  fw.headline === 3 && JSON.stringify([...fw.ids].sort()) === JSON.stringify(["c_alder", "c_birch", "c_cedar"]),
  { h: fw.headline, ids: fw.ids },
);
check("headline: never the sum of the rows", sum === 7 && fw.headline !== sum, {
  sum,
  h: fw.headline,
});
check("headline === ids.length, and every id is in a row", fw.headline === fw.ids.length && fw.ids.every((id) => fw.rows.some((r) => r.ids.includes(id))));
check('state "some" with three or more: the headline in words', fw.state === "some" && fw.head === "3 openings sit in the network you already have.", [
  fw.state,
  fw.head,
]);

/* ---------- limits, own clients, hidden, firms ---------- */
const counted = new Set(fw.rows.flatMap((r) => r.ids));
check("outside the ideal client's industry: never counted", !counted.has("c_dune"));
check("over the revenue ceiling: never counted", !counted.has("c_iris"));
check("outside the size limit: never counted", !counted.has("c_juniper"));
check("nothing on file to say it fits: never counted (never round up)", !counted.has("c_kiwi"));
check("the member's own client: never counted, in any row", !counted.has("c_elm"));
check("a company the member hid: never counted", !counted.has("c_gale"));
check("a fractional firm: never counted", !counted.has("c_fir"));
check(
  "fwEligible says the same",
  fwEligible(base(), COS[0]) && !fwEligible(base(), COS[3]) && !fwEligible(base(), COS[4]) && !fwEligible(base(), COS[5]) && !fwEligible(base(), COS[8]),
);
const blank = firstWin(base({ icp: { industries: [], employees: [], revenue: [], countries: [] } }));
check(
  "no ideal client: the function scopes it, every company fits",
  rowIds(blank, "hired").length === 5 && !rowIds(blank, "hired").includes("c_elm") && !rowIds(blank, "hired").includes("c_fir"),
  rowIds(blank, "hired"),
);
const unscoped = firstWin(base({ fn: null, icp: null }));
check(
  "no function and no ideal client: nothing counted (never a whole-table total)",
  unscoped.headline === 0 && unscoped.rows.length === 0 && unscoped.state === "none" && unscoped.step?.key === "fn",
  unscoped,
);

/* ---------- zero rows hidden ---------- */
const noPeers = firstWin(base({ peers: new Set() }));
check(
  "a row at zero is left out",
  !has(noPeers, "peers") && noPeers.rows.every((r) => r.ids.length > 0),
  noPeers.rows.map((r) => r.key),
);
check("rows keep the one order", fw.rows.map((r) => r.key).join(",") === FW_ROWS.filter((k) => has(fw, k)).join(","));

/* ---------- every state ---------- */
const few = firstWin(base({ cos: [COS[0], COS[4]], peers: new Set() }));
check('fewer than 3: state "few", the ones found', few.state === "few" && few.headline === 1 && few.best.length === 1, few);
check("fewer than 3: the one step most likely to add more", !!few.step, few.step);
const none = firstWin(base({ cos: [COS[7]], know: new Map(), decide: new Map(), peers: new Set() }));
check(
  'none: no count, "Merlin needs one more thing"',
  none.state === "none" && none.headline === 0 && none.head === FW_NONE_HEAD && !/\d/.test(none.head),
  none,
);
check("none: the single best next step", !!none.step);
const OFF: FwSources = {
  google: false,
  linkedin: false,
  csv: false,
  peers: false,
  seats: false,
  invited: false,
};
const fit = firstWin(base({ sources: OFF }));
check('no network: state "fit", companies that fit', fit.state === "fit" && /fit your Sales practice\.$/.test(fit.head), [fit.state, fit.head]);
check(
  "no network: only the function and ideal client rows",
  fit.rows.every((r) => r.key === "hired" || r.key === "need") && fit.rows.length === 2,
  fit.rows.map((r) => r.key),
);
check(
  "no network: the connect step is the main button (the LinkedIn file first)",
  fit.step?.key === "linkedin" && fit.step.head === "Upload your LinkedIn connections file",
  fit.step,
);
check("no network: says to connect", fit.line === "Connect your network to see who you know there.", fit.line);

/* ---------- steps and their payoffs, before the ask ---------- */
check(
  "step order: function, ideal client, file, Google, seats, invite",
  [
    fwStep(base({ fn: null }))?.key,
    fwStep(base({ icp: null }))?.key,
    fwStep(base({ sources: OFF }))?.key,
    fwStep(base({ sources: { ...OFF, linkedin: true } }))?.key,
    fwStep(base({ sources: { ...OFF, linkedin: true, google: true } }))?.key,
    fwStep(base({ sources: { ...OFF, linkedin: true, google: true, seats: true } }))?.key,
    fwStep(base())?.key ?? null,
  ].join(",") === "fn,icp,linkedin,google,seats,invite,",
  "order",
);
const pay = (k: Parameters<typeof stepPayoff>[1], x = base()) => stepPayoff(x, k);
check("payoff, function: companies that hired that function as a fractional", pay("fn") === "5 companies hired a fractional Sales before.", pay("fn"));
check("payoff, ideal client: companies that match", pay("icp") === "4 companies match your ideal client.", pay("icp"));
check("payoff, seats: companies like the ones you served", pay("seats") === "4 companies look like the ones you served.", pay("seats"));
check(
  "payoff, LinkedIn file: matching companies with people on record",
  pay("linkedin") === "3 matching companies have people on record. See who you know.",
  pay("linkedin"),
);
check(
  "payoff, Google: people you know at matching companies",
  pay("google") === "3 people you know at matching companies. See which ties are strong.",
  pay("google"),
);
check("payoff, invite: matching companies with no warm path yet", pay("invite") === "1 matching company has no warm path yet.", pay("invite"));
check("a payoff is never a zero", stepPayoff(base({ cos: [COS[4]] }), "linkedin") === null);

/* ---------- the three best ---------- */
const order = new Map([
  ["c_cedar", 900],
  ["c_birch", 500],
  ["c_alder", 100],
]);
check(
  "best: by the opportunity order first",
  JSON.stringify(firstWin(base({ order })).best) === JSON.stringify(["c_cedar", "c_birch", "c_alder"]),
  firstWin(base({ order })).best,
);
check("best: with no order, the company in most rows first", fw.best[0] === "c_alder" || fw.best[0] === "c_birch", fw.best);
check("best: at most 3, all counted", fw.best.length <= 3 && fw.best.every((id) => fw.ids.includes(id)));

/* ---------- reruns on a new source ---------- */
check("sources: one signature", JSON.stringify(fwSourceKeys(ALL_ON)) === JSON.stringify(["google", "linkedin", "peers"]));
check(
  "a new source since it was seen: shows again",
  fwNewSource(["google", "linkedin"], ["google"]) && !fwNewSource(["google"], ["google", "linkedin"]) && fwNewSource(["google"], null),
);
const before = firstWin(base({ sources: OFF }));
const after = firstWin(base({ sources: { ...OFF, linkedin: true } }));
check(
  "connecting a file reruns the reveal with the network rows",
  before.state === "fit" && after.state !== "fit" && after.rows.some((r) => r.key === "know"),
  [before.state, after.state],
);

/* ---------- fast ---------- */
const many: FwCo[] = Array.from({ length: 20000 }, (_, k) =>
  co(`c_${k}`, {
    hired: k % 3 === 0,
    need: k % 7 === 0 ? "role" : null,
    first: k % 11 === 0,
  }),
);
const t0 = performance.now();
const big = firstWin(
  base({
    cos: many,
    know: new Map(many.filter((_, k) => k % 5 === 0).map((c) => [c.id, 1])),
    decide: new Map(),
    peers: new Set(many.filter((_, k) => k % 13 === 0).map((c) => c.id)),
  }),
);
const ms = performance.now() - t0;
check("20,000 companies worked out in under 600 ms", ms < 600, ms);
check("20,000 companies: still distinct", big.headline === new Set(big.rows.flatMap((r) => r.ids)).size);

/* ---------- copy rules ---------- */
const words: string[] = [FW_HOW, FW_NONE_HEAD, FW_SHOW, FW_TAB, FW_WORKING];
for (const f of [fw, few, none, fit, blank, after])
  words.push(f.head, f.line ?? "", ...f.rows.map((r) => r.text), f.step?.head ?? "", f.step?.payoff ?? "", f.step?.go ?? "");
for (const k of ["fn", "icp", "seats", "linkedin", "google", "invite"] as const) words.push(pay(k) ?? "");
const bad = words.filter((w) => EM_DASH.test(w) || AI_WORD.test(w) || TOOL_WORDS.test(w) || TIRED.test(w));
check("copy: no em dash, no AI or tool words, no tired words", bad.length === 0, bad);
check(
  "copy: no headline opens with a bare It or This",
  [fw, few, none, fit].every((f) => !/^(It|This)\b/.test(f.head)),
);
const buttons = [
  FW_SHOW,
  ...[fw, few, none, fit].map((f) => f.step?.go ?? "Show my 3 best"),
  "Show my 2 best",
  "Show my best one",
  "Open company",
  "See the evidence",
];
check(
  "copy: every button 2 to 4 words",
  buttons.every((b) => b.split(/\s+/).length >= 2 && b.split(/\s+/).length <= 4),
  buttons,
);
const lines = [few.step?.payoff, none.line, fit.line, ...(["fn", "icp", "seats", "linkedin", "google", "invite"] as const).map((k) => pay(k))].filter(
  Boolean,
) as string[];
check(
  "copy: a card's one supporting line is 12 words or fewer",
  lines.every((l) => l.split(/\s+/).length <= 12),
  lines.filter((l) => l.split(/\s+/).length > 12),
);
check(
  "copy: LinkedIn named only on the member's own upload step",
  words.filter((w) => /LinkedIn/.test(w)).every((w) => /LinkedIn (connections )?file/.test(w)),
  words.filter((w) => /LinkedIn/.test(w)),
);

/* ---------- where it lives ---------- */
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
check("Home leads with the reveal, under Finish set-up", /<FinishSetup me=\{me\} \/>[\s\S]{0,400}<FirstWinCard \/>/.test(src("app/post/ui3/Home.tsx")));
check(
  "set-up: the function picker says its payoff before the rest is asked",
  /data-fw-payoff="fn"/.test(src("app/onboard/Setup.tsx")) && /fnHired/.test(src("app/onboard/setupModel.ts")),
);
check(
  "the card: working, rows filling in, Show my 3 best, How this works",
  /FW_WORKING/.test(src("app/post/ui3/FirstWin.tsx")) &&
    /fw-row\$\{i < landed/.test(src("app/post/ui3/FirstWin.tsx")) &&
    /<HowThis>/.test(src("app/post/ui3/FirstWin.tsx")),
);
check(
  "the trace goes only to an admin or a test server",
  /const traceOn = \(m: Member\) => isAdmin\(m\) \|\| process\.env\.RN_SCAN_TEST === "1"/.test(src("lib/firstWinView.ts")),
);

/* =====================================================================================
 * Over HTTP and in Chromium, as the journey's made-up members
 * ===================================================================================== */
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED_FILE = process.env.SEED_FILE || "";
type Wire = {
  state: string;
  headline: number;
  head: string;
  rows: { key: string; n: number; text: string }[];
  best: { id: string; name: string | null; about: string; open: boolean }[];
  show: boolean;
  fresh: boolean;
  opened: boolean;
  freeOnce: string | null;
  sources: string[];
  ms: number;
  trace?: Record<string, string[]>;
};
async function http() {
  let seed: {
    members: { token: string; email: string; name: string }[];
    companies: { id: string; fields: { name: string } }[];
  };
  try {
    seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
  } catch {
    console.log("SKIP http: no made-up seed (SEED_FILE)");
    return;
  }
  if (!seed.members.every((x) => /@example\.com$/.test(x.email))) {
    check("refusing to run: the seed is not the made-up one", false);
    return;
  }
  const tok = {
    free: seed.members[60].token,
    free2: seed.members[64].token,
    trial: seed.members[63].token,
    pro: seed.members[61].token,
  };
  const get = async (t: string): Promise<{ w: Wire | null; wall: number }> => {
    const t0 = performance.now();
    const r = await fetch(`${BASE}/api/firstwin`, {
      headers: { cookie: `rn_table=${t}` },
    });
    const j = (await r.json().catch(() => null)) as { firstWin?: Wire } | null;
    return { w: j?.firstWin ?? null, wall: performance.now() - t0 };
  };
  const post = async (t: string, op: string): Promise<Wire | null> => {
    const r = await fetch(`${BASE}/api/firstwin`, {
      method: "POST",
      headers: {
        cookie: `rn_table=${t}`,
        "content-type": "application/json",
        origin: BASE,
      },
      body: JSON.stringify({ op }),
    });
    return ((await r.json().catch(() => null)) as { firstWin?: Wire } | null)?.firstWin ?? null;
  };
  const signedOut = await fetch(`${BASE}/api/firstwin`);
  check("http: signed out is refused", signedOut.status === 401, signedOut.status);

  for (const who of ["free", "trial", "pro"] as const) {
    await get(tok[who]); // warm the member's view
    const { w, wall } = await get(tok[who]);
    if (!w || !w.trace) {
      check(`http ${who}: the reveal and its trace (test server)`, false, w);
      continue;
    }
    const t = w.trace;
    check(
      `http ${who}: every row's count is its traced list`,
      w.rows.every((r) => t[r.key]?.length === r.n),
      w.rows.map((r) => [r.key, r.n, t[r.key]?.length]),
    );
    const union = new Set(w.rows.flatMap((r) => t[r.key]));
    check(`http ${who}: the headline is the distinct companies traced`, w.headline === union.size && w.headline === t.ids.length, {
      h: w.headline,
      u: union.size,
    });
    check(
      `http ${who}: no row at zero`,
      w.rows.every((r) => r.n > 0),
    );
    check(
      `http ${who}: the best are counted companies`,
      w.best.every((b) => t.ids.includes(b.id)),
    );
    check(`http ${who}: worked out fast (under 3 s, ${Math.round(wall)} ms)`, wall < 3000 && w.ms < 3000, { wall, ms: w.ms });
    check(
      `http ${who}: a locked company is described, never named`,
      w.best.every((b) => b.open || (b.name === null && !!b.about)),
      w.best,
    );
    check(`http ${who}: no rate in the reveal`, !/\$\d+k\/mo|\/hr\b|per hour/i.test(JSON.stringify(w)));
  }

  // Free: the three best open in full once.
  const f0 = (await get(tok.free)).w!;
  check("http free: three best once is left before the first open", f0.freeOnce === "left" && f0.show && !f0.opened, f0);
  const lockedBefore = f0.best.filter((b) => !b.open).map((b) => b.id);
  const f1 = await post(tok.free, "open");
  check(
    "http free: after Show my 3 best, the three are open and named",
    !!f1 && f1.best.length === f0.best.length && f1.best.every((b) => b.open && !!b.name),
    f1?.best,
  );
  check("http free: the one time is used", f1?.freeOnce === "used" && f1.opened, f1);
  check("http free: Home no longer leads with it", f1?.show === false, f1?.show);
  const f2 = await post(tok.free, "open");
  check("http free: a second open opens nothing more", !!f2 && f2.freeOnce === "used", f2?.freeOnce);
  check("http free: before the open, Free's best hold locked companies, described only", lockedBefore.length > 0, f0.best);
  check(
    "http free: the locked ones are the ones opened",
    lockedBefore.every((id) => f1!.best.some((b) => b.id === id && b.open)),
    lockedBefore,
  );

  // A new source reruns it: a made-up LinkedIn connections file for the second Free member.
  const g0 = (await get(tok.free2)).w!;
  await post(tok.free2, "seen");
  const g1 = (await get(tok.free2)).w!;
  check("http: seen with today's sources, nothing new", g1.fresh === false, g1);
  const names = seed.companies.slice(0, 30).map((c) => c.fields.name);
  const csv = [
    "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
    ...names.map((n, k) => `Avery${k},Testqa${k},https://www.linkedin.com/in/avery-testqa-${k},,${n},CEO,01 Jan 2024`),
  ].join("\n");
  const up = await fetch(`${BASE}/api/paths`, {
    method: "POST",
    headers: {
      cookie: `rn_table=${tok.free2}`,
      "content-type": "application/json",
      origin: BASE,
    },
    body: JSON.stringify({ op: "import", csv }),
  });
  check("http: a made-up connections file goes in", up.ok, up.status);
  const g2 = (await get(tok.free2)).w!;
  check(
    "http: a new source reruns the reveal (fresh, shown, the file in its sources)",
    g2.fresh && g2.show && g2.sources.includes("linkedin") && !g0.sources.includes("linkedin"),
    { g0: g0.sources, g2: [g2.sources, g2.fresh, g2.show] },
  );
  check("http: the network rows read the file", g2.rows.some((r) => r.key === "know") && g2.state !== "fit", g2.rows);

  /* ---------- in Chromium ---------- */
  let pw: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const { createRequire } = await import("node:module");
    const { execSync } = await import("node:child_process");
    const req = createRequire(import.meta.url);
    try {
      pw = req("playwright");
    } catch {
      pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    }
  } catch {
    console.log("SKIP browser: playwright is not installed");
    return;
  }
  const SHOTS = process.env.FW_SHOTS || "";
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const browser = await pw.chromium.launch();
  try {
    for (const [who, vp] of [
      ["trial", 390],
      ["trial", 1440],
      ["pro", 390],
      ["free2", 1440],
      ["free2", 390],
    ] as const) {
      const ctx = await browser.newContext({
        viewport: { width: vp, height: 900 },
        deviceScaleFactor: vp === 390 ? 2 : 1,
      });
      await ctx.addCookies([{ name: "rn_table", value: tok[who], url: BASE }]);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      const card = page.locator("[data-first-win]:not([data-first-win='working'])").first();
      const ok = await card.waitFor({ timeout: 30000 }).then(
        () => true,
        () => false,
      );
      check(`browser ${who} ${vp}: the reveal leads Home`, ok);
      if (!ok) {
        await ctx.close();
        continue;
      }
      const m = await page.evaluate(() => {
        const el = document.querySelector("[data-first-win]") as HTMLElement;
        const r = el.getBoundingClientRect();
        const kids = [...el.querySelectorAll("*")].map((x) => (x as HTMLElement).getBoundingClientRect()).filter((b) => b.width > 0);
        return {
          left: r.left,
          right: r.right,
          vw: document.documentElement.clientWidth,
          sw: document.documentElement.scrollWidth,
          past: kids.filter((b) => b.right > document.documentElement.clientWidth + 1 || b.left < -1).length,
          head: el.querySelector("h2")?.textContent ?? "",
        };
      });
      check(`browser ${who} ${vp}: nothing past the screen's edge`, m.sw <= m.vw + 1 && m.past === 0 && m.right <= m.vw + 1, m);
      check(`browser ${who} ${vp}: the headline is said`, m.head.length > 0, m.head);
      // Every row filled in.
      await page
        .waitForFunction(() => document.querySelectorAll(".fw-row").length === document.querySelectorAll(".fw-row.in").length, null, { timeout: 10000 })
        .catch(() => {});
      await page.waitForTimeout(400);
      const said = await page.evaluate(() => (document.querySelector("[data-first-win] h2")?.textContent ?? "").replace(/\s+/g, " "));
      check(`browser ${who} ${vp}: the count is said once, in the headline`, !/^(\d[\d,]*)\s*\1\b/.test(said), said);
      if (SHOTS)
        await card.screenshot({
          path: path.join(SHOTS, `f1-${who}-${vp}.png`),
        });
      const show = page.locator("[data-fw-show]");
      if ((await show.count()) && vp === 390) {
        // Hold an error response until the pending state is visible, then retry against the real sandbox server.
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        const endpoint = "**/api/firstwin";
        await page.route(endpoint, async (route: { fulfill(opts: { status: number }): Promise<void> }) => {
          await held;
          await route.fulfill({ status: 503 });
        }, { times: 1 });
        // Measure inside Chromium. A Playwright snapshot after click can race
        // React's commit or hide a long delay in the driver round trip.
        await page.evaluate(() => {
          document.addEventListener("click", async (event) => {
            if (!(event.target instanceof Element && event.target.closest("[data-fw-show]"))) return;
            while (true) {
              await new Promise<number>((resolve) => requestAnimationFrame(resolve));
              const button = document.querySelector<HTMLButtonElement>("[data-fw-show]");
              const elapsed = performance.now() - event.timeStamp;
              if (button?.disabled && button.getAttribute("aria-busy") === "true" && button.innerText.includes("Opening")) {
                document.documentElement.dataset.feedbackMs = String(elapsed);
                break;
              }
              if (elapsed >= 100) {
                document.documentElement.dataset.feedbackMs = "missing";
                break;
              }
            }
          }, { once: true, capture: true });
        });
        await show.click();
        const feedback = Number(await page.locator("html[data-feedback-ms]").getAttribute("data-feedback-ms", { timeout: 3000 }));
        check(`browser ${who} ${vp}: pending feedback within 100 ms (${feedback.toFixed(1)} ms)`, feedback >= 0 && feedback <= 100);
        release();
        await card.locator('[role="alert"]').waitFor({ timeout: 5000 });
        check(`browser ${who} ${vp}: failed reveal offers retry without false success`,
          (await show.isEnabled()) && (await show.innerText()).includes("Try again") && !(await card.locator("[data-fw-best]").count()));
        await show.click();
        const best = await page
          .locator("[data-fw-best]")
          .waitFor({ timeout: 20000 })
          .then(
            () => true,
            () => false,
          );
        check(`browser ${who} ${vp}: Show my 3 best opens them`, best);
        if (best) {
          const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          check(`browser ${who} ${vp}: the three best fit the screen`, sw <= 1, sw);
          if (SHOTS)
            await page
              .locator("[data-first-win]")
              .first()
              .screenshot({
                path: path.join(SHOTS, `f1-${who}-${vp}-best.png`),
              });
        }
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}

if (BASE) await http();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
