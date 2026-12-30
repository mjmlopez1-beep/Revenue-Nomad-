"use client";

/**
 * Referral partners (RN_COMM3, ?p=referrals&rp=partners): who worked in other functions at companies like the member's
 * clients (partnersModel.ts partnerGroups, as Referrals had it), one row a person, with every function at the left.
 *
 * Message for someone on Merlin, Invite for someone who isn't, by the rules both have everywhere else: the person's record
 * in Fractionals when they are on it, else the seat itself (Messages.tsx MessageButton, Invite.tsx InviteConnect).
 */
import { useMemo, useState } from "react";
import { useMore, usePlace } from "../../../../../ui/place";
import type { FractionalRec } from "@/lib/tableTypes";
import { FUNCTIONS } from "@/lib/tableFields";
import { seatGoing } from "@/lib/seatNow";
import { fmtMonth } from "../../../../../ui/shared";
import { InviteConnect } from "../../../../Invite";
import { MessageButton } from "../../../../Messages";
import { shown } from "../../../../model";
import { holderIsMember, partnerGroups, seatLead, seatTitle, type PartnerSeat } from "../../../../partnersModel";
import { useApp } from "../../../../shell/pages";
import { WIc } from "../../icons";
import { Sheet } from "../../parts";
import { InviteSheetBody } from "../InviteSheet";
import { Ground, Company, Head, Person, PersonAct, RowsWait, num } from "./pieces3";

const FIRST = 9;
const STEP = 60;
interface P extends PartnerSeat {
  key: string;
  fn: string;
  r: FractionalRec | null;
  start: string;
}
/** One row a person: their newest seat, in the function asked for. Pure, so the checks read it. */
export function partnerRows(groups: ReturnType<typeof partnerGroups>["groups"], records: FractionalRec[]): P[] {
  const bySeat = new Map<string, FractionalRec>();
  for (const r of records) for (const s of r.seats) if (s.id) bySeat.set(s.id, r);
  const rows = groups.flatMap((g) => g.seats.map(({ i, e }): P => ((r) => ({ i, e, fn: g.fn, r, key: r?.id ?? e.id, start: shown(e.cells.start) ?? "" }))(bySeat.get(e.id) ?? null)));
  return rows.filter((p) => !p.r?.you).sort((a, b) => b.start.localeCompare(a.start) || a.key.localeCompare(b.key));
}
export const onePerson = (rows: P[], fn: string | null): P[] => {
  const seen = new Set<string>();
  return rows.filter((p) => (!fn || p.fn === fn) && !seen.has(p.key) && !!seen.add(p.key));
};

