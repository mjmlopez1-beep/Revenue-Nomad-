/**
 * The made-up world of scripts/test-commfaults.mts: homeLoopWorld.mts, with what the owner's look at Community found.
 *
 *   LONG (Jordan) leads two pods and is in no other:
 *     Birchwell Table  only them, two invites out (one to a member who closed their account), a link that ended
 *     Harborline Four  Maya, Owen and Nadia too, a full board, a long Talk, a link that ends in two days
 *   Wren closed their account: Jordan wrote to them, and Wren had invited Jordan. Merlin's own lines never say "Wren".
 *   Referral partners: seats in three functions at companies that fit, one with a title in lower case, one invited two days ago.
 *
 * Every person and company is invented.
 */
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { newPod, linkExp, type StoredPod, type BoardColumn } from "../lib/pods/core";
import { DEALS, ID, worldEnv, writeWorld } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
export const GONE = "mem_loop_gone";
export const GONE_FIRST = "Wren";
export const POD = { solo: "pod_solo", four: "pod_four" };
export const NEWEST = "The newest note in the pod.";
const CO = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", "Larkfield Energy", "Millbrook AI", "Norwood Dental"];
const PEOPLE = ["Marcus Bellmade", "Renee Oduyamade", "Priya Vossmade", "Colin Hartmade", "Ines Farrowmade", "Abel Quistmade", "Greta Lindmade", "Tomas Reedmade", "Hugo Palmermade", "Lila Stonemade", "Felix Arnmade", "Mona Keatsmade", "Otis Wadmade", "Vera Tranmade"];
export const monthAgo = (t0: number, n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

export function writeFaultsWorld(dir: string, t0 = Date.now()): void {
  writeWorld(dir, t0);
  const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
  const at = (f: string) => path.join(dir, f);
  const seed = JSON.parse(readFileSync(at("intel-seed.json"), "utf8"));
  const s = JSON.parse(readFileSync(at("intel.json"), "utf8"));
  const me = ID.LONG;
  const full = seed.companies[0].fields;
  CO.forEach((name, i) => seed.companies.push({ id: `c_cf${i}`, fields: { ...full, name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example` } }));
  const seat = (id: string, co: number, fn: string, role: string, who: string | null, start: string) => seed.engagements.push({ id, companyId: `c_cf${co}`, verified: false, fields: { source: "Member", ...(who ? { operator: who } : {}), role, function: fn, type: "Fractional", status: "Active", start, end: "Ongoing" } });
  // Marketing: six named. Finance: five named and nobody unnamed. Technology: two named and six more with nobody named, so the most seats.
  for (let i = 0; i < 6; i++) seat(`e_cfm${i}`, i, "Marketing", i === 1 ? "head of communications (fractional)" : "Fractional CMO", PEOPLE[i], monthAgo(t0, i + 1));
  for (let i = 0; i < 5; i++) seat(`e_cff${i}`, i, "Finance", i === 2 ? "VP of Finance, Fractional Controller" : "Fractional CFO", PEOPLE[6 + i], monthAgo(t0, i + 2));
  for (let i = 0; i < 9; i++) seat(`e_cft${i}`, i, "Technology", "Fractional CTO", i < 2 ? PEOPLE[11 + i] : null, monthAgo(t0, i + 1));
  s.seatInvites = [{ by: me, engagementId: "e_cff1", at: iso(2) }];

  // Wren: a closed account, in its thirty days.
  seed.members.push({ id: GONE, name: `${GONE_FIRST} Aldermade`, email: "wren.loop@example.com", title: "Fractional CMO", token: "tok-loop-gone-0001" });
  s.closures = { [GONE]: { at: iso(3), by: "member", purgeAt: iso(-27) } };
  const none = { companyId: "", engagementId: "" };
  s.conversations.push(
    { id: "cvgone1", a: me, b: GONE, about: none, kind: "partners", messages: [{ id: "g1", by: me, at: iso(15), text: `Hi ${GONE_FIRST}, open to swapping notes?` }, { id: "g2", by: GONE, at: iso(14), text: "Happy to. Next week works." }], readAt: { a: iso(1) }, status: "open", createdAt: iso(15) },
    { id: "cvgone2", a: GONE, b: me, about: none, kind: "invite", messages: [{ id: "g3", by: GONE, at: iso(40), text: `${GONE_FIRST} invited you to connect as referral partners.\n\nGood to have you here.` }], readAt: { b: iso(1) }, status: "open", createdAt: iso(40) },
  );
  ((s.inbox ??= {})[me] ??= []).unshift({ id: "connect-yes:gone", at: iso(5), kind: "peer", line: "", read: iso(4) });

  const mates = ["mem_loop_maya", "mem_loop_owen", "mem_loop_nadia"];
  const solo: StoredPod = newPod(POD.solo, "Birchwell Table", me, null, "linksolo0000001", iso(16));
  solo.members[0].share = true;
  solo.invites = [{ to: "mem_loop_theo", by: me, at: iso(4) }, { to: GONE, by: me, at: iso(4) }];
  const four: StoredPod = newPod(POD.four, "Harborline Four", me, null, "linkfour0000001", iso(12));
  four.members = [{ id: me, at: iso(12), share: true }, ...mates.map((id, i) => ({ id, at: iso(11 - i), share: true }))];
  const cols: BoardColumn[] = ["suggested", "reach", "sent", "replied", "meeting", "proposal", "won"];
  four.board.cards = DEALS.slice(0, 10).map(([co], i) => ({ id: `cd${i}`, companyId: co, column: cols[i % 7], by: i % 2 ? me : mates[0], at: iso(9 - i / 2), for: [], helping: [] }));
  const words = ["Who knows someone in operations there?", "I met their COO last spring.", "Then I can ask for the intro.", "Good. I'll draft the note today."];
  four.talk.messages = Array.from({ length: 26 }, (_, i) => ({ id: `t${i}`, by: i % 3 ? me : mates[i % 9 === 0 ? 0 : 1], at: new Date(t0 - (30 - i) * 3_600_000).toISOString(), text: i === 25 ? NEWEST : words[i % 4] }));
  if (Date.parse(linkExp(iso(12))) <= t0 || Date.parse(linkExp(iso(16))) >= t0) throw new Error("the made-up links end on the wrong days");
  s.pods = { list: [solo, four], share: {} };
  // Two companies, each referred by Maya and by Wren: Maya first at one, Wren first at the other.
  const passes: Record<string, unknown>[] = [];
  s.pipeline[me].entries.slice(0, 2).forEach((e: { id: string; companyId: string; lead?: unknown; log: { at: string; text: string }[] }, i: number) => {
    const who = [["mem_loop_maya", "Maya"], [GONE, GONE_FIRST]];
    (i ? who.reverse() : who).forEach(([by, first], k) => {
      const id = `ps_two${i}${k}`;
      passes.push({ id, by, to: me, companyId: e.companyId, from: "record", note: "", at: iso(9 - k), status: "taken", answeredAt: iso(8 - k), entryId: e.id });
      e.lead ??= { passId: id, by };
      e.log.push({ at: iso(8 - k), text: `${first} referred this to you` });
    });
  });
  s.peers = { teams: [], circles: [], mutes: {}, seen: {}, ...s.peers, passes: [...(s.peers?.passes ?? []), ...passes] };
  // Maya and Wren each joined from Jordan's invite. Their public ids, as the server under test makes them (lib/table.ts pubId).
  const pub = (id: string) => `${id[0]}_${createHmac("sha256", String(worldEnv(dir, "").RN_ID_SECRET)).update(id).digest("base64url").slice(0, 12)}`;
  for (const [id, first] of [["mem_loop_maya", "Maya"], [GONE, GONE_FIRST]]) s.inbox[me].unshift({ id: `connect-joined:${pub(id)}`, at: iso(6), kind: "peer", line: `${first} joined Merlin and is now connected with you`, read: iso(4) });
  writeFileSync(at("intel-seed.json"), JSON.stringify(seed));
  writeFileSync(at("intel.json"), JSON.stringify(s));
}
