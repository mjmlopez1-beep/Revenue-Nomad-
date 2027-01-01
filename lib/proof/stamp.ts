/** When a page with a Talk form was made, signed: a form sent the second it was made, or days later, or with no such mark, came from a program. */
import { createHmac, randomBytes } from "node:crypto";

// A restart makes a new key: a form open across one is taken as made now (./leads.ts asks nobody to type again).
const key = ((g) => (g.__rnProofStamp ??= randomBytes(32)))(globalThis as { __rnProofStamp?: Buffer });
const sign = (t: string) => createHmac("sha256", key).update(t).digest("base64url").slice(0, 16);
export const stampNow = (nowMs: number) => ((t) => `${t}.${sign(t)}`)(nowMs.toString(36));
/** How old the page was, in milliseconds. "old": from before a restart. Null: not Merlin's. */
export function stampAge(x: unknown, nowMs: number): number | "old" | null {
  const m = typeof x === "string" ? /^([0-9a-z]{6,12})\.([\w-]{16})$/.exec(x) : null;
  if (!m) return null;
  return sign(m[1]) === m[2] ? nowMs - parseInt(m[1], 36) : "old";
}
