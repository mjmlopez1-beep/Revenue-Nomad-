/**
 * The activation journey (app/post/journey.ts, app/post/ui3/Journey.tsx, CLAUDE.md "Activation is designed"). In process.
 *  - the seven core actions in CLAUDE.md's order: network, invite, target, a credit spent, a note drafted, the email found, a fact shared
 *  - each is ticked only from what the member did, never from a click on the step or opening a sheet
 *  - a target added anywhere ticks the first step at once (the page's pipeline, a company on its way there)
 *  - a step whose tool is off for Merlin is left out (Google and files off, email finding off)
 *  - the copy: plain words with a one-line why, the owner's words, no em dashes, no tool's name for finding emails
 *  - on screen: a framing line, a done or to-do mark on every step, the same button on every step not done
 *  - Home leads with the panel; once all but one step is done it folds to one line on Home, which can be closed
 *  - one step count: every "Step N of M" and "Step N done" on screen comes from the journey (stepOf, stepWords, stepDoneWord)
 * Changed 2026-12-04 (owner): the order is CLAUDE.md's seven actions again (the beta rework's ideal client step and its
 * Define/Find/Get in stages are gone; the ideal client lives in set-up and Crystal Ball), and the credit step is back.
 * Changed 2026-12-19 (owner): Connect your network is first, then invite fractionals from it, move a company with a warm way
 * in to the pipeline, unlock its decision maker's email with a Merlin credit, draft the note, send it, and share a seat last:
 * network, invite, pipeline, unlock, draft, email, enrich.
 */
import { readFileSync } from "node:fs";
import { JOURNEY_LINE, JOURNEY_ORDER, journeySteps, stepDoneWord, stepOf, stepWords } from "../app/post/journey";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};

