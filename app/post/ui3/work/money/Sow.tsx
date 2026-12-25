"use client";

/**
 * "Is this right for Coppervale Health?" What was read from each SOW, with the page it is on, one client at a time. When
 * something is missing or said two ways, that one question comes first. Nothing counts until the member taps "Looks right".
 * A computer shows the files at the left and the one being checked at the right.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { hostOf, nameFromHost } from "@/lib/companyDirectory";
import { paysThen } from "@/lib/moneyLook";
import { asksLeft, finishDraft, nextAsk, rowsNow } from "@/lib/moneySow/draft";
import type { BookTerm, Face, SowAnswers, SowAsk, SowDraft, TermInput } from "@/lib/moneyTypes";
import { CLIENT, DRAFT, many } from "@/lib/moneyWords";
import type { CompanyValue } from "../../../../ui/CompanyField";
import { HowThis } from "../../../HowThis";
import { useMo } from "./nav";
import { B, Back, Card, ClientField, DayCell, Dollars, Fact, Instead, Lab, Logo, Num, isDay, replacesOf } from "./parts";
import { SOW_FILES, addFiles, again, answerAgree, countKept, dropFile, startCount, useSow, type SowFile } from "./sowStore";
import { onList } from "./store";
import { TermForm } from "./TermForm";

type Answer = SowAnswers[string];
const faceOf = (d: SowDraft, name = d.name): Face => ({ name: name ?? "New client", short: (name ?? "They").split(" ")[0], company: null, site: d.site ?? null });

/** What was read, as the form takes it. */
function inputOfTerm(t: Partial<BookTerm>): TermInput {
  return {
    ...(t.kind ? { kind: t.kind } : {}),
    ...(t.cents !== undefined ? { amount: t.cents / 100 } : {}),
    ...(t.hours !== undefined ? { hours: t.hours } : {}),
    ...(t.minHours !== undefined ? { minHours: t.minHours } : {}),
    ...(t.every ? { every: t.every as TermInput["every"] } : {}),
    ...(t.start ? { start: t.start } : {}),
    until: t.until ?? null,
    ...(t.then ? { then: t.then } : {}),
    ...(t.renewMonths ? { renewMonths: t.renewMonths } : {}),
    ...(t.unsure?.includes("notice") ? { notice: "unsure" as const } : t.notice !== undefined ? { notice: t.notice } : {}),
    ...(t.unsure?.includes("early") ? { early: "unsure" as const } : t.early !== undefined ? { early: t.early } : {}),
    ...(t.next ? { next: t.next } : {}),
    ...(t.steps?.length ? { steps: t.steps.map((s) => ({ from: s.from, amount: s.cents / 100 })) } : {}),
    ...(t.want ? { want: t.want } : {}),
  };
}

const Rows = ({ d, answers, today }: { d: SowDraft; answers: SowAnswers; today: string }) => (
  <>
    {rowsNow(d, answers, today).map((r) => (
      <Fact key={r.k} label={r.label} value={r.value} end={r.page ? <span>{DRAFT.page(r.page)}</span> : undefined} />
    ))}
  </>
);
const askWords = (n: number) => (n ? many(n, "question") : "Check");

/** Who the SOW is with, as it is answered. A website that gave no name of its own stays the address: the SOW's own spelling of it is found by that, and "Birchwellsoftware" is nobody's name. */
const saidAs = (v: CompanyValue): string => (v.website && v.name === nameFromHost(v.website) ? v.website : v.name);
/** The client as far as it is known: as the SOW writes them once every question is answered, else as it was answered. */
function nameIn(d: SowDraft, answers: SowAnswers): string | null {
  const done = nextAsk(d, answers) ? null : finishDraft(d, answers);
  if (done?.ok) return done.name;
  const ask = d.asks.find((a) => a.type === "name");
  const was = ask && answers[ask.k];
  return (was && ("pick" in was ? ask.choices[was.pick]?.set.name : String(was.value))) || d.name;
}
/** What only the file's name or an address in it points at, in the box to check. */
const guessOf = (a: SowAsk | null): CompanyValue | null => (a?.type === "name" && a.guess ? { name: hostOf(a.guess) ?? a.guess, website: null } : null);

