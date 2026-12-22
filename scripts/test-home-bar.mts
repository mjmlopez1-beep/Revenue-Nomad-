/**
 * Home and its getting-started checklist at the owner's quality bar (docs/QUALITY-BAR.md, CLAUDE.md "Activation is designed"). In process.
 *  - the current step's mark and the Next pill are readable: text on the forest fill is the panel colour, never a fixed white
 *  - the progress strip scrolls with the page and is never pinned over it, and sits above a page's hero wash
 *  - one step count: every banner reads its number from the journey, none is typed by hand
 *  - a step is done only when it truly is, and at once: the network step from what is connected now, a target from the list
 *    including companies on their way there, a shared seat never from a seat merely linked to the member's name
 *  - the words: "Connect your network" wherever a member is asked to bring in who they know, and the picker's exact line
 *  - no failed request on Your seats while Evidence Bank is "Coming soon", and a locked company's name keeps its capitals
 */
import { readFileSync } from "node:fs";
import { journeySteps, stepDoneWord, stepOf, stepWords } from "../app/post/journey";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
/** What a member can read: the file without its comment lines. */
const shownOf = (p: string) => read(p).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
/** One CSS rule's body: the first `selector {` ... `}` in the file. */
const rule = (css: string, sel: string) => {
  const at = css.indexOf(`${sel} {`);
  return at < 0 ? "" : css.slice(at, css.indexOf("}", at));
};