const base = { started: { note: false, network: false, filesOn: true, emailOn: true }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0 } as never;
const j0 = journeySteps(base);
const step = (j: ReturnType<typeof journeySteps>, k: string) => j.steps.find((s) => s.key === k)!;
const did = (o: Record<string, unknown>, st: Record<string, unknown> = {}, live = {}) => journeySteps({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } } as never, new Set(), live);
check("seven steps in CLAUDE.md's order: network, invite, target, a credit spent, draft, email, enrich", j0.steps.map((s) => s.key).join(",") === "network,invite,pipeline,unlock,draft,email,enrich" && JOURNEY_ORDER.join(",") === j0.steps.map((s) => s.key).join(","), j0.steps.map((s) => s.key));
check("a new member starts at Connect your network, nothing done", j0.next?.key === "network" && stepOf(j0, "network")?.n === 1 && j0.done === 0 && j0.of === 7);
check("the network step's payoff: the easiest warm ways into companies that fit, with their signals", /easiest warm ways into companies that fit you, with their signals/.test(step(j0, "network").gets));
check("Pick your first target moves a company with a warm way in; the credit step unlocks its decision maker's email with a Merlin credit", /warm way into and move it to your pipeline/.test(step(j0, "pipeline").why) && /decision maker's email with a Merlin credit/.test(step(did({ plan: { tier: "pro" } }), "unlock").label));
check("no ideal client step and no stage eyebrows (set-up and Crystal Ball ask for the ideal client)", !j0.steps.some((s) => (s.key as string) === "icp" || "stage" in s));
const paidJ = did({ plan: { tier: "pro" } });
const freeJ = did({ plan: { tier: "free" } });
check("Free spends credits to open a company; Pro and the trial spend them on a decision maker's email (the plan rules)", /open a company/i.test(step(freeJ, "unlock").label) && /email/.test(step(paidJ, "unlock").label) && step(did({ crystal: "all" }), "unlock").label === step(paidJ, "unlock").label && step(did({ openAll: true }), "unlock").label === step(paidJ, "unlock").label);
check("on Pro and the trial only an email or phone bought ticks the credit step, never companies that opened free", !step(did({ plan: { tier: "pro" }, unlocked: 5, companiesUnlocked: 5 }), "unlock").done && step(did({ plan: { tier: "pro" }, contactsUnlocked: 1 }), "unlock").done);
check("a credit spent ticks the credit step; on Free a company or seat holder opened does too", step(did({ unlocked: 1 }), "unlock").done && step(did({ companiesUnlocked: 1 }), "unlock").done && !step(did({ plan: { tier: "pro" }, companiesUnlocked: 1 }), "unlock").done);

/* ---------- one step count ---------- */
check("stepOf and stepWords read the journey's own numbers", stepOf(j0, "pipeline")?.n === 3 && stepOf(j0, "pipeline")?.of === 7 && stepWords(j0, "pipeline") === "Step 3 of 7" && stepWords(j0, "network") === "Step 1 of 7");
const offJ = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true } } as never);
check("a step left out has no number, and the rest close up", stepOf(offJ, "network") === null && stepWords(offJ, "network") === "" && stepWords(offJ, "invite") === "Step 1 of 5");
check("Step N done only once it is", stepDoneWord(j0, "network") === "" && stepDoneWord(did({}, { google: true }), "network") === "Step 1 done. ");
{
  const src = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  const files = ["app/post/people/People.tsx", "app/post/network/WarmPaths.tsx", "app/post/seatsPage/YourSeats.tsx", "app/post/crystal/CrystalBall.tsx", "app/post/company/CompanyPage.tsx", "app/post/workbench/CompaniesWorkbench.tsx", "app/post/alerts/Alerts.tsx", "app/post/hiring/HiringNow.tsx", "app/post/settings/model.ts", "app/post/Home2.tsx", "app/post/ui3/Home.tsx", "app/post/ui3/Journey.tsx"];
  const hard = files.filter((f) => /Step \d+ (of|done|is open)|step \d+`|Step 3 of getting started|start\.six\.of/.test(src(f)));
  check("no step number is typed by hand on the pages that show one: each comes from the journey", hard.length === 0, hard);
  check("People's side panel and Warm Paths number the network step from the journey", /stepOf\(c\.start\.journey, "network"\)/.test(src("app/post/people/People.tsx")) && /stepWords\(c\.start\.journey, "network"\)/.test(src("app/post/network/WarmPaths.tsx")));
  check("the strip on every other page says the step's place, Step N of M", /stepWords\(j, j\.next\.key\)/.test(src("app/post/ui3/Journey.tsx")));
}

/* ---------- done only when the member did it ---------- */
check("a company on the target list (as the last full view read it) ticks Pick your first target", step(did({}, { pipeline: true }), "pipeline").done);
check("a target added since (the page's pipeline holds one) ticks it at once, before Me is read again", step(did({}, { pipeline: false }, { targets: 1 }), "pipeline").done);
check("the page's pipeline wins over an older Me: no target there, not done", !step(did({}, { pipeline: true }, { targets: 0 }), "pipeline").done);
check("pipeline not read yet: Me decides", step(did({}, { pipeline: true }, { targets: null }), "pipeline").done && !step(did({}, {}, { targets: null }), "pipeline").done);
check("Google connected ticks Connect your network", step(did({}, { google: true }), "network").done);
check("LinkedIn connections or a contacts file uploaded ticks it too", step(did({}, { linkedin: true }), "network").done && step(did({}, { network: true }), "network").done);
check("nothing connected: not done", !step(did({}), "network").done);
check("a drafted note ticks draft, and so does a note sent", step(did({}, { drafted: true }), "draft").done && step(did({}, { note: true }), "draft").done);
check("an email found ticks email", step(did({}, { emailFound: true }), "email").done);
// Changed 2026-12-04: done only when it truly is (owner's quality bar 5): a seat linked to the member's name with nothing added is not shared.
check("a fact added ticks the seat step; a seat merely linked to their name does not", step(did({ added: 1 }), "enrich").done && !step(did({}, {}, { seatsHeld: 1 }), "enrich").done);
check("nothing shared: the seat step is not done", !step(did({}), "enrich").done);
check("an invitee joining ticks invite", step(did({ invited: 1 }), "invite").done);
check("the invite message sent from the sheet ticks invite on this device", step(journeySteps(base, new Set(["invite"])), "invite").done);
check("the next step skips what is done", did({}, { pipeline: true, google: true }).next?.key === "invite" && did({ invited: 1, added: 1 }, { pipeline: true, google: true }).next?.key === "unlock");
const all = did({ invited: 1, added: 1, unlocked: 1 }, { pipeline: true, google: true, linkedin: true, drafted: true, emailFound: true });
check("every step done: nothing next", all.next === null && all.done === all.of);
const off = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true } } as never);
check("Google off, files off, email finding off: those steps are left out", !off.steps.some((s) => ["network", "email"].includes(s.key)) && off.of === 5, off.steps.map((s) => s.key));
check("Google off with files on: Connect your network stays", journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true, filesOn: true } } as never).steps.some((s) => s.key === "network"));
check("steps are numbered from 1 after any are left out", off.steps.map((s) => s.n).join(",") === "1,2,3,4,5");

/* ---------- the owner's words ---------- */
const words = [JOURNEY_LINE, ...j0.steps.map((s) => `${s.label} ${s.why} ${s.go}`)].join("\n");
check("no em dashes, no colons in a step's title", !/—/.test(words) && !j0.steps.some((s) => s.label.includes(":")));
check("finding emails never names the tool, and no AI words", !/\bclay\b|claude|anthropic|\bAI\b|\bagent\b|\bLLM\b/i.test(words));
check("the target step says pick your first target, never \"Pick a company\"", step(j0, "pipeline").label === "Pick your first target" && !/Pick a company/.test(words));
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
// Changed 2026-12-07 (production audit): the one-line "Step N of 7" shows on Home only, once the list folds (all but one done),
// and the member can close it for now. The full list on Home has no Hide.
check("the one-line step shows on Home only", /p\.page === "home" && <StripInPage \/>/.test(frame) && /<JourneyStrip \/>/.test(frame) && !/p\.page !== "home" && <StripInPage/.test(frame));
check("the one-line step can be closed for now, the list itself has no Hide", /data-journey-close/.test(ui) && /aria-label="Close this step for now"/.test(ui) && !/Hide|Not now/.test(ui));
check("the list folds into the one line at all but one step done", /journeyFolded\(/.test(ui));
check("the panel says the framing line, one goal line for the whole path", /journeyLine\(j\.of\)/.test(ui) && /data-journey-goal/.test(ui));
check("every step not done has the same button, one size and width; only the next step's is the lime primary (one primary per panel)", /className=\{`m-btn \$\{now \? "m-btn-primary" : "m-btn-secondary"\} m-btn-sm jr-go`\}/.test(ui) && /\.jr \.jr-go \{[^}]*width: 100%/.test(css) && /grid-template-columns: 36px minmax\(0, 1fr\) 232px/.test(css));
check("a done step says Done with a check, a step to do shows its number in a ring (never a solid block)", /jr-done/.test(ui) && /Done/.test(ui) && /\.jr-step\.now \.jr-mark \{[^}]*border-color/.test(css) && !/\.jr-step\.now \.jr-mark \{[^}]*background: var\(--m-forest\)/.test(css));
check("the panel keeps its distance from the card under it", /\.ui3 \.jr \{[^}]*margin-bottom: 16px/.test(css));
check("the target step opens Crystal Ball, where Add to pipeline is", /if \(k === "pipeline"\) return openShellPage\("radar"/.test(tp));
const picker = readFileSync("app/post/ui3/ImportPicker.tsx", "utf8");
check("the network step opens the picker of where it is, titled and worded as the owner said", /if \(k === "network"\) return ui3 \? setNetworkOpen\(true\)/.test(tp) && /<JourneyImportPicker onClose=/.test(tp) && /"Connect your network"/.test(picker) && picker.includes('{lede ?? "Merlin shows how to use your network to get connected to companies."}</p>'));
check("the next step scrolls with the page: placed inside the page's own <main>, never pinned above it", /createPortal\(<JourneyStrip \/>, host\)/.test(frame) && /main\.prepend\(el\)/.test(frame) && !/<div className="jr-strip-wrap">\s*<JourneyStrip/.test(frame));
check("the journey reads the live pipeline, a company on its way included", /journeySteps\(me, journeyLocal\(me\.id\), \{ targets: journeyTargets/.test(tp) && /useAddingTargets\(\)/.test(tp));
check("opening the invite sheet never ticks the community step; sending the message does", !/if \(k === "invite"\) \{[^}]*tickJourney/.test(tp) && /onSent=\{\(\) => \{[^}]*tickJourney\(me\.id, "invite"\)/.test(tp));

/* ---------- Add to pipeline answers at once (app/post/pipelineStore.ts addTargets) ---------- */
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
  check("a second tap while the first is on its way sends nothing more", seen.length === 1 && r2.ok && /Already in your pipeline/.test(r2.message), { seen, r2 });
  const view = { entries: [{ id: "d1", company: "c_dropbox", stage: "reach" }], due: [], intros: [], counts: {}, wonMonthly: 0, openMonthly: 0, valued: 0, sees: {}, today: "2026-12-03" };
  answer(new Response(JSON.stringify({ message: "Added to your pipeline.", pipeline: view }), { status: 200 }));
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
  check("Crystal Ball, the record and Companies add through it, and show added at once", /await addTargets\(ids\)/.test(cb) && /\.\.\.adding\]/.test(cb) && /await addTargets\(\[c\.id\]\)/.test(co) && /adding\.has\(c\.id\) \? "reach"/.test(co) && /await addTargets\(\[id\]\)/.test(d3) && /useTargetIds\(true\)/.test(d3));
}

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