/** "Replaces $4,000 a month": what keeping these answers takes the place of. Who the SOW is with may itself be one of them, so it is asked of the list again. `ends`: nothing else is asked after this. */
function useInstead(d: SowDraft, answers: SowAnswers, ends: boolean): string | null {
  const { page } = useMo();
  const given = JSON.stringify(answers);
  return useMemo(() => {
    if (!ends) return null;
    const done = finishDraft(d, answers);
    if (!done.ok) return replacesOf(d);
    const id = onList({ op: "keepDraft", id: d.id, ...(given === "{}" ? {} : { answers }) });
    const c = page.source.clients.find((x) => x.id === id);
    const pays = c && paysThen(c, { id: "", kind: done.term.kind, start: done.term.start }, page.today);
    return pays ? CLIENT.replaces(pays) : null;
  }, [d, given, ends, page]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** One question's answers: the buttons, and a box when it can be typed too. */
function AskBox({ a, on, set, who, setWho }: { a: SowAsk; on: Answer | undefined; set: (v: Answer | undefined) => void; who: CompanyValue | null; setWho: (v: CompanyValue | null) => void }) {
  const { page } = useMo();
  const picked = on && "pick" in on ? on.pick : null;
  const typed = on && "value" in on ? String(on.value) : "";
  // A day to pick is one more button beside the days that were read.
  const cells = a.choices.length + (a.type === "date" ? 1 : 0);
  const cols = cells === 1 ? 1 : cells === 2 || cells === 4 || a.choices.some((c) => c.label.length > 12) ? 2 : 3;
  return (
    <>
      <Lab hot>{a.tab}</Lab>
      {cells > 0 && (
        <div className={`mo-ch mo-c${cols}${cols === 2 && cells % 2 ? " odd" : ""}`} role="group" aria-label={a.q} style={{ marginTop: 14 }}>
          {a.choices.map((c, i) => (
            <button key={c.label + i} type="button" data-k={i} aria-pressed={picked === i} onClick={() => set({ pick: i })}>
              <span>
                {c.label}
                {c.page && <small>{DRAFT.page(c.page)}</small>}
              </span>
            </button>
          ))}
          {a.type === "date" && <DayCell label={a.q} day={isDay(typed) ? typed : null} on={isDay(typed)} onDay={(value) => set({ value })} near={page.today} empty={a.field} />}
        </div>
      )}
      {/* Beside buttons, a gray amount in the box would read as one more of them. */}
      {a.type === "money" && <Dollars q={a.field ?? "Amount"} value={typed} onChange={(value) => set({ value })} placeholder={cells ? "$" : undefined} />}
      {(a.type === "days" || a.type === "hours") && <Num q={a.field ?? (a.type === "days" ? "Days" : "Hours")} value={typed} onChange={(value) => set({ value })} placeholder={a.type === "days" ? "30" : "25"} after={a.type} />}
      {a.type === "name" && <ClientField label={a.q} placeholder={a.field} value={who} onChange={(v) => (setWho(v), set(v ? { value: saidAs(v) } : undefined))} />}
    </>
  );
}
const filled = (v: Answer | undefined) => !!v && ("pick" in v || String(v.value).trim() !== "");

/** Refused for what the file is: the same file again is the same answer. */
const SAME = ["picture", "locked", "old", "empty", "big", "long", "type", "broken", "invoice", "none"];
function FileRow({ f }: { f: SowFile }) {
  if (f.state !== "no")
    return (
      <div className="mo-fl" data-file={f.state}>
        <i className="mo-spin" aria-hidden="true" />
        <span className="n">
          <b>{f.name}</b>
          <small>Reading</small>
        </span>
      </div>
    );
  return (
    <div className="mo-fl bad" data-file="no" role="alert">
      <span className="n">
        <b>{f.name}</b>
        <small>{f.say}</small>
        <span className="two">
          {!SAME.includes(f.code ?? "") && (
            <button type="button" className="mo-link" onClick={() => again(f.id)}>
              {f.code === "many" ? "Read this one" : "Try again"}
            </button>
          )}
          <button type="button" className="mo-link" onClick={() => dropFile(f.id)}>
            Remove
          </button>
        </span>
      </span>
    </div>
  );
}
function Drop({ title }: { title: string }) {
  const [over, setOver] = useState(false);
  return (
    <label className={`mo-drop${over ? " over" : ""}`} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={(e) => (e.preventDefault(), setOver(false), addFiles([...e.dataTransfer.files]))}>
      <b>{title}</b>
      <small>PDF or Word</small>
      <input type="file" className="mo-file" aria-label={title} accept={SOW_FILES} multiple onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""))} />
    </label>
  );
}

