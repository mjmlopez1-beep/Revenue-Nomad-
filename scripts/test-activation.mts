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
 * Changed 2026-12-19 (owner, Day 1 from the Figma mockups, lib/day1.ts): network, invite, explore, pipeline, unlock, draft, sent.
 * Sharing a seat sits beside the path (Journey.extras); the email-finding step left it (step 7 is the email sent). Day 1's own
 * rules are in scripts/test-day1.mts.
 */
import { readFileSync } from "node:fs";
import { JOURNEY_LINE, JOURNEY_ORDER, journeySteps, stepDoneWord, stepOf, stepWords } from "../app/post/journey";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};

// One path (owner, Dec 21, 2026): set-up's three, Connect Slack, then the owner's seven. `base` is a member past set-up and
// step 4 (the daily picks by email), so Day 1's seven read as they did, numbered 5 to 11.
const base = { started: { note: false, network: false, filesOn: true, emailOn: true, slack: "email" }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0 } as never;
const j0 = journeySteps(base);
const step = (j: ReturnType<typeof journeySteps>, k: string) => [...j.steps, ...(j.extras ?? [])].find((s) => s.key === k)!;
const did = (o: Record<string, unknown>, st: Record<string, unknown> = {}, live = {}) => journeySteps({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } } as never, new Set(), live);
check("set-up's three and Connect Slack, then the seven in CLAUDE.md's order: network, invite, explore, pipeline, unlock, draft, sent", j0.steps.map((s) => s.key).join(",") === "start,work,check,slack,network,invite,explore,pipeline,unlock,draft,sent" && JOURNEY_ORDER.join(",") === j0.steps.map((s) => s.key).join(","), j0.steps.map((s) => s.key));
check("sharing a seat sits beside the seven", (j0.extras ?? []).map((s) => s.key).join() === "enrich");
check("past set-up and step 4, a member starts Day 1 at Connect your network, step 5 of 11", j0.next?.key === "network" && stepOf(j0, "network")?.n === 5 && j0.done === 4 && j0.of === 11);
const newJ = journeySteps({ ...(base as object), started: { note: false, network: false, filesOn: true, emailOn: true } } as never);
check("straight after Looks right, step 4 (Connect Slack) is next, 3 of 11 done", newJ.next?.key === "slack" && newJ.next.n === 4 && newJ.done === 3 && newJ.of === 11);
check("the network step's payoff: the easiest warm ways into companies that fit, with their signals", /easiest warm ways into companies that fit you, with their signals/.test(step(j0, "network").gets));
check("explore a company with a warm way in, move it to the pipeline, unlock its decision maker's email", /warm way into/.test(step(j0, "explore").label) && /to your pipeline/.test(step(j0, "pipeline").label) && /decision maker's email/.test(step(did({ plan: { tier: "pro" } }), "unlock").label));
check("no ideal client step and no stage eyebrows (set-up and Crystal Ball ask for the ideal client)", !j0.steps.some((s) => (s.key as string) === "icp" || "stage" in s));
const paidJ = did({ plan: { tier: "pro" } });
const freeJ = did({ plan: { tier: "free" } });
check("every plan spends the credit on the decision maker's email (the owner's step 5)", step(freeJ, "unlock").label === step(paidJ, "unlock").label && /email/.test(step(freeJ, "unlock").label));
check("on Pro and the trial only an email or phone bought ticks the credit step, never companies that opened free", !step(did({ plan: { tier: "pro" }, unlocked: 5, companiesUnlocked: 5 }), "unlock").done && step(did({ plan: { tier: "pro" }, contactsUnlocked: 1 }), "unlock").done);
check("only an email or phone bought ticks it, on Free too: a company opened is not this step", step(did({ contactsUnlocked: 1 }), "unlock").done && !step(did({ unlocked: 1, companiesUnlocked: 1 }), "unlock").done);

/* ---------- one step count ---------- */
check("stepOf and stepWords read the journey's own numbers", stepOf(j0, "pipeline")?.n === 8 && stepOf(j0, "pipeline")?.of === 11 && stepWords(j0, "pipeline") === "Step 8 of 11" && stepWords(j0, "network") === "Step 5 of 11");
const offJ = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true, slack: "email" } } as never);
check("a step left out has no number, and the rest close up", stepOf(offJ, "network") === null && stepWords(offJ, "network") === "" && stepWords(offJ, "invite") === "Step 5 of 10");
check("Step N done only once it is", stepDoneWord(j0, "network") === "" && stepDoneWord(did({}, { google: true }), "network") === "Step 5 done. ");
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
check("a note sent ticks the last step; a found email never does", step(did({}, { sent: true }), "sent").done && !step(did({}, { emailFound: true }), "sent").done);
// Changed 2026-12-04: done only when it truly is (owner's quality bar 5): a seat linked to the member's name with nothing added is not shared.
check("a fact added ticks the seat step; a seat merely linked to their name does not", step(did({ added: 1 }), "enrich").done && !step(did({}, {}, { seatsHeld: 1 }), "enrich").done);
check("nothing shared: the seat step is not done", !step(did({}), "enrich").done);
check("an invitee joining ticks invite", step(did({ invited: 1 }), "invite").done);
check("the invite message sent from the sheet ticks invite on this device", step(journeySteps(base, new Set(["invite"])), "invite").done);
// Changed (owner's experience audit, Dec 21, 2026): with a target in the pipeline the next step is that company, whatever is still open before it.
check("the next step skips what is done; with a target it is that company", did({}, { google: true, slack: "slack" }).next?.key === "invite" && did({}, { pipeline: true, google: true }).next?.key === "draft" && did({ invited: 1, added: 1 }, { pipeline: true, google: true, explored: true, drafted: true, sent: true, slack: "slack" }).next?.key === "unlock");
const all = did({ invited: 1, contactsUnlocked: 1 }, { pipeline: true, google: true, linkedin: true, drafted: true, explored: true, sent: true });
check("every step done: nothing next", all.next === null && all.done === all.of);
const off = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true, slack: "email" } } as never);
check("Google off and files off: the network step is left out", !off.steps.some((s) => s.key === "network") && off.of === 10, off.steps.map((s) => s.key));
check("Google off with files on: Connect your network stays", journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true, filesOn: true } } as never).steps.some((s) => s.key === "network"));
check("steps are numbered from 1 after any are left out", off.steps.map((s) => s.n).join(",") === "1,2,3,4,5,6,7,8,9,10");

