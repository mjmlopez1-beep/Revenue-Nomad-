#!/usr/bin/env node
/**
 * On GitHub no suite may quietly do less. scripts/test-all.sh calls this when CI is set.
 *
 *   node scripts/ci-skips.mjs ready              before the first suite: a build is there and Chromium starts. Exits 1 if not.
 *   node scripts/ci-skips.mjs check <suite> <output file>   exits 1, saying which, when a suite that passed skipped
 *                                                something that is not on the list below.
 *
 * A suite that leaves a check out says so on a line starting with SKIP. ALLOWED holds the ones that can't run on the
 * made-up seed, each with why. scripts/test-ci-skips.mjs checks all of it.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** [suite, what its SKIP line says, why it is all right on GitHub] */
export const ALLOWED = [
  ["server", /^SKIP role fill function cell: no engagement with empty role and function$/, "whether an open company has a bare seat depends on the companies the run unlocked"],
  ["server", /^SKIP About reads: no company with an About on this seed$/, "on the CI flags every company with an About is locked for a new member; test-about covers the reads"],
  ["server", /^SKIP stats after closing: the seed is old enough/, "the made-up seed is 30 days old, so its own open roles close in the same scan"],
  ["rules", /^SKIP seed seat holder: this isn't me: that seed member has no seat from our records$/, "a name from public profiles is not a member's until they claim it (scripts/make-test-seed.mjs)"],
  ["rules", /^SKIP role on a seed seat: no seat with a function and no role on the host$/, "every made-up seat with a function has a role"],
  ["integrity", /^SKIP claim: no seat from the seat scan on the server/, "needs a found seat nobody is named on; test-seat-claim and test-claim-mail cover claims"],
  ["mcp", /^SKIP get_company's About: no company with an About on this seed$/, "every company with an About is locked for a new member; test-about covers the reads"],
  ["credits", /^SKIP the free company of the day: this server runs with RN_FREE_COMPANY=off/, "the credits-free suite checks it"],
  ["trustfix", /^SKIP 5\. ledger: 1 credit a row \(no locked name at that company\)$/, "names open with the company now; the ledger's rows are checked in test-free-unlock"],
  ["trustfix", /^SKIP 6\. \[\d+\] Proposals' tabs \(the new Proposals is off on this server\)$/, "production's flags only: Proposals is off there"],
  ["overlays", /^SKIP the proposal editor's Escape \(no proposal could be made on this server: 403\)$/, "production's flags only: Proposals is off there"],
  ["stripe-e2e", /^SKIP real Stripe test mode: set STRIPE_TEST_SECRET_KEY/, "needs a key of the owner's; the suite walks the same steps on a made-up Stripe"],
  ["buttons", /^SKIP \[\d+\] #(10 Connect Granola|36 Build your network) is not on Home for this member$/, "Home's card for it is gone; part 1 checks where the button leads"],
  ["buttons", /^SKIP \[\d+\] #20 every quick filter has companies in this world$/, "only a filter with none has something to check"],
  ["buttons", /^SKIP Copy: the release branch is not in this checkout$/, "the copy suite reads every member-facing string for em dashes"],
];
/** A line that says something was left out, however it is put. */
export const isSkip = (l) => /^\s*\(?(?:the [\w ]{1,40}: )?skip(?:ped)?\b(?!\s*links?\b)/i.test(l);
/** The lines of a suite's output that leave out something not allowed for it. */
export const notAllowed = (suite, out) => out.split("\n").filter(isSkip).map((l) => l.trim()).filter((l) => !ALLOWED.some(([s, re]) => s === suite && re.test(l)));

/** Playwright where a suite finds it: the project, NODE_PATH, or npm's global folder. */
function playwright() {
  const req = createRequire(import.meta.url);
  const tries = ["playwright"];
  try {
    tries.push(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  } catch {}
  for (const t of tries)
    try {
      return req(t);
    } catch {}
  return null;
}
async function ready() {
  const bad = [];
  if (!existsSync(".next/BUILD_ID")) bad.push("no build (npm run build)");
  const pw = playwright();
  if (!pw) bad.push("Playwright is not installed (npm i -g playwright)");
  else
    try {
      await (await pw.chromium.launch()).close();
    } catch (e) {
      bad.push(`Chromium does not start (playwright install --with-deps chromium): ${String(e?.message ?? e).split("\n")[0]}`);
    }
  return bad;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, suite, file] = process.argv.slice(2);
  if (cmd === "ready") {
    const bad = await ready();
    for (const b of bad) console.log(`FAIL  the browser checks can't run here: ${b}`);
    process.exit(bad.length ? 1 : 0);
  }
  if (cmd === "check" && suite && file) {
    const left = notAllowed(suite, readFileSync(file, "utf8"));
    for (const l of left) console.log(`FAIL  left out on GitHub: ${l}`);
    process.exit(left.length ? 1 : 0);
  }
  console.error("usage: ci-skips.mjs ready | check <suite> <output file>");
  process.exit(2);
}