interface Kept {
  answers: SowAnswers;
  /** On top of what this client pays already, not in place of it. */
  extra?: boolean;
  set?: TermInput;
  name?: string;
  site?: string;
}

export function Sow({ id }: { id?: string }) {
  const { page, wide, back, backTo, home, act, go } = useMo();
  const { files, agree, kept, notes } = useSow();
  const [all, setAll] = useState<Record<string, SowAnswers>>({});
  /** The website that came with who a SOW is with. */
  const [sites, setSites] = useState<Record<string, string | null>>({});
  const [at, setAt] = useState<string | null>(id ?? null);
  const [change, setChange] = useState(false);
  /** Kept or taken off here: gone from the list before the server says so. */
  const [gone, setGone] = useState<string[]>([]);
  const drafts = useMemo(() => page.drafts.filter((d) => !gone.includes(d.id)), [page.drafts, gone]);
  const d = drafts.find((x) => x.id === at) ?? drafts[0] ?? null;
  const busy = files.filter((f) => f.state !== "no");
  const bad = files.filter((f) => f.state === "no");
  // A fresh visit counts from one.
  useEffect(() => {
    if (!files.length) startCount();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const top = <Back to={backTo} onClick={back} />;

  if (agree)
    return (
      <div className="mo-narrow">
        {top}
        <div>
          <Lab>{agree.tab}</Lab>
        </div>
        <h1 className="mo-h1 mo-say" tabIndex={-1}>
          {agree.title}
        </h1>
        <p className="mo-line">{agree.line}</p>
        <B go full onClick={() => answerAgree(true)}>
          {agree.yes}
        </B>
        <B full onClick={() => answerAgree(false)}>
          {agree.no}
        </B>
        <HowThis>{agree.more}</HowThis>
      </div>
    );

  const list = (
    <>
      {drafts.map((x) => {
        const asks = asksLeft(x, all[x.id] ?? {});
        const name = nameIn(x, all[x.id] ?? {});
        return (
          <button key={x.id} type="button" className="mo-fl" data-draft={x.id} aria-current={x.id === d?.id ? "true" : undefined} onClick={() => (setAt(x.id), setChange(false))}>
            <Logo f={faceOf(x, name)} />
            <span className="n">
              <b>{name ?? "New client"}</b>
              <small>{x.file ?? `From ${x.app ?? "Claude"}`}</small>
            </span>
            <Lab hot={asks > 0}>{askWords(asks)}</Lab>
          </button>
        );
      })}
      {[...busy, ...bad].map((f) => (
        <FileRow key={f.id} f={f} />
      ))}
    </>
  );
  if (!d)
    return (
      <div className="mo-narrow">
        {top}
        <h1 className="mo-h1" tabIndex={-1} aria-live="polite">
          {busy.length ? `Merlin is reading ${busy.length === 1 ? "your SOW" : `${busy.length} SOWs`}.` : bad.length ? "Add the SOW again, or type it in." : "Upload your SOWs."}
        </h1>
        <div style={{ marginTop: 16 }}>
          {!busy.length && <Drop title={bad.length ? "Pick another file" : "Pick your SOWs"} />}
          {list}
        </div>
        {!busy.length && (
          <B full onClick={() => go({ k: "add" })}>
            Type it in
          </B>
        )}
      </div>
    );

  /** This one is done with: the next takes its place at once, and it comes back if the save is refused. */
  const leave = (op: Parameters<typeof act>[0], quiet: boolean) => {
    setGone((g) => [...g, d.id]);
    setChange(false);
    setAt(null);
    if (drafts.length + busy.length + bad.length <= 1) home();
    void act(op, { quiet }).then((a) => {
      if (!a.ok) setGone((g) => g.filter((x) => x !== d.id));
    });
  };
  const of = kept + drafts.length + busy.length;
  return (
    <One
      key={d.id}
      d={d}
      top={top}
      list={list}
      over={of > 1 ? DRAFT.of(kept + 1, of, d.from === "app" ? "Client" : "SOW") : null}
      answers={all[d.id] ?? {}}
      setAnswers={(a) => setAll((m) => ({ ...m, [d.id]: a }))}
      web={sites[d.id] ?? null}
      setWeb={(w) => setSites((m) => ({ ...m, [d.id]: w }))}
      change={change}
      setChange={setChange}
      last={drafts.length + busy.length <= 1}
      note={notes[d.id] ?? null}
      keep={(k) => {
        countKept();
        leave({ op: "keepDraft", id: d.id, ...(Object.keys(k.answers).length ? { answers: k.answers } : {}), ...(k.set ? { set: k.set } : {}), ...(k.name ? { name: k.name } : {}), ...(k.site ? { site: k.site } : {}), ...(k.extra ? { extra: true } : {}) }, true);
      }}
      drop={() => leave({ op: "dropDraft", id: d.id }, false)}
      wide={wide}
    />
  );
}

/** One SOW: its open question, or everything that was read. */
function One({ d, wide, top, list, over, answers, setAnswers, web, setWeb, change, setChange, last, note, keep, drop }: { d: SowDraft; wide: boolean; top: ReactNode; list: ReactNode; over: string | null; answers: SowAnswers; setAnswers: (a: SowAnswers) => void; web: string | null; setWeb: (w: string | null) => void; change: boolean; setChange: (on: boolean) => void; last: boolean; /** One plain line that came back with the file. */ note: string | null; keep: (k: Kept) => void; drop: () => void }) {
  const { page } = useMo();
  const open = nextAsk(d, answers);
  /** A name the file only points at is there to check, and one tap goes on. */
  const first = (a: SowAsk | null): Answer | undefined => (guessOf(a) ? { value: guessOf(a)!.name } : undefined);
  const [now, setNow] = useState<Answer | undefined>(() => first(open));
  /** In the box of "Who is this SOW with?". */
  const [who, setWho] = useState<CompanyValue | null>(() => guessOf(open));
  /** Changed by hand under "Change something". */
  const [other, setOther] = useState<CompanyValue | null | undefined>(undefined);
  /** Why what was typed is no answer yet. */
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => (setNow(first(open)), setWho(guessOf(open))), [open?.k]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setBad(null), [now]);
  const name = nameIn(d, answers);
  const site = other?.website ?? web ?? d.site ?? null;
  const face = { ...faceOf(d, name), site };
  const rest = open && now ? { ...answers, [open.k]: now } : answers;
  const more = open && now ? nextAsk(d, rest) : null;
  /** Work on top of what they pay now, not in place of it: asked on the screen that keeps the SOW. */
  const [extra, setExtra] = useState(false);
  const instead = useInstead(d, rest, !open || (asksLeft(d, answers) <= 1 && (!more || more.k === open.k)));
  const mine = { ...(other && other.name !== name ? { name: other.name } : {}), ...(site && site !== d.site ? { site } : {}), ...(instead && extra ? { extra: true } : {}) };
  const next = d.from === "app" ? "Save, next client" : "Save, next SOW";

  if (change) {
    // Every question is answered here: the agreement as it would be saved, what was typed too.
    const done = finishDraft(d, answers);
    const start = inputOfTerm(done.ok ? done.term : d.term);
    return (
      <TermForm
        face={face}
        title={`What is different for ${face.name}?`}
        start={start}
        edit
        today={page.today}
        back={() => setChange(false)}
        backTo="Your check"
        op={(set) => ({ op: "keepDraft", id: d.id, ...(Object.keys(answers).length ? { answers } : {}), set, ...mine })}
        save={last ? "Save" : next}
        onSave={(o) => keep({ answers, ...(o?.op === "keepDraft" && o.set ? { set: o.set } : {}), ...mine })}
        last={(t) => instead && t.kind !== "project" && <Instead words={instead} extra={extra} set={setExtra} />}
        top={<ClientField label="Client" value={other === undefined ? (name ? { name, website: site } : null) : other} onChange={setOther} />}
      />
    );
  }

  const answer = () => {
    // The same question again: what was typed can't be read, and Merlin says why.
    if (more && more.k === open!.k) {
      const why = finishDraft(d, rest);
      return setBad(why.ok ? null : why.say);
    }
    const at = open!.type === "name" && who ? (who.website ?? hostOf(who.name)) : web;
    if (more) (setWeb(at), setAnswers(rest));
    else keep({ answers: rest, ...mine, ...(at && at !== d.site ? { site: at } : {}) });
  };
  const wrong = bad && (
    <p className="mo-err" role="alert">
      {bad}
    </p>
  );
  const main = open ? (
    <B go full={!wide} disabled={!filled(now)} onClick={answer}>
      {more && more.k !== open.k ? "Next question" : last ? "Save" : next}
    </B>
  ) : (
    <B go full={!wide} onClick={() => keep({ answers, ...mine })}>
      {DRAFT.yes}
    </B>
  );
  const title = open ? open.q : DRAFT.right(face.name);
  const off = (
    <button type="button" className="mo-link" onClick={drop}>
      Not a client
    </button>
  );
  if (wide)
    return (
      <>
        {top}
        <h1 className="mo-h1" tabIndex={-1}>
          {title}
        </h1>
        <div className="mo-sowtwo">
          <div>
            <Drop title="Drop more SOWs here" />
            {list}
          </div>
          <Card>
            {open && (
              <div className="mo-openq">
                <AskBox a={open} on={now} set={setNow} who={who} setWho={setWho} />
                {wrong}
              </div>
            )}
            <div>
              <Rows d={d} answers={answers} today={page.today} />
            </div>
            {instead && <Instead words={instead} extra={extra} set={setExtra} />}
            <div className="mo-acts" style={{ marginTop: 18 }}>
              {main}
              {!open && <B onClick={() => setChange(true)}>{DRAFT.change}</B>}
            </div>
            <div className="mo-links row">{off}</div>
          </Card>
        </div>
        {(note || d.from === "sow") && <p className="mo-foot left">{note ?? "Merlin keeps these terms, not your files."}</p>}
      </>
    );
  return (
    <div className="mo-narrow">
      {top}
      {over && <p className="mo-over">{over}</p>}
      <h1 className="mo-h1" tabIndex={-1}>
        {title}
      </h1>
      {open && (
        <Card>
          <AskBox a={open} on={now} set={setNow} who={who} setWho={setWho} />
          {wrong}
        </Card>
      )}
      <Card>
        <Rows d={d} answers={answers} today={page.today} />
      </Card>
      {instead && <Instead words={instead} extra={extra} set={setExtra} />}
      {main}
      {!open && (
        <B full onClick={() => setChange(true)}>
          {DRAFT.change}
        </B>
      )}
      {note ? <p className="mo-foot">{note}</p> : d.from === "sow" && !open && <p className="mo-foot">{DRAFT.kept}</p>}
      <div className="mo-links row center">{off}</div>
    </div>
  );
}
