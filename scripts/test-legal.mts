/**
 * The Privacy Policy (/privacy) and Terms of Service (/terms), against a running server (BASE):
 * both render with their effective date and version, the Privacy Policy carries Google's Limited
 * Use sentence word for word with its link and a #google part, the support address from
 * RN_SUPPORT_EMAIL (SUPPORT_EMAIL), the Terms' numbers are the billing rules' own and its sender's
 * duty the proposals' own, no em dashes and no owner notes on either page, the governing law
 * Connecticut's with disputes in its state and federal courts, and the landing page, the signing page, Your credits and each
 * Connect Google link to them. Also the verification kit (docs/google-verification.md): every
 * scope, the Limited Use sentence, and nothing that looks like a secret.
 *
 *   BASE=http://localhost:4600 SUPPORT_EMAIL=support-qa@example.com npx tsx scripts/test-legal.mts
 */
import { POD_SEES } from "../lib/pods/core";
import * as G16 from "../lib/policy/google116";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { EXTEND_DAYS, PRICES, TIER_NAME, TOPUP_CREDITS, TRIAL_LABEL } from "../lib/billing/rules";
import { CLOSE_ADDS, PLANS, PLAN_ROWS, plansShown, rowsShown } from "../lib/billing/compare";
import { closeHiddenOn, soonList } from "../lib/soon";
import { SENDER_DUTY } from "../lib/proposals/types";
import { MAIN_SCOPES, SCOPE_GMAIL } from "../lib/google/config";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GOOGLE_POLICY_URL, LIMITED_USE, PrivacyView, ZONE_LINE } from "../app/privacy/Privacy";
import { DISPUTE_COURTS, GOVERNING_LAW, PRO_LEAVES_OUT_SAY, SIGN_LINK_DAYS } from "../app/terms/Terms";
import { LEGAL_EFFECTIVE, LEGAL_EFFECTIVE_WORDS, PRIVACY_BEFORE, PRIVACY_UPDATED, PRIVACY_UPDATED_WORDS, PRIVACY_VERSION, TERMS_EFFECTIVE, TERMS_EFFECTIVE_WORDS, TERMS_VERSION } from "../app/legal/LegalShell";
import { SCOPE_SEND, WORDS as SEND_WORDS } from "../lib/send/types";
import { POLICY, POLICY_110, POLICY_111, POLICY_112, POLICY_113, POLICY_114, POLICY_115, POLICY_116, POLICY_117, POLICY_19, startOf, startsAt, atLeast, dayWords, inForceFor, policyStarted, TERMS, TERMS_17, versionLine } from "../lib/policy/core";
import * as U from "../lib/policy/uses";
import { NEVER_SELL, PEOPLE } from "../lib/policy/uses";
import { SELLS2_SAYS } from "../lib/sells2/start";
import { TermsView } from "../app/terms/Terms";
import { ConnectorView } from "../app/connector/Connector";
import { DataFlows } from "../app/data/DataFlows";
import { FITTED_116, NAMED_117, OWN_117, SITES_UPDATED, visitorsPart } from "../lib/policy/visitors";
import { GOOGLE_POD_LINE, IP_WORDS, IP_WORDS_17, STEPS_SWITCH } from "../lib/policy/words";

const BASE = (process.env.BASE || "http://localhost:4600").replace(/\/+$/, "");
const SUPPORT = process.env.SUPPORT_EMAIL || "";
// The Terms say the plans as the server shows them (lib/soon.ts, the same environment as the server's): Ultra on sale
// (RN_ULTRA=on) or "Coming soon" with Pro the one paid plan, and Proposals open (RN_PROPOSALS=on) or "Coming soon".
const ULTRA = !closeHiddenOn();
// Contracts "Coming soon" unless RN_CONTRACTS_OPEN=on (lib/soon.ts, owner 2026-12-15): the plans then sell no contract or e-signature.
const CONTRACTS = /^(1|on|true|yes)$/i.test((process.env.RN_CONTRACTS_OPEN ?? "").trim());
const PROPS = !soonList().includes("proposals");
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 300)}` : ""}`);
};
(globalThis as { React?: unknown }).React = React;
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** The page's words, as a reader sees them: tags out, entities decoded, spaces folded. */
const textOf = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
/** The page's body markup only (no Next.js payload scripts, which repeat the words). */
const bodyOf = (html: string) => html.replace(/<script[\s\S]*?<\/script>/gi, "");

async function get(path: string): Promise<{ status: number; html: string }> {
  // A connection of its own: between two pages the checks can work for longer than the server keeps an idle one open (5 s).
  const r = await fetch(BASE + path, { redirect: "manual", headers: { accept: "text/html", connection: "close" } });
  return { status: r.status, html: await r.text() };
}

/** What `f` gives with these settings alone among `names`. */
function withEnv<T>(names: string[], env: Record<string, string>, f: () => T): T {
  const was = { ...process.env };
  for (const k of names) delete process.env[k];
  Object.assign(process.env, env);
  try {
    return f();
  } finally {
    for (const k of new Set([...names, ...Object.keys(env)])) if (was[k] === undefined) delete process.env[k];
      else process.env[k] = was[k];
  }
}

