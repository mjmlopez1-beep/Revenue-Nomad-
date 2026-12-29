"use client";

/**
 * Behind "Earned YTD" (RN_BI): what the agreements say was earned this year, and the three things that may be missing of it. The
 * month a client started paying, a client who is gone, and one amount for the rest. Merlin never fills in a number by itself.
 */
import { useState } from "react";
import { plusDays, plusMonths, sinceDay } from "@/lib/money";
import type { MoneyOp } from "@/lib/moneyTypes";
import type { CompanyValue } from "../../../../../ui/CompanyField";
import { usd } from "../chart";
import { useMo } from "../nav";
import { Back, ClientField, Dollars, Logo, asDollars, dollars } from "../parts";
import { refusal } from "../store";
import { Btn } from "./Home";
import { Pick, Price, sinces } from "./Setup";

export function Earned() {
  const { page, back, backTo, act } = useMo();
  const { earned: e, today } = page;
  const [adding, setAdding] = useState(false);
  return (
    <div className="bi-page bi-earned">
      <Back to={backTo} onClick={back} />
      <header className="bi-hd">
        <div>
          <h1 tabIndex={-1}>
            You earned {usd(e.cents)}
            {e.need.length ? " or more" : ""} in {e.year}.
          </h1>
          <p>From what your agreements say, not your bank.</p>
        </div>
      </header>
      {e.need.length > 0 && (
        <section className="bi-card bi-pd" aria-label="Start months">
          <h2>When did they start paying you?</h2>
          <ul className="bi-rows">
            {e.need.map((n) => {
              const t = page.source.clients.find((c) => c.id === n.id)?.terms.find((x) => x.id === n.term);
              return (
                <li key={n.term}>
                  <span className="bi-who">
                    <Logo f={n.face} s={28} />
                    <span>{n.face.name}</span>
                  </span>
                  <Pick label={`${n.face.name} has paid you since`} value={undefined} empty="Pick a month" items={sinces(today)} set={(m) => void act({ op: "setTerm", client: n.id, term: n.term, set: { start: sinceDay(m, { until: t?.until, next: t?.next }, today) } })} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="bi-card bi-pd" aria-label="Past clients">
        <h2>Did a client stop paying you this year?</h2>
        {adding ? <PastClient done={() => setAdding(false)} /> : <Btn onClick={() => setAdding(true)}>+ Add a past client</Btn>}
      </section>
      <section className="bi-card bi-pd" aria-label="Earned before Merlin">
        <h2>What else did you earn in {e.year}?</h2>
        <Price label="Earned before Merlin" value={e.before ? asDollars(e.before / 100) : ""} empty="$40,000" clears save={(t) => act({ op: "setBefore", amount: t || null }).then((a) => (a.ok ? null : a.say))} />
      </section>
    </div>
  );
}

/** Someone who paid this year and is gone: who, how much, and from when to when. */
function PastClient({ done }: { done: () => void }) {
  const { page, act } = useMo();
  const [who, setWho] = useState<CompanyValue | null>(null);
  const [pay, setPay] = useState("");
  const [from, setFrom] = useState<string>();
  const [to, setTo] = useState<string>();
  const [say, setSay] = useState<string | null>(null);
  const months = sinces(page.today);
  const save = async () => {
    if (!who) return setSay("Add their name or website.");
    if (dollars(pay) === null) return setSay("Type what they paid a month, like $8,500.");
    if (!from || !to) return setSay("Pick their first and last month.");
    const op: MoneyOp = {
      op: "addClient",
      name: who.name,
      ...(who.website ? { site: who.website } : {}),
      ...(who.id ? { company: who.id } : {}),
      term: { kind: "retainer", amount: pay, start: `${from}-01`, until: plusDays(`${plusMonths(to, 1)}-01`, -1), then: "ends" },
    };
    const no = refusal(op);
    if (no) return setSay(no.say);
    const a = await act(op);
    if (a.ok) done();
    else setSay(a.say);
  };
  return (
    <div className="bi-past">
      <ClientField value={who} label="Past client" autoFocus onChange={(v) => (setWho(v), setSay(null))} />
      <div className="bi-line">
        <Dollars label="What they paid you a month" value={pay} placeholder="Paid a month" onChange={(t) => (setPay(t), setSay(null))} />
        <Pick label="First month" value={from} empty="First month" items={months} set={(m) => (setFrom(m), setSay(null))} />
        <Pick label="Last month" value={to} empty="Last month" items={months.filter((m) => !from || m.k >= from)} set={(m) => (setTo(m), setSay(null))} />
      </div>
      {say && (
        <p className="w" role="alert">
          {say}
        </p>
      )}
      <div className="bi-act left">
        <Btn lime onClick={() => void save()}>
          Save client
        </Btn>
        <Btn onClick={done}>Cancel</Btn>
      </div>
    </div>
  );
}
