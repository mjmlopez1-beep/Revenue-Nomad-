"use client";

/**
 * The record of wins (RN_PULSE_WINS, lib/wins): one client at a time, newest first, in the member's Evidence Bank.
 *
 *   the card       the year's wins at the client; other clients and years a tap away; tap a win to change it
 *   Add a win      the client, what went well, the day: a few seconds
 *   Build the      the member picks wins; the case study opens with them filled in, and nothing is saved until they save it
 *   case study
 */
import { useMemo, useState, type FormEvent } from "react";
import { useToast } from "../../../../../ui/shared";
import { CompanyField, type CompanyValue } from "../../../../../ui/CompanyField";
import { useApp } from "../../../../shell/pages";
import { HowThis } from "../../../../HowThis";
import { blankStudy } from "../../../../evidence/CaseTile";
import type { SeatLite } from "../../../../evidence/evidenceModel";
import type { Study } from "../../../../evidence/types";
import { possessive } from "@/lib/caseShare/types";
import { WINS_KEEP, answersFrom, quoteFrom, clientFor, dayWords, yearsOf, type ClientWinsView, type WinSee, type WinView } from "@/lib/wins/types";
import { Chips, Sheet } from "../../parts";
import * as api from "./api";
import "../share/buyer.css";
import "./wins.css";

const FEW = 6;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
interface Who {
  /** The company's public id. */
  company?: string;
  name: string;
}

