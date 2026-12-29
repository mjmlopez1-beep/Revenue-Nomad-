/**
 * The made-up world of scripts/test-msg2.mts: comm3World.mts, with pods of 1, 5 and 12 people, one with a name the pod made for
 * itself, long names and long messages, 500 messages and nearly 5,000, a Free member in a pod, shared companies, someone who
 * is hidden and one whose directory is off. Every person, company and token is invented.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { newPod, podNameOf, type StoredPod } from "../lib/pods/core";
import { writeComm3World } from "./comm3World.mts";
import { DEALS, ICP, ID } from "./homeLoopWorld.mts";

export * from "./comm3World.mts";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const M2 = { north: "pod_north", auto: "pod_auto", dozen: "pod_dozen", full: "pod_full" };
export const MAYA_TOKEN = "tok-mem_loop_maya-01";
export const LONG_NAME = "Maximiliana Featherstonehaugh Wintermade";
export const LONG_WORD = "https://notes.example/" + "a-very-long-address-that-never-breaks-".repeat(6);
/** Companies: one everybody in the pod can name, one the Free member cannot. */
export const SHARED = "c_cf7";

export function writeMsg2World(dir: string, t0 = Date.now(), o: { full?: number; dozen?: number } = {}): void {
  writeComm3World(dir, t0);
  const iso = (msAgo: number) => new Date(t0 - msAgo).toISOString();
  const at = (f: string) => path.join(dir, f);
  const seed = JSON.parse(readFileSync(at("intel-seed.json"), "utf8"));
  const s = JSON.parse(readFileSync(at("intel.json"), "utf8"));
  const me = ID.LONG;
  // This world's own name for the company that hires a CRO: the older world's is a real company's.
  seed.companies = seed.companies.filter((c: { id: string }) => c.id !== "c_cf9");
  Object.assign(seed.companies.find((c: { id: string }) => c.id === "c_lpbrightline").fields, { name: "Norwood Dental", website: "norwooddental.example" });
  const [maya, owen, nadia, theo] = ["mem_loop_maya", "mem_loop_owen", "mem_loop_nadia", "mem_loop_theo"];
  const extra = Array.from({ length: 8 }, (_, i) => ({ id: `mem_loop_x${i}`, name: i === 0 ? LONG_NAME : `${["", "Silas", "June", "Wren", "Hugo", "Greta", "Tomas", "Ines"][i]} Extramade`, title: i === 0 ? "Fractional Chief Revenue and Partnerships Officer for software companies" : "Fractional COO" }));
  for (const x of extra) {
    seed.members.push({ ...x, email: `${x.id}@example.com`, token: `tok-${x.id}-0001` });
    s.profiles[x.id] = { function: "Operations", title: x.title, onboarded: true, fractionals: true };
  }
  // Dana was where the member was, and at one of their targets.
  const base = seed.engagements.find((e: { id: string }) => e.id === "e_cfm0");
  const seat = (id: string, companyId: string, who: string, fn: string, role: string, now: boolean) => {
    const m = seed.members.find((x: { id: string }) => x.id === who);
    seed.engagements.push({ ...base, id, companyId, verified: true, fields: { ...base.fields, operator: m.name, function: fn, role, status: now ? "Active" : "Ended", start: "2025-06", end: now ? "Ongoing" : "2026-05" } });
  };
  seat("e_m2a", "c_cf1", me, "Sales", "Fractional VP Sales", false);
  seat("e_m2b", "c_cf1", "mem_loop_dana", "Finance", "Fractional CFO", false);
  seat("e_m2c", "c_lppinecrest", "mem_loop_dana", "Finance", "Fractional CFO", true);

  const pod = (id: string, name: string, ago: number, mates: string[], cards = 0): StoredPod => {
    const p = newPod(id, name, me, null, `link${id.replace(/\W/g, "")}00001`, iso(ago * DAY));
    p.members = [me, ...mates].map((m, i) => ({ id: m, at: iso(ago * DAY - i * HOUR), share: true }));
    p.board.cards = DEALS.slice(0, cards).map(([co], i) => ({ id: `cd_${id}${i}`, companyId: co, column: (["replied", "meeting", "won", "sent", "reach", "suggested"] as const)[i % 6]!, by: [me, ...mates][i % (mates.length + 1)]!, at: iso((9 - i) * DAY), for: [], helping: [] }));
    return p;
  };
  const north = pod(M2.north, "Northgate pod", 10, [maya, owen, nadia, ID.FREE], 11);
  const say = (id: string, by: string, ago: number, text: string, co?: string) => ({ id, by, at: iso(ago), text: co ? "Shared a company." : text, ...(co ? { co } : {}) });
  north.talk.messages = [
    say("n1", maya, 26 * HOUR, "Morning all. Two of us have meetings this week, so let's keep the board current."),
    say("n2", maya, 26 * HOUR - 60_000, "I'm seeing the CEO at one of them on Thursday."),
    say("n3", me, 25 * HOUR, "Good. I can send you my notes from the first call.\nThey asked about pricing twice."),
    say("n4", owen, 3 * HOUR, "One for whoever wants it. They just lost their head of sales."),
    say("n5", owen, 3 * HOUR - 30_000, "", SHARED),
    say("n6", nadia, 2 * HOUR, "I worked with their COO for two years. Happy to introduce whoever takes this one, and I can join the first call if it helps you get the numbers right before you talk about price."),
    say("n7", nadia, 2 * HOUR - 20_000, LONG_WORD),
    say("n8", ID.FREE, 1 * HOUR, "I'd like to help on this."),
    // Step 2: what answers a message, reactions, and one that names the member.
    { ...say("n9", nadia, 50 * 60_000, "@Jordan this one is yours."), men: [{ id: me, w: "@Jordan" }], rx: { "👍": [owen, maya] } },
    { ...say("r1", me, 25.7 * HOUR, "What does the CEO want to hear first?"), re: "n2" },
    { ...say("r2", maya, 25.6 * HOUR, "How soon somebody can start."), re: "n2" },
    { ...say("r3", me, 25.5 * HOUR, "Two weeks."), re: "n2" },
    { ...say("r4", owen, 45 * 60_000, "I can do the first call on Monday."), re: "n6" },
    { ...say("r5", maya, 40 * 60_000, "Monday works for me too."), re: "n6" },
  ].sort((a, b) => a.at.localeCompare(b.at));
  Object.assign(north.talk.messages.find((m) => m.id === "n1")!, { rx: { "🎉": [me, owen], "👏": [nadia] } });
  const auto = pod(M2.auto, podNameOf(ICP as never), 3, []);
  auto.icp = ICP as never;
  const dozen = pod(M2.dozen, "Lakeside operators who meet on Thursdays", 60, [maya, owen, nadia, theo, ...extra.slice(0, 7).map((x) => x.id)], 3);
  const lines = ["Who knows someone in operations there?", "I met their COO last spring.", "Then I can ask for the intro. They have a new head of finance, and the last three people I know who joined at that point all wanted help in the first ninety days.", "Good."];
  const many = (n: number, who: string[], pre: string) => Array.from({ length: n }, (_, i) => say(`${pre}${i}`, who[Math.floor(i / 3) % who.length]!, (n - i) * 11 * 60_000, `${lines[i % 4]} (${i + 1})`));
  dozen.talk.messages = many(o.dozen ?? 500, dozen.members.map((m) => m.id), "z");
  const full = pod(M2.full, "Full pod", 90, [maya, owen], 1);
  full.talk.messages = many(o.full ?? 4_950, [me, maya, owen], "f");
  // Kept unread for the member: what Owen, Nadia and Robin said last.
  north.talk.readAt = { ...(north.talk.readAt ?? {}), [me]: iso(3 * HOUR + 60_000) };
  // Whoever wrote last has read up to there, as the app keeps it.
  const four = s.pods.list.find((p: { id: string }) => p.id === "pod_four");
  four.talk.readAt = { ...four.talk.readAt, [me]: four.talk.messages.filter((m: { by: string }) => m.by === me).at(-1).at };
  dozen.talk.readAt = { ...(dozen.talk.readAt ?? {}), [me]: iso(0) };
  full.talk.readAt = { ...(full.talk.readAt ?? {}), [me]: iso(0) };
  s.pods.list.push(north, auto, dozen, full);
  writeFileSync(at("intel-seed.json"), JSON.stringify(seed));
  writeFileSync(at("intel.json"), JSON.stringify(s));
}