/* ---------- the owner's words ---------- */
const words = [JOURNEY_LINE, ...j0.steps.map((s) => `${s.label} ${s.why} ${s.go}`)].join("\n");
check("no em dashes, no colons in a step's title", !/—/.test(words) && !j0.steps.some((s) => s.label.includes(":")));
check("finding emails never names the tool, and no AI words", !/\bclay\b|claude|anthropic|\bAI\b|\bagent\b|\bLLM\b/i.test(words));
check("the target step moves it to the target pipeline, never \"Pick a company\"", step(j0, "pipeline").label === "Add it to your pipeline" && !/Pick a company/.test(words));
check("the owner's words for the network step: Connect your network, never Connect Google, contacts or warm paths", step(j0, "network").label === "Connect your network" && step(j0, "network").go === "Connect your network" && !/Connect Google|Connect your contacts|warm path/i.test(words));
check("the invite step invites fractionals from the network, never \"you trust\"", step(j0, "invite").label === "Invite fractionals from your network" && /Invite fractionals/.test(step(j0, "invite").go) && !/trust/.test(words));
check("the sharing step (beside the path) says which company", /seat you held/.test(j0.extras![0].label) && /past client/.test(j0.extras![0].why) && !/Add one thing/.test(words));
check("no \"Open something you want to know\"", !/Open something/.test(words));
check("the note is to the decision maker, and step 7 is the email sent to them", step(j0, "draft").label === "Write to the decision maker" && step(j0, "sent").label === "Email sent to the decision maker");
check("every step has a short why and a button", j0.steps.every((s) => s.why.length > 10 && s.why.split(/\s+/).length <= 12 && s.go.length > 2));

