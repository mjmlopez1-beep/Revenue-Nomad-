/**
 * The activation journey (app/post/journey.ts, app/post/ui3/Journey.tsx, CLAUDE.md). In process.
 *  - the steps run in the owner's order: pipeline, Google, LinkedIn, invite, enrich, unlock, draft, email
 *  - each is ticked from what the member did, never from a click on the step
 *  - a step whose tool is off for Merlin is left out (Google off, files off, email finding off)
 *  - Home leads with the panel, every other page carries the next step, and nothing hides it
 *  - the copy says what a step gives before what it takes, with no em dashes and no tool's name for finding emails
 */
import { readFileSync } from "node:fs";
import { journeySteps } from "../app/post/journey";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};

const base = { started: { note: false, network: false, filesOn: true, emailOn: true }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0 } as never;
const j0 = journeySteps(base);
check("eight steps in the owner's order", j0.steps.map((s) => s.key).join(",") === "pipeline,google,linkedin,invite,enrich,unlock,draft,email", j0.steps.map((s) => s.key));
check("a new member starts at the pipeline, nothing done", j0.next?.key === "pipeline" && j0.done === 0 && j0.of === 8);
const did = (o: Record<string, unknown>, st: Record<string, unknown> = {}) => journeySteps({ ...(base as object), ...o, started: { ...(base as { started: object }).started, ...st } } as never);
check("a company in the pipeline ticks step 1", did({}, { pipeline: true }).steps[0].done);
check("Google connected ticks Google", did({}, { google: true }).steps.find((s) => s.key === "google")!.done);
check("connections uploaded ticks LinkedIn", did({}, { linkedin: true }).steps.find((s) => s.key === "linkedin")!.done);
check("an invitee joining ticks invite", did({ invited: 1 }).steps.find((s) => s.key === "invite")!.done);
check("the invite message opened from the journey ticks invite on this device", journeySteps(base, new Set(["invite"])).steps.find((s) => s.key === "invite")!.done);
check("a fact added ticks enrich", did({ added: 1 }).steps.find((s) => s.key === "enrich")!.done);
check("anything opened ticks unlock", did({ unlocked: 1 }).steps.find((s) => s.key === "unlock")!.done && did({ companiesUnlocked: 1 }).steps.find((s) => s.key === "unlock")!.done);
check("a drafted note ticks draft", did({}, { drafted: true }).steps.find((s) => s.key === "draft")!.done);
check("an email found ticks email", did({}, { emailFound: true }).steps.find((s) => s.key === "email")!.done);
check("the next step skips what is done", did({}, { pipeline: true, google: true }).next?.key === "linkedin");
const all = did({ invited: 1, added: 1, unlocked: 1 }, { pipeline: true, google: true, linkedin: true, drafted: true, emailFound: true });
check("every step done: nothing next", all.next === null && all.done === all.of);
const off = journeySteps({ ...(base as object), started: { note: false, network: false, networkOff: true } } as never);
check("Google off, files off, email finding off: those steps are left out", !off.steps.some((s) => ["google", "linkedin", "email"].includes(s.key)) && off.of === 5, off.steps.map((s) => s.key));
check("steps are numbered from 1 after any are left out", off.steps.map((s) => s.n).join(",") === "1,2,3,4,5");

const words = j0.steps.map((s) => `${s.label} ${s.why} ${s.go}`).join("\n");
check("no em dashes, no colons in a step's title", !/—/.test(words) && !j0.steps.some((s) => s.label.includes(":")));
check("finding emails never names the tool", !/\bclay\b|claude|anthropic/i.test(words));

const home = readFileSync("app/post/ui3/Home.tsx", "utf8");
const frame = readFileSync("app/post/ui3/Frame.tsx", "utf8");
const ui = readFileSync("app/post/ui3/Journey.tsx", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
check("Home leads with the journey", home.indexOf("<JourneyPanel") > 0 && home.indexOf("<JourneyPanel") < home.indexOf("<FirstMove"));
check("every other page carries the next step", /p\.page !== "home"/.test(frame) && /<JourneyStrip \/>/.test(frame));
check("nothing hides it: no Hide or dismiss on the journey", !/Hide|dismiss|Not now/.test(ui));

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
