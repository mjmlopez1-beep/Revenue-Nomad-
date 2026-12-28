/**
 * The made-up world of scripts/test-comm3.mts: commFaultsWorld.mts, with what the look of Dec 28, 2026 draws: board cards with a
 * note, people helping and a day they moved, more companies the pod opens, a referral of each kind, and one partner on Merlin.
 * Every person and company is invented.
 */
import { createHash } from "node:crypto";
import { emptyGrow } from "../lib/growCore";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ID } from "./homeLoopWorld.mts";
import { writeFaultsWorld } from "./commFaultsWorld.mts";

export * from "./commFaultsWorld.mts";
const DAY = 86_400_000;
/** They asked Merlin not to email them (lib/grow.ts mailKey). */
export const NO_MAIL = "stop.me@example.org";
export const NOTE = "They just raised, and their COO asked me who does this well.";

export function writeComm3World(dir: string, t0 = Date.now()): void {
  writeFaultsWorld(dir, t0);
  const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
  const at = (f: string) => path.join(dir, f);
  const seed = JSON.parse(readFileSync(at("intel-seed.json"), "utf8"));
  const s = JSON.parse(readFileSync(at("intel.json"), "utf8"));
  const me = ID.LONG;
  const [maya, owen, nadia] = ["mem_loop_maya", "mem_loop_owen", "mem_loop_nadia"];
  const base = seed.engagements.find((e: { id: string }) => e.id === "e_cfm0");
  // Seats the pod-mates hold: the companies the pod opens.
  [[4, maya, "Marketing", "Fractional CMO"], [5, owen, "Finance", "Fractional CFO"], [6, nadia, "RevOps", "Fractional RevOps lead"], [7, owen, "Finance", "Fractional CFO"], [8, maya, "Marketing", "Fractional CMO"]].forEach(([c, who, fn, role], i) => {
    const m = seed.members.find((x: { id: string }) => x.id === who);
    seed.engagements.push({ ...base, id: `e_c3w${i}`, companyId: `c_cf${c}`, verified: true, fields: { ...base.fields, operator: m.name, function: fn, role } });
  });
  const four = s.pods.list.find((p: { id: string }) => p.id === "pod_four");
  const cards = four.board.cards;
  Object.assign(cards[0], { by: owen, note: NOTE, fromInside: true, fns: ["Finance", "RevOps"], for: [nadia], helping: [me, nadia] });
  Object.assign(cards[1], { helping: [maya] });
  Object.assign(cards[2], { helping: [me, owen], moved: { by: me, at: iso(2) } });
  Object.assign(cards[3], { helping: [me], moved: { by: maya, at: iso(1) } });
  Object.assign(cards[4], { helping: [maya, owen, nadia, me], moved: { by: maya, at: iso(0) } });
  four.asks = [{ id: "ak_c3", by: maya, to: me, companyId: cards[5].companyId, key: "none", conv: "", at: iso(1), status: "open" }];
  // Someone who asked Merlin not to email them.
  s.grow = { ...emptyGrow(), ...s.grow, noMail: [createHash("sha256").update(`rn-grow-mail:${NO_MAIL}`).digest("hex").slice(0, 32)] };
  const peers = Object.assign({ passes: [], teams: [], circles: [], mutes: {}, seen: {} }, s.peers);
  s.peers = peers;
  peers.passes = [
    ...(peers.passes ?? []),
    { id: "ps_c3a", by: "mem_loop_dana", to: me, companyId: "c_cf2", from: "record", note: "Their CEO asked me for someone in sales.", at: iso(1), status: "new" },
    { id: "ps_c3b", by: me, to: maya, companyId: "c_cf3", from: "record", note: "They need marketing first.", at: iso(3), status: "new" },
  ];
  writeFileSync(at("intel-seed.json"), JSON.stringify(seed));
  writeFileSync(at("intel.json"), JSON.stringify(s));
}
