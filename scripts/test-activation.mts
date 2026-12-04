/**
 * The activation journey (app/post/journey.ts, app/post/ui3/Journey.tsx, CLAUDE.md), as the owner's beta test reshaped it. In process.
 *  - one path in a sensible order: say who your ideal client is, find a target, get in (connect your network), reach out (draft, email), give back (a seat held, invite)
 *  - each is ticked only from what the member did, never from a click on the step or opening a sheet
 *  - a target added anywhere ticks the first step at once (the page's pipeline, a company on its way there)
 *  - a step whose tool is off for Merlin is left out (Google and files off, email finding off)
 *  - the copy: plain words with a one-line why, the owner's words, no em dashes, no tool's name for finding emails
 *  - on screen: a framing line, a done or to-do mark on every step, the same lime button on every step not done
 *  - Home leads with the panel, every other page carries the next step, and nothing hides it
 */
import { readFileSync } from "node:fs";
import { JOURNEY_LINE, journeySteps } from "../app/post/journey";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};

const base = { started: { note: false, network: false, filesOn: true, emailOn: true }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0 } as never;
const j0 = journeySteps(base);
const step = (j: ReturnType<typeof journeySteps>, k: string) => j.steps.find((s) => s.key === k)!;
const did = (o: Record<string, unknown>, st: Record<string, unknown> = {}, live = {}) => journeySteps({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } } as never, new Set(), live);
check("seven steps on one path: ideal client, target, your network, draft, email, a seat held, invite", j0.steps.map((s) => s.key).join(",") === "icp,pipeline,network,draft,email,enrich,invite", j0.steps.map((s) => s.key));
check("each step sits on the path: Define, Find, Get in, Reach out, Give back", j0.steps.map((s) => s.stage).join(",") === "Define,Find,Get in,Reach out,Reach out,Give back,Give back", j0.steps.map((s) => s.stage));
check("a new member starts at their ideal client, nothing done", j0.next?.key === "icp" && j0.done === 0 && j0.of === 7);
check("an ideal client on file ticks the first step, and the next is the first target", step(did({ icp: { industries: ["SaaS"] } }), "icp").done && did({ icp: { industries: ["SaaS"] } }).next?.key === "pipeline");
check("an empty ideal client is not done", !step(did({ icp: { industries: [] } }), "icp").done);

/* ---------- done only when the member did it ---------- */
check("a company on the target list (as the last full view read it) ticks the first step", step(did({}, { pipeline: true }), "pipeline").done);
check("a target added since (the page's pipeline holds one) ticks it at once, before Me is read again", step(did({}, { pipeline: false }, { targets: 1 }), "pipeline").done);
check("the page's pipeline wins over an older Me: no target there, not done", !step(did({}, { pipeline: true }, { targets: 0 }), "pipeline").done);
check("pipeline not read yet: Me decides", step(did({}, { pipeline: true }, { targets: null }), "pipeline").done && !step(did({}, {}, { targets: null }), "pipeline").done);
check("Google connected ticks Connect your network", step(did({}, { google: true }), "network").done);
check("LinkedIn connections or a contacts file uploaded ticks it too", step(did({}, { linkedin: true }), "network").done && step(did({}, { network: true }), "network").done);
check("nothing connected: not done", !step(did({}), "network").done);
check("a drafted note ticks draft, and so does a note sent", step(did({}, { drafted: true }), "draft").done && step(did({}, { note: true }), "draft").done);
check("an email found ticks email", step(did({}, { emailFound: true }), "email").done);
check("a fact added ticks the seat step, and so does a seat held", step(did({ added: 1 }), "enrich").done && step(did({}, {}, { seatsHeld: 1 }), "enrich").done);
check("nothing shared: the seat step is not done", !step(did({}), "enrich").done);
check("an invitee joining ticks invite", step(did({ invited: 1 }), "invite").done);
check("the invite message sent from the sheet ticks invite on this device", step(journeySteps(base, new Set(["invite"])), "invite").done);
check("opening a company no longer ticks anything: no step for it", !did({ unlocked: 3, companiesUnlocked: 2 }).steps.some((s) => s.done));
check("the next step skips what is done", did({ icp: { industries: ["SaaS"] } }, { pipeline: true, google: true }).next?.key === "draft");
const all = did({ invited: 1, added: 1, icp: { industries: ["SaaS"] } }, { pipeline: true, google: true, linkedin: true, drafted: true, emailFound: true });
check("every step done: nothing next", all.next === null && all.done === all.of);
const off = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true } } as never);
check("Google off, files off, email finding off: those steps are left out", !off.steps.some((s) => ["network", "email"].includes(s.key)) && off.of === 5, off.steps.map((s) => s.key));
check("Google off with files on: Connect your network stays", journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true, filesOn: true } } as never).steps.some((s) => s.key === "network"));
check("steps are numbered from 1 after any are left out", off.steps.map((s) => s.n).join(",") === "1,2,3,4,5");

