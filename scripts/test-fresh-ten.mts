/** The judge of the ten fresh companies (scripts/fresh-ten.mts), on made-up companies: each kind of wrong line is caught, and its look-alike is not. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { count, judge, run, type Answer } from "./fresh-ten.mts";

let passed = 0;
let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `\n      got ${JSON.stringify(got)}`}`);
};
const answer: Answer = {
  id: "c_a", hq: "Denver, Colorado", employees: "11–50", industry: ["Health Care"], aboutFair: true, sellsFractionals: false,
  leaders: [{ name: "Renee Oduya", title: "CEO" }], notStaff: ["Dana Whitfield"],
  roles: [{ title: "Fractional CFO", state: "open", hours: "10-20", rate: "$90 to $110 an hour", leader: true }],
};
const record = {
  id: "c_a", hq: "Denver, Colorado", country: "United States", employees: "11–50", industry: "Health Care", about: "Coppervale Health runs clinics.", website_read: "2026-12-20", fractional_hires: 1,
  why: "1 open role now", fit_reason: "Hiring now.", hiring_now: ["Finance"], buying_signals: ["Hiring now: An open role on file"],
  people: [{ id: "p_1", name: "Renee Oduya", title: "CEO", source: "From the company's website" }],
  seats: [{ id: "e_1", open_role: true, function: "Finance", role: "Fractional CFO", posted_hours: "10–20", posted_rate: "$90–$110/hr", listed_since: "2026-12-01" }],
  read: { open_roles: [{ title: "Fractional CFO", leader_seat: true }] },
};
type R = typeof record;
const wrong = (r: object, a: Partial<Answer> = {}) => judge({ ...answer, ...a }, { ...record, ...r }).filter((l) => l.mark === "wrong").map((l) => l.part);
const seat = (x: object) => ({ seats: [{ ...record.seats[0], ...x }] });

eq("a true record has nothing wrong and nothing missing", [wrong({}), count(judge(answer, record)).missing], [[], 0]);
eq("another city is wrong, the state alone only says less", [wrong({ hq: "Austin, Texas" }), wrong({ hq: "Colorado" })], [["headquarters"], []]);
eq("a label its pages do not back is wrong, one of two fair ones is not", [wrong({ industry: "SaaS" }), wrong({ industry: "SaaS" }, { industry: ["Health Care", "SaaS"] })], [["industry"], []]);
eq("the middle of a range is wrong, and so is any number where the posting leaves the week open", [wrong(seat({ posted_hours: "15" })), wrong({}, { roles: [{ ...answer.roles![0], hours: null }] })], [["role: hours"], ["role: hours"]]);
eq("no rate where there is one is missing, never wrong", [wrong(seat({ posted_rate: "No rate posted" })), count(judge(answer, { ...record, ...seat({ posted_rate: "No rate posted" }) })).missing], [[], 1]);
eq("an adviser as staff is wrong", wrong({ people: [...record.people, { id: "p_2", name: "Dana Whitfield", title: "Adviser", source: "From the company's website" }] }), ["person p_2"]);
eq("a person a member typed is not the website's claim", wrong({ people: [...record.people, { id: "p_2", name: "Dana Whitfield", title: "Adviser" }] }), []);
eq("a role at another company counted as this one's is wrong", wrong({}, { roles: [{ ...answer.roles![0], elsewhere: true }] }), ["role: open or closed"]);
eq("a role that is no leader's marked as one is wrong", wrong({}, { roles: [{ ...answer.roles![0], leader: false }] }), ["role: a leader's seat"]);
eq("a seller of fractionals shown as a buyer is wrong", wrong({}, { sellsFractionals: true }), ["hires fractionals"]);
eq("a story nobody told is wrong, a real one is not", [wrong({ why: "1 member story mentions them" }), wrong({ why: "1 member story mentions them", seats: [...record.seats, { id: "e_2", role: "Fractional CMO" }] })], [["itself: a member story"], []]);
eq("closed and open at once is wrong", wrong(seat({ open_role: undefined, closed: "2026-12-20" })).includes("itself: closed and open at once"), true);
eq("what a person could not read is not proven, never right", judge({ id: "c_a" }, record as R).filter((l) => !l.part.startsWith("itself") && l.mark === "right").length, 0);

const dir = mkdtempSync(path.join(tmpdir(), "rn-fresh-ten-"));
mkdirSync(path.join(dir, "merlin"));
const ids = Array.from({ length: 10 }, (_, i) => `c_${i}`);
const put = (f: string, x: unknown) => writeFileSync(path.join(dir, f), JSON.stringify(x));
for (const id of ids) put(`merlin/${id}.json`, { ...record, id, website_read: id === "c_9" ? "Not read yet" : record.website_read });
put("answers.json", ids.map((id) => ({ ...answer, id })));
const whole = run(dir);
eq("ten companies from a folder: counted, with the websites nobody has read", [count(whole.lines).wrong, whole.undated], [0, 1]);
const refuses = (f: () => unknown) => { try { f(); return false; } catch { return true; } };
put("known.json", ["c_3"]);
eq("one that was checked before stops the run", refuses(() => run(dir)), true);
put("known.json", []);
put("answers.json", ids.slice(1).map((id) => ({ ...answer, id })));
eq("nine are not ten", refuses(() => run(dir)), true);
rmSync(dir, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
