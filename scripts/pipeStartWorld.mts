/**
 * The members for how Pipeline and Money begin (RN_PIPE_START, scripts/test-pipestart.mts, and pictures by hand): the world of the new
 * Home (scripts/home4World.mts) with as many copies of one of its members as a check needs, each with their own first visit. Made up.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { worldEnv } from "./homeLoopWorld.mts";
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

export const START_FLAGS = { RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_PIPE_START: "1", RN_HOME4: "1", RN_MONEY_SOW: "1", RN_MONEY_BUILD: "1", RN_UI2: "on", RN_WARM2: "1", RN_LOOK2: "1", RN_LOOK_HOME: "1", RN_JOBS: "0" };
export const startEnv = (dir: string, base?: string): Record<string, string> => ({ ...worldEnv(dir, base), ...START_FLAGS });
