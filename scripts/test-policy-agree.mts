/**
 * Agreeing to Privacy 1.8 (lib/policy/agree.ts): what counts as agreeing, and that nothing else does. What a pod-mate then
 * reads is in scripts/test-pods.mts and scripts/test-own-names.mts.
 *
 *   npx tsx scripts/test-policy-agree.mts      exits 1 on any failure
 *
 * Home's made-up world (scripts/homeLoopWorld.mts), a fake Google, no network, no email.
 *
 *  1. Before the policy is in effect, or with RN_POD_REACH off: no line, no screen, and a join that says it agrees keeps nothing.
 *  2. Joining: kept with the version, when and how, only when the form named the version in effect. Never for an account that exists.
 *  3. Google: a connection whose button said its line is covered; one without it is asked about.
 *  4. The switch, Not now, a later version, a closed account.
 *  5. The words beside each button.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import Module from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import { POLICY_ON } from "./policyOn.mts";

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
Object.assign(process.env, worldEnv(dir), { RN_PODS: "1", RN_GOOGLE: "1", GOOGLE_CLIENT_ID: "client-test", GOOGLE_CLIENT_SECRET: "secret-test", RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: FAKE });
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
  const P = await import("../lib/pods/index.ts");
  const { NextRequest } = await import("next/server");
  const R = await import("../app/api/table/route.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const me = async (tok: string) => (await t.buildView(tok)).me as unknown as Any;
  const kept = async (id: string) => (await S()).grow?.agreed?.[id];
  const post = async (body: unknown, ip: string) => {
    const r = await R.POST(new NextRequest("http://localhost/api/table", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) }));
    return { status: r.status, body: (await r.json()) as Any };
  };
  const front = async () => ((await (await R.GET(new NextRequest("http://localhost/api/table"))).json()) as Any).live?.agree;
  const byMail = async (m: string) => (await S()).members.find((x: Any) => x.email === m)?.id as string | undefined;
  const sayAgree = (tok: string, v: string) => t.perform(tok, { type: "settings", agree: v } as never).then(() => "ok", (e: Error) => e.message);

  console.log("\n1. Before it may count");
  await T.mutate((s) => void ((s as unknown as Any).grow ??= {}));
  const early = async (say: string, mail: string, ip: string) => {
    const line = await front();
    const j = await post({ join: { name: "Early Joinerqa", email: mail, agree: "1.8" } }, ip);
    const id = await byMail(mail);
    check(`${say}: no line at sign-up, no screen, and joining keeps no agreement`, line === undefined && j.status === 200 && !!id && !(await kept(id!)) && !(await me(TOK.LONG)).agree, { line, j });
    check(`${say}: agreeing is refused`, (await sayAgree(TOK.LONG, "1.8")) !== "ok" && !(await kept(ID.LONG)));
  };
  process.env.RN_POD_REACH = "1";
  await early("The policy not in effect", "early-a@merlin-people.co", "10.0.0.1");
  delete process.env.RN_POD_REACH;
  await T.mutate((s) => void ((s as unknown as Any).grow.policy = { ...structuredClone(POLICY_ON), to: { [ID.LONG]: { s: "sent", at: "2026-12-28T14:00:00.000Z" } } }));
  await early("RN_POD_REACH off", "early-b@merlin-people.co", "10.0.0.2");
  process.env.RN_POD_REACH = "1";

  console.log("\n2. Joining");
  check("in effect: the sign-up form is told the version to name", (await front()) === "1.8" && (await t.joinAgree()).agree === "1.8");
  await post({ join: { name: "Newa Joinerqa", email: "new-a@merlin-people.co", agree: "1.8" } }, "10.0.0.3");
  const a = await byMail("new-a@merlin-people.co");
  const ka = await kept(a!);
  check("a new member who joined beside the line: the version, when and how are kept", ka?.v === "1.8" && ka.how === "join" && ka.at === new Date(now).toISOString() && ka.google?.length === 0, ka);
  for (const [say, agree, mail, ip] of [["without the line", undefined, "new-b@merlin-people.co", "10.0.0.4"], ["on a page that named an older version", "1.7", "new-c@merlin-people.co", "10.0.0.5"], ["with a made-up answer", true, "new-d@merlin-people.co", "10.0.0.6"]] as const) {
    await post({ join: { name: "Newb Joinerqa", email: mail, ...(agree === undefined ? {} : { agree }) } }, ip);
    const id = await byMail(mail);
    check(`joining ${say}: no agreement, and the next visit asks`, !!id && !(await kept(id!)) && A.agreeAsk((await S()) as never, id!, now)?.v === "1.8");
  }
  const there = (await t.memberById(ID.LONG))!.email!;
  await post({ join: { name: "Someone Elseqa", email: there, agree: "1.8" } }, "10.0.0.7");
  check("someone types an address that has an account: its member has agreed to nothing", !(await kept(ID.LONG)) && !(await S()).members.some((x: Any) => x.name === "Someone Elseqa"));
  check("a notice sent and no answer: no agreement, and the screen asks", !(await kept(ID.LONG)) && (await me(TOK.LONG)).agree?.v === "1.8" && (await me(TOK.LONG)).pods.names === false);

  console.log("\n3. Google");
  const connect = async (tok: string, said: boolean) => {
    now += 60_000;
    const st = await G.startConnect(tok, "https://post.example.com", "google", "", said);
    if (!st.ok) throw new Error("no start");
    const r = await G.finishConnect(tok, { state: st.state, code: "c", error: null }, st.state, "https://post.example.com");
    for (let i = 0; i < 200 && [ID.LONG, ID.NEW, ID.CALM].some((x) => G.isSyncing(x)); i++) await new Promise((f) => setTimeout(f, 10));
    return r.outcome;
  };
  const covered = async (id: string) => A.googleCovered((await S()) as never, id);
  const podLine = async (tok: string) => ((await G.networkView(tok)) as Any)?.podLine === true;
  await T.mutate((s) => {
    const d = s as unknown as Any;
    for (const id of [ID.LONG, ID.NEW, ID.CALM]) if (d.network) delete d.network[id];
  });
  check("not agreed: Connect Google says nothing about pods", !(await podLine(TOK.LONG)));
  await connect(TOK.LONG, true);
  check("not agreed: connecting agrees to nothing, even from a link that says so", !(await kept(ID.LONG)) && !(await covered(ID.LONG)));
  const q = (await me(TOK.LONG)).agree;
  check("connected before agreeing: the screen says Google is included", q?.google === true && !q.only, q);
  await sayAgree(TOK.LONG, "1.8");
  check("agreeing there covers that connection, and nothing is asked again", (await covered(ID.LONG)) && (await me(TOK.LONG)).agree === null && (await me(TOK.LONG)).pods.names === true && (await kept(ID.LONG)).how === "screen");
  await sayAgree(TOK.NEW, "1.8");
  check("agreed first: Connect Google now says the line", await podLine(TOK.NEW));
  await connect(TOK.NEW, true);
  check("connected from that button: covered, nothing asked", (await covered(ID.NEW)) && (await me(TOK.NEW)).agree === null);
  await connect(TOK.NEW, false);
  const again = (await me(TOK.NEW)).agree;
  check("connected again without the line: not covered, and the next visit asks about Google alone", !(await covered(ID.NEW)) && again?.only === "google", again);
  check("What you share reads Google as off until then", (await P.shareView(TOK.NEW)).google === false && (await me(TOK.NEW)).pods.names === true);
  await sayAgree(TOK.NEW, "later");
  check("Not now there: names stay on, Google stays out", (await me(TOK.NEW)).pods.names === true && !(await covered(ID.NEW)) && (await me(TOK.NEW)).agree === null);
  await P.podAct(TOK.NEW, { op: "source", source: "google", on: true } as never);
  check("their own tap on the Google switch covers it", (await covered(ID.NEW)) && (await kept(ID.NEW)).v === "1.8");

  console.log("\n4. The switch, a later version, a closed account");
  const sw = (on: boolean) => t.perform(TOK.LONG, { type: "settings", podNames: on } as never);
  await sw(false);
  check("the switch off in Settings: names off at once, and nobody is asked again", (await me(TOK.LONG)).pods.names === false && (await me(TOK.LONG)).agree === null);
  await sw(true);
  check("and on again", (await me(TOK.LONG)).pods.names === true);
  await t.perform(TOK.CALM, { type: "settings", podNames: true } as never);
  check("turned on by someone never asked: kept as an agreement of its own", (await kept(ID.CALM))?.how === "switch" && (await kept(ID.CALM)).v === "1.8");
  await T.mutate((s) => void ((s as unknown as Any).grow.agreed[ID.CALM].v = "1.7"));
  check("an agreement to an older version shows no name", (await me(TOK.CALM)).pods.names === false && (await me(TOK.CALM)).agree?.v === "1.8");
  const { purgeGrow } = await import("../lib/growCore.ts");
  const g = structuredClone((await S()).grow);
  g.later = { [ID.LONG]: { n: 1, at: "x" } };
  purgeGrow(g, ID.LONG);
  check("an account closed: what they agreed to goes with it", !g.agreed[ID.LONG] && !g.later[ID.LONG] && !!g.agreed[ID.NEW]);

  console.log("\n5. The words");
  const { JoinAgree } = await import("../app/ui/JoinAgree.tsx");
  const h = renderToStaticMarkup(React.createElement(JoinAgree, { on: "1.8" })).replace(/<[^>]+>/g, "");
  check("beside the sign-up button: what it turns on, that it can be turned off, and the policy", h === "Your pod sees names of people you know. Turn it off any time. By joining, you agree to the Privacy Policy.", h);
  check("without a version: no line", renderToStaticMarkup(React.createElement(JoinAgree, { on: undefined })) === "");
  check("each form sends the version only with its line", ["app/landing/JoinForm.tsx", "app/claim/Claim.tsx"].every((f) => /JoinAgree/.test(read(f)) && /agree/.test(read(f))));
  const { AgreeScreen } = await import("../app/ui/AgreeScreen.tsx");
  const scr = (ask: Any) => renderToStaticMarkup(React.createElement(AgreeScreen, { ask, act: (async () => ({ ok: true, message: "" })) as never } as never));
  const plain = (ask: Any) => scr(ask).replace(/<[^>]+>/g, "|");
  check("the screen: one Agree, one Not now, the line, and Google when it is connected", plain({ v: "1.8" }).includes(W.AGREE.head) && plain({ v: "1.8" }).includes("Turn it off any time.") && !plain({ v: "1.8" }).includes("Google") && plain({ v: "1.8", google: true }).includes("Google contacts included.") && plain({ v: "1.8", google: true, only: "google" }).includes(W.AGREE_GOOGLE.head) && (scr({ v: "1.8" }).match(/class="ag-b /g) ?? []).length === 2);
  check("nothing is ticked or agreed before the tap", !/checkbox|checked|aria-pressed="true"/.test(scr({ v: "1.8" }) + h));
}
main()
  .catch((e) => (check("ran to the end", false, String((e as Error)?.stack ?? e)), undefined))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