export function WinsCard({ wins, seats, cases, onWins, onCase }: { wins: ClientWinsView[]; seats: SeatLite[]; cases: Study[]; onWins: (w: ClientWinsView[]) => void; onCase: (x: Study) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [yr, setYr] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [form, setForm] = useState<{ win?: WinView } | null>(null);
  const [build, setBuild] = useState(false);
  const at = wins.find((c) => c.id === pick) ?? wins[0];
  const years = at ? yearsOf(at.wins) : [];
  const year = yr && years.includes(yr) ? yr : years[0];
  const list = at?.wins.filter((w) => w.day.startsWith(year)) ?? [];
  const show = all ? list : list.slice(0, FEW);
  const go = (id: string | null) => (setPick(id), setYr(null), setAll(false));
  // The clients to add a win to: the ones with wins, then the member's seats, then the clients of their case studies.
  const known = useMemo(() => {
    const out: Who[] = [];
    const put = (x: Who) => x.name && !clientFor(out.map((y) => ({ companyId: y.company, name: y.name })), { companyId: x.company, name: x.name }) && out.push(x);
    for (const c of wins) put({ company: c.companyId ?? undefined, name: c.name });
    for (const s of seats) if (!s.hidden) put({ company: s.companyId, name: s.company });
    for (const c of cases) put({ company: c.companyId ?? undefined, name: c.client.name ?? "" });
    return out;
  }, [wins, seats, cases]);

  const sheet = form ? (
    <WinSheet
      win={form.win}
      known={known}
      at={at ? { company: at.companyId ?? undefined, name: at.name } : null}
      onClose={() => setForm(null)}
      onDone={(r) => {
        onWins(r.clients);
        if (r.clientId) go(r.clientId);
        setForm(null);
      }}
    />
  ) : null;

  if (!at)
    return (
      <section className="m-panel m-tabbed by-card wn-card" data-wins="none">
        <p className="m-eyebrow tab forest">Your wins</p>
        <h2 className="m-h3">Keep every win at your clients in one place</h2>
        <div className="wn-acts">
          <button type="button" className="m-btn m-btn-primary by-wide" onClick={() => setForm({})}>
            Add a win
          </button>
        </div>
        <HowThis>Your wins are private to you. Pick the ones you want when you build a case study.</HowThis>
        {sheet}
      </section>
    );
  return (
    <section className="m-panel m-tabbed by-card wn-card" data-wins={at.id}>
      <p className="m-eyebrow tab forest">
        {at.name} · {year}
      </p>
      <h2 className="m-h3">
        Your {year} wins at {at.name}
      </h2>
      {wins.length > 1 ? <Chips items={wins.map((c) => ({ k: c.id, label: c.name }))} on={at.id} set={go} label="Client" /> : null}
      <ol className="wn-line">
        {show.map((w, i) => (
          <li key={w.id} className={i < 2 && year === years[0] ? "new" : undefined}>
            <button type="button" onClick={() => setForm({ win: w })} data-win={w.id}>
              <time dateTime={w.day}>{dayWords(w.day)}</time>
              <b>{w.said ? `“${w.what}”` : w.what}</b>
              {w.detail ? <small>{w.detail}</small> : null}
            </button>
          </li>
        ))}
      </ol>
      {list.length > FEW || years.length > 1 ? (
        <div className="wn-more">
          {list.length > FEW ? (
            <button type="button" className="w-link" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${list.length}`}
            </button>
          ) : null}
          {years
            .filter((y) => y !== year)
            .map((y) => (
              <button key={y} type="button" className="w-link" onClick={() => (setYr(y), setAll(false))}>
                See {y}
              </button>
            ))}
        </div>
      ) : null}
      <div className="wn-acts">
        <button type="button" className="m-btn m-btn-primary by-wide" onClick={() => setBuild(true)}>
          Build the case study
        </button>
        <button type="button" className="m-btn m-btn-secondary by-wide" onClick={() => setForm({})}>
          Add a win
        </button>
      </div>
      {sheet}
      {build ? (
        <BuildSheet
          at={at}
          had={cases.find((c) => clientFor([{ companyId: c.companyId, name: c.client.name ?? "" }], { companyId: at.companyId, name: at.name }))}
          seat={seats.find((s) => !!at.companyId && s.companyId === at.companyId)}
          onClose={() => setBuild(false)}
          onCase={(x) => (setBuild(false), onCase(x))}
        />
      ) : null}
    </section>
  );
}

function WinSheet({ win, known, at, onClose, onDone }: { win?: WinView; known: Who[]; at: Who | null; onClose: () => void; onDone: (r: api.Saved) => void }) {
  const c = useApp();
  const toast = useToast();
  const few = known.slice(0, 6);
  const [who, setWho] = useState<string | null>(at?.name ?? (known.length === 1 ? known[0].name : null));
  const [typing, setTyping] = useState(!known.length);
  const [co, setCo] = useState<CompanyValue | null>(null);
  const [what, setWhat] = useState(win?.what ?? "");
  const [detail, setDetail] = useState(win?.detail ?? "");
  const [day, setDay] = useState(win?.day ?? today());
  const [see, setSee] = useState<WinSee>(win?.see ?? "client");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seen = useMemo(() => c.infos.map((i) => ({ name: i.c.name, domain: i.domain ?? null, hidden: i.c.hidden })), [c.infos]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const f = { day, what: what.trim(), detail: detail.trim(), see };
    const to: Who | null = typing ? (co ? { ...(co.id ? { company: co.id } : {}), name: co.name } : null) : (known.find((k) => k.name === who) ?? null);
    if (!win && !to) return setErr("Pick the client first.");
    if (!f.what) return setErr("Say what went well.");
    setBusy(true);
    setErr(null);
    const r = win ? await api.change(win.id, f) : await api.add({ ...(to!.company ? { company: to!.company } : {}), client: to!.name }, f);
    setBusy(false);
    if (api.failed(r)) return setErr(r.error);
    toast(win ? "The win is changed" : r.added === false ? "That win was there already" : `The win at ${to!.name} is saved`);
    onDone(r);
  };
  const remove = async () => {
    if (!win || busy) return;
    setBusy(true);
    const r = await api.remove(win.id);
    setBusy(false);
    if (api.failed(r)) return setErr(r.error);
    toast("The win is removed");
    onDone(r);
  };
  const client = win ? at?.name : null;
  return (
    <Sheet title={win ? "Change this win" : "Add a win"} onClose={onClose}>
      <form className="wn-form" onSubmit={(e) => void save(e)} data-win-form={win?.id ?? "new"}>
        {win ? (
          <p className="m-small wn-src" data-win-source>
            {client} · {win.source}
          </p>
        ) : (
          <div className="w-field">
            <span id="wn-who">Which client?</span>
            {few.length ? (
              <div className="wn-picks" role="group" aria-labelledby="wn-who">
                {few.map((k) => (
                  <button key={k.name} type="button" className="m-fchip" aria-pressed={!typing && who === k.name} onClick={() => (setWho(k.name), setTyping(false), setErr(null))}>
                    {k.name}
                  </button>
                ))}
                <button type="button" className="m-fchip" aria-pressed={typing} onClick={() => setTyping(true)}>
                  Another client
                </button>
              </div>
            ) : null}
            {typing ? <CompanyField value={co} onChange={(v) => (setCo(v), setErr(null))} known={seen} label="The client's name or website" autoFocus={!!few.length} /> : null}
          </div>
        )}
        <label className="w-field">
          <span>What went well?</span>
          <input className="w-in" value={what} maxLength={WINS_KEEP.what} placeholder="12 meetings in the first month" onChange={(e) => (setWhat(e.target.value), setErr(null))} {...(at || known.length === 1 ? { "data-autofocus": true } : {})} />
        </label>
        <label className="w-field">
          <span>A short detail, if you want one</span>
          <input className="w-in" value={detail} maxLength={WINS_KEEP.detail} placeholder="All from phone calls" onChange={(e) => setDetail(e.target.value)} />
        </label>
        <label className="w-field">
          <span>Which day?</span>
          <input className="w-in" type="date" value={day} max={today()} onChange={(e) => (setDay(e.target.value), setErr(null))} />
        </label>
        <div className="w-field">
          <span id="wn-see">Who may see it?</span>
          <div className="wn-picks" role="group" aria-labelledby="wn-see">
            <button type="button" className="m-fchip" aria-pressed={see === "client"} onClick={() => setSee("client")}>
              My client too
            </button>
            <button type="button" className="m-fchip" aria-pressed={see === "you"} onClick={() => setSee("you")}>
              Only me
            </button>
          </div>
        </div>
        {err ? (
          <p className="jri-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="wn-acts">
          <button type="submit" className="m-btn m-btn-primary by-wide" disabled={busy}>
            {busy ? "Saving" : "Save the win"}
          </button>
          {win ? (
            <button type="button" className="m-btn m-btn-secondary by-wide" disabled={busy} onClick={() => void remove()}>
              Remove it
            </button>
          ) : null}
        </div>
      </form>
    </Sheet>
  );
}

/** Pick the wins; the case study opens with them, the ones only the member sees left out until they tick them. */
function BuildSheet({ at, had, seat, onClose, onCase }: { at: ClientWinsView; had?: Study; seat?: SeatLite; onClose: () => void; onCase: (x: Study) => void }) {
  const [on, setOn] = useState<ReadonlySet<string>>(() => new Set(at.wins.filter((w) => w.see === "client").map((w) => w.id)));
  const flip = (id: string) =>
    setOn((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const go = () => {
    const x = had ?? blankStudy({ name: at.name, companyId: at.companyId, industry: seat?.industry, size: seat?.size, revenue: seat?.revenue, role: seat?.role });
    const answers = answersFrom(at.wins.filter((w) => on.has(w.id)), x.answers);
    const said = x.quote?.text ? null : quoteFrom(at.wins.filter((w) => on.has(w.id)));
    onCase({ ...x, ...(said ? { quote: { text: said.text, by: said.by, title: "", where: at.name } } : {}), answers, answered: { problem: !!answers.problem, did: !!answers.did, numbers: !!answers.numbers } });
  };
  return (
    <Sheet title={had ? `Add wins to ${possessive(at.name)} case study` : `Build ${possessive(at.name)} case study`} onClose={onClose}>
      <ul className="wn-pick" data-wins-build>
        {at.wins.map((w) => (
          <li key={w.id}>
            <label>
              <input type="checkbox" checked={on.has(w.id)} onChange={() => flip(w.id)} />
              <span>
                <b>{w.said ? `“${w.what}”` : w.what}</b>
                <small>{[dayWords(w.day, true), w.see === "you" ? "Only you see it" : w.detail].filter(Boolean).join(" · ")}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="m-btn m-btn-primary by-wide" disabled={!on.size} onClick={go}>
        {on.size ? `Use ${on.size} ${on.size === 1 ? "win" : "wins"}` : "Pick a win"}
      </button>
    </Sheet>
  );
}