/* ---------- contrast: the current step and the Next pill ---------- */
const jcss = read("app/post/ui3/journey.css");
check("the Next pill's words are the panel colour on the forest fill (5.9:1 light, never white on the dark-mode mint)", /color:\s*var\(--m-panel\)/.test(rule(jcss, ".ui3 .jr-next")));
check("a done step's tick is the panel colour on the forest fill", /color:\s*var\(--m-panel\)/.test(rule(jcss, ".ui3 .jr-step.done .jr-mark")));
check("no text on the journey is a fixed white (it fails on the dark-mode fill)", !/color:\s*#fff\b/i.test(jcss));
check("the old dark-on-dark number class is gone from Home's panel", !/\.jr-steps li\.now \.jr-n/.test(jcss) && !read("app/post/ui3/Journey.tsx").includes("jr-n\""));

/* ---------- the strip never covers anything ---------- */
check("the strip is not sticky or fixed", !/position:\s*(sticky|fixed)/.test(rule(jcss, ".ui3 .jr-strip")) && !/position:\s*(sticky|fixed)/.test(rule(jcss, ".ui3 .jr-strip-wrap")));
check("the strip sits above a page's hero wash (.m-terrace::before), so it is never painted over", /position:\s*relative/.test(rule(jcss, ".ui3 .jr-strip-wrap")) && /z-index:\s*1/.test(rule(jcss, ".ui3 .jr-strip-wrap")));
check("each step's button fits \"Connect your network\" on one line (232px)", /grid-template-columns:\s*36px minmax\(0, 1fr\) 232px/.test(jcss));
check("on a phone only the current step keeps its why, so the next step is close to the top", /@media \(max-width: 640px\)[\s\S]*\.jr-step:not\(\.now\) \.jr-why[\s\S]*display:\s*none/.test(jcss));

/* ---------- one step count ---------- */
// A member past set-up and step 4 (one path of 11, owner Dec 21, 2026): Day 1 starts at step 5.
const base = { started: { note: false, network: false, filesOn: true, emailOn: false, slack: "email" }, added: 0, unlocked: 0, invited: 0, holdersUnlocked: 0, companiesUnlocked: 0 } as never;
const j = journeySteps(base);
check("the strip and the panel share one count (the one path of 11)", j.of === 11 && stepWords(j, j.next!.key) === "Step 5 of 11" && j.next!.key === "network" && stepOf(j, "network")?.n === 5 && stepOf(j, "pipeline")?.n === 8);
check("the strip prints the journey's words", read("app/post/ui3/Journey.tsx").includes("stepWords(j, j.next.key)"));
const banners: Record<string, string> = {
  "app/post/people/People.tsx": "stepDoneWord(c.start.journey",
  "app/post/network/WarmPaths.tsx": "stepWords(c.start.journey",
  "app/post/seatsPage/YourSeats.tsx": "stepWords(c.start.journey",
  "app/post/workbench/CompaniesWorkbench.tsx": "stepDoneWord(app.start.journey",
};
for (const [f, use] of Object.entries(banners)) {
  check(`${f.split("/").pop()} reads its step from the journey, with no number typed by hand`, read(f).includes(use) && !/["'`>]\s*Step \d+( of \d+| done)/.test(shownOf(f)), use);
}
for (const f of ["app/post/alerts/Alerts.tsx", "app/post/hiring/HiringNow.tsx", "app/post/hiring/AlertPanel.tsx", "app/post/CompaniesAsk.tsx", "app/post/settings/Connections.tsx", "app/post/Home2.tsx", "app/post/workbench/tools.ts"])
  check(`${f.split("/").pop()} carries no hand-typed step number`, !/["'`>]\s*Step \d+( of \d+| done)|step \d+ of getting started|is step \d/i.test(shownOf(f)));

/* ---------- done only when it truly is, and at once ---------- */
const st = (k: string, ...a: Parameters<typeof journeySteps>) => ((j) => [...j.steps, ...(j.extras ?? [])])(journeySteps(...a)).find((s) => s.key === k)!;
check("Connect your network ticks from what is connected now, with no reload", !st("network", base).done && st("network", base, new Set(), { network: true }).done);
check("a target on its way to the list ticks Pick your first target", st("pipeline", base, new Set(), { targets: 1 }).done);
check("a seat merely linked to the member's name does not count as a seat shared", !st("enrich", base, new Set(), { seatsHeld: 2 }).done && st("enrich", { ...(base as object), added: 1 } as never).done);
check("Step N done only once it is", stepDoneWord(j, "network") === "" && stepDoneWord(journeySteps(base, new Set(), { network: true }), "network") === "Step 5 done. ");
const tp = read("app/post/TradingPost.tsx");
check("the app feeds the journey what is connected now (LinkedIn or a file, or Google that needs no reconnect)", /journeyNet = !!\(journeyPaths\?\.linkedin \|\| journeyPaths\?\.csv\)/.test(tp) && /network: journeyNet/.test(tp));
check("the credit step goes to the decision maker on Day 1's company, else People, never to a company that opens free", /setCompanyIntent\(target, "day1"\)/.test(tp) && /if \(k === "unlock"\) \{\s*setRecordType\("people"\)/.test(tp) && !/k === "unlock" && !journeyPaid/.test(tp));
check("the invite step ticks only when the invite goes out (InvitePanel onSent)", /onSent/.test(read("app/post/Invite.tsx")));

/* ---------- words ---------- */
const picker = read("app/post/ui3/ImportPicker.tsx");
check("the picker is titled Connect your network", picker.includes('title = "Connect your network"') && /: title\}/.test(picker));
check("the picker's line is the owner's, exactly", picker.includes('{lede ?? "Merlin shows how to use your network to get connected to companies."}'));
for (const f of ["app/post/ui3/Home.tsx", "app/post/Home2.tsx", "app/post/getStarted.ts", "app/post/PersonBubble.tsx", "app/post/find/findModel.ts", "app/post/people/People.tsx", "app/post/network/WarmPaths.tsx", "app/post/ui3/Company.tsx", "app/post/ui3/CompanyPeople.tsx"]) {
  // Comments may name the old sheet; what a member reads may not.
  check(`${f.split("/").pop()} asks with "Connect your network", never "Bring in who you know"`, !/Bring in (who you know|your contacts)/.test(shownOf(f)));
}
check("the find copy's first step is Connect your network", /Connect your network first/.test(read("app/post/find/findModel.ts")) && !/Bring in who you know first/.test(read("app/post/find/findModel.ts")));

/* ---------- no failed request, no lost capitals ---------- */
for (const f of ["app/post/seatsPage/YourSeats.tsx", "app/post/Seats.tsx"])
  check(`${f.split("/").pop()} asks nothing of Evidence Bank while it is Coming soon (its route refuses, a failed request)`, /seatEvidenceOn\([^)]*\) && !me\.soon\?\.keys\.includes\("evidence"\)|seatEvidenceOn\([^)]*me\.soon\)/.test(read(f)) && /evidenceSoon\(soon\)/.test(read("app/post/evidence/SeatEvidence.tsx")));
// Changed (the daily loop, owner Dec 21, 2026): Home's headlines take the company's name as it is written; only the signal's own words are lower-cased after it.
check("a company's own name keeps its capitals in Home's picks", read("lib/company/record.ts").includes("return `${who} ${lowerFirst(line)}.`") && !/lowerFirst\((who|name)|(who|name)\.toLowerCase/.test(read("lib/company/record.ts")));

console.log(failures ? `\n${failures} failed` : "\nEvery check passed.");
process.exit(failures ? 1 : 0);
