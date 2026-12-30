"use client";

/**
 * The shorter set-up's screens (RN_SETUP3, lib/setup3.ts; owner, Dec 30, 2026, drawing A): what you do, your best client (or who
 * you sell to), your first 3 companies. AutoSetup.tsx holds everything the member gives and saves it by the same road as before;
 * these draw it. The last screen reads its companies from the server (lib/firstPicks.ts) and adds them to the pipeline.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import "./setup3.css";
import { FUNCTIONS, RN_EMPLOYEES, RN_INDUSTRIES } from "@/lib/tableFields";
import type { Icp } from "@/lib/tableTypes";
import { coFitFacts, fitsIcp, namedFn, shown, type CoInfo } from "@/app/post/model";
import { openRole } from "@/app/post/ui3/model";
import { hiringRole } from "@/lib/countRules";
import { targetFits } from "@/lib/marketFunnel";
import { addWords, addable, firstHead, leftWords, shortWords, unlockAsk, type FirstPicks } from "@/lib/firstPickTypes";
import { creditsSay } from "@/lib/priceWords";
import { Ic } from "@/app/post/ui3/icons";
import { CoTile } from "@/app/post/ui3/work/CoTile";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { pipelineAct } from "@/app/post/pipelineStore";
import { radioKeys, radioTab } from "../post/radioGroup";
import type { Act } from "../ui/shared";
import { companyLabel, factsLine } from "./setupModel";
import { sizeWords, type IdealValue } from "./AskApp";
import type { ClientPick, IcpChip } from "./audit";
import { chipSay } from "./chipWords";

/** The three screens as three bars. */
export function Bars({ n }: { n: number }) {
  return (
    <div className="s3-bars" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={n} aria-label={`Step ${n} of 3`} data-s3-step={n}>
      {[1, 2, 3].map((k) => (
        <i key={k} className={k <= n ? "on" : undefined} />
      ))}
    </div>
  );
}

const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|use|uni)/i.test(w) ? "an" : "a");

/* ---------- the companies beside the question ---------- */

/** Companies with an opening in this function, the ones that fit first. A locked one is described, never named.
 *  `all`: every part of who they sell to is on file and matches, the rule the count beside them has (icpFitCount). */
export function sideCos(infos: readonly CoInfo[], fn: string | null, icp: Icp | null, skip: ReadonlySet<string>, all = false, max = 3): { i: CoInfo; line: string }[] {
  const out: { i: CoInfo; line: string }[] = [];
  const rest: { i: CoInfo; line: string }[] = [];
  const me = { function: fn, icp };
  for (const i of infos) {
    if (out.length >= max) break;
    if (skip.has(i.c.id) || i.engs.some((e) => e.yours)) continue;
    if (icp && !(all ? fitsIcp(icp, i.c) : targetFits(icp, coFitFacts(i.c)))) continue;
    if (hiringRole(i, me)) {
      const role = shown(openRole(i, fn)!.e.cells.role);
      out.push({ i, line: role ? `Hiring ${an(role)} ${role}` : `Hiring${namedFn(fn) ? ` in ${namedFn(fn)}` : " now"}` });
    } else if (icp && rest.length < max) rest.push({ i, line: factsLine(i).replace(/(\d)–(\d)/g, "$1 to $2") });
  }
  return [...out, ...rest].slice(0, max);
}

