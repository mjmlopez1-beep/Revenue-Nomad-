/**
 * The members for how Pipeline and Money begin (RN_PIPE_START, scripts/test-pipestart.mts, and pictures by hand): the world of the new
 * Home (scripts/home4World.mts) with as many copies of one of its members as a check needs, each with their own first visit. Made up.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deal, worldEnv } from "./homeLoopWorld.mts";
import { id4, tok4, writeHome4, type Plan4, type State4 } from "./home4World.mts";

export const idOf = (key: string) => `mem_ps_${key}`;
export const tokOf = (key: string) => `tok-pipestart-${key}-0001`;
/** `like`: the member of home4World this one starts as. */
export type Member0 = [key: string, like: State4, plan: Plan4];

export function writePipeStart(dir: string, members: readonly Member0[], t0 = Date.now(), more?: (seed: any, state: any) => void): void { // eslint-disable-line @typescript-eslint/no-explicit-any
  writeHome4(dir, t0);
  const [sf, f] = ["intel-seed.json", "intel.json"].map((x) => path.join(dir, x));
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  const s = JSON.parse(readFileSync(f, "utf8"));
  for (const [key, like, plan] of members) {
    const [from, id] = [id4(like, plan), idOf(key)];
    seed.members.push({ ...seed.members.find((m: { id: string }) => m.id === from), id, email: `${key.toLowerCase()}.start@example.com`, token: tokOf(key) });
    for (const part of [...Object.values(s), s.billing.members] as Record<string, unknown>[])
      if (part && typeof part === "object" && !Array.isArray(part) && from in part) part[id] = JSON.parse(JSON.stringify(part[from]).replaceAll(`"h4${like}${plan}`, `"ps${key}`));
    s.profiles[id].picture = { kind: "set", n: 3 };
    s.profiles[id].title = "Fractional CRO";
  }
  more?.(seed, s);
  writeFileSync(sf, JSON.stringify(seed));
  writeFileSync(f, JSON.stringify(s));
}

const DAY = 86_400_000;
/** One deal, a while after the first page: a call with Dana Whitfield at Dunmere Freight in two days, or a proposal to Larkfield Energy with a check-in due today. */
export const waiting = (s: any, key: string, at: "call" | "proposal", t0 = Date.now()): void => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const day = (n: number) => new Date(t0 + n * DAY).toISOString().slice(0, 10);
  const e =
    at === "call"
      ? { ...deal(`ps${key}call`, "c_lpfernhill", "meeting", t0, { ago: 1, due: -3, to: { name: "Dana Whitfield", role: "CEO" } }), meet: { day: day(2), time: "14:00", at: new Date(t0 - DAY).toISOString() } }
      : deal(`ps${key}prop`, "c_lpmapleton", "proposal", t0, { ago: 5, due: 0, value: 6000, to: { name: "Marcus Bell", role: "Chief Revenue Officer" } });
  s.pipeline[idOf(key)] = { entries: [e], intros: [], begun: { deals: new Date(t0 - 12 * DAY).toISOString() } };
};

export const START_FLAGS = { RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_PIPE_START: "1", RN_HOME4: "1", RN_MONEY_SOW: "1", RN_MONEY_BUILD: "1", RN_UI2: "on", RN_WARM2: "1", RN_LOOK2: "1", RN_LOOK_HOME: "1", RN_JOBS: "0" };
export const startEnv = (dir: string, base?: string): Record<string, string> => ({ ...worldEnv(dir, base), ...START_FLAGS });
