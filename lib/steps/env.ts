/** Whether the steps members take may be stored (lib/steps/store.ts): RN_EVENTS=1 with a DATABASE_URL, in the web process, never while `next build` runs. Off by default. */
import { inWorker } from "../worker/role";

type Env = Record<string, string | undefined>;
export const stepsOn = (env: Env = process.env): boolean => env.RN_EVENTS === "1" && !!env.DATABASE_URL && env.NEXT_PHASE !== "phase-production-build" && !inWorker(env);

/** Migration 2000, apart from the mirror's own. `word`: what a weekly total counts a row under (spec.ts weekWord), written with it. */
export const schemaSteps = (): string[] => [
  `CREATE TABLE IF NOT EXISTS steps (id bigserial PRIMARY KEY, at timestamptz NOT NULL, member text NOT NULL, visit text NOT NULL, name text NOT NULL, place text NOT NULL, app text NOT NULL, release text NOT NULL, word text NOT NULL, data jsonb NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS steps_member_at_idx ON steps (member, at)`,
  `CREATE INDEX IF NOT EXISTS steps_at_idx ON steps USING brin (at)`,
  `CREATE TABLE IF NOT EXISTS step_weeks (member text NOT NULL, week date NOT NULL, name text NOT NULL, place text NOT NULL, word text NOT NULL, n int NOT NULL, PRIMARY KEY (member, week, name, place, word))`,
];