/* ---------- on screen ---------- */
const home = readFileSync("app/post/ui3/Home.tsx", "utf8");
const frame = readFileSync("app/post/ui3/Frame.tsx", "utf8");
const ui = readFileSync("app/post/ui3/Journey.tsx", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
const css = readFileSync("app/post/ui3/journey.css", "utf8");
const tp = readFileSync("app/post/TradingPost.tsx", "utf8");
// Changed (the daily loop, owner Dec 21, 2026): the path leads Home until its pipeline step, then waits under the loop.
check("Home leads with the journey, and the daily loop from the pipeline step on, the path under it", ((e, l) => e.includes("<JourneyPanel") && !e.includes("<HomeLoop") && l.indexOf("<HomeLoop since=") > 0 && l.indexOf("<HomeLoop since=") < l.indexOf("<PathRow"))(home.slice(home.indexOf("function EarlyHome"), home.indexOf("function LoopHome")), home.slice(home.indexOf("function LoopHome"))));
// Changed 2026-12-07 (production audit): the one-line "Step N of 7" shows on Home only, once the list folds (all but one done),
// and the member can close it for now. The full list on Home has no Hide.
check("the one-line step shows on Home only", /p\.page === "home" && <StripInPage \/>/.test(frame) && /<JourneyStrip \/>/.test(frame) && !/p\.page !== "home" && <StripInPage/.test(frame));
// The new Home alone gives each step a Not now (onNotNow): everywhere else the list has none.
check("the one-line step can be closed for now, the list itself has no Hide", /data-journey-close/.test(ui) && /aria-label="Close this step for now"/.test(ui) && !/Hide|Not now/.test(ui.replace(/\{onNotNow && [\s\S]*?<\/button>/g, "").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
check("the list folds into the one line at all but one step done", /journeyFolded\(/.test(ui));
// Short cards (owner, Dec 21, 2026): the panel's tab, one headline and the one counter (PathBar), no goal line under it.
check("the panel draws the one counter for the whole path", /<PathBar done=\{new Set\(j\.steps/.test(ui) && /Your path to your next client/.test(ui));
check("every step not done has the same button, one size and width; only the next step's is the lime primary (one primary per panel)", /className=\{`m-btn \$\{now \? "m-btn-primary" : "m-btn-secondary"\} m-btn-sm jr-go`\}/.test(ui) && /\.jr \.jr-go \{[^}]*width: 100%/.test(css) && /grid-template-columns: 36px minmax\(0, 1fr\) 232px/.test(css));
check("a done step says Done with a check, a step to do shows its number in a ring (never a solid block)", /jr-done/.test(ui) && /Done/.test(ui) && /\.jr-step\.now \.jr-mark \{[^}]*border-color/.test(css) && !/\.jr-step\.now \.jr-mark \{[^}]*background: var\(--m-forest\)/.test(css));
check("the panel keeps its distance from the card under it", /\.ui3 \.jr \{[^}]*margin-bottom: 16px/.test(css));
check("steps 4 to 7 open Day 1's company, where each step's one button is", /writeNext = nextCompany\(me\.day1\?\.company/.test(tp) && /const target = writeNext;/.test(tp) && /setCompanyIntent\(target, "day1"\)/.test(tp));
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
  // A slow machine: a read asked before a change answers after it. The change stays on screen, and a read asked for after it asks again.
  {
    const waits: ((v: Response) => void)[] = [];
    globalThis.fetch = (() => new Promise<Response>((r) => waits.push(r))) as typeof fetch;
    const before = { ...view, entries: [] };
    const old = PS.loadPipeline(true);
    PS.setPipeline({ ...view, entries: [{ id: "d9", company: "c_slow", stage: "reach" }] } as never);
    const again = PS.loadPipeline(true);
    const twice = PS.loadPipeline(true);
    waits[0](new Response(JSON.stringify(before), { status: 200 }));
    await old;
    await new Promise((r) => setTimeout(r, 0));
    const kept = await PS.addTargets(["c_slow"]);
    check("a read from before a change, answered after it, never puts the old pipeline back", /Already in your pipeline/.test(kept.message), kept);
    check("a read asked for after the change goes out once more, one for everyone who asked", waits.length === 2 && again === twice, waits.length);
    waits[1](new Response(JSON.stringify(before), { status: 200 }));
    await again;
  }
  const src = readFileSync("app/post/pipelineStore.ts", "utf8");
  check("the store marks a company as on its way before the server answers, and takes it off again either way", /adding = new Set\(\[\.\.\.adding, \.\.\.fresh\]\);\s*tell\(\);/.test(src) && /finally \{[\s\S]*?left\.delete\(id\)[\s\S]*?tell\(\);/.test(src));
  const cb = readFileSync("app/post/crystal/CrystalBall.tsx", "utf8");
  const co = readFileSync("app/post/company/CompanyPage.tsx", "utf8");
  const d3 = readFileSync("app/post/ui3/data.ts", "utf8");
  check("Crystal Ball, the record and Companies add through it, and show added at once", /await addTargets\(ids\)/.test(cb) && /\.\.\.adding\]/.test(cb) && /await addTargets\(\[c\.id\]\)/.test(co) && /adding\.has\(c\.id\) \? "reach"/.test(co) && /await addTargets\(\[id\]\)/.test(d3) && /useTargetIds\(true\)/.test(d3));
}

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