export function SideCos({ title, rows, none, ready }: { title: string; rows: { i: CoInfo; line: string }[]; none: string; ready: boolean }) {
  return (
    <aside className="s3-side" aria-label={title} aria-live="polite">
      <h2>{title}</h2>
      {rows.length ? (
        <ul>
          {rows.map(({ i, line }) => (
            <li key={i.c.id}>
              <CoTile i={i} s={44} />
              <span>
                <b>{i.c.hidden ? (i.c.shownName ?? companyLabel(i)) : i.c.name}</b>
                <small>{line}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="s3-none">{ready ? none : "Finding companies"}</p>
      )}
    </aside>
  );
}

/* ---------- 1. what do you do ---------- */

/** Every function on the platform. */
export function FnGrid({ on, onPick, onLook, busy }: { on: string | null; onPick: (f: string) => void; onLook?: (f: string | null) => void; busy?: boolean }) {
  return (
    <div className="s3-fns" role="group" aria-label="What you do" onMouseLeave={() => onLook?.(null)}>
      {FUNCTIONS.map((f) => (
        <button key={f} type="button" aria-pressed={on === f} className={on === f ? "on" : undefined} disabled={busy} onMouseEnter={() => onLook?.(f)} onFocus={() => onLook?.(f)} onClick={() => onPick(f)}>
          {f}
        </button>
      ))}
    </div>
  );
}

export function DoStep({ headRef, fn, onPick, infos, ready, top, ways, busy }: { headRef: RefObject<HTMLHeadingElement | null>; fn: string | null; onPick: (f: string) => void; infos: readonly CoInfo[]; ready: boolean; top?: ReactNode; ways: ReactNode; busy: boolean }) {
  const [look, setLook] = useState<string | null>(null);
  const at = look ?? fn ?? "Sales";
  const rows = useMemo(() => sideCos(infos, at, null, new Set()), [infos, at]);
  return (
    <main className="s3" data-s3="do">
      <Bars n={1} />
      <div className="s3-g">
        <div className="s3-main">
          <h1 tabIndex={-1} ref={headRef}>
            What do you do?
          </h1>
          {top}
          <FnGrid on={fn} onPick={onPick} onLook={setLook} busy={busy} />
          <h2 className="s3-other">Start another way</h2>
          {ways}
        </div>
        <SideCos title={namedFn(at) ? `Companies hiring ${namedFn(at)} leaders now` : "Companies hiring now"} rows={rows} none="No company is hiring for this today." ready={ready} />
      </div>
    </main>
  );
}

/** The other ways in: a link to paste, the Revenue Nomad profile, Claude or ChatGPT, Google Drive. */
export function OtherWays({ way, onWay, drive, onAi, onDrive, busy, rnFound }: { way: "linkedin" | "rn" | null; onWay: (w: "linkedin" | "rn") => void; drive: boolean; onAi: () => void; onDrive: () => void; busy: boolean; rnFound: boolean }) {
  return (
    <div className="s3-ways">
      {(["linkedin", "rn"] as const).map((w) => (
        <button key={w} type="button" className="m-btn m-btn-secondary" aria-expanded={w === "rn" && rnFound ? undefined : way === w} aria-haspopup={w === "rn" && rnFound ? "dialog" : undefined} onClick={() => onWay(w)} disabled={busy} data-s3-way={w}>
          <BrandLogo brand={w === "linkedin" ? "linkedin" : "revenue-nomad"} size={18} named />
          {w === "linkedin" ? "LinkedIn profile link" : "Revenue Nomad profile"}
        </button>
      ))}
      <button type="button" className="m-btn m-btn-secondary" onClick={onAi} disabled={busy} data-s3-way="ai">
        <BrandLogo brand="claude" size={18} named />
        Claude or ChatGPT
      </button>
      {drive ? (
        <button type="button" className="m-btn m-btn-secondary" onClick={onDrive} disabled={busy} data-s3-way="drive">
          <BrandLogo brand="google-drive" size={18} named />
          Google Drive
        </button>
      ) : null}
    </div>
  );
}

/* ---------- 2. your best client, or who you sell to ---------- */

export interface ClientRow {
  c: ClientPick;
  on: boolean;
  /** Typed here: taking it off removes the row. */
  typed: boolean;
  line: string;
  site?: string | null;
  /** From their Google Drive: what the agreement pays. */
  pays?: string;
}
export interface ClientStepProps {
  headRef: RefObject<HTMLHeadingElement | null>;
  title: string;
  said: string | null;
  top: ReactNode;
  clients: ClientRow[];
  onOff: (c: ClientPick) => void;
  /** A locked client is named by typing its whole name or website (AutoSetup reveal). */
  reveal: { q: Record<string, string>; err: Record<string, string>; set: (k: string, t: string) => void; go: (c: ClientPick) => void };
  field: ReactNode;
  hide: ReactNode;
  /** Null until there is a client to learn from. */
  chips: IcpChip[] | null;
  onChip: (c: IcpChip) => void;
  extra: { k: string; t: string; off: () => void }[];
  onUndo: (() => void) | null;
  busy: string | null;
  can: boolean;
  err: string | null;
  trial: ReactNode;
  onUse: () => void;
  onOwn: () => void;
  side: ReactNode;
}
export function ClientStep({ headRef, title, said, top, clients, onOff, reveal, field, hide, chips, onChip, extra, onUndo, busy, can, err, trial, onUse, onOwn, side }: ClientStepProps) {
  const [adding, setAdding] = useState(false);
  const open = adding || !clients.length;
  useEffect(() => setAdding(false), [clients.length]);
  const off = (t: string, go: () => void) => (
    <button type="button" aria-label={`Take off ${t}`} onClick={go}>
      <Ic n="x" />
    </button>
  );
  return (
    <main className="s3" data-s3="client">
      <Bars n={2} />
      <div className="s3-g">
        <div className="s3-main">
          <h1 tabIndex={-1} ref={headRef}>
            {title}
          </h1>
          {said ? (
            <p className="s3-line" role="status">
              {said}
            </p>
          ) : null}
          {top}
          <section className="s3-pn" aria-label="Your clients">
            {clients.length ? (
              <>
                <span className="s3-tab">{clients.every((r) => r.typed) ? "You chose" : "Your clients"}</span>
                <ul className="s3-cos">
                  {clients.map(({ c, on, typed, line, site, pays }) => (
                    <li key={c.key} className={on ? undefined : "off"}>
                      {c.locked ? (
                        <span className="s3-lock" aria-hidden>
                          <Ic n="lock" />
                        </span>
                      ) : (
                        <CoTile id={c.companyId} name={c.company} site={site} s={48} />
                      )}
                      <span className="s3-row-t">
                        <b>{c.locked ? "A locked company" : c.company}</b>
                        {line ? <small>{line}</small> : null}
                        {on && pays ? <small>{pays}</small> : null}
                        {!on ? <small>Left out.</small> : c.checking ? <small>Being checked.</small> : c.mayWait ? <small>Waits for a check.</small> : null}
                      </span>
                      {c.checking ? null : (
                        <button type="button" className="s3-q" onClick={() => onOff(c)} disabled={!!busy} aria-label={`${on ? "Take off" : "Put back"} ${c.company}`}>
                          {on ? "Take off" : "Put back"}
                        </button>
                      )}
                      {c.locked ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            reveal.go(c);
                          }}
                        >
                          <input type="text" className="as-input" value={reveal.q[c.key] ?? ""} maxLength={80} placeholder="Type its name or website to show it" aria-label={`Type the name or website of ${c.company} to show it`} onChange={(e) => reveal.set(c.key, e.target.value)} />
                          <button type="submit" className="m-btn m-btn-secondary m-btn-sm" disabled={(reveal.q[c.key] ?? "").trim().length < 2 || !!busy}>
                            Show
                          </button>
                        </form>
                      ) : null}
                      {reveal.err[c.key] ? (
                        <span className="as-warn" role="alert">
                          {reveal.err[c.key]}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {open ? <div className={clients.length ? "s3-add" : undefined}>{field}</div> : null}
            {clients.length ? (
              <div className="s3-under">
                {open ? null : (
                  <button type="button" className="s3-q" onClick={() => setAdding(true)} disabled={!!busy}>
                    + Add a client
                  </button>
                )}
                {hide}
              </div>
            ) : null}
          </section>
          {chips ? (
            <section className="s3-pn" aria-label="Merlin suggests">
              <span className="s3-tab moss">Merlin suggests</span>
              {chips.length || extra.length ? (
                <div className="s3-chips">
                  {chips.map((c) => (
                    <span key={`${c.k}:${c.v}`} className="s3-c" data-chip={c.k}>
                      {chipSay(c)}
                      {off(chipSay(c), () => onChip(c))}
                    </span>
                  ))}
                  {extra.map((x) => (
                    <span key={x.k} className="s3-c" data-chip={x.k}>
                      {x.t}
                      {off(x.t, x.off)}
                    </span>
                  ))}
                </div>
              ) : null}
              {chips.length ? null : <p className="s3-line">Every company counts until you pick.</p>}
              {err ? (
                <p className="as-warn" role="alert">
                  {err}
                </p>
              ) : null}
              <div className="s3-acts">
                <button type="button" className="m-btn m-btn-primary" onClick={onUse} disabled={!can || !!busy} aria-busy={!!busy}>
                  {busy ?? (chips.length ? "Use these" : "Show my companies")}
                </button>
                <button type="button" className="s3-q" onClick={onOwn} disabled={!!busy}>
                  Pick my own
                </button>
                {onUndo ? (
                  <button type="button" className="s3-q" onClick={onUndo} disabled={!!busy}>
                    Undo
                  </button>
                ) : null}
              </div>
              {trial}
            </section>
          ) : (
            <div className="s3-acts">
              {busy ? (
                <p className="s3-line" role="status">
                  {busy}
                </p>
              ) : null}
              {err ? (
                <p className="as-warn" role="alert">
                  {err}
                </p>
              ) : null}
              <button type="button" className="s3-q" onClick={onOwn} disabled={!!busy && busy !== "Loading Merlin's companies"}>
                I have no client yet
              </button>
            </div>
          )}
        </div>
        <div className="s3-sides">{side}</div>
      </div>
    </main>
  );
}

export function WhoStep({ headRef, value: v, onChange, here, side, top, err, busy, can, trial, onGo, onClient }: { top?: ReactNode; err: string | null; busy: string | null; can: boolean; trial: ReactNode; onGo: () => void; /** Back to naming a client. Null once set-up is saved. */ onClient: (() => void) | null; headRef: RefObject<HTMLHeadingElement | null>; value: IdealValue; onChange: (v: IdealValue) => void; here: string | null; side: ReactNode }) {
  const TOP = ["SaaS", "Fintech", "Health Care", "Cybersecurity"];
  const [more, setMore] = useState(() => v.industries.some((x) => !TOP.includes(x)));
  const flip = (l: readonly string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const where = [...new Set([...(here ? [here] : []), "United States", ...v.countries])];
  const chip = (on: boolean, t: string, go: () => void) => (
    <button key={t} type="button" className={`s3-c${on ? " on" : ""}`} aria-pressed={on} onClick={go}>
      {t}
    </button>
  );
  return (
    <main className="s3" data-s3="who">
      <Bars n={2} />
      <div className="s3-g">
        <div className="s3-main">
          <h1 tabIndex={-1} ref={headRef}>
            Who do you sell to?
          </h1>
          {top}
          <section className="s3-pn">
            <h2>Industry</h2>
            <div className="s3-chips" role="group" aria-label="Industry">
              {(more ? RN_INDUSTRIES : TOP).map((x) => chip(v.industries.includes(x), x, () => onChange({ ...v, industries: flip(v.industries, x) })))}
              {more ? null : (
                <button type="button" className="s3-c" onClick={() => setMore(true)}>
                  More industries
                </button>
              )}
            </div>
            <h2>People at the company</h2>
            <div className="s3-chips" role="group" aria-label="People at the company">
              {RN_EMPLOYEES.map((x) => chip(v.employees.includes(x), sizeWords(x), () => onChange({ ...v, employees: flip(v.employees, x) })))}
            </div>
            <h2>Where</h2>
            <div className="s3-chips" role="group" aria-label="Where">
              {where.map((x) => chip(v.countries.includes(x), x, () => onChange({ ...v, countries: flip(v.countries, x) })))}
              {chip(!v.countries.length, "Anywhere", () => onChange({ ...v, countries: [] }))}
            </div>
            {err ? (
              <p className="as-warn" role="alert">
                {err}
              </p>
            ) : null}
            <div className="s3-acts">
              <button type="button" className="m-btn m-btn-primary" onClick={onGo} disabled={!can || !!busy} aria-busy={!!busy}>
                {busy ?? "Show my companies"}
              </button>
              {onClient ? (
                <button type="button" className="s3-q" onClick={onClient} disabled={!!busy}>
                  Name a client
                </button>
              ) : null}
            </div>
            {trial}
          </section>
        </div>
        {side}
      </div>
    </main>
  );
}

/* ---------- 3. your first 3 companies ---------- */

const SHOWN = 3;
/** Still nothing after this long: a way on to Home (the first two steps: AutoSetup's own SLOW_MS). */
const SLOW_MS = 12_000;
const tzNow = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

/** What an unlock took, said once it is done (owner, Dec 30, 2026). */
const Used = ({ spent, left }: { spent: number; left: number }) => (
  <section className="s3-pn s3-paid">
    <span className="s3-tab moss">Credits</span>
    <h2>You used {creditsSay(spent)}.</h2>
    <p className="s3-line">{left} left. Share a fact to earn more.</p>
  </section>
);

export function FirstThree({ headRef, act, onDone, onWho, onPaid, notes }: { headRef: RefObject<HTMLHeadingElement | null>; act: Act; onDone: () => Promise<void>; onWho: () => void; /** Free's company is open: this screen stays theirs until they go on. */ onPaid: () => void; notes: string[] }) {
  const [data, setData] = useState<FirstPicks | null>(null);
  const [failed, setFailed] = useState(false);
  /** The three on screen, by id, and every one shown so far: "Show me others" brings ones not seen yet first. */
  const [on, setOn] = useState<string[]>([]);
  const seen = useRef(new Set<string>());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const show = useCallback((ids: string[]) => {
    for (const id of ids) seen.current.add(id);
    setOn(ids);
  }, []);
  /** `keep`: what is on screen stays when Merlin can't be reached. */
  const read = useCallback(async (keep = false) => {
    setFailed(false);
    const d = await fetch(`/api/table?firstPicks=1&tz=${encodeURIComponent(tzNow())}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<FirstPicks>) : null))
      .catch(() => null);
    if (!d) return keep || setFailed(true), null;
    // The company they opened goes to the first stage. Here too, for a tab that closed or a save that failed in between.
    const o = d.opened;
    if (o || d.email) onPaid();
    if (o && !o.added) {
      const add = () => pipelineAct({ type: "pipeline.add", companyIds: [o.id] });
      o.added = (await add()).ok || (await add()).ok;
    }
    setData(d);
    show(d.picks.slice(0, SHOWN).map((p) => p.id));
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);
  useEffect(() => void read(), [read]);

  const waiting = !data && !failed;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [waiting]);

  const all = data?.picks ?? [];
  const byId = new Map(all.map((p) => [p.id, p] as const));
  const rows = on.flatMap((id) => byId.get(id) ?? []);
  const others = all.filter((p) => !on.includes(p.id));
  const add = addable(rows, data?.opens);
  const left = data ? leftWords(rows, add.length, data) : null;
  const ask = unlockAsk(rows, data?.unlock);

  const more = () => {
    setErr(null);
    const fresh = others.filter((p) => !seen.current.has(p.id));
    const next = new Set([...fresh, ...others.filter((p) => !fresh.includes(p))].slice(0, SHOWN).map((p) => p.id));
    // In the list's own order: on Free the first one is the one the button opens.
    show(all.filter((p) => next.has(p.id)).map((p) => p.id));
  };
  /** Free: one tap opens the first company. The server charges one set-up once, and refuses the company that opens free today. */
  const unlock = async () => {
    if (busy || !ask || ask.short || !data?.unlock) return;
    setErr(null);
    setBusy("unlock");
    const co = { type: "unlock", entity: "company", id: ask.p.id, field: "identity" } as const;
    const r = await act(ask.p.can === "unlock" ? { ...co, setup: data.unlock.day } : { ...co, from: "crystal", free: true }, { quiet: true, silentError: true });
    // Read again either way: an answer lost on the way still shows the company it opened.
    const d = await read(true);
    setBusy(null);
    if (!d?.opened) setErr(r.ok ? "That didn't save. Try again." : r.message || "That didn't save. Try again.");
    requestAnimationFrame(() => headRef.current?.focus());
  };
  /** Each company opens only where it is free (`free`: refused, never charged), then all of them go to Target in one go. */
  const addAll = async () => {
    if (busy || !add.length) return;
    setErr(null);
    setBusy("add");
    const ids: string[] = [];
    let said = "";
    for (const p of add) {
      if (p.can !== "add") {
        const r = await act({ type: "unlock", entity: "company", id: p.id, field: "identity", from: "crystal", free: true }, { quiet: true, silentError: true });
        if (!r.ok) {
          said = r.message;
          continue;
        }
      }
      ids.push(p.id);
    }
    const r = ids.length ? await pipelineAct({ type: "pipeline.add", companyIds: ids, from: "crystal" }) : { ok: false, message: said };
    if (!r.ok) {
      setBusy(null);
      setErr(r.message || "That didn't save. Try again.");
      return void read();
    }
    // One person who can hire there comes next. Nobody whose email is for sale: straight to Home.
    onPaid();
    const d = await read();
    if (!d?.email) return onDone();
    setBusy(null);
    requestAnimationFrame(() => headRef.current?.focus());
  };
  /** One tap opens their email: the ordinary unlock, charged once a set-up. */
  const unlockEmail = async () => {
    const m = data?.email;
    if (busy || !m || m.open || m.left < m.price) return;
    setErr(null);
    setBusy("email");
    const r = await act({ type: "unlock", contactPrice: m.price, entity: "contact", id: m.id, field: "email", setup: "email" }, { quiet: true, silentError: true });
    const d = await read(true);
    setBusy(null);
    if (!d?.email?.open) setErr(r.ok || !r.message ? "That didn't save. Try again." : r.message);
    requestAnimationFrame(() => headRef.current?.focus());
  };

  const who = (main: boolean) => (
    <button type="button" className={main ? "m-btn m-btn-primary" : "s3-q"} onClick={onWho} disabled={!!busy}>
      Change who you sell to
    </button>
  );
  const home = (main: boolean) => (
    <button type="button" className={main ? "m-btn m-btn-primary" : "s3-q"} onClick={() => void onDone()} disabled={!!busy}>
      Go to Home
    </button>
  );
  const said = (
    <>
      {notes.map((n) => (
        <p key={n} className="s3-line">
          {n}
        </p>
      ))}
      {err ? (
        <p className="as-warn" role="alert">
          {err}
        </p>
      ) : null}
    </>
  );
  const m = data?.email;
  if (m) {
    const low = !m.open && m.left < m.price;
    return (
      <main className="s3 s3-three" data-s3="three" data-email={m.open ? "open" : "ask"}>
        <Bars n={3} />
        <h1 tabIndex={-1} ref={headRef} aria-live="polite">
          {m.open ? `You have ${m.name}'s email.` : `${m.name} can hire at ${m.co.name}.`}
        </h1>
        <section className="s3-pn s3-open">
          <div className="s3-open-co">
            <CoTile id={m.co.id} name={m.co.name} s={56} />
            <span className="s3-row-t">
              <b>{m.name}</b>
              <small>{m.title ?? m.co.name}</small>
            </span>
          </div>
          {m.open ? (
            <dl>
              <div>
                <dt>Email</dt>
                <dd>{m.open}</dd>
              </div>
            </dl>
          ) : null}
        </section>
        {m.open && m.price ? <Used spent={m.price} left={m.left} /> : null}
        {low ? <p className="s3-line">{shortWords("email", m.price, m.left)}</p> : null}
        {said}
        <div className="s3-acts">
          {m.open || low ? (
            home(true)
          ) : (
            <button type="button" className="m-btn m-btn-primary s3-unlock" onClick={() => void unlockEmail()} disabled={!!busy} aria-busy={busy === "email"} data-s3-email={m.price}>
              <Ic n="lock" />
              {busy === "email" ? "Unlocking" : "Unlock email"}
              <small>{creditsSay(m.price)}</small>
            </button>
          )}
          {err && !m.open && !low ? home(false) : null}
        </div>
      </main>
    );
  }
  const o = data?.opened;
  if (o)
    return (
      <main className="s3 s3-three" data-s3="three" data-opened={o.spent}>
        <Bars n={3} />
        <h1 tabIndex={-1} ref={headRef} aria-live="polite">
          You opened {o.name}.
        </h1>
        <section className="s3-pn s3-open">
          <div className="s3-open-co">
            <CoTile id={o.id} name={o.name} s={56} />
            <span className="s3-row-t">
              <b>{o.head}</b>
              <small>{o.sub}</small>
            </span>
          </div>
          <dl>
            {o.decides ? (
              <div>
                <dt>Who decides</dt>
                <dd>{[o.decides.name, o.decides.title].filter(Boolean).join(", ")}</dd>
              </div>
            ) : null}
            {o.way ? (
              <div>
                <dt>Your way in</dt>
                <dd>{o.way}</dd>
              </div>
            ) : null}
            {o.added ? (
              <div>
                <dt>Your pipeline</dt>
                <dd>Added to Target</dd>
              </div>
            ) : null}
          </dl>
        </section>
        {o.spent ? <Used spent={o.spent} left={o.left} /> : null}
        {said}
        <div className="s3-acts">{home(true)}</div>
      </main>
    );
  return (
    <main className="s3 s3-three" data-s3="three" data-n={data ? rows.length : undefined}>
      <Bars n={3} />
      <h1 tabIndex={-1} ref={headRef} aria-live="polite">
        {failed ? "Your companies didn't load." : !data ? "Finding your companies." : firstHead(rows.length)}
      </h1>
      {data && rows.length ? (
        <ul className="s3-pn s3-rows">
          {rows.map((p) => (
            <li key={p.id} data-can={p.can} data-next={ask && !ask.short && ask.p.id === p.id ? "" : undefined}>
              {p.name ? (
                <CoTile id={p.id} name={p.name} s={48} />
              ) : (
                <span className="s3-lock" aria-hidden>
                  <Ic n="lock" />
                </span>
              )}
              <span className="s3-row-t">
                <b>{p.head}</b>
                <small>{p.sub}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {data && !rows.length ? <p className="s3-line">New ones show on Home.</p> : null}
      {left ? <p className="s3-line">{left}</p> : null}
      {ask?.short ? <p className="s3-line">{shortWords("company", ask.price, data!.unlock!.credits)}</p> : null}
      {said}
      {failed ? (
        <div className="s3-acts">
          <button type="button" className="m-btn m-btn-primary" onClick={() => void read()}>
            Try again
          </button>
          {home(false)}
        </div>
      ) : data ? (
        <div className="s3-acts">
          {!rows.length ? (
            who(true)
          ) : ask && !ask.short ? (
            <button type="button" className="m-btn m-btn-primary s3-unlock" onClick={() => void unlock()} disabled={!!busy} aria-busy={busy === "unlock"} data-s3-unlock={ask.price}>
              <Ic n="lock" />
              {busy === "unlock" ? "Unlocking" : "Unlock company"}
              <small>{ask.price ? creditsSay(ask.price) : "Free today"}</small>
            </button>
          ) : add.length && !ask ? (
            <button type="button" className="m-btn m-btn-primary" onClick={() => void addAll()} disabled={!!busy} aria-busy={busy === "add"} data-s3-add={add.length}>
              {busy === "add" ? "Adding" : addWords(add.length, rows.length)}
            </button>
          ) : (
            home(true)
          )}
          {others.length ? (
            <button type="button" className="s3-q" onClick={more} disabled={!!busy}>
              Show me others
            </button>
          ) : rows.length ? (
            who(false)
          ) : null}
          {/* A way on where nothing else is left: no company, or a tap that was refused. */}
          {!rows.length || (err && ((ask && !ask.short) || (add.length && !ask))) ? home(false) : null}
        </div>
      ) : (
        <>
          <ul className="s3-pn s3-rows s3-wait" aria-hidden>
            {[0, 1, 2].map((k) => (
              <li key={k}>
                <span className="s3-lock" />
                <span className="s3-row-t">
                  <i />
                  <i />
                </span>
              </li>
            ))}
          </ul>
          {slow ? <div className="s3-acts">{home(true)}</div> : null}
        </>
      )}
    </main>
  );
}
