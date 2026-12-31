/**
 * A line in the member's own Slack when someone read a private link to a case study (RN_EVBANK with RN_EVBANK_SLACK): once they have left,
 * so the minutes are theirs, and once for each reader a day. The same rules as the bell (./bell.ts): the name the member typed, a hidden
 * client never named, "probably forwarded" only for a second reader, and nobody on a link for many people. The member's own visits are
 * never kept, so they are never told. A lead has its own post (lib/visitors/tell.ts).
 */
import type { ShareLink } from "../caseShare/types";
import { caseIn } from "../evidence/store";
import { fixedPref } from "../inbox";
import { dayAt, localDay } from "../localDay";
import type { Alert } from "../notify/format";
import { evbankFor, loadSeed, loadState, tableInternals as T, zoneOf, type Member, type Seed, type State } from "../table";
import { LEFT_MS } from "../visitors/proofVisits";
import { dealsOf } from "./deals";
import { evSlackOn, evbankEnv } from "./flag";
import { clientOn, factsOf } from "./readers";
import * as W from "./words";

/** Posts one member gets in a day about private links. */
const A_DAY = 10;
const HOUR = 3_600_000;

/** What the post says. `reader`: 0 is the one the link was made for. */
export function openPost(seed: Seed, s: State, me: Member, l: ShareLink, reader: number, base: string, nowMs: number): Alert | null {
  const c = caseIn(s, me.id, l.caseId);
  if (!c) return null;
  const study = W.yourStudy(clientOn(c, true, l.hideClient));
  const x = factsOf(l, nowMs);
  const deals = dealsOf(seed, s, me);
  const co = l.many ? null : deals.find(l.to.company);
  const deal = deals.at(co?.id);
  const headline = l.many ? `Someone opened your ${W.manyName(l.to.name)}.` : reader > 0 ? W.forwardHead(x, 1) : W.readHead(x, study, true);
  const lines = [reader > 0 && !l.many ? `${W.forwardLine(x)}.` : null, deal ? W.inPipeline(deal.company) : null].filter((y): y is string => !!y);
  const at = (go: string) => `${base}/?p=evidence&ev=${encodeURIComponent(l.id)}${go}`;
  return {
    kind: "watch", count: 1, headline, lines, card: { lines },
    ...(l.many ? { url: `${base}/?p=evidence`, button: "See your readers" } : { url: at("&do=follow"), button: "Follow up", second: { text: "See what they read", url: at("") } }),
  };
}

/** The scheduler's (lib/jobs.ts). How many went. */
export async function evbankTick(nowMs = Date.now()): Promise<number> {
  if (!evbankEnv() || !evSlackOn()) return 0;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const n = await import("../notify/index");
  const base = n.baseOf(s);
  if (!base) return 0;
  let sent = 0;
  for (const [member, links] of Object.entries(s.caseShare ?? {})) {
    const me = T.memberIndex(seed, s).byId.get(member);
    if (!me || s.closures?.[member] || !evbankFor(seed, s, me)) continue;
    const pref = fixedPref(s, member, "looking");
    if (!pref.on || !pref.slack || !n.connectedFor(s, member)) continue;
    const zone = zoneOf(s, member);
    const today = localDay(nowMs, zone);
    let room = A_DAY - links.reduce((k, l) => k + Object.values(l.posted ?? {}).filter((d) => d === today).length, 0);
    for (const l of links) {
      if (!l.on) continue;
      const who = l.many ? [0] : l.readers.map((_, i) => i);
      for (const r of who) {
        const o = (l.many ? l.opens : l.opens.filter((y) => y.r === r)).at(-1);
        const seen = l.many ? l.readers.at(-1) : l.readers[r];
        if (room <= 0 || !o || !seen || dayAt(o.at, zone) !== today || nowMs - Date.parse(o.at) > 2 * HOUR || l.posted?.[r] === today) continue;
        if (nowMs - Date.parse(seen.beat || seen.last) < LEFT_MS) continue;
        // Marked first: two servers, or a post that fails half way, never tell it twice.
        const mine = await T.mutate((d) => {
          const y = d.caseShare?.[member]?.find((z) => z.id === l.id);
          if (!y || y.posted?.[r] === today) return false;
          y.posted = { ...y.posted, [r]: today };
          return true;
        });
        const a = mine ? openPost(seed, await loadState(), me, l, r, base, nowMs) : null;
        if (!a) continue;
        room--;
        if ((await n.postToKind(member, "slack", a, [{ alert: "case-share", count: 1 }])) === true) sent++;
      }
    }
  }
  return sent;
}