async function main() {
  console.log("The Privacy Policy");
  const p = await get("/privacy");
  const pb = bodyOf(p.html);
  const pt = textOf(p.html);
  check("/privacy answers 200", p.status === 200, p.status);
  check("its title and heading", /<title>Privacy Policy · Merlin<\/title>/.test(p.html) && pt.includes("Privacy Policy"));
  // /privacy is the version people join with now (1.18). 1.17, 1.16, 1.15, 1.14, 1.13, 1.12, 1.11, 1.10 and 1.9 stay readable for those who joined with them, and 1.7 for members who joined before that (owner, Dec 23, 2026).
  const n7 = await get(`/privacy?v=${PRIVACY_BEFORE}`);
  const ob = bodyOf(n7.html);
  const ot = textOf(n7.html);
  const n9 = await get(`/privacy?v=${POLICY_19.version}`);
  const mb = bodyOf(n9.html);
  const mt = textOf(n9.html);
  const n10 = await get(`/privacy?v=${POLICY_110.version}`);
  const tb10 = bodyOf(n10.html);
  const t10 = textOf(n10.html);
  const n11 = await get(`/privacy?v=${POLICY_111.version}`);
  const tb11 = bodyOf(n11.html);
  const t11 = textOf(n11.html);
  const n12 = await get(`/privacy?v=${POLICY_112.version}`);
  const tb12 = bodyOf(n12.html);
  const t12 = textOf(n12.html);
  const n13 = await get(`/privacy?v=${POLICY_113.version}`);
  const tb13 = bodyOf(n13.html);
  const t13 = textOf(n13.html);
  const n14 = await get(`/privacy?v=${POLICY_114.version}`);
  const tb14 = bodyOf(n14.html);
  const t14 = textOf(n14.html);
  const n15 = await get(`/privacy?v=${POLICY_115.version}`);
  const tb15 = bodyOf(n15.html);
  const t15 = textOf(n15.html);
  const n16 = await get(`/privacy?v=${POLICY_116.version}`);
  const tb16 = bodyOf(n16.html);
  const t16 = textOf(n16.html);
  const n17 = await get(`/privacy?v=${POLICY_117.version}`);
  const tb17 = bodyOf(n17.html);
  const t17 = textOf(n17.html);
  const nb = pb;
  const nt = pt;
  // 1.16 (owner, Dec 30, 2026): 1.15 and five sentences. People who join agree to it from its release; for members who were here it starts 3 days after, and the page says both.
  // 1.17 (owner, Dec 31, 2026): the page is called Visitors.
  // 1.18 (owner, Dec 31, 2026): the history of companies, and the count of suggestions.
  const come = policyStarted();
  const D18 = dayWords(POLICY.starts, true);
  const R18 = dayWords(POLICY.released, true);
  const FOR18 = `${come ? "started" : "starts"} for you on ${D18}`;
  const THEN18 = `Version 1.18 adds two parts, on the history Merlin keeps of companies and on the suggestions you act on, and ${FOR18}. You have nothing to agree to.`;
  const come17 = policyStarted(undefined, POLICY_117);
  const D17 = dayWords(POLICY_117.starts, true);
  const R17 = dayWords(POLICY_117.released, true);
  const FOR17 = `${come17 ? "started" : "starts"} for you on ${D17}`;
  const THEN17 = `Version 1.17 calls the page that shows which companies looked at you Visitors, and ${FOR17}. ${THEN18}`;
  const come16 = policyStarted(undefined, POLICY_116);
  const D16 = dayWords(POLICY_116.starts, true);
  const R16 = dayWords(POLICY_116.released, true);
  const FOR16 = `${come16 ? "started" : "starts"} for you on ${D16}`;
  const THEN16 = `Version 1.16 adds the Revenue Nomad profile link you paste in set-up and the visits to a website you add, and ${FOR16}. ${THEN17}`;
  const come15 = policyStarted(undefined, POLICY_115);
  const D15 = dayWords(POLICY_115.starts, true);
  const R15 = dayWords(POLICY_115.released, true);
  const FOR15 = `${come15 ? "started" : "starts"} for you on ${D15}`;
  const come14 = policyStarted(undefined, POLICY_114);
  const D14 = dayWords(POLICY_114.starts, true);
  const R14 = dayWords(POLICY_114.released, true);
  const FOR14 = `${come14 ? "started" : "starts"} for you on ${D14}`;
  const THEN15 = `Version 1.15 adds one sentence, on what you type in a form, and ${FOR15}. ${THEN16}`;
  const come13 = policyStarted(undefined, POLICY_113);
  const D13 = dayWords(POLICY_113.starts, true);
  const R13 = dayWords(POLICY_113.released, true);
  const come12 = policyStarted(undefined, POLICY_112);
  const D12 = dayWords(POLICY_112.starts, true);
  const R12 = dayWords(POLICY_112.released, true);
  const COMES = `Version 1.12 says in full what Merlin does, and ${come12 ? "started" : "starts"} for you on ${D12}. Version 1.13 adds the files you pick from Google Drive. Version 1.14 adds the case studies you publish, who reads them and who writes to you from them, and ${FOR14}. ${THEN15}`;
  check("both days of 1.18 and its version: \"Starts\" until its day, \"Effective\" from it", pb.includes(`dateTime="${POLICY.starts}"`) && pt.includes(`${come ? "Effective" : "Starts"} ${D18} · Version 1.18`) && pt.includes(`People who join Merlin from ${R18} agree to this version as they join.`) && PRIVACY_VERSION === "1.18" && PRIVACY_BEFORE === "1.7" && LEGAL_EFFECTIVE === "2026-12-15" && LEGAL_EFFECTIVE_WORDS === "December 15, 2026");
  check("its release is never a day still to come (tomorrow at most while it waits for its release: that can pass midnight UTC), and it starts for members 3 days after its release", POLICY.released <= new Date(Date.now() + (POLICY.live ? 0 : 86_400_000)).toISOString().slice(0, 10) && POLICY.starts === startOf(POLICY.released) && POLICY.released >= POLICY_117.released && POLICY_117.starts === startOf(POLICY_117.released) && POLICY_117.released === "2026-12-31" && POLICY.released < POLICY.starts && startOf("2026-12-29") === "2027-01-01" && startOf("2026-12-31") === "2027-01-03" && startOf("2027-01-30") === "2027-02-02" && POLICY_112.starts === "2027-01-01" && POLICY_112.released === "2026-12-29" && POLICY_113.starts === startOf(POLICY_113.released) && POLICY_113.released === "2026-12-29" && POLICY_114.starts === startOf(POLICY_114.released) && POLICY_114.released === "2026-12-30" && POLICY_115.starts === startOf(POLICY_115.released) && POLICY_115.released === "2026-12-30" && POLICY_116.starts === startOf(POLICY_116.released) && POLICY_116.released === "2026-12-30" && TERMS_17.starts === POLICY_115.starts && TERMS_17.released === POLICY_115.released && TERMS.starts === POLICY_117.starts && TERMS.released === POLICY_117.released && !/isn't in effect|new version (starts|is coming)/.test(pt + ot), POLICY);
  const old = Math.floor((Date.now() - Date.parse(POLICY.released)) / 86_400_000);
  check("RELEASED is the day it goes live: set it to today in lib/policy/core.ts before the release, or, if it is live already, set POLICY.live to true", POLICY.live || old <= 1, { released: POLICY.released, daysAgo: old });
  const n8 = await get("/privacy?v=1.8");
  const ot8 = textOf(n8.html);
  const D9 = dayWords(POLICY_19.starts, true);
  const D10 = dayWords(POLICY_110.starts, true);
  const LOOK = "Companies that look at fractionals";
  const D111 = dayWords(POLICY_111.starts, true);
  check("1.18 says from when it is for you, which version covers who joined with an earlier one until then, that there is nothing to agree to, and links each", pt.includes(`If you joined before that, it ${FOR18}, and you have nothing to agree to. ${come ? "Before then" : "Until then"} the version you joined with ${come ? "covered" : "covers"} you: version 1.17 for people who joined from ${R17}, version 1.16 for people who joined from ${R16}, version 1.15 for people who joined that day before version 1.16 was out, version 1.14 for people who joined that day before version 1.15 was out, version 1.13 for people who joined from ${R13}, version 1.12 for people who joined that day before version 1.13 was out, version 1.11 for people who joined that day before version 1.12 was out, version 1.10 for people who joined from ${D10}, version 1.9 for people who joined from ${D9}, and version 1.7 for people who joined before that. Version 1.12 ${come12 ? "started" : "starts"} on ${D12} for everyone who joined before it.`) && pt.includes("For people who joined before version 1.9, names in pods and in Merlin's emails stay off until they turn them on.") && ["1.17", "1.16", "1.15", "1.14", "1.13", "1.12", "1.11", "1.10", "1.9", "1.7"].every((v) => pb.includes(`href="/privacy?v=${v}"`)), pt.slice(0, 1500));
  check("the steps: from January 1, 2027 for every member, unless they turn it off, which deletes them; no card, no 14 days and no email promised", pt.split("From January 1, 2027, Merlin records the steps every member takes, unless they turn it off in Settings. Turning it off deletes them.").length === 4 && !pt.includes("14 days after") && !/shows you the card|tell members by email/.test(pt) && pt.includes("we post the new version here and in Settings, with the day it starts, before it takes effect. We will never use Google data in a new way without asking you first."));
  check("1.12 says whom it covers and its own two days, and that nothing after it asks anything of them", n12.status === 200 && t12.includes(`${come12 ? "Effective" : "Starts"} ${D12} · Version 1.12`) && t12.includes(`from ${R12}, before version 1.13 was released on ${R13}. If you joined before that, it ${come12 ? "started" : "starts"} for you on ${D12}. Version 1.13 adds the files you pick from Google Drive. Version 1.14 adds the case studies you publish, who reads them and who writes to you from them, and ${FOR14}. ${THEN15}`), t12.slice(0, 700));
  check("1.13 says the same of itself", n13.status === 200 && t13.includes(`${come13 ? "Effective" : "Starts"} ${D13} · Version 1.13`) && t13.includes(`from ${R13}, before version 1.14 was released on ${R14}. If you joined before that, it ${come13 ? "started" : "starts"} for you on ${D13}. Version 1.14 adds the case studies you publish, who reads them and who writes to you from them, and ${FOR14}. ${THEN15}`), t13.slice(0, 700));
  check("1.14 says the same of itself", n14.status === 200 && t14.includes(`${come14 ? "Effective" : "Starts"} ${D14} · Version 1.14`) && t14.includes(`from ${R14}, before version 1.15 was released on ${R15}. If you joined before that, it ${FOR14}. ${THEN15}`), t14.slice(0, 700));
  check("1.15 says the same of itself", n15.status === 200 && t15.includes(`${come15 ? "Effective" : "Starts"} ${D15} · Version 1.15`) && t15.includes(`from ${R15}, before version 1.16 was released on ${R16}. If you joined before that, it ${FOR15}. ${THEN16}`), t15.slice(0, 700));
  check("1.16 says the same of itself", n16.status === 200 && t16.includes(`${come16 ? "Effective" : "Starts"} ${D16} · Version 1.16`) && t16.includes(`from ${R16}, before version 1.17 was released on ${R17}. If you joined before that, it ${FOR16}. ${THEN17}`), t16.slice(0, 700));
  check("1.17 says the same of itself", n17.status === 200 && tb17.length > 20_000 && t17.includes(`${come17 ? "Effective" : "Starts"} ${D17} · Version 1.17`) && t17.includes(`from ${R17}, before version 1.18 was released on ${R18}. If you joined before that, it ${FOR17}. ${THEN18}`), t17.slice(0, 700));
  {
    // 1.18 (owner, Dec 31, 2026): two parts, word for word: the history of companies among the public sources, the count among the steps. Both again under "Changes to this policy" and on /data. Nothing else.
    const older = [t17, t16, t15, t14, t13, t12, t11, t10, mt, ot];
    const HISTORY = "Merlin keeps a history of what companies publish about themselves for up to 24 months: open jobs, leadership roles, products, prices, website software and company news. In this history, leaders are listed by title only.";
    const body = (x: string) => x.slice(x.lastIndexOf("Who we are"), x.lastIndexOf("Changes to this policy"));
    const COUNTED = "When you act on a suggestion, Merlin counts what kind it was and whether it led to a reply, a meeting or a client. It never records which company. That count has no name on it, so it stays if you turn recording off or close your account.";
    const at = (x: string) => body(pt).indexOf(x);
    check("1.18 adds the owner's two parts, each in its part and once more under the changes; no older version has them", U.HISTORY_118 === HISTORY && U.COUNTED_118 === COUNTED && [HISTORY, COUNTED].every((x) => pt.split(x).length === 3 && body(pt).split(x).length === 2 && older.every((y) => !y.includes(x))) && pt.includes(`What version 1.18 says that 1.17 didn't:${HISTORY}${COUNTED}What version 1.17 said that 1.16 didn't:`));
    check("...the history closes the public sources about companies, the count with the steps you take, before what Merlin never records", at("From public sources, about companies") < at(HISTORY) && at("SEC EDGAR's public Form D filings") < at(HISTORY) && at(HISTORY) < at("A seat is a fractional role at a company.") && at("The steps you take in Merlin") < at(COUNTED) && at(COUNTED) < at("which companies are in your pipeline"), [at(HISTORY), at(COUNTED)]);
    const now18 = body(pt).replace(HISTORY, "").replace(COUNTED, "");
    // Once 1.12 started, the page on today's version drops the sentence that held until then. 1.17 stays as it was published, with it.
    const UNTIL_112 = ` Until ${D12}, for everyone else, Merlin counts how it is used as totals only.`;
    const was17 = come12 ? body(t17).replace(UNTIL_112, "") : body(t17);
    const k = [...now18].findIndex((c, i) => c !== was17[i]);
    check("...and the policy up to its changes is 1.17 word for word but for that", now18 === was17 && body(t17).split(UNTIL_112).length === 2 && body(pt).includes(UNTIL_112) === !come12 && now18.length > 20_000, [now18.slice(k - 60, k + 100), was17.slice(k - 60, k + 100)]);
    const data = textOf((await get("/data")).html);
    check("...and the data page and docs/data-flows.md say each once", [data, src("docs/data-flows.md")].every((x) => [HISTORY, COUNTED].every((y) => x.split(y).length === 2)));
    check("the Terms did not move with 1.18: still 1.8, on 1.17's two days", TERMS.version === "1.8" && TERMS.released === "2026-12-31" && TERMS.starts === "2027-01-03" && POLICY_117.released === TERMS.released && POLICY_117.starts === TERMS.starts);
    check("what 1.17 says holds from its own day for a member from before, and at once for who joined with it; 1.18 waits for its own", inForceFor("1.17", undefined, startsAt("2027-01-03")) && !inForceFor("1.17", "1.16", startsAt("2027-01-03") - 1) && inForceFor("1.17", "1.17", startsAt("2026-12-31")) && !inForceFor("1.18", "1.17", startsAt(POLICY.starts) - 1) && inForceFor("1.18", "1.17", startsAt(POLICY.starts)) && inForceFor("1.18", "1.18", startsAt(POLICY.released)));
  }
  {
    // 1.17 (owner, Dec 31, 2026): the name of the page, in the one line that says it, and one plain sentence under "Changes to this policy".
    const [now17, then16] = [visitorsPart(false, true, true, true, true), visitorsPart(false, true, true, true)];
    const [new17, old16] = ["turn a place off in Crystal Ball, under Visitors, and Merlin stops there at once.", "turn a place off in Crystal Ball, under Who's looking, and Merlin stops there at once."];
    check("1.17 calls the page Visitors, and no version before it does", t17.includes(`Your choice: ${new17}`) && !t17.includes(old16) && [t16, t15, t14, t13, t12, t11, t10].every((x) => x.includes(old16) && !x.includes(new17)));
    const new17s = t17.slice(t17.indexOf("What version 1.17 says that 1.16 didn't:"), t17.indexOf("What version 1.16 said that 1.15 didn't:"));
    check("...and says so once, in one plain sentence; no other version does", NAMED_117 === "The Who's looking page is now called Visitors." && new17s.includes(NAMED_117) && t17.split(NAMED_117).length === 2 && t17.split("Who's looking").length === 2 && [t16, t15, t14, t13, t12, t11, t10, mt, ot].every((x) => !x.includes(NAMED_117)));
    // The whole page, with the name and the versions put back, is 1.16.
    const body = (x: string) => x.slice(x.lastIndexOf("Who we are"), x.lastIndexOf("Changes to this policy"));
    let back = body(t17).replace(new17, old16);
    {
      const [secNow, secWas] = ["filings, for funding events and to find new companies to add to Merlin.", "filings, for funding events at companies already on Merlin."];
      check("1.17 says Merlin also finds new companies in SEC filings, on the policy, under its changes and on both data pages; no older version does", body(t17).includes(secNow) && !t17.includes(secWas) && new17s.includes("Merlin reads SEC EDGAR's public Form D filings for funding events and to find new companies to add to Merlin.") && [t16, t15].every((x) => x.includes(secWas) && !x.includes(secNow)) && textOf((await get("/data")).html).includes("For funding events and to find new companies to add to Merlin.") && src("docs/data-flows.md").includes("For funding events and to find new companies to add to Merlin"));
      back = back.replace(secNow, secWas);
    }
    check("1.16 is served, whole", tb16.length > 20_000 && t16.includes("What version 1.16 says that 1.15 didn't:"));
    let part = JSON.stringify(now17).replace(new17, old16);
    check("1.17 says how your own visits stay out, in the part and under its changes; no older version does", OWN_117 === "Merlin keeps a scrambled form of your network in memory until the day ends, so your own visits don't count." && body(t17).includes(OWN_117) && new17s.includes(OWN_117) && t17.split(OWN_117).length === 3 && [t16, t15, t14, t13, t12, t11, t10, mt, ot].every((x) => !x.includes(OWN_117)));
    [back, part] = [back.replace(OWN_117, ""), part.replace(`"${OWN_117}",`, "")];
    check("...and the policy up to its changes is 1.16 word for word but for that", back === body(t16) && back.length > 20_000, [back.length, body(t16).length]);
    check("...as is the part on companies that look at fractionals", part === JSON.stringify(then16));
  }
  {
    // 1.16 (owner, Dec 30, 2026): two sentences, word for word, after the Revenue Nomad lookup, and three in the part on companies that look, all again under "Changes to this policy" and on /data. Nothing else.
    const TWO = ["When you paste your Revenue Nomad profile link in set-up, Merlin opens that page once and reads your past clients, roles and dates.", "Merlin keeps the link to that profile, so it does not ask you for it again."];
    const THREE = ["Merlin opens the website you add to see what it is built with and to check that Merlin's code is there.", "Merlin shows you each visit to your website as it happens, with the kind of page, even when it can't name a company.", "Merlin counts visits to your website by day and kind of page for 60 days. It forgets the time of each visit when the day ends."];
    const data = textOf((await get("/data")).html);
    check("...and three on a website a member adds, with when they start, in no older version", U.VISITS_116.join("|") === THREE.join("|") && pt.includes(`This starts once Merlin shows you each visit to your website.${THREE.join("")}`) && THREE.every((x) => pt.split(x).length === 3 && [t15, t14, t13, t12, t11, t10, mt, ot].every((y) => !y.includes(x))), pt.indexOf(THREE[0]));
    const FOUR = ["What Merlin gets: the visitor's internet address, their browser's name and time zone, which profile or what kind of page it was (home, pricing, about or other), and the day and time.", "Visits to a fractional's pages from a browser that asks not to be tracked are not shown or counted.", "What Merlin keeps of a visit: the day, the company when it can tell, the place it looked at and the kind of page, for 60 days.", "If you visited a fractional's website: turn on Do Not Track or Global Privacy Control in your browser, and Merlin looks nothing up. Merlin saves that a visit happened, which company it came from when it can tell, and nothing that says who you are."];
    const had = [", and the day.What happens", "Merlin asks nobody about them.", "What Merlin keeps of a visit: the day, the company, the place"];
    const [now16, then15] = [visitorsPart(false, true, true, true).lines, visitorsPart(false, true, true).lines];
    check("...and the four older sentences that went with them are the owner's too, with every other one as it was; 1.15 and before keep theirs", FITTED_116.join("|") === FOUR.join("|") && FOUR.every((x) => now16.filter((l) => l.includes(x)).length === 1 && !then15.some((l) => l.includes(x))) && now16.length === then15.length && now16.filter((l, i) => l !== then15[i]).length === 4 && now16.some((l) => l.includes(`Merlin asks nobody about them. ${FOUR[1]}`)) && pt.includes(FOUR[0]) && !pt.includes(had[0]) && !pt.includes(had[2]) && had.every((x) => t15.includes(x)) && [t15, t14, t13, t12, t11, t10, mt, ot].every((x) => FOUR.every((y) => !x.includes(y))));
    check("what 1.16 says holds for a member who joined with it, and for one from before only from its own day; a version not out yet holds for nobody", inForceFor("1.16", "1.16", startsAt(POLICY_116.released)) && !inForceFor("1.16", "1.15", startsAt(POLICY_116.released)) && !inForceFor("1.16", undefined, startsAt(POLICY_116.released)) && inForceFor("1.16", undefined, startsAt(POLICY_116.starts)) && !inForceFor("1.17", "1.16", startsAt(POLICY_117.released)) && inForceFor("1.17", undefined, startsAt(POLICY_117.starts)) && inForceFor("1.15", undefined, startsAt(POLICY_115.starts)) && !inForceFor("9.9", "1.16", startsAt("2099-01-01")));
    check("1.16 adds the owner's two sentences, right after the lookup, and no older version has them", U.PASTED_116.join("|") === TWO.join("|") && pt.includes(`${U.RN_LOOKUP}${TWO.join(" ")}`) && pt.includes(`What version 1.16 said that 1.15 didn't:${TWO.join("")}${THREE.join("")}${FITTED_116.join("")}${G16.GOOGLE_CHANGES_116.join("")}What version 1.15 said that 1.14 didn't:`) && TWO.every((x) => pt.split(x).length === 3) && [t15, t14, t13, t12, t11, t10, mt, ot].every((x) => TWO.every((y) => !x.includes(y))), pt.indexOf(TWO[0]));
    check("...and the data page says them once", TWO.every((x) => data.split(x).length === 2));
    check("nothing asks about another email there: no version says it", ![pt, data].some((x) => /another email on Revenue Nomad/.test(x)));
    // 1.15 stays as it was published but for what came after it.
    check("1.15 is served, whole, with its own sentence", t15.split(U.FORM_115).length === 3 && tb15.length > 20_000 && t15.includes("What version 1.15 says that 1.14 didn't:"));
  }
  {
    // 1.15 (owner, Dec 30, 2026): one sentence, word for word, after what Merlin keeps in a browser and again under "Changes to this policy". Nothing else.
    const FORM = "What you type and have not saved can stay in your browser for up to 30 days.";
    const said = pt.split(FORM);
    check("1.15 adds the owner's one sentence, right after the browser's own storage, and no older version has it", U.FORM_115 === FORM && pt.includes(`It saves a few preferences in your browser's own storage. ${FORM} ${IP_WORDS}`) && said.length === 3 && pt.includes(`What version 1.15 said that 1.14 didn't:${FORM}What version 1.14 said that 1.13 didn't:`) && [t14, t13, t12, t11, t10, mt, ot].every((x) => !x.includes(FORM)), [said.length, pt.indexOf(FORM)]);
  }
  check("1.11 says whom it covers, its own day, and that nothing is asked of them", n11.status === 200 && t11.includes(`Effective ${D111} · Version 1.11`) && POLICY_111.starts === "2026-12-29" && t11.includes(`from ${D111}, before version 1.12 was released on ${R12}. ${COMES}`), t11.slice(0, 600));
  check("1.9 says whom it covers, its own day, the one part that came after and is for them too, and that 1.12 asks nothing of them", n9.status === 200 && mt.includes("Version 1.9") && mb.includes(`dateTime="${POLICY_19.starts}"`) && POLICY_19.starts === "2026-12-24" && mt.includes(`from ${D9}, before version 1.10 was released on ${D10}. One part came with that version for you too, once your Revenue Nomad profile is linked to Merlin: ${LOOK}. ${COMES}`) && mb.includes('href="/privacy#visitors"'), mt.slice(0, 700));
  check("1.10 says the same of itself, with its own day", n10.status === 200 && t10.includes("Version 1.10") && t10.includes(`· Updated ${dayWords(SITES_UPDATED, true)}`) && tb10.includes(`dateTime="${POLICY_110.starts}"`) && POLICY_110.starts === "2026-12-28" && t10.includes(`from ${D10}, before version 1.11 was released on ${D111}. ${COMES}`), t10.slice(0, 700));
  check("1.7 says that too, and what stays off for them", ot.includes(`${COMES} Names in your pods, and names of people you know in Merlin's emails to you, are the exception: for you they are off until you turn them on.`));
  const PART = visitorsPart(undefined, undefined, true, true, true);
  const OLD_PART = visitorsPart();
  check("the part on companies that look is whole since 1.14 with its service, and in neither earlier version as published", [PART.intro, ...PART.lines, PART.cookies, "IPinfo and MoltSets"].every((x) => pt.includes(x)) && [mt, ot].every((x) => !x.includes(PART.intro) && !x.includes("MoltSets")));
  check("1.14 no longer says that Merlin never tries to name a visitor, nor \"never the time\"; the versions before it do", ["never tries to name the person", "never the time"].every((x) => !pt.includes(x) && [t13, t12, t11, t10].every((y) => y.includes(x))) && [t13, t12].every((x) => [OLD_PART.intro, ...OLD_PART.lines].every((y) => x.includes(y))));
  check("1.7 says above its own words that the same part is for them, when it starts, how to turn it off and where it is written", ot.includes("Merlin also tells you which companies looked at your Revenue Nomad profile, once your Revenue Nomad profile is linked to Merlin.") && ot.includes(`If you linked it before ${D10}, that starts for you without another step.`) && ot.includes("You can turn it off in Crystal Ball, under Visitors.") && !ot.includes("Who's looking") && ob.includes('href="/privacy#visitors"'));
  // Version 1.8 was never released: nobody agreed to it, so no page may say it was in effect, that it covers anyone or that it can be read.
  check("no page names 1.8, which was never released: its address shows the version people join with", n8.status === 200 && ot8 === pt && ![pt, ot, mt, textOf(p.html + n7.html + n9.html), src("app/data/DataFlows.tsx"), src("lib/pods/core.ts").match(/POD_BEFORE = .*/)?.[0] ?? "1.8"].some((x) => /\b1\.8\b/.test(x)) && !("between" in POLICY));
  check("1.7 says what changes for them, the day, that it can be turned off now, and that until then it is totals only", [ot].every((x) => x.includes(`${U.STEPS_ALL(D12)} The switch is "Let Merlin record what I do", under Privacy, and you can turn it off now.`) && x.includes("Until then, Merlin counts how it is used as totals only.") === !come12 && !x.includes("shows you the card")));
  check(
    "1.9 says what is recorded, what never is, who sees it, when it starts, how long it stays and how to turn it off",
    ["the pages you open, the steps you take", "about how long you spend in Merlin", "which apps you connected, such as Google or Slack, and never what is in them", "Admins also see which members you connected with on Merlin.", "Admins no longer see your apps or the members you connected with.", "What it never records: anything you type, your contacts, your notes, your messages, what you search for, or which companies are in your pipeline.", "Revenue Nomad's admins, beside your name. Never another member, and never an analytics or ad company.", `When it starts: ${U.STEPS_ALL(D12)} If you joined with version 1.9 or later, it started as you joined. Nothing from before your start is recorded.`, "180 days step by step, then weekly totals for up to 25 months.", STEPS_SWITCH.label, "From that moment nothing is recorded, and what was recorded is deleted at once. Copies in Merlin's backups are gone within 30 days.", "your credits and what earned or spent them, the facts you added", "the seats you claimed, how you joined, whom you invited and who of them joined, and when you last visited", "Admins never see who is in the contacts a member brings in, except the people they invite.", "the record of the steps you took", "never what is in it"].every((x) => pt.includes(x)) &&
      !/To count how Merlin is used, as totals only/.test(pt) && [ot].every((x) => /To count how Merlin is used, as totals only/.test(x)),
  );
  check("1.7 says whom it covers, its own day, and never that 1.9 covers them", n7.status === 200 && ot.includes("Version 1.7") && ot.includes(`Effective ${LEGAL_EFFECTIVE_WORDS}`) && ot.includes(`This version covers members who joined Merlin before version 1.9, released on ${D9}.`) && !/you agree(d)? to version 1\.9|1\.9 covers/i.test(ot), ot.slice(0, 500));
  {
    // Word for word as it was published: the page's lines, from Who we are to the end.
    const linesOf = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").split("\n").map((x) => x.trim()).filter(Boolean);
    const lines = linesOf(ob);
    const at = lines.lastIndexOf("Who we are");
    // The address to write to is the server's own setting, not the policy's words.
    const fold = (x: string) => x.replace(/\s+/g, " ").replace(/Write to us (at|from) \S+@?\S* ?\./g, "Write to us.").trim();
    const was = src("scripts/fixtures/privacy-1.7.txt");
    const end = (x: string) => x.slice(0, x.indexOf("For anything about this policy or your data,"));
    // One dated correction stands under the sentence it corrects, and nothing else is new.
    const fixed = ` Corrected ${D9}: ${IP_WORDS}`;
    const whole7 = end(fold(lines.slice(at).join(" ")));
    const now7 = whole7.replace(fixed, "");
    const then7 = end(fold(was));
    check("1.7 keeps its own words about IP addresses, with the correction and its day once, after them", then7.includes(IP_WORDS_17) && whole7.split(fixed).length === 2 && whole7.indexOf(fixed) > whole7.indexOf(IP_WORDS_17));
    check("1.9 says what Merlin keeps of a network, and never the old sentence", [pt].every((x) => x.includes(IP_WORDS) && !x.includes(IP_WORDS_17)));
    const k = [...then7].findIndex((c, i) => c !== now7[i]);
    check("1.7 is word for word as it was published", at > 0 && then7.length > 20_000 && now7 === then7, [now7.length, then7.length, now7.slice(k - 60, k + 120), then7.slice(k - 60, k + 120)]);
    const from9 = linesOf(mb);
    const now9 = end(fold(from9.slice(from9.lastIndexOf("Who we are")).join(" ")));
    const then9 = end(fold(src("scripts/fixtures/privacy-1.9.txt")));
    const k9 = [...then9].findIndex((c, i) => c !== now9[i]);
    check("1.9 is word for word as it was published", then9.length > 20_000 && now9 === then9, [now9.length, then9.length, now9.slice(k9 - 60, k9 + 160), then9.slice(k9 - 60, k9 + 160)]);
    const from10 = linesOf(tb10);
    const now10 = end(fold(from10.slice(from10.lastIndexOf("Who we are")).join(" ")));
    const then10 = end(fold(src("scripts/fixtures/privacy-1.10.txt")));
    const k10 = [...then10].findIndex((c, i) => c !== now10[i]);
    check("1.10 is word for word as it was published", then10.length > 20_000 && now10 === then10, [now10.length, then10.length, now10.slice(k10 - 60, k10 + 160), then10.slice(k10 - 60, k10 + 160)]);
    const from11 = linesOf(tb11);
    check("1.11 is served, whole", from11.lastIndexOf("Who we are") > 0 && tb11.length > 20_000);
    const from12 = linesOf(tb12);
    const from13 = linesOf(tb13);
    const from14 = linesOf(tb14);
    check("1.14 is served, whole", from14.lastIndexOf("Who we are") > 0 && tb14.length > 20_000);
    check("1.13 is served, whole", from13.lastIndexOf("Who we are") > 0 && tb13.length > 20_000);
    check("1.12 is served, whole", from12.lastIndexOf("Who we are") > 0 && tb12.length > 20_000);
    // Whatever is turned on later: every switch of ours, as the page itself asks for it (its first part: the other counts the visit).
    {
      createRequire(import.meta.url).extensions[".css"] = () => {};
      const { default: Page } = await import("../app/privacy/page");
      const names = [...new Set(["lib", "app"].flatMap((d) => (readdirSync(new URL(`../${d}`, import.meta.url), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => [...src(`${d}/${f}`).matchAll(/\bRN_[A-Z0-9_]+/g)].map((m) => m[0]))))].filter((k) => !/SUPPORT_EMAIL|URL|DIR|SEED/.test(k));
      const page = async (v: string | undefined, env: Record<string, string>) => {
        const was = { ...process.env };
        for (const k of names) delete process.env[k];
        Object.assign(process.env, env);
        try {
          const all = linesOf(renderToStaticMarkup((await Page({ searchParams: Promise.resolve({ v }) })).props.children[0]));
          return { whole: all.join(" "), words: end(fold(all.slice(all.lastIndexOf("Who we are")).join(" "))) };
        } finally {
          for (const k of names) if (was[k] === undefined) delete process.env[k];
            else process.env[k] = was[k];
        }
      };
      const every = (to: string) => Object.fromEntries(names.map((k) => [k, to]));
      for (const [v, then] of [["1.9", then9], ["1.10", then10]] as const) {
        const none = await page(v, {});
        const changed: string[] = [];
        for (const [say, env] of [["all 1", every("1")], ["all on", every("on")], ...names.map((k) => [k, { [k]: "1" }] as const), ["money and SOWs", { RN_PIPE2: "1", RN_MONEY: "1", RN_MONEY_SOW: "1" }], ["own websites", { RN_VISITORS: "1", RN_VISITORS_SITES: "1" }]] as [string, Record<string, string>][]) {
          const x = await page(v, env);
          if (x.whole !== none.whole || x.words !== then) changed.push(say);
        }
        check(`${v} is as it was published whatever is turned on, above the policy and in it`, ["RN_PIPE2", "RN_MONEY", "RN_MONEY_SOW", "RN_SEND", "RN_FIRST_REPLY"].every((k) => names.includes(k)) && none.words === then && !changed.length, changed);
      }
      {
        // 1.11 said some uses only where the server has them: those follow it still. What was not on when it was published never comes into it.
        const LIVE: Record<string, string> = { RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_LOOK2: "1", RN_SELLS2_TEST: "1", RN_SITE_FACTS: "place,size,people", RN_LIKE2: "1", RN_PUBLIC_API: "https://rn.example" };
        const then11 = end(fold(src("scripts/fixtures/privacy-1.11.txt")));
        const FOLLOW = ["RN_SITE_FACTS", "RN_VISITORS", "RN_SELLS2", "RN_SELLS2_TEST", "RN_PROPOSALS2", "RN_PROPOSALS3", "RN_FATHOM", "RN_CALL_TRIGGERS", "RN_WORKFLOWS", "RN_P3_BRAND", "RN_LOOK2", "RN_VISITORS_SITES", "RN_MCP_OPENAI_UNLOCK", "RN_VISITORS_PACIFIC"];
        const asLive = withEnv(names, LIVE, () => renderToStaticMarkup(createElement(PrivacyView, { support: null, rn: true, v111: true })));
        const from = linesOf(asLive);
        const words = end(fold(from.slice(from.lastIndexOf("Who we are")).join(" ")));
        const k11 = [...then11].findIndex((c, i) => c !== words[i]);
        check("1.11 is word for word as it was published", then11.length > 20_000 && words === then11, [words.length, then11.length, words.slice(k11 - 60, k11 + 160), then11.slice(k11 - 60, k11 + 160)]);
        const moved = names.filter((n) => !FOLLOW.includes(n) && !(n in LIVE) && withEnv(names, { ...LIVE, [n]: "1", ...(n === "RN_CARD" ? { RN_CARD_KEY: "made-up" } : {}) }, () => renderToStaticMarkup(createElement(PrivacyView, { support: null, rn: true, v111: true, send: true, sow: true, firstReply: true }))) !== asLive);
        check("...whatever is turned on since: case studies, sending, first replies, SOWs and the card among them", ["RN_PULSE_CASE", "RN_SEND", "RN_CARD", "RN_PIPE2"].every((n) => names.includes(n)) && !moved.length, moved);
      }
      {
        // 1.12 to 1.17 the same way, with the switches as they were on live the day it came out, and whichever day it is read.
        const LIVE_12: Record<string, string> = { RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_LOOK2: "1", RN_SELLS2_TEST: "1", RN_SITE_FACTS: "place,size,people", RN_LIKE2: "1", RN_COMM3: "1", RN_PUBLIC_API: "https://rn.example" };
        for (const v of ["1.12", "1.13", "1.14", "1.15", "1.16", "1.17"]) {
          const then = end(fold(src(`scripts/fixtures/privacy-${v}.txt`)));
          const draw = (env: Record<string, string>, more = {}) => withEnv(names, env, () => renderToStaticMarkup(createElement(PrivacyView, { support: null, rn: true, ...(v === "1.12" ? { v112: true } : v === "1.13" ? { v113: true } : v === "1.14" ? { v114: true } : v === "1.15" ? { v115: true } : v === "1.16" ? { v116: true } : { v117: true }), ...more })));
          const LIVE = ["1.14", "1.15", "1.16", "1.17"].includes(v) ? { ...LIVE_12, RN_PROPOSALS2: "1", RN_PROPOSALS3: "1", RN_WORKFLOWS: "1" } : LIVE_12;
          const asLive = draw(LIVE);
          const from = linesOf(asLive);
          const words = end(fold(from.slice(from.lastIndexOf("Who we are")).join(" ")));
          const k = [...then].findIndex((c, i) => c !== words[i]);
          check(`${v} is word for word as it was published`, then.length > 20_000 && words === then, [words.length, then.length, words.slice(k - 60, k + 160), then.slice(k - 60, k + 160)]);
          const NEW = ["RN_GDRIVE", "RN_CASES", "RN_CASE_PAGES", "RN_PROOF_DOMAINS", "RN_PROOF_TRACK", "RN_PROOF_LEADS", "RN_SITE_CONNECT", "RN_LOOK_HOME", "RN_PULSE_CASE", "RN_PULSE_WINS", "RN_PULSE", "RN_SEND", "RN_PIPE2", "RN_MONEY", "RN_MONEY_SOW", "RN_FIRST_REPLY", "RN_CARD"];
          const moved = NEW.filter((n) => draw({ ...LIVE, [n]: "1", ...(n === "RN_CARD" ? { RN_CARD_KEY: "made-up" } : {}) }, { send: true, sow: true, firstReply: true }) !== asLive);
          check("...whatever is turned on since: public pages, Drive, case studies, sending, first replies, SOWs and the card among them", !moved.length && draw({ ...LIVE, ...Object.fromEntries(NEW.map((n) => [n, "1"])) }) === asLive, moved);
        }
      }
      const changed7: string[] = [];
      for (const [say, env] of [["nothing on", {}], ["all 1", every("1")], ["all on", every("on")], ...names.map((k) => [k, { [k]: "1" }] as const), ["money and SOWs", { RN_PIPE2: "1", RN_MONEY: "1", RN_MONEY_SOW: "1" }]] as [string, Record<string, string>][]) {
        const x = await page(PRIVACY_BEFORE, env);
        if (x.words.replace(fixed, "") !== then7) changed7.push(say);
      }
      check("1.7 is word for word as it was published whatever is turned on, each switch alone and all together", !changed7.length, changed7);
      const olds = readdirSync(new URL("./fixtures", import.meta.url)).flatMap((f) => /^privacy-(.+)\.txt$/.exec(f)?.[1] ?? []).sort();
      check("those are all the older versions there are", olds.join() === [PRIVACY_BEFORE, "1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.15", "1.16", "1.17"].sort().join() && !olds.includes(PRIVACY_VERSION), olds);
      const now = await page(undefined, every("1"));
      const none = await page(undefined, {});
      check("and the version people join with says Money and the people in a deal whether they are on yet or not, each with when it starts, in the owner's own words", [now, none].every((v) => [
        "What you keep in Money: your clients, what each one pays, the dates and the notice, any month off, your goal, and what you answered when Merlin asked about them. You type it, or it comes from a deal you won or a seat you added. Only you see it: no other member, no admin and no email. This starts once Money is on Your pipeline.",
        "the names and job titles of the people you add to a deal, your notes about calls, your reminders and the prices you type. More people on a deal, call notes, reminders and prices start once Your pipeline has them.",
        "all you keep in Money", "Money, once it is on Your pipeline: your clients and what they pay, kept for you alone.",
      ].every((x) => v.whole.split(x).length === 2)) && !none.whole.includes("SOW"), [now, none].map((v) => v.whole.match(/[^.]*\bMoney\b[^.]*\./g)));
    }
    // An email or phone costs and earns 3 credits, so 1.9 says no "a credit" of a fact; 1.7 stays as published.
    check("1.9 says what others pay for a fact, and what Undo takes back, at today's prices", ["Other members see them free or for credits, depending on the fact.", "Undo takes it back, with what it earned, until someone unlocks or confirms it."].every((x) => pt.includes(x)));
  }
  {
    // Sending from Gmail (RN_SEND): 1.7 as published says never, so what turning it on changes is said above it, and only while it can be turned on.
    const on = textOf(renderToStaticMarkup(createElement(PrivacyView, { support: null, next: false, send: true })));
    const [top, was] = [on.slice(0, on.indexOf("Everything below is version 1.7")), on.slice(on.indexOf("Everything below is version 1.7"))];
    check("1.7 with sending on: what the first tap turns on, the line beside the button, and what it changes in 1.7", top.includes("Merlin says what it turns on before Google asks.") && SEND_WORDS.ask.includes("sends this from your Gmail") && top.includes("never goes by itself unless you also let Merlin read your Gmail headers") && top.includes("Without that, Merlin asks you on the day, and nothing goes until you approve it.") && top.includes("It is off until you tap it for the first time and say yes on Google's page.") && top.includes("never sends anything in your Google account. With your yes, that changes in one way") && top.includes("disconnecting Google takes your yes back"), top.slice(-1500));
    check("1.7 as published is the same with sending on, and with it off nothing about it shows", was.includes("It never changes, sends or deletes anything in your Google account.") && !was.includes("gmail.send") && !ot.includes("gmail.send"));
  }
  check("what a 1.7 member may turn on is said above it, apart: names in pods off until they do, a count until then", ot.includes("What you can turn on yourself") && ot.includes(`It is off unless you turn it on. Then it works like this. ${POD_SEES} While it is off, a pod you said yes to sees how many people you know at each company, and where you know a fractional who worked there, never who.`) && ot.includes("Everything below is version 1.7 as it was published."));
  check(
    "1.9 lists what changed: Google names in emails to the member alone, that Resend gets them, the hour emails come",
    ["With your yes, Merlin's emails to you can name people in your Google contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Merlin asks once Google is connected. Until you say yes, its scheduled emails use nothing from your Google account, and its alert emails name nobody only that account knows. The emails go only to you and never include a contact's email address. You can change your answer in Settings at any time.", "Resend, which delivers Merlin's emails, receives those emails, so it receives those names.", "Scheduled emails reach you at the right hour where you are."].every((x) => nt.includes(x)) &&
      !ot.includes("receives those names") && ot.includes("with two exceptions you control"),
  );
  check("both versions carry the Limited Use sentence, and no em dash", ot.includes(LIMITED_USE) && !ot.includes("\u2014") && nt.includes(LIMITED_USE) && !nt.includes("\u2014"));
  {
    // The member's time zone: said while it is saved (lib/table.ts keepZone, called as Home and a company open), and gone when their account is.
    const saves = /\(d\.zones \?\?= \{\}\)\[me\.id\] = tz/.test(src("lib/table.ts")) && /\bkeepZone\(token, tz\)/.test(src("app/api/table/route.ts"));
    check("the time zone the browser reports is on the page while Merlin saves it, said once in each version; 1.11 names a visitor's apart", saves && ZONE_LINE.includes("the last one your browser reported") && [ot, mt, nt].every((x) => x.split(ZONE_LINE).length === 2) && [ot, mt].every((x) => x.match(/time zone/gi)?.length === 1), { saves, says: [ot, nt].map((x) => x.match(/[^.]*time zone[^.]*/gi)) });
    check("a closed account's time zone is deleted", /\bdel\(s\.zones\);/.test(src("lib/table.ts")));
    check("the day a line was added shows beside the date, never one still to come; the version and its day stay", ob.includes(`dateTime="${PRIVACY_UPDATED}"`) && !pt.includes("· Updated") && ot.includes(`Updated ${PRIVACY_UPDATED_WORDS}`) && PRIVACY_UPDATED <= new Date().toISOString().slice(0, 10) && PRIVACY_BEFORE === "1.7");
  }
  check(
    "Google's Limited Use sentence, word for word",
    LIMITED_USE === "Merlin's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements." && pt.includes(LIMITED_USE),
    (pt.match(/.{0,80}Limited Use requirements.{0,10}/) ?? [])[0],
  );
  check("it links the User Data Policy", GOOGLE_POLICY_URL === "https://developers.google.com/terms/api-services-user-data-policy" && pb.includes(`href="${GOOGLE_POLICY_URL}"`));
  check("a Google user data part at #google", /<section[^>]*id="google"/.test(pb) && pt.includes("Google user data"));
  check(
    "it says Google data is for the member alone: never other members, sold, ads, AI training; humans only with permission, security or law",
    ["Show other members who you know, except in your pods", "Sell it", "Use it for advertising", "Use it to train AI models", "except with your permission, for security", "as the law requires", "your own warm paths, meetings and pipeline"].every((t) => pt.includes(t)),
  );
  check("it says what is never read: titles, descriptions, locations, subjects, text", ["Never an event's title, description, location or attachments", "Never a subject, a snippet, the text of an email"].every((t) => pt.includes(t)));
  check("each source: members, public company websites, job boards, Google, the LinkedIn export, signers", ["From you, when you are a member", "Company websites", "job boards", "From Google, only if you connect it", "From a connections file you upload, only if you upload it", "From people who sign a proposal"].every((t) => pt.includes(t)));
  check("every processor is named", ["Railway", "Backup storage", "Resend", "Stripe", "Slack", "Google", "Claude, ChatGPT or another app you connect"].every((t) => pt.includes(t)));
  check(
    "Merlin drafting: Anthropic named, the transcript and the draft's inputs go to it, it doesn't train on them, and Merlin doesn't keep the transcript",
    pt.includes("Anthropic, which writes and reads for Merlin") && pt.includes("If you ask Merlin to draft it, the transcript and the draft's inputs go to Anthropic to write that draft. Merlin keeps the draft, not the transcript.") && pt.includes("don't let it train its models") && pt.includes("A transcript Merlin drafts from: not kept"),
  );
  check("documents to sign: stored privately, for the member and the people they send it to", pt.includes("Documents you upload to be signed") && pt.includes("stored privately on Merlin's server") && pt.includes("a proposal or a document for signature") && pt.includes("drawn signature"));
  check("the version was bumped for it", atLeast(PRIVACY_VERSION, "1.4"));
  // Enrich with Clay (Privacy 1.4, effective November 25, 2026): a member-connected service, what is sent, results private, off until switched on.
  check(
    "Clay: named as a service the member connects, only their full name and company website (no title), never California, outside the US or opted out, results private to the member until they add it",
    [
      "Only if you connect your own Clay account",
      "that person's full name and their company's website, one person at a time",
      "Never their title, email, phone or anything else",
      "Never a person Merlin knows is in California or outside the United States, or who asked to be removed",
      "What your Clay finds, if you connect Clay",
      "It is private to you until you add it",
      "only when you tap Add to Merlin does it go into the exchange",
      "Nothing is added without your tap, and members can't export it",
      "Your Clay access: until you disconnect Clay on Integrations",
    ].every((x) => pt.includes(x)) &&
      ["who: \"Clay\"", "full name and their company's website domain, one person per request", "private contact data until they add it", "Only when the member taps Add to Merlin", "Members can't export it.", "<li>Clay: off unless turned on.</li>"].every((x) => src("app/data/DataFlows.tsx").includes(x)) &&
      src("docs/data-flows.md").includes("Clay"),
  );
  // Close as merged (Privacy 1.3): readers and the notice, reminders, link length, sealed PDFs and Check a copy, the member's saved signature, Granola.
  check(
    "the policy carries Close as merged: readers told on the page and a download after signing, reminders, link length, the sealed PDF and Check a copy, the saved signature, Granola's connection encrypted and no transcript kept",
    [
      "The page says so near its foot",
      "only a download of the signed PDF from its page is, and that page says so too",
      "2 days after it was sent if it hasn't been opened, 7 days after if it hasn't been signed, and 2 days before the link closes",
      "A signing link works for 30 days unless the sender picked another length (14, 60 or 90 days) or no end date",
      "The PDF is sealed: a fingerprint of the file (SHA-256), signed with Merlin's own key",
      "is never stored, logged or sent anywhere",
      "Your saved signature, if you set one",
      "Only you can apply it",
      "Merlin keeps the connection, encrypted, and never a transcript.",
      "Your Granola connection: until you disconnect Granola in Integrations, which deletes it.",
      "the option and add-ons they picked",
    ].every((x) => pt.includes(x)) && /Granola ?Only if you connect Granola\. Merlin asks Granola, as you,/.test(pt),
  );
  check("what it never sells is what members keep private, never a bare claim that credits belie; nothing of theirs trains a model", NEVER_SELL.every((x) => pt.includes(x)) && !/never sells? personal data/i.test(pt) && pt.includes("The short version: Merlin never sells what is private to you or a list of people, never lets") && pt.includes("We never use your data to train anyone's models.") && !/calls no AI model/.test(pt));
  check("1.12 says AI only in what Google asks a policy to say, and in a company's own name", pt.includes(LIMITED_USE) && !/\bAI\b/.test(pt.split(LIMITED_USE).join("").split("Use it to train AI models, ours or anyone else's.").join("").split("AI Ark").join("")), pt.match(/.{30}\bAI\b.{30}/g));
  check("deletion: Disconnect, the LinkedIn import, Remove my name, closing an account", ["Turning Google off, in Settings under Connections, deletes all of it at once", "Delete removes the file", "Remove my name", "Closing your account"].every((t) => pt.includes(t)));
  // Own sites (lib/ownsites): one plain sentence, in the policy, the data page and the doc (since version 1.2).
  const ownLine = "Merlin also reads the email addresses that fractionals publish on their own business websites";
  check(
    "own sites: the policy says Merlin reads the emails fractionals publish on their own business websites, US only, to invite them and show members, removable at /remove",
    atLeast(PRIVACY_VERSION, "1.3") &&
      pt.includes(PEOPLE.own) && PEOPLE.own.includes("for people in the United States only, to invite them to join Merlin or claim their seats, and to show members") &&
      mt.includes(`${ownLine}, for people in the United States only, to invite them to join Merlin or claim their seats and to show members. Anyone can remove their name and email at Remove my name.`) &&
      // Shown to members for credits (RN_OWNSITES); what a member's own email finder finds stays theirs: the data page and the doc say both.
      src("app/data/DataFlows.tsx").includes(`${ownLine}, US only and never for a person in California, to invite them to join Merlin or claim their seats, and to show members, who open one with credits. What a member's own email finder finds shows to that member only. Anyone can remove their name and email at /remove.`) &&
      src("docs/data-flows.md").includes("to invite them to join Merlin or claim their seats, and to show members, who open one with credits (`RN_OWNSITES=1`). What a member's own email finder finds (`State.finds`) shows to that member only. Anyone can remove their name and email at `/remove`"),
  );
  check(
    "deletion of Google data: the pipeline is cleared too, and access removed at Google means deleted after 30 days",
    ["That includes what came from Google on Your pipeline", "An entry Merlin opened from your Gmail alone is deleted", "without the contact's name, title or email from Google", "If you don't reconnect within 30 days of that date, Merlin deletes what it read from Google", "Merlin deletes it 30 days after it finds the access removed"].every((t) => pt.includes(t)),
  );
  check(
    "no caveat that pipeline entries keep Google names, or that revoked data is kept",
    !/stay until you remove them, with the contact|stays on Your network until you choose|keeps what it already worked out/.test(pt) && !/keeps what it already worked out until/.test(src("docs/google-verification.md")),
  );
  check("the verification kit and the data page say the 30-day rule", /30 days/.test(src("docs/google-verification.md")) && /30 days later unless you reconnect/.test(src("app/data/DataFlows.tsx")) && /30 days/.test(src("docs/data-flows.md")));
  // Privacy 1.8 (owner, Dec 22, 2026): a member who connected Google and said yes may be emailed about their own contacts by name.
  check(
    "names from the member's own Google contacts, in emails to that member alone: one of seven exceptions, Resend's line, how Merlin uses it, and the data page",
    atLeast(PRIVACY_VERSION, "1.8") &&
      nt.includes("Merlin transfers Google data to no one, with seven exceptions you control.") &&
      nt.includes("And with your yes, Merlin's emails to you can name people in your own contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Those emails go only to you, through Resend, Merlin's email provider. They never include a contact's email address. You can take your yes back in Settings, and disconnecting Google ends it.") &&
      nt.includes("With your yes, Merlin's emails to you can name people in your own contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Merlin asks first, and until you say yes its scheduled emails use nothing from your Google account and its alert emails name nobody only that account knows.") &&
      nt.includes("We will never use Google data in a new way without asking you first.") &&
      nt.includes("including names from the connections file you upload and, with your yes, from your Google contacts, in emails sent only to you") &&
      ["and, with their yes, from their Google contacts, in emails sent only to them", "on Merlin and in Merlin&apos;s emails to that member alone"].every((x) => src("app/data/DataFlows.tsx").replace(/\s+/g, " ").includes(x)) &&
      ["docs/data-flows.md", "docs/google-verification.md"].every((x) => src(x).includes("Merlin's emails to that member alone")),
  );
  // Pods (owner, Dec 22, 2026): Privacy 1.8 says what a pod sees everywhere it said nothing was shown to another member.
  check(
    "pods: what changes, how Merlin uses it, what it never does, transfers and what other members see all say names, agreed to at joining; no absolute is left",
    nt.includes(`Pods. ${POD_SEES}`) &&
      nt.split(POD_SEES).length === 4 &&
      ["We never show another member who you know, your pipeline or your writing voice. The one exception is your pods: their members see names of people you know, unless you turn that off.", "Show other members who you know, except in your pods: names, titles and companies. Never an email address or phone number, and never anyone outside those pods.", "apart from what your pods see", "And the people in your pods see the names, titles and companies of people in your Google data, and how well you know them, never an email address or phone number.", "Merlin says so when you join and beside Connect Google. A Google account you connected without that line stays out until you turn it on in What you share.", "except that your pods see names of people you know, unless you turn that off.", "You agree to version 1.18 when you join, and the line beside the button says what it turns on.", "the date you agreed to this policy and its version"].every((x) => nt.includes(x)) &&
      !["We never show your Google data, your connections file", "Show it to other members", "never shows your Google data, your network", "They never see who", "separate yes"].some((x) => nt.includes(x)),
    nt.split(POD_SEES).length,
  );
  check(
    "Google in 1.16: Clay is a transfer, a sale moves Google data only after a yes, it is turned off in Settings, Gmail is for invited members, all again under Changes, and 1.15 has none of it",
    [G16.CLAY_TRANSFER_116, `we will tell members first. ${G16.MERGER_116}`, "In Settings, under Connections, turning Google off revokes Merlin's access at Google", G16.DRIVE_OFF_116, G16.GMAIL_116, G16.GOOGLE_CHANGES_116.join("")].every((x) => nt.includes(x)) &&
      !/Your network, Disconnect and delete|Disconnect and delete everything, on Your network/.test(nt) &&
      [G16.CLAY_TRANSFER_116, G16.MERGER_116, G16.GMAIL_116].every((x) => !t15.includes(x)),
  );
  check("a member's own assistant and their own alerts: what leaves is said in full", ["Merlin answers with the companies you know people at, how many people and how many of them decide, how warm each is, how often you met, when you were last in touch and when you next meet, and past clients your calendar suggests.", "And a number alone, such as how many ways in you have at a company, can be in the alerts and workflows you send to your own email or Slack.", "Merlin also tells you when someone you know has a new job."].every((x) => nt.includes(x)));
  // The Revenue Nomad link (owner's coordinator, Dec 22, 2026): the lookup runs before any tap, and the policy says so, what is kept and for how long.
  check(
    "Revenue Nomad: the lookup by sign-in email alone, before any tap, the copy and how long it stays, in the policy, and what changed; the data page and its doc agree",
    ["The lookup happens before you tap anything, and sends only that email address, to Revenue Nomad's own service.", "If you add nothing from it, Merlin deletes the copy 30 days after the last lookup. If you do, the copy stays until your account's data is deleted.", "Nothing from your Revenue Nomad profile goes on your Merlin profile until you tap to add it."].every((x) => nt.split(x).length === 2) && nt.includes("Your Revenue Nomad profile. Merlin looks it up with the email you sign in with, during set-up and when you visit later.") &&
      nt.includes("It can also read whether you added your Revenue Nomad profile, and your badge level if you did.") &&
      nt.split("The address of a Google account you connect is never sent to Revenue Nomad.").length === 2 &&
      src("app/data/DataFlows.tsx").includes("The email address the member signs in with, and nothing else.") &&
      src("docs/data-flows.md").includes("The email address the member signs in with, and nothing else."),
  );
  {
    // Privacy 1.11 (owner, Dec 28, 2026): one policy for every use. Each sentence is lib/policy/uses.ts, and is read against the code.
    const none = U.said({});
    const all = { RN_PROPOSALS2: "1", RN_CALL_TRIGGERS: "1", RN_WORKFLOWS: "1", RN_FATHOM: "1", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_LOOK2: "1", RN_PROPOSALS3: "1", RN_P3_BRAND: "1", RN_PULSE_CASE: "1", RN_PULSE_WINS: "1", RN_PULSE: "1", RN_PULSE_AUTO: "1", RN_PIPE2: "1", RN_MONEY: "1", RN_MONEY_SOW: "1", RN_FIRST_REPLY: "1" };
    const page = (o: object) => textOf(renderToStaticMarkup(createElement(PrivacyView, { support: null, rn: true, ...o })));
    const data = () => textOf(renderToStaticMarkup(createElement(DataFlows, { rn: true, sow: true })));
    const keep = Object.fromEntries(Object.keys(all).map((k) => [k, process.env[k]]));
    const set = (o: Record<string, string | undefined>) => Object.keys(all).forEach((k) => (o[k] === undefined ? delete process.env[k] : (process.env[k] = o[k])));
    const cut = (x: string) => x.slice(x.lastIndexOf("Who we are"));
    set({});
    const off = { now: page({}), v10: cut(page({ v110: true })), v9: cut(page({ v19: true })), data: data() };
    set(all);
    const on = { now: page({ sow: true, firstReply: true }), v10: cut(page({ v110: true, sow: true, firstReply: true })), v9: cut(page({ v19: true, sow: true, firstReply: true })), data: data() };
    set(keep);
    const O = U.said(all);
    {
      // Two uses still being built, each with its own switch: no word of either until it is on, then the same row on both pages.
      const both = () => [textOf(renderToStaticMarkup(createElement(PrivacyView, { support: null }))), data()];
      const was = [process.env.RN_CARD, process.env.RN_SELLS2, process.env.RN_SELLS2_TEST] as const;
      const KEYS = ["RN_CARD_KEY", "RN_CARD_KEY_NEXT", "RN_CARD_TEST_KEY", "RN_SITE_FACTS", "RN_LIKE2"] as const;
      const had = KEYS.map((k) => process.env[k]);
      KEYS.forEach((k) => delete process.env[k]);
      const at = (card?: string, sells?: string, test?: string) => {
        delete process.env.RN_CARD;
        delete process.env.RN_SELLS2;
        delete process.env.RN_SELLS2_TEST;
        delete process.env.RN_CARD_KEY;
        if (card) Object.assign(process.env, { RN_CARD: card, RN_CARD_KEY: "a-made-up-live-key-for-checks" });
        if (sells) process.env.RN_SELLS2 = sells;
        if (test) process.env.RN_SELLS2_TEST = test;
        return both().map((x) => [/Revenue Nomad's Overview page/, /One use holds nothing of yours, so it needs no yes|Merlin also uses an AI model to read what a company does/].map((r) => (r.test(x) ? 1 : 0)).join("")).join();
      };
      const got = [at(), at("1"), at(undefined, "1"), at(undefined, undefined, "1"), at("1", "1")];
      const [pol, dat] = both();
      const olds = () => [{ v110: true }, { v19: true }, { next: false }].map((o) => textOf(renderToStaticMarkup(createElement(PrivacyView, { support: null, ...o })))).join();
      const said = olds();
      at();
      const [polOff] = both();
      check("the card's two paragraphs, beside the line that a connected Google address is never sent; no older version says a word of either use", U.RN_CARD_SAYS.every((x) => pol.includes(x) && !polOff.includes(x)) && pol.includes("The address of a Google account you connect is never sent to Revenue Nomad.") && said === olds());
      check("and nothing says what Revenue Nomad does with its copy, only what Merlin asks", [pol, dat].every((x) => x.includes("asks Revenue Nomad to refresh its copy at least every hour") && !/Revenue Nomad (keeps|deletes|saves) (the|its)/.test(x)));
      const names = [SELLS2_SAYS.gets, SELLS2_SAYS.also, SELLS2_SAYS.change].every((x) => pol.split(x).length === 2 && !polOff.includes(x)) && dat.split(SELLS2_SAYS.data).length === 2;
      check("companies' own websites: the reader's own words, each once, under Anthropic, in what we never do, in what changed, and on the data page", names, [SELLS2_SAYS.gets, SELLS2_SAYS.also, SELLS2_SAYS.change].map((x) => pol.split(x).length - 1).concat(dat.split(SELLS2_SAYS.data).length - 1));
      // As live has it on the day 1.11 is released: the card's test key alone looks nobody up, so no word of the card.
      at(undefined, undefined, "1");
      Object.assign(process.env, { RN_CARD: "1", RN_CARD_TEST_KEY: "a-made-up-test-key-for-checks", RN_LIKE2: "1", RN_SITE_FACTS: "place,size" });
      const [lp, ld] = both();
      const facts = "where the company is, how many people work there, when it was founded, the money it has raised";
      check("as live will be: the websites' words and what is read on them on both pages, and nothing of the card with a test key only", [SELLS2_SAYS.gets, SELLS2_SAYS.also, SELLS2_SAYS.change].every((x) => lp.includes(x)) && ld.includes(SELLS2_SAYS.data) && [lp, ld].every((x) => x.includes(facts) && !/Overview page/.test(x)) && !lp.includes(U.RN_CARD_SAYS[0]) && !U.said().card && U.said({ RN_CARD: "1", RN_CARD_KEY_NEXT: "a-made-up-next-key-for-checks" }).card && !U.said({ RN_CARD: "1", RN_CARD_KEY: "short" }).card);
      check("  no word of those facts while they are off", !polOff.includes(facts));
      check("  and the older versions say nothing of it", olds() === said);
      KEYS.forEach((k, i) => (had[i] === undefined ? delete process.env[k] : (process.env[k] = had[i])));
      at(...was);
      check("Revenue Nomad's card and reading public websites: one row each on both pages, only with its own switch", got.join(" ") === "00,00 10,10 01,01 01,01 11,11", got);
    }
    check("no switch turned on since changes a word of 1.10 or 1.9", on.v10 === off.v10 && on.v9 === off.v9 && off.v10.length > 20_000);
    const P11 = Object.values(U.PEOPLE);
    check("people who are not members, on the policy and the data page, in the same words", [off.now, off.data].every((x) => P11.every((y) => x.includes(y))));
    check("every company a name goes to is named", ["Findymail", "Anymail Finder", "FullEnrich", "BlitzAPI", "TryKitt", "Enrow", "AI Ark", "Anthropic", "Revenue Nomad's profile service", "Clay", "Granola"].every((x) => off.now.includes(x)));
    check("each use of Anthropic, and where the yes is taken back", off.now.includes(U.anthropicGets(none, false)) && on.now.includes(U.anthropicGets(O, true)) && ["A proposal:", "A workflow step", "A reply in Messages:", "A case study:"].every((x) => off.now.includes(x)) && ![off.now, on.now, off.data, on.data].some((x) => /\bresume\b/i.test(x)));
    const later = ["Fathom", "asks Firecrawl to look at that page", "record of wins", "Your weekly update", "starts when a call ends, Merlin looks", "reads your 3 newest calls", "A template made from a proposal you have used", "The best person to contact", "An SOW you add in Money"];
    check("a use that is switched off is on neither page, and is on both once it is on", later.every((x) => !off.now.includes(x) && on.now.includes(x)) && ["Your weekly update", "asks Firecrawl to look at that page", "The best person to contact"].every((x) => !off.data.includes(x) && on.data.includes(x)), later.map((x) => [x, off.now.includes(x), on.now.includes(x)]));
    // Privacy 1.12: said before any of it is switched on, and the same once it is.
    const ahead = [U.EVIDENCE.keeps, U.EVIDENCE.client, ...U.caseLink, U.CASES_WHEN, U.CASE_PAGE_WHEN, U.CLIENTS_ADDED, U.MONEY_SETUP, U.CALENDAR_READ, U.FIND_KEEPS, U.SIGNED_HIDDEN, U.KEEP.evidence, "Merlin also keeps a scrambled mark for each client and job it read", "Case studies from your Revenue Nomad page: when you tap Build from my profile in Evidence Bank", "For the look of a proposal or a case study, Merlin reads the colors and the logo on the client's own public website.", "On a deal in your pipeline, that includes its price, the month work starts", "your booking page link and the email your case studies show, your alerts and workflows"];
    check("1.12, and since: case studies, Find who I know, Money and a deal's details are said whatever is on, once each, and in no older version", [off.now, on.now].every((x) => ahead.every((y) => x.split(y).length === 2)) && ahead.every((y) => !off.v10.includes(y) && !off.v9.includes(y)), ahead.filter((y) => ![off.now, on.now].every((x) => x.split(y).length === 2)));
    check("...and the data page says the same of them", [off.data, on.data].every((x) => [U.EVIDENCE.client, ...U.caseLink, U.CASES_WHEN, U.CASE_PAGE_WHEN, U.CLIENTS_ADDED, U.MONEY_SETUP, U.FIND_KEEPS].every((y) => x.split(y).length === 2)));
    check("what no code does yet says that it starts later: hiding everywhere, companies added, the page's email, the review count", U.CASE_PAGE_WHEN.startsWith("These parts start once") && ["hiding the client everywhere at once", "the email on the page"].every((x) => U.CASE_PAGE_WHEN.includes(x)) && U.SIGNED_HIDDEN.includes("This starts once") && U.CLIENTS_ADDED.startsWith("Once Merlin adds") && U.RN_LOOKUP.includes("The number of reviews and the marks start once"));
    check("Settings says the start day of both documents until that day, and the day they were updated from it", versionLine(POLICY, "2026-12-31") === `Version 1.18 starts ${dayWords(POLICY.starts)}.` && versionLine(TERMS, "2026-12-31") === `Version 1.8 starts ${dayWords(TERMS.starts)}.` && [POLICY, TERMS].every((v) => versionLine(v, v.starts) === `Updated ${dayWords(v.released)}.`) && versionLine(TERMS, TERMS.starts) === `Updated ${dayWords(TERMS.released)}.`);
    // Privacy 1.13: the owner's seven sentences on Google Drive (Dec 29, 2026), word for word.
    const SEVEN = [
      "Merlin sees only the Google Drive files you pick.",
      "Merlin reads a picked file and does not keep it.",
      "Merlin keeps the file's name, its Google ID, the client and the terms.",
      "With your yes, the text of a picked file goes to Anthropic to be read.",
      "Merlin never creates, changes or deletes a file in your Drive.",
      "Disconnecting Google Drive deletes Merlin's key, the list of files, and any client or case study draft you have not kept.",
      "Your browser gets a one-hour Google key only when you pick files from Drive.",
    ];
    const times = (x: string, y: string) => x.split(y).length - 1;
    check("1.13: the seven sentences on Google Drive are the owner's, whatever is switched on", JSON.stringify(Object.values(U.DRIVE)) === JSON.stringify([SEVEN[0], SEVEN[1], SEVEN[2], SEVEN[3], SEVEN[4], SEVEN[5], SEVEN[6]]) && [off, on].every((v) => SEVEN.every((y) => times(v.now, y) === (y === SEVEN[3] ? 3 : 1) && times(v.data, y) === 1)), SEVEN.map((y) => [y, times(off.now, y), times(off.data, y)]));
    check("...in no version before 1.13", SEVEN.concat(U.DRIVE_WHEN).every((y) => ![off.v9, off.v10, t11, t12, ot].some((x) => x.includes(y))));
    check("who gets Google data: the text of a picked file is under Transfers, beside Anthropic's name and in the part on Drive", (() => { const i = off.now.search(/Transfers\s*Merlin transfers/); const a = off.now.indexOf("Anthropic, which writes and reads for Merlin"); return i > 0 && a > 0 && off.now.slice(i, off.now.indexOf("Disconnecting", i)).includes(SEVEN[3]) && off.now.slice(a, a + 6000).includes(`${SEVEN[3]} ${U.DRIVE_WHEN}`) && off.now.includes("with seven exceptions you control"); })());
    check("the line on Google's tokens no longer says that none reaches a browser, there alone", off.now.includes(`opened only on the server when Merlin talks to Google, and never logged. ${SEVEN[6]}`) && !off.now.includes("sent to a browser") && [t11, t12, ot].every((x) => x.includes("never logged or sent to a browser.")));
    check("1.13: notes in Money are said once on the policy and the data page, and in no version before 1.13", [off.now, on.now, off.data, on.data].every((x) => times(x, U.MONEY_NOTES) === 1) && [off.v9, off.v10, t11, t12, ot].every((x) => !x.includes(U.MONEY_NOTES)));
    check("what the code does beside the seven is said, on the policy and the data page, with when it starts", [off.now, off.data].every((x) => Object.entries(U.DRIVE_ALSO).every(([k, y]) => x.includes(k === "all" ? G16.DRIVE_OFF_116 : y)) && x.includes(U.DRIVE_WHEN)) && U.DRIVE_WHEN === "This starts once Google Drive is on Merlin.");
    // Privacy 1.14: a member's public pages, in the owner's sentences (Dec 29, 2026), word for word. Four of the first fifteen are put right.
    const PAGES14 = {
      public: [
        "A case study becomes public only when you press Publish.",
        "Anyone can read a public case study.",
        "Search engines can list a public case study.",
        "A public case study shows your name, title, photo, company, logo and website, and what you wrote.",
        "When you hide a client, Merlin leaves the client's name out of the page, its address, its picture and its PDF.",
        "Unpublish takes the page down at once, at your own web address too.",
        "Search engines and other websites can keep a copy for a while after you unpublish.",
        "Merlin keeps your company name, logo, website and colors to use on your case studies.",
        "Closing your account takes down your public pages at once.",
        "Anyone can report a public page to us.",
        "Merlin keeps the reason and the date of a report.",
        "Your Proof page shows the case studies you publish.",
        "Your Proof page shows your Revenue Nomad reviews only when you turn them on.",
        "Merlin keeps the web address you connect for your Proof page, and Cloudflare holds it for Merlin. Merlin checks the records of that address every day. This starts once your Proof page can have a web address of your own.",
      ],
      reading: [
        "When Merlin can name a reader's company, it records the day, the case study and how long they read.",
        "Merlin records when that company opens the Talk form or downloads the PDF.",
        "Merlin deletes those records after 60 days.",
        "Merlin counts your visits by day and keeps the counts for 60 days.",
        "Merlin does not record your public pages for a browser that asks not to be tracked.",
        "Merlin uses the reader's internet address to find the company, count visits and stop spam.",
        "Merlin does not keep that address.",
        "You see a person only when they send the form or open a link you made for them.",
        "To find the company, the address goes to Firecrawl and the lookup sources Firecrawl uses, with nothing else about the visit. Railway, which runs Merlin's server, keeps its own log of requests to it, and that log holds internet addresses.",
      ],
      leads: [
        "The Talk form gives you the sender's name, email, message and what they read in that visit.",
        "Merlin adds the sender's company from their email address, and their job title when you can see that company in Merlin.",
        "If the sender's company is new to Merlin, its name and website are added for every member to see.",
        "A message adds a deal to your Pipeline with the sender's name.",
        "Merlin tells you about new leads by email, and in Slack if you connect it.",
        "Merlin keeps a lead until you delete it, or until 30 days after you close your account.",
        "The sender's name stays on the deal it made.",
        "A sender can ask us to delete what they sent.",
        "Merlin keeps your Slack ID to mention you.",
        "What a sender read stays with their message.",
      ],
      website: [
        "When you connect your website builder, Merlin gets access to that website. The key is stored encrypted, never shown, and deleted when you disconnect or close your account.",
        "With that access Merlin adds a Case studies link and its visitor code, and changes your live website only when you press the button.",
        "When you disconnect Webflow, WordPress or Wix, Merlin takes off what it added. On Lovable you ask for that first, and then publish.",
        "For your Proof page, Merlin reads the logo, colors and menu links on your own website, and checks that website for a link to the page.",
      ],
      builders: [
        "Merlin keeps your website's address, the builder you name and whether you want an alert. Revenue Nomad sees how many members use each builder and how many want an alert.",
        "If you ask for an alert, Merlin tells you once, in Merlin and by email, when it can connect your builder.",
      ],
    } as Record<string, string[]>;
    const ALL14 = Object.values(PAGES14).flat();
    check("1.14: every sentence on a member's public pages is as the owner approved it", JSON.stringify(Object.fromEntries(U.PAGES_114.map((p) => [p.id, p.lines]))) === JSON.stringify(PAGES14), U.PAGES_114);
    check("...once each on both pages, whatever is switched on; hiding a client reads the same for a page you share", [off.now, on.now, off.data, on.data].every((x) => ALL14.every((y, i) => times(x, y) === (i === 4 ? 2 : 1))), ALL14.map((y) => [y, times(off.now, y), times(off.data, y)]).filter((x) => x[1] !== 1 || x[2] !== 1));
    check("...each part says when it starts, right under its name", [off.now, off.data].every((x) => U.PAGES_114.every((p) => /^This starts once /.test(p.when) && x.replace(/\s/g, "").includes([p.title, p.when, p.lines[0]].join("").replace(/\s/g, "")))));
    check("...and none is in an older version, nor the old words on hiding a client in this one", ALL14.every((y) => ![off.v9, off.v10, t11, t12, t13, ot].some((x) => x.includes(y))) && [off.now, off.data].every((x) => !x.includes("Hiding takes the name, logo and color off")) && [t12, t13].every((x) => x.includes("Hiding takes the name, logo and color off")));
    check("who gets something because of them is among the services, on both pages", [off.now, off.data].every((x) => [U.PAGES_GET.resend, U.PAGES_GET.slack, ...U.PAGES_GET.rows.map((y) => y.gets)].every((y) => times(x, y.trim()) === 1)));
    check("nobody is asked to check that a client said yes, in the policy, on the data page or in the older words' place", ![off.now, on.now, off.data, on.data].some((x) => /only after they say it is fine/.test(x)));
    check("what Claude or ChatGPT can read and save is said once each way, Money only while it is there", [U.ASSISTANT.reads(false), U.ASSISTANT.writes(false), U.ASSISTANT.asks, U.ASSISTANT.log].every((x) => off.now.includes(x)) && on.now.includes(U.ASSISTANT.reads(true)));
    check("the two sentences on what Merlin never sells are the owner's own words, on the policy", U.NEVER_SELL.join(" ") === "We never sell what is private to you: your contacts, calendar, pipeline, notes, clients, prices, calls, messages or files. We never sell a list of people. A member opens the work email or phone of people they pick, with credits." && U.NEVER_SELL.every((x) => off.now.includes(x)));
    const texts = ["app", "lib", "docs"].flatMap((d) => (readdirSync(new URL(`../${d}`, import.meta.url), { recursive: true }) as string[]).map((f) => `${d}/${f}`)).filter((f) => /\.(tsx?|md)$/.test(f) && !/^(app\/privacy\/Privacy\.tsx|lib\/policy\/uses\.ts)$/.test(f));
    const twice = texts.filter((f) => /sells? a list of people\./i.test(src(f)));
    check("the second one stands in one place in the app, and the listing for assistants quotes it whole", twice.join() === "docs/agent-directory-listing.md" && src(twice[0]).includes(U.NEVER_SELL[1]) && !texts.some((f) => src(f).includes("one person's work email or phone at a time")), twice);
    const sells = texts.filter((f) => /never sells? (your |any )?personal data/i.test(src(f)));
    check("no page, card, email or connector text says the old line; only the older versions of the policy keep it", !sells.length, sells);
    set(all);
    process.env.RN_GRANOLA = "1";
    const terms = textOf(renderToStaticMarkup(createElement(TermsView, { support: null, starter: 25 })));
    delete process.env.RN_GRANOLA;
    set(keep);
    check("the Terms: with Granola and call workflows on they name both, and don't say that Granola is off", /if you turn on a call workflow, for each new call with someone from outside your company\. Merlin doesn't keep the transcript/.test(terms) && !/off until Revenue Nomad|only when you pick/.test(terms), terms.match(/If you connect Granola.{0,420}/)?.[0]);
    check("where Granola is connected in the app: no claim that only a picked call is read, nor that a transcript sent out stays private", !/reads only the calls you pick|never reads a call you didn't pick/.test(src("app/post/GranolaSection.tsx")) && !["app/post/proposals3/builder/Builder.tsx", "app/post/proposals3/library/Library.tsx"].some((f) => /transcript stays private/.test(src(f))));
    check("what a member does in a pod, on both pages, and in no older version", [true, false].every((pods) => textOf(renderToStaticMarkup(createElement(DataFlows, { pods }))).includes(U.POD_DOES) === pods) && pt.includes(U.POD_DOES) && !ot.includes(U.POD_DOES), pt.includes(U.POD_DOES));
    {
      const cn = textOf(renderToStaticMarkup(createElement(ConnectorView, { mcpAddress: "https://example.com/api/mcp", support: "x@example.com" })));
      const less = [pt, textOf(renderToStaticMarkup(createElement(DataFlows, {})))].every((x) => x.includes(U.chatgptLess(false)));
      check("ChatGPT gets less, said alike on the policy, the data page, the connector page and the Terms: no open role Merlin knows came from a board that hasn't cleared it, and no credits spent", less && !ot.includes("ChatGPT gets less") && /ChatGPT can't spend credits: there you open the fact in Merlin/.test(cn) && /ChatGPT can't spend them/.test(terms) && !/can't spend/.test(U.chatgptLess(true)) && /leaves out open roles it knows came from job boards that haven't cleared their listings for it\./.test(U.chatgptLess(true)), less);
    }
    const callsOf = (x: string) => [U.granolaGets(O), U.fathomGets(O)].every((y) => x.includes(y));
    check("Granola and Fathom: the same words on both pages, with everything on and with everything off", callsOf(on.now) && callsOf(on.data) && off.now.includes(U.granolaGets(none)) && off.data.includes(U.granolaGets(none)));
    const untrue = /a call (you|the member) didn't pick|only when you pick(?! files from Drive)|only when the member picks|nothing else from (Granola|Fathom)|not sent to Merlin/;
    check("nothing says only a picked call is read, that nothing else is kept, or that a call stays in the browser, once that isn't so", !untrue.test(on.now) && !untrue.test(on.data) && !/Read a call you did not pick/.test(src("app/post/settings/model.ts")), [on.now, on.data].map((x) => x.match(untrue)?.[0]));
    check("what a call workflow keeps is said: which calls, drafts that can name the guest, the summary for 30 days", ["keeps which calls it has read", "drafts that can name the guest", "summary and what was agreed for 30 days"].every((x) => on.now.includes(x) && on.data.includes(x) && !off.now.includes(x)));
    check("Anthropic: past proposals, the case studies and the whole transcript are named, on the policy and beside each yes", ["the case studies on it", "the words of that proposal and its agreement", "the whole transcript of each new call", "when it drafts a proposal, who was on the call and what a proposal sends"].every((x) => on.now.includes(x)) && /the call you pasted and the case studies on it/.test(src("app/post/proposals3/MerlinOk.tsx")) && /a call's whole transcript/.test(src("lib/policy/words.ts")));
    check("on a Revenue Nomad card only the named company comes with its logo", [U.RN_CARD_SAYS[0], ...U.comingRows({ ...none, card: true }).map((r) => r.gets)].every((x) => x.includes("Only the named company comes with its logo.") && (x.match(/logo/g) ?? []).length === 1));
    check("and a member who said no to the Fractionals directory, or hides their name on their seats, is answered as not a member: said on both pages", /said no to the Fractionals directory, or hide your name on your seats, Merlin answers that the address does not belong to a member/.test(U.RN_CARD_SAYS[0]) && U.comingRows({ ...none, card: true }).every((r) => /said no to the Fractionals directory, or hides their name on their seats, is answered as not a member/.test(r.gets)));
    check("no em dash, no 1.8, no bare \"we never sell personal data\" with everything on", ![on.now, on.data].some((x) => /\u2014|\b1\.8\b|never sell personal data/.test(x)));
    const lines = [...P11, ...U.NEVER_SELL, U.NEVER_READ, U.OWN_EMAIL, ...Object.values(U.KEEP), ...U.caseLink, ...U.evidenceMore(O), U.PULSE_MAIL];
    check("the availability Merlin keeps is said, and 1.10 is left as it was", off.now.includes("your availability, your badge and score") && /availabilityWords\(rec\.data!\.availability\)/.test(src("lib/rnlink/index.ts")) && off.v10.includes("availability or reviews from the profile"));
    check("no line in the new words is empty or doubled", lines.every((x) => x.length > 20) && new Set(lines).size === lines.length);
  }
  // The Google submission says what the policy says (docs/google-verification.md), and each answer fits Google's box.
  {
    const kit = src("docs/google-verification.md");
    const answers = [...kit.matchAll(/^### (?:All four permissions|calendar\.\S+|contacts\.\S+)\n\n((?:>.*\n)+)/gm)].map((m) => m[1].replace(/^> ?/gm, "").trim());
    // December 30, 2026 (owner: "Make privacy more honest"): the kit is sent once names in pods are on. Each answer says who sees a name, unless the member switches it off, and the two other places where they can say yes.
    check("the Google submission: five answers of 1,000 characters or fewer, each saying pods see names unless they switch it off, where else they can say yes, and never an email, a phone or a meeting", answers.length === 5 && answers.every((x) => x.length <= 1000) && !/never (shown )?to other members|Nothing is shared with other members|sees (only )?a count/.test(answers.join(" ")) && answers.filter((x) => /(\(pods\)|pods\)) see names/.test(x) && x.includes("unless they switch it off in the pop-up before this page. They can also say yes in Settings or in the pod.") && /never emails, phones or meetings/i.test(x)).length === 4, answers.map((x) => x.length));
    check("the answer about names in pods quotes the pop-up as it stands, and says the people named did not agree", kit.includes(`"${GOOGLE_POD_LINE}" with a switch`) && kit.includes("the people named did not agree themselves") && kit.includes("two other places where they can say yes: Settings, and the pod itself"));
    // The repository is public: what the owner and a lawyer still weigh is kept outside it.
    check("the kit holds no private notes", !/To confirm|If Google still refuses|Don't claim more|lawyer|member's yes/i.test(kit), kit.match(/.{30}(To confirm|still refuses|claim more|lawyer|member's yes).{30}/i)?.[0]);
  }
  check("not for under 18", pt.includes("not for anyone under 18"));
  check(SUPPORT ? `the support address (${SUPPORT}) from RN_SUPPORT_EMAIL` : "no support address set: it says revenuenomad.com", SUPPORT ? pb.includes(`mailto:${SUPPORT}`) : pt.includes("Write to us from revenuenomad.com"));
  check("no owner notes and no em dashes", !/To confirm|—/.test(pt), (pt.match(/.{30}(To confirm|—).{30}/) ?? [])[0]);
  check("LinkedIn is never named: the member's own export is \"a connections file you upload\"", !/LinkedIn/.test(pt) && /a connections file you upload/.test(pt), [...pt.matchAll(/[^.]*LinkedIn[^.]*\./g)].map((m) => m[0]));
  check("it links Terms, the data page and Remove my name", ['href="/terms"', 'href="/data"', 'href="/remove"'].every((t) => pb.includes(t)));

  console.log("\nThe Terms of Service");
  const t = await get("/terms");
  const tb = bodyOf(t.html);
  const tt = textOf(t.html);
  check("/terms answers 200", t.status === 200, t.status);
  check("its title and heading", /<title>Terms of Service · Merlin<\/title>/.test(t.html) && tt.includes("Terms of Service"));
  check("the effective date and version", tb.includes(`dateTime="${TERMS_EFFECTIVE}"`) && tt.includes(`${new Date().toISOString().slice(0, 10) < TERMS_EFFECTIVE ? "Starts" : "Effective"} ${TERMS_EFFECTIVE_WORDS}`) && tt.includes(`Version ${TERMS_VERSION}`));
  // The Terms changed again for Close (reading activity and reminders, options, sealed PDFs, the member's own signature, contracts, Merlin's drafting by Anthropic, Granola): version 1.2, effective the same day.
  // Both documents share one effective date: Privacy 1.4 (Clay) moved it to November 25, 2026; the Terms stay 1.2.
  // Terms 1.3 (December 3, 2026): agent access is on Pro and Close (none on Free), and Close counts new proposals (15 a month, 3 in a trial, a pack of 10 for $15).
  // Privacy 1.7 moved the shared effective date to December 15, 2026; the Terms stay 1.3.
  // Privacy 1.9 starts on its own day (above).
  // Terms 1.4 (December 24, 2026, its own day): an email or phone costs 3 credits and one added earns 3, and a company on Free is stated at its real price.
  // Terms 1.8 (with Privacy 1.17): the page called Visitors, and Visitors+.
  // Terms 1.7 (with Privacy 1.15): what Free gets in Slack. It is said before its day whatever is on, and from its day while RN_FREE_SLACK is.
  // Terms 1.6 (January 1, 2027, with Privacy 1.12): the case studies and pages a member shares are theirs to answer for, and how a new version is posted.
  // Terms 1.5 (December 24, 2026): one more credit when another member confirms an email or phone you added.
  check("the Terms are 1.8, with Privacy 1.17's days, one date in both forms; Privacy 1.7 keeps its own day", TERMS_VERSION === "1.8" && TERMS_EFFECTIVE === POLICY_117.starts && (come15 || tt.includes("In Slack, one company a day with its name hidden, and the new open roles each week.")) && new Date(`${TERMS_EFFECTIVE_WORDS} 12:00 UTC`).toISOString().slice(0, 10) === TERMS_EFFECTIVE && tt.includes("and 1 more, once, when another member confirms it") && LEGAL_EFFECTIVE === "2026-12-15" && tt.includes("Version 1.8") && !tt.includes("Version 1.6") && tt.includes("You are responsible for the case studies and pages you share or publish from Merlin: that what they say is true, and that you may show the client's name, logo and words.") && tt.includes("we post the new version here and in Settings, with the day it starts, before it takes effect.") && !tt.includes("we tell members by email") && /email or phone number costs 3 credits/.test(tt) && /opening a company costs 3 credits/.test(tt));
  {
    // Visitors+ in the Terms, in the owner's words, with the numbers the server runs, and 1.7 as it was published at its own address.
    const TV = await import("../app/terms/Terms");
    const { NAMES_MONTH_MAX } = await import("../lib/visitors/core");
    const t7 = await get(`/terms?v=${TERMS_17.version}`);
    const tt7 = textOf(t7.html);
    const PLUS = "Visitors+ shows you up to 500 company names a month in Visitors for $35 a month. Pro's 75 names are part of the 500. Visitors+ is a separate subscription. It renews each month until you cancel it in Plan and billing. It needs a paid Pro plan and ends when Pro ends.";
    check("the Terms say Visitors+ in the owner's words, once, with Pro's real number; 1.7 does not", TV.VISITORS_PLUS_TERMS === PLUS && tt.split(PLUS).length === 2 && NAMES_MONTH_MAX.pro === 75 && !tt7.includes("Visitors+"));
    check("the Terms say what is new, one plain sentence each, with 1.7 a tap away", tt.includes(`What version 1.8 says that 1.7 didn't:${NAMED_117}Visitors+ is a new subscription: up to 500 company names a month in Visitors for $35 a month.`) && tb.includes('href="/terms?v=1.7"'));
    check("both versions of the Terms say when they are for you", tt.includes(come17 ? `Effective ${D17}` : `If you joined before that, it starts for you on ${D17}, and version 1.7 covers you until then.`) && tt7.includes("Version 1.7") && tt7.includes(`${come15 ? "Effective" : "Starts"} ${D15}`) && tt7.includes(`for them on ${D17}`));
    const env = { RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_PROPOSALS2: "1", RN_PROPOSALS3: "1", RN_WORKFLOWS: "1" };
    const names = Object.keys(process.env).filter((k) => /^RN_/.test(k));
    // Drawn as production draws it: Ultra, Proposals and Contracts as the code has them by default, whatever this run turns on.
    const SO = await import("../lib/soon");
    const lines = (v17: boolean) => { const l = withEnv(names, env, () => (SO.setPlanShow(SO.planShowNow()), renderToStaticMarkup(createElement(TV.TermsView, { support: null, starter: 25, v17 })))).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").split("\n").map((x) => x.trim()).filter(Boolean); return l.slice(l.lastIndexOf("These terms")); };
    const was = src("scripts/fixtures/terms-1.7.txt").trim().split("\n");
    // What Free gets in Slack was its notice until its day; from then the page says it while the switch is on.
    const slack = (x: string) => x.replace(` ${TV.FREE_SLACK_TERMS}`, "").replace("14-day Ultra trial", "14-day Pro trial"); // The trial's name is read once, as this run starts: Ultra is on in it, and off in production.
    check("Terms 1.7 is word for word as it was published", was.length > 100 && lines(true).map(slack).join("\n") === was.map(slack).join("\n"), lines(true).filter((x, i) => slack(x) !== slack(was[i] ?? "")).slice(0, 3));
    const now18 = lines(false);
    check("...and 1.8 changes nothing else: the name in one line, Visitors+, and what changed", was.map(slack).every((x) => now18.map(slack).includes(x.replace("Merlin's line for Who's looking on", "Merlin's line for Visitors on"))) && now18.length === was.length + 7, now18.filter((x) => !was.map(slack).includes(slack(x))));
    SO.setPlanShow(SO.planShowNow());
  }
  check(
    ULTRA
      ? "Terms 1.3: agent access is not on Free, and the proposal count and pack are stated"
      : "Terms 1.3: agent access is not on Free but on Pro, and no Ultra proposal count or pack while Ultra is coming soon",
    tt.includes("Agent access, connecting your own assistant to Merlin, is not included") &&
      !/requests a day/.test(tt) &&
      (ULTRA
        ? tt.includes("15 new proposals drafted by Merlin each calendar month") && tt.includes("A pack adds 10 more for $15")
        : tt.includes("Agent access, connecting your own assistant to Merlin, is not included: it is on Pro.") && !tt.includes("new proposals drafted by Merlin each calendar month") && !tt.includes("A pack adds")),
    [...tt.matchAll(/[^.]*(Agent access|requests a day|new proposals)[^.]*\./g)].map((m) => m[0]),
  );
  // Privacy 1.5 (December 2, 2026): backup storage holds data and uploaded files. Privacy 1.7 (December 15, 2026): copies are deleted after 30 days (lib/backup.ts pruneBackups).
  check(
    "Privacy 1.7: backups say what they hold, 14 days on the server and 30 off-site, then deleted, deleted data gone from every copy within 30 days",
    atLeast(PRIVACY_VERSION, "1.7") &&
      pt.includes("files members upload") &&
      pt.includes("Backups: Merlin keeps daily copies on its own server for 14 days and off-site copies for 30 days, then deletes them.") &&
      pt.includes("Data you deleted, including what came from Google, is gone from every copy within 30 days.") &&
      !pt.includes("kept and not deleted") &&
      /export const OFFSITE_KEEP_DAYS = 30;/.test(src("lib/backup.ts")) &&
      /const KEEP_DAYS = 14;/.test(src("lib/backup.ts")),
  );
  // Privacy 1.7: Gmail for any member who adds it (no longer test members only), what is read, what it is used for and kept, and how it is deleted; Approve and send's records for 90 days.
  check(
    "Privacy 1.7: Gmail read-only for anyone who adds it, its two uses, what is kept, Drop Gmail, and send records for 90 days",
    [
      "Gmail, only if you add it (read-only): the From, To, Cc and Date lines of your messages",
      "for the past 24 months. Never a subject, a snippet, the text of an email or an attachment.",
      "If you add Gmail, Merlin uses who each email was between and when for two things.",
      "an email out to someone at a company moves that deal to Sent, a reply from them moves it to Replied",
      "From Gmail: for each company, when you last emailed someone there and when they last wrote to you, with counts, and up to 8 people there",
      "Gmail: Drop Gmail deletes what Merlin found in your Gmail, on Your pipeline too.",
    ].every((x) => pt.includes(x)) &&
      pt.includes(G16.GMAIL_116) && !/test members|invite to test/.test(pt.split(G16.GMAIL_116).join("")) &&
      /export const KEEP_SENT_DAYS = 90;/.test(src("lib/send/types.ts")) &&
      /export const PEOPLE_MAX = 8;/.test(src("lib/google/types.ts")) &&
      /export const WINDOW_MONTHS = 24;/.test(src("lib/google/index.ts")),
  );
  // Privacy 1.6 (December 8, 2026): Invite the fractionals you know emails only the people the member picks, once, with one reminder.
  check(
    "Privacy 1.6: invites go only to the people the member picks, once, with one reminder, and to no one else in their contacts",
    atLeast(PRIVACY_VERSION, "1.6") && pt.includes("Merlin emails only the people you pick, once, with one reminder.") && pt.includes("never to anyone else in your contacts") && pt.includes("Email anyone in your contacts you didn") && pt.includes("Don") && pt.includes("email me again link"),
  );
  check(
    "the Terms carry Close as merged: reading activity told to the client, reminders and their switches, link length, options, the sealed PDF and /check, the member's signature, contracts, Anthropic, Granola off until switched on",
    [
      "tells your client so on the page",
      "only a download of the signed PDF is counted",
      "2 days after you send it if it isn't opened, 7 days after if it isn't signed, and 2 days before the link closes (never for a link with no end date)",
      "You can turn each reminder off as you send and afterwards",
      "(14, 60 or 90 days, or no end date)",
      "up to three options, and add-ons",
      "Anyone can check a copy at /check",
      "with a signature you save once; only you can apply it",
      "your saved signature can go on in one click",
      "Merlin reads it to find where everyone signs and places the fields",
      "written by an AI service, Anthropic, through its API",
      "Merlin reads a call's transcript from your Granola when you pick that call to draft from. Merlin doesn't keep the transcript",
      "Granola on Merlin is off until Revenue Nomad switches it on",
    ].every((x) => tt.includes(x)),
  );
  // Pro's cell is "You move it" while Ultra is on sale; while it is coming soon Pro has Ultra's cell (rowsShown).
  if (ULTRA) check("the Terms' plans say the pipeline row as compare.ts does: You move it, Moves to Won when they sign", tt.includes("Pipeline after a signature: You move it.") && tt.includes("Pipeline after a signature: Moves to Won when they sign.") && !/Moves itself when they sign|moving itself/.test(tt));
  else if (!CONTRACTS) check("Contracts coming soon: the Terms' pipeline row after a signature says Coming soon, as compare.ts does", tt.includes("Pipeline after a signature: Coming soon.") && !/Moves to Won when they sign|moving itself/.test(tt));
  else check("Ultra coming soon: the Terms' Pro moves the pipeline to Won when they sign, as compare.ts does", tt.includes("Pipeline after a signature: Moves to Won when they sign.") && !tt.includes("Pipeline after a signature: You move it.") && !/Moves itself when they sign|moving itself/.test(tt));
  check(
    `the plans' numbers are the billing rules' own${ULTRA ? "" : ", with no Ultra price while it is coming soon"}`,
    [`$${PRICES.month} a month or $${PRICES.year} a year`, ...(ULTRA ? [`$${PRICES.closeMonth} a month or $${PRICES.closeYear} a year`] : []), `$${PRICES.topup} for ${TOPUP_CREDITS} credits`, `A ${TRIAL_LABEL} when you finish onboarding`, `${EXTEND_DAYS} days longer`].every((x) => tt.includes(x)) &&
      (ULTRA || !tt.includes(`$${PRICES.closeMonth} a month`)),
  );
  // Pro and Close in the Terms are lib/billing/compare.ts's own: each plan's price and line, and its column of every row.
  const planText = (k: "pro" | "close") => {
    const from = tb.indexOf(`data-terms-plan="${k}"`);
    // Pro runs to Ultra's plan, or to the top-up while Ultra is coming soon and not listed.
    const closeAt = tb.indexOf('data-terms-plan="close"');
    const to = k === "pro" && closeAt >= 0 ? closeAt : tb.indexOf("Top-up", from);
    return from < 0 || to < 0 ? "" : textOf(tb.slice(from, to));
  };
  const [proT, closeT] = [planText("pro"), planText("close")];
  // The plans and rows as shown (compare.ts plansShown, rowsShown): PLANS and PLAN_ROWS while Ultra is on sale and Proposals open.
  const shownPlans = plansShown();
  const shownRows = rowsShown(PLAN_ROWS);
  check(
    `Terms and lib/billing/compare.ts agree: ${ULTRA ? "Pro's and Ultra's" : "Pro's (Ultra coming soon, not listed)"} names, prices, lines and every row as shown`,
    (ULTRA ? (["pro", "close"] as const) : (["pro"] as const)).every((k) => {
      const i = shownPlans.findIndex((x) => x.key === k);
      const p = shownPlans[i];
      const t = k === "pro" ? proT : closeT;
      return !!p && t.includes(p.name) && t.includes(`$${p.month} a month or $${p.year} a year. ${p.line}`) && shownRows.every((r) => t.includes(`${r[0]}: ${r[i + 1]}.`));
    }) &&
      (ULTRA ? PROPS ? JSON.stringify(shownPlans) === JSON.stringify(PLANS) : true : !tb.includes('data-terms-plan="close"')),
    [proT.slice(0, 400), closeT.slice(0, 400)],
  );
  if (ULTRA && PROPS)
    check(
      "Pro can't send for signature in the Terms; Close can",
      proT.includes(`${PRO_LEAVES_OUT_SAY} are not on ${TIER_NAME.pro}`) && /^Sending for signature/.test(PRO_LEAVES_OUT_SAY) && !/sending proposals for signature/i.test(proT) && CLOSE_ADDS.every(([what]) => closeT.includes(what.toLowerCase())) && closeT.includes("send and get signed"),
      proT,
    );
  else if (ULTRA)
    check("Proposals coming soon: Pro can't send contracts for signature in the Terms; Ultra can, and no proposal is sold", proT.includes(`are not on ${TIER_NAME.pro}`) && /sending your contracts for signature/i.test(proT) && closeT.includes("Contracts and e-signature: Send your own contracts for e-signature, unlimited.") && closeT.includes("Proposals: Coming soon."), proT);
  else if (!CONTRACTS)
    check("Contracts coming soon: Pro's plan in the Terms sells no contract or e-signature, and nothing is said to be Ultra's alone", proT.includes("Contracts and e-signature: Coming soon.") && !/Send your own contracts for e-signature/.test(proT) && !proT.includes(`are not on ${TIER_NAME.pro}`) && !/On Ultra you (can|can also)/.test(tt), proT);
  else
    check(
      "Ultra coming soon: Pro sends your own contracts for e-signature in the Terms, nothing is said to be Ultra's alone, and the proposals' features Pro has name Pro",
      proT.includes("Contracts and e-signature: Send your own contracts for e-signature, unlimited.") && !proT.includes(`are not on ${TIER_NAME.pro}`) && !/On Ultra you (can|can also)/.test(tt) && tt.includes("On Pro you can give your client up to three options"),
      proT,
    );
  check("the sender's duty, word for word from the proposals", tt.includes(SENDER_DUTY));
  check("signing links' days match the server's", /export const SIGN_DAYS = (\d+);/.exec(src("lib/proposals/store.ts"))?.[1] === String(SIGN_LINK_DAYS) && tt.includes(`Signing links work for ${SIGN_LINK_DAYS} days`));
  check("contributions, acceptable use, as is, the connector, cancellation, liability", ["give Revenue Nomad a worldwide", "scrape", "resell", "harass", "anti-spam", "A likely email is a guess", "The connector and your AI assistant", "You can cancel at any time", "Limitation of liability"].every((x) => tt.includes(x)));
  check("no refund is promised", tt.includes("Payments are not refunded") && !/we (will )?refund|full refund/i.test(tt));
  check(
    "governing law: the State of Connecticut, disputes in the state and federal courts located in Connecticut, no placeholder",
    GOVERNING_LAW === "the State of Connecticut" && DISPUTE_COURTS === "the state and federal courts located in Connecticut" && tt.includes("governed by the laws of the State of Connecticut") && tt.includes("heard in the state and federal courts located in Connecticut") && !/To confirm|State of ___|\[STATE\]/.test(tt),
  );
  check("no owner notes and no em dashes", !tt.includes("To confirm") && !tt.includes("—"), (tt.match(/.{30}—.{30}/) ?? [])[0]);
  check("it links the Privacy Policy", tb.includes('href="/privacy"'));

  console.log("\nWhere they are linked");
  // The landing page is drawn in the browser (app/Root.tsx), so its footer is checked in its source: next to the data page's link.
  const home = await get("/");
  const foot = /<footer className="mk-foot">[\s\S]*?<\/footer>/.exec(src("app/landing/skin/SkinLanding.tsx"))?.[0] ?? "";
  check("the landing page's footer links Privacy and Terms, next to the data page", home.status === 200 && /href="\/data"[\s\S]{0,120}href="\/privacy"[\s\S]{0,80}href="\/terms"/.test(foot), home.status);
  const sign = await get("/sign/not-a-real-link");
  check("the signing page links Privacy and Terms", sign.status === 200 && bodyOf(sign.html).includes('href="/privacy"') && bodyOf(sign.html).includes('href="/terms"'), sign.status);
  const signed = await get("/signed/not-a-real-link");
  check("the signed copy links Privacy and Terms", bodyOf(signed.html).includes('href="/privacy"') && bodyOf(signed.html).includes('href="/terms"'), signed.status);
  const settings = src("app/post/Settings.tsx");
  check("Your credits' data card links both", /export function DataLink[\s\S]*href="\/privacy"[\s\S]*href="\/terms"/.test(settings) && src("app/post/Credits.tsx").includes("<DataLink />"));
  const net = src("app/post/network/Network.tsx");
  check(
    "each Connect Google has How Merlin uses your Google data, to /privacy#google",
    net.includes('href="/privacy#google"') && net.includes("How Merlin uses your Google data") && (net.match(/<GooglePolicyLink \/>/g) ?? []).length >= 3,
    (net.match(/<GooglePolicyLink \/>/g) ?? []).length,
  );
  const flat = (f: string) => src(f).replace(/\s+/g, " ");
  check(
    "the data page and its notes say what counting new proposals keeps: numbers only, never a word of the call or the draft",
    flat("app/data/DataFlows.tsx").includes("Merlin keeps for each draft only numbers: which proposal it was for and how much it used, never a word of the call or the draft") && src("docs/data-flows.md").includes("never a word of the call or the draft") && src("docs/data-flows.md").includes("`State.aiUsage`"),
  );
  check(
    "the data page and its notes say Peers: shown to the members in it, nothing outside but the email, the export without what members wrote",
    flat("app/data/DataFlows.tsx").includes("Inside Merlin: Fractionals and Peers") && flat("app/data/DataFlows.tsx").includes("Only the members in it see it") && flat("app/data/DataFlows.tsx").includes("leaves out what members wrote") && src("docs/data-flows.md").includes("## 4. Inside Merlin: Peers") && src("docs/data-flows.md").includes("leaves out what members wrote"),
  );
  check("the data page links both", src("app/data/DataFlows.tsx").includes('href="/privacy"') && src("app/data/DataFlows.tsx").includes('href="/terms"'));

  console.log("\nSearch engines and link previews (launch audit 2026-12-02)");
  {
    const site = (process.env.RN_PUBLIC_URL || "https://merlin.revenuenomad.com").replace(/\/+$/, "");
    const robots = await fetch(`${BASE}/robots.txt`);
    const rt = await robots.text();
    check("robots.txt: the public pages open, the app's routes out, the sitemap named", robots.status === 200 && /User-Agent: \*/i.test(rt) && /Allow: \//.test(rt) && /Disallow: \/api\//.test(rt) && rt.includes(`Sitemap: ${site}/sitemap.xml`), rt);
    const sm = await fetch(`${BASE}/sitemap.xml`);
    const st = await sm.text();
    check("sitemap.xml: the homepage, Privacy, Terms, the data page and the beta link", sm.status === 200 && ["/", "/privacy", "/terms", "/data", "/beta"].every((p) => st.includes(`<loc>${site}${p}</loc>`)), st);
    for (const [p, canon] of [["/privacy", "/privacy"], ["/terms", "/terms"], ["/data", "/data"], ["/", "/"], ["/remove", "/remove"]] as const) {
      const h = await (await fetch(BASE + p, { headers: { accept: "text/html" } })).text();
      check(`${p}: a canonical tag for ${site}${canon === "/" ? "" : canon}`, new RegExp(`<link rel="canonical" href="${(site + (canon === "/" ? "" : canon)).replace(/[.\/]/g, "\\$&")}/?"`).test(h), h.match(/<link rel="canonical"[^>]*>/)?.[0]);
      if (p === "/") {
        const og = h.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? "";
        const tw = h.match(/<meta name="twitter:image" content="([^"]+)"/)?.[1] ?? "";
        check("the link previews' image is on the public site, never the host's address", og.startsWith(`${site}/`) && tw.startsWith(`${site}/`) && !/railway\.app/.test(og + tw), [og, tw]);
      }
    }
    check("the fallback is the production site, not the railway host", src("lib/site.ts").includes('"https://merlin.revenuenomad.com"') && !src("app/layout.tsx").includes("railway.app"));
  }

  console.log("\nThe verification kit");
  const kit = src("docs/google-verification.md");
  check("it has every scope Merlin asks for, Gmail's apart", [...MAIN_SCOPES.filter((s) => s.startsWith("https://")), SCOPE_GMAIL].every((s) => kit.includes(s)));
  // December 30, 2026: sending from Gmail left this submission, because RN_SEND is off. Only what Connect Google asks for is in the scope table.
  const table = [...kit.matchAll(/^\| `(https:\/\/www\.googleapis\.com\/auth\/[^`]+)` \| sensitive \|/gm)].map((m) => m[1]).sort();
  check("the scope table is exactly the four sensitive scopes Connect Google asks for, and sending is under Later", JSON.stringify(table) === JSON.stringify(MAIN_SCOPES.filter((s) => s.startsWith("https://")).sort()) && kit.indexOf("### Adding gmail.send") > kit.indexOf("## Later") && !kit.slice(0, kit.indexOf("## Later")).includes(SCOPE_SEND), table);
  check("the URLs and the Limited Use sentence", ["https://merlin.revenuenomad.com/privacy", "https://merlin.revenuenomad.com/terms", "revenuenomad.com", LIMITED_USE].every((s) => kit.includes(s)));
  check("the demo video, CASA, and the recommendation", kit.includes("Demo video") && kit.includes("CASA") && kit.includes("**Submit Calendar and Contacts now, read-only. Leave sending from Gmail and reading Gmail for later.**") && !/January 4|RN_POLICY_NOTICE/.test(kit));
  check("nothing that looks like a secret or a real client id", !/GOCSPX-|\d{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com|sk_live_|re_[A-Za-z0-9]{20,}/.test(kit));

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