export function Partners3({ records, ready, reload, back }: { records: FractionalRec[]; /** The people are in: Message and Invite know who is on Merlin. */ ready: boolean; reload: () => Promise<void>; back: () => void }) {
  const c = useApp();
  const [fn, setFn] = usePlace<string | null>("partners.fn", null);
  const [q, setQ] = usePlace<string>("partners.q", "");
  const [n, setN] = useMore("partners.rows", fn ?? "", FIRST);
  const [invite, setInvite] = useState(false);
  const { groups, fits } = useMemo(() => partnerGroups(c.infos, c.me), [c.infos, c.me]);
  const rows = useMemo(() => partnerRows(groups, records), [groups, records]);
  const all = useMemo(() => onePerson(rows, null), [rows]);
  const list = useMemo(() => (fn ? onePerson(rows, fn) : all), [rows, all, fn]);
  const wait = c.waiting || !ready;
  const counts = useMemo(() => FUNCTIONS.map((f) => [f, onePerson(rows, f).length] as [string, number]).sort((a, b) => b[1] - a[1] || Number(a[0] === "Other") - Number(b[0] === "Other") || (a[1] ? FUNCTIONS.indexOf(a[0]) - FUNCTIONS.indexOf(b[0]) : a[0].localeCompare(b[0]))), [rows]);
  const found = counts.filter(([f]) => f.toLowerCase().includes(q.trim().toLowerCase()));
  const unnamed = groups.filter((g) => !fn || g.fn === fn).reduce((s, g) => s + g.unnamed, 0);
  const pick = (f: string | null) => setFn(f);
  return (
    <>
      <Ground>
        <button type="button" className="bi-lk cx3-back" onClick={back} data-back>
          <WIc n="back" /> Referrals
        </button>
        <Head title="Referral partners" line={!c.me.icp ? "Say who your clients are to see who worked with them." : wait ? undefined : all.length ? `${num(all.length)} ${all.length === 1 ? "fractional" : "fractionals"} worked at companies like your clients.` : "Nobody has worked at companies like your clients yet."}>
          <button type="button" className="bi-btn lime" onClick={() => setInvite(true)}>
            <WIc n="plus" /> Invite a fractional
          </button>
        </Head>
        {!c.me.icp ? (
          <div className="bi-card bi-none">
            <h2>Who are your clients?</h2>
            <button type="button" className="bi-btn lime" onClick={c.openProfile}>
              Set ideal client
            </button>
          </div>
        ) : (
          <div className="cx3-part">
            <div className="bi-card cx3-fns" role="group" aria-label="Function">
              <label className="cx3-field">
                <WIc n="search" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a function" aria-label="Find a function" autoComplete="off" />
              </label>
              <div className="cx3-fns-l">
                {!q.trim() && (
                  <button type="button" aria-pressed={!fn} onClick={() => pick(null)} data-partner-fn="">
                    All functions<span>{wait ? "" : num(all.length)}</span>
                  </button>
                )}
                {found.map(([f, m]) => (
                  <button key={f} type="button" aria-pressed={fn === f} className={m || wait ? undefined : "zero"} onClick={() => pick(f)} data-partner-fn={f}>
                    {f}
                    <span>{wait ? "" : num(m)}</span>
                  </button>
                ))}
                {!found.length && <p>No function named {q.trim()}.</p>}
              </div>
            </div>
            <div className="bi-card cx3-tab">
              {wait ? (
                <RowsWait line="Loading referral partners" />
              ) : !list.length ? (
                <div className="bi-none">
                  <h2>{fn ? (fn === c.me.function ? `${fn} is your own function.` : `Nobody in ${fn} yet.`) : fits ? "Nobody is named at companies like your clients yet." : "No company on file fits your ideal client yet."}</h2>
                  {fn ? (
                    <button type="button" className="bi-btn" onClick={() => pick(null)}>
                      See all functions
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <table className="cx3-t cx3-pt" data-partners>
                    <thead>
                      <tr>
                        <th scope="col">Fractional</th>
                        <th scope="col" className="cx3-fn">
                          Function
                        </th>
                        <th scope="col">Company</th>
                        <th scope="col">Started</th>
                        <th scope="col">
                          <span className="sr-only">Message or invite</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.slice(0, n).map((p) => (
                        <Row key={p.key} p={p} reload={reload} />
                      ))}
                    </tbody>
                  </table>
                  {list.length > n && (
                    <button type="button" className="bi-more" onClick={() => setN((v) => v + STEP)} data-partners-more>
                      See {num(list.length - n)} more
                    </button>
                  )}
                </>
              )}
              {!wait && unnamed > 0 && (
                <p className="cx3-unnamed">
                  {num(unnamed)} more {unnamed === 1 ? "seat has" : "seats have"} nobody named yet.
                </p>
              )}
            </div>
          </div>
        )}
      </Ground>
      {invite && (
        <Sheet title="Invite a fractional" onClose={() => setInvite(false)} lg>
          <InviteSheetBody />
        </Sheet>
      )}
    </>
  );
}

function Row({ p, reload }: { p: P; reload: () => Promise<void> }) {
  const c = useApp();
  const { i, e, r } = p;
  const op = e.cells.operator;
  const who = r?.name ?? (op?.s === "value" ? String(op.v) : null);
  const co = i.c.hidden ? "" : i.c.name;
  const open = () => c.openCompany(i.c.id, e.id);
  const act =
    r && (r.memberId || r.invite || (r.locked && !r.onMerlin)) ? (
      <PersonAct r={r} reload={reload} onOpen={open} />
    ) : who && holderIsMember(e) ? (
      <MessageButton engagementId={e.id} name={who} company={co || "this company"} role={seatTitle(e)} fn={shown(e.cells.function)} now={seatGoing(e)} />
    ) : who && e.invite ? (
      <InviteConnect e={e} name={who} card />
    ) : (
      <button type="button" className="bi-btn low cx3-do" onClick={open}>
        See company
      </button>
    );
  return (
    <tr data-partner={e.id} data-partner-on={r?.memberId || holderIsMember(e) ? "1" : "0"}>
      <td className="cx3-who">
        <Person name={who ?? "Name locked"} title={seatLead(e)} id={r?.memberId ?? r?.id ?? e.id} pic={r?.pic} hid={!who} />
      </td>
      <td className="cx3-fn">{p.fn}</td>
      <td className="cx3-co">
        <Company i={i} line={shown(i.c.cells.industry)} focus={e.id} green />
      </td>
      <td className="cx3-start">{/^\d{4}(-\d{2})?$/.test(p.start) ? fmtMonth(p.start) : p.start}</td>
      <td className="cx3-act">{act}</td>
    </tr>
  );
}