/* ---------- the owner's words ---------- */
const words = [JOURNEY_LINE, ...j0.steps.map((s) => `${s.label} ${s.why} ${s.go}`)].join("\n");
check("no em dashes, no colons in a step's title", !/—/.test(words) && !j0.steps.some((s) => s.label.includes(":")));
check("finding emails never names the tool, and no AI words", !/\bclay\b|claude|anthropic|\bAI\b|\bagent\b|\bLLM\b/i.test(words));
check("the line frames the whole path: who you want, find, get in through people you know, reach out, win the client", /who you want as a client/.test(JOURNEY_LINE) && /likely to hire you/.test(JOURNEY_LINE) && /people you know/.test(JOURNEY_LINE) && /win the client/.test(JOURNEY_LINE));
check("step 1 says pick your first target, never \"Pick a company\"", step(j0, "pipeline").label === "Pick your first target" && !/Pick a company/.test(words));
check("the owner's words for the network step: Connect your network, never Connect Google, contacts or warm paths", step(j0, "network").label === "Connect your network" && step(j0, "network").go === "Connect your network" && !/Connect Google|Connect your contacts|warm path/i.test(words));
check("the community step builds it by inviting a fractional, never \"you trust\"", step(j0, "invite").label === "Build your fractional community" && /Invite a fractional/.test(step(j0, "invite").go) && !/trust/.test(words));
check("the sharing step says which company and why", /seat you held/.test(step(j0, "enrich").label) && /help each other/.test(step(j0, "enrich").why) && !/Add one thing/.test(words));
check("no \"Open something you want to know\"", !/Open something/.test(words));
check("the note is to a company you want as a client, and the email step says whose", /company you want as a client/.test(step(j0, "draft").label) && /person you are writing to/.test(step(j0, "email").label));
check("every step has a one-line why and a button", j0.steps.every((s) => s.why.length > 20 && s.go.length > 2));

