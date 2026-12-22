/**
 * Own keys only, at the doors other services come in by: the suites that stand in for Google, Slack, Stripe (signed), Revenue Nomad,
 * workflows' incoming links and account closing run again, with keys that are no names of ours added to every answer and request
 * (scripts/odd-answers.cjs). Each still passes whole, nothing every object shares changes, and no state it saves holds one.
 *
 *   npx tsx scripts/test-own-keys-doors.mts
 */
import { spawn } from "node:child_process";
import path from "node:path";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1500)}`}`);
};
const odd = path.resolve("scripts/odd-answers.cjs");
type Odd = { answers: number; requests: number; signed: number; saves: number; shared: boolean; keys: string[] };
const run = (suite: string) =>
  new Promise<{ code: number | null; out: string }>((done) => {
    let out = "";
    const p = spawn("npx", ["tsx", `scripts/test-${suite}.mts`], { env: { ...process.env, NODE_OPTIONS: `--require ${odd}` } });
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ code, out }));
  });

/** The suite, what it stands in for, and what has to have been changed on the way. */
const SUITES: [string, string, keyof Odd][] = [
  ["google", "Google's answers", "answers"],
  ["notify", "Slack's answers", "answers"],
  ["rnlink", "Revenue Nomad's answers", "answers"],
  ["billing", "Stripe's answers", "answers"],
  ["stripe-e2e", "Stripe's signed webhooks", "signed"],
  ["workflows2", "a workflow's incoming link", "requests"],
  ["admin-close", "an admin closing an account", "requests"],
];
for (const [suite, what, kind] of SUITES) {
  const { code, out } = await run(suite);
  const said = out.match(/^ODD (.*)$/gm)?.map((l) => JSON.parse(l.slice(4)) as Odd) ?? [];
  const n = said.reduce((a, x) => a + (x[kind] as number), 0);
  check(`${what}: the ${suite} suite passes whole with odd keys in them`, code === 0 && n > 0, { code, n, fails: out.match(/^FAIL.*$/gm)?.slice(0, 5) });
  check(`${what}: nothing every object shares changed, and no state saved holds one`, said.length > 0 && said.every((x) => x.shared && !x.keys.length) && said.some((x) => x.saves > 0), said);
}
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