/* ---------- on screen ---------- */
const home = readFileSync("app/post/ui3/Home.tsx", "utf8");
const frame = readFileSync("app/post/ui3/Frame.tsx", "utf8");
const ui = readFileSync("app/post/ui3/Journey.tsx", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
const css = readFileSync("app/post/ui3/journey.css", "utf8");
const tp = readFileSync("app/post/TradingPost.tsx", "utf8");
check("Home leads with the journey", home.indexOf("<JourneyPanel") > 0 && home.indexOf("<JourneyPanel") < home.indexOf("<FirstMove"));
check("every other page carries the next step", /p\.page !== "home"/.test(frame) && /<JourneyStrip \/>/.test(frame));
check("nothing hides it: no Hide or dismiss on the journey", !/Hide|dismiss|Not now/.test(ui));
check("the panel says the framing line", /\{JOURNEY_LINE\}/.test(ui));
check("every step not done has the same button, one size and width; only the next step's is the lime primary (one primary per panel)", /className=\{`m-btn \$\{now \? "m-btn-primary" : "m-btn-secondary"\} m-btn-sm jr-go`\}/.test(ui) && /\.jr \.jr-go \{[^}]*width: 100%/.test(css) && /grid-template-columns: 36px minmax\(0, 1fr\) 200px/.test(css));
check("a done step says Done with a check, a step to do shows its number in a ring (never a solid block)", /jr-done/.test(ui) && /Done/.test(ui) && /\.jr-step\.now \.jr-mark \{[^}]*border-color/.test(css) && !/\.jr-step\.now \.jr-mark \{[^}]*background: var\(--m-forest\)/.test(css));
check("the panel keeps its distance from the card under it", /\.ui3 \.jr \{[^}]*margin-bottom: 18px/.test(css));
check("the ideal client step opens the ideal client sheet", /if \(k === "icp"\) return setIcpOpen\(true\)/.test(tp));
check("the target step opens Crystal Ball, where Add to target list is", /if \(k === "pipeline"\) return openShellPage\("radar"/.test(tp));
const picker = readFileSync("app/post/ui3/ImportPicker.tsx", "utf8");
check("the network step opens the picker of where it is, titled and worded as the owner said", /if \(k === "network"\) return ui3 \? setNetworkOpen\(true\)/.test(tp) && /<JourneyImportPicker onClose=/.test(tp) && /"Connect your network"/.test(picker) && />Merlin shows how to use your network to get connected to companies\.<\/p>/.test(picker));
check("the next step scrolls with the page: placed inside the page's own <main>, never pinned above it", /createPortal\(<JourneyStrip \/>, host\)/.test(frame) && /main\.prepend\(el\)/.test(frame) && !/<div className="jr-strip-wrap">\s*<JourneyStrip/.test(frame));
check("the journey reads the live pipeline, a company on its way included", /journeySteps\(me, journeyLocal\(me\.id\), \{ targets: journeyTargets/.test(tp) && /useAddingTargets\(\)/.test(tp));
check("opening the invite sheet never ticks the community step; sending the message does", !/if \(k === "invite"\) \{[^}]*tickJourney/.test(tp) && /onSent=\{\(\) => \{[^}]*tickJourney\(me\.id, "invite"\)/.test(tp));

/* ---------- Add to target list answers at once (app/post/pipelineStore.ts addTargets) ---------- */
{
  const PS = await import("../app/post/pipelineStore");
  const seen: string[][] = [];
  let answer: (v: Response) => void = () => {};
  globalThis.fetch = ((_u: unknown, init?: { body?: string }) => {
    seen.push(JSON.parse(init?.body ?? "{}").action?.companyIds ?? []);
    return new Promise<Response>((r) => (answer = r));
  }) as typeof fetch;
  const p1 = PS.addTargets(["c_dropbox"]);
  const p2 = PS.addTargets(["c_dropbox"]);
  const r2 = await p2;
  check("a second tap while the first is on its way sends nothing more", seen.length === 1 && r2.ok && /Already on your target list/.test(r2.message), { seen, r2 });
  const view = { entries: [{ id: "d1", company: "c_dropbox", stage: "reach" }], due: [], intros: [], counts: {}, wonMonthly: 0, openMonthly: 0, valued: 0, sees: {}, today: "2026-12-03" };
  answer(new Response(JSON.stringify({ message: "Added to your target list.", pipeline: view }), { status: 200 }));
  const r1 = await p1;
  check("the server's answer replaces the pipeline: added", r1.ok && seen[0].join() === "c_dropbox");
  const r3 = await PS.addTargets(["c_dropbox"]);
  check("once on the list it is never added again", seen.length === 1 && r3.ok);
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: "Pick a company you can see." }), { status: 400 })) as typeof fetch;
  const r4 = await PS.addTargets(["c_other"]);
  check("a refusal comes back with the server's reason (the caller says it is not added)", !r4.ok && /Pick a company you can see/.test(r4.message), r4);
  const src = readFileSync("app/post/pipelineStore.ts", "utf8");
  check("the store marks a company as on its way before the server answers, and takes it off again either way", /adding = new Set\(\[\.\.\.adding, \.\.\.fresh\]\);\s*tell\(\);/.test(src) && /finally \{[\s\S]*?left\.delete\(id\)[\s\S]*?tell\(\);/.test(src));
  const cb = readFileSync("app/post/crystal/CrystalBall.tsx", "utf8");
  const co = readFileSync("app/post/company/CompanyPage.tsx", "utf8");
  const d3 = readFileSync("app/post/ui3/data.ts", "utf8");
  check("Crystal Ball, the record and Target Companies add through it, and show added at once", /await addTargets\(ids\)/.test(cb) && /\.\.\.adding\]/.test(cb) && /await addTargets\(\[c\.id\]\)/.test(co) && /adding\.has\(c\.id\) \? "reach"/.test(co) && /await addTargets\(\[id\]\)/.test(d3) && /useTargetIds\(true\)/.test(d3));
}

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
