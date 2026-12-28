"use client";

/**
 * "Is this right for Coppervale Health?" What was read from each SOW, with the page it is on, one client at a time. When
 * something is missing or said two ways, that one question comes first. Nothing counts until the member taps "Looks right".
 * A computer shows the files at the left and the one being checked at the right.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { hostOf, nameFromHost } from "@/lib/companyDirectory";
import { paysThen } from "@/lib/moneyLook";
import { askAt, asksLeft, finishDraft, nextAsk, rowsNow } from "@/lib/moneySow/draft";
import { LINE, fileShort } from "@/lib/moneySow/words";
import type { BookTerm, Face, SowAnswers, SowAsk, SowDraft, TermInput } from "@/lib/moneyTypes";
import { CLIENT, DRAFT, many } from "@/lib/moneyWords";
import type { CompanyValue } from "../../../../ui/CompanyField";
import { HowThis } from "../../../HowThis";
import { useMo } from "./nav";
import { B, Back, Card, ClientField, DayCell, Dollars, Fact, Instead, Lab, Logo, Num, isDay, placeAt, replacesOf, useTop } from "./parts";
import { SOW_FILES, addFiles, again, answerAgree, countKept, dropFile, startCount, useSow, type SowFile } from "./sowStore";
import { onList } from "./store";
import { TermForm } from "./TermForm";

type Answer = SowAnswers[string];
const faceOf = (d: SowDraft, name = d.name): Face => ({ name: name ?? "?", short: (name ?? "They").split(" ")[0], company: null, site: d.site ?? null });

/** What was read, as the form takes it. */
function inputOfTerm(t: Partial<BookTerm>): TermInput {
  return {
    ...(t.kind ? { kind: t.kind } : {}),
    ...(t.cents !== undefined ? { amount: t.cents / 100 } : {}),
    ...(t.kind === "hourly" && t.unsure?.includes("hours") ? { hours: "unsure" as const } : t.hours !== undefined ? { hours: t.hours } : {}),
    ...(t.hoursPer ? { hoursPer: t.hoursPer } : {}),
    ...(t.hoursAre ? { hoursAre: t.hoursAre } : {}),
    ...(t.payments ? { payments: Array.isArray(t.payments) ? t.payments.map((p) => ({ on: p.on, amount: p.cents / 100 })) : t.payments } : {}),
    ...(t.share ? { share: t.share } : {}),
    ...(t.shareCents ? { shareAbout: t.shareCents / 100 } : {}),
    ...(t.optOut ? { optOut: t.optOut } : {}),
    ...(t.first ? { first: { amount: t.first.cents / 100, full: t.first.full ?? null } } : {}),
    ...(t.cut !== undefined ? { cut: t.cut } : {}),
    ...(t.note ? { note: t.note } : {}),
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
      <Fact key={r.k} label={r.label} value={r.value} end={r.page ? <span>{DRAFT.page(r.page)}</span> : undefined} words={r.words} />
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
function AskBox({ a, step, on, set, who, setWho }: { a: SowAsk; /** "Question 1 of 3", when there are more. */ step: string | null; on: Answer | undefined; set: (v: Answer | undefined) => void; who: CompanyValue | null; setWho: (v: CompanyValue | null) => void }) {
  const { page } = useMo();
  const picked = on && "pick" in on ? on.pick : null;
  const typed = on && "value" in on ? String(on.value) : "";
  // A day to pick is one more button beside the days that were read.
  const cells = a.choices.length + (a.type === "date" ? 1 : 0);
  const cols = cells === 1 ? 1 : cells === 2 || cells === 4 || a.choices.some((c) => c.label.length > 12) ? 2 : 3;
  return (
    <>
      <div className="mo-askhead">
        <Lab hot>{a.tab}</Lab>
        {step && <small>{step}</small>}
      </div>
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
const mayAgain = (f: SowFile) => !SAME.includes(f.code ?? "");
/** `type`: opens the form, for a file whose terms can be typed in. */
function FileRow({ f, type }: { f: SowFile; type: () => void }) {
  if (f.state !== "no")
    return (
      <div className="mo-fl" data-file={f.state}>
        {f.state === "reading" && <i className="mo-spin" role="img" aria-label="Reading" />}
        <span className="n">
          <b>{f.name}</b>
        </span>
        {f.state !== "reading" && <small>Waiting</small>}
      </div>
    );
  return (
    <div className="mo-fl bad" data-file="no" role="alert">
      <span className="n">
        <b>{f.name}</b>
        <small>{f.short ?? f.say}</small>
        <span className="two">
          {f.type && (
            <button type="button" className="mo-link" onClick={type}>
              Type it in
            </button>
          )}
          {mayAgain(f) && (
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

/** One file that could not be used, on a phone: what it is, and the ways on. */
function BadFile({ f, top, type }: { f: SowFile; top: ReactNode; type: () => void }) {
  return (
    <div className="mo-narrow" data-file="no">
      {top}
      <h1 className="mo-h1" tabIndex={-1} role="alert">
        {f.title ?? f.say}
      </h1>
      {f.line && <p className="mo-line">{f.line}</p>}
      {mayAgain(f) ? (
        <B go full onClick={() => again(f.id)}>
          {f.code === "many" ? "Read this one" : "Try again"}
        </B>
      ) : (
        f.type && (
          <B go full onClick={type}>
            Type it in
          </B>
        )
      )}
      <label className={`mo-b full mo-pickfile${mayAgain(f) || f.type ? "" : " go"}`}>
        Pick another file
        <input
          type="file"
          className="mo-file"
          aria-label="Pick another file"
          accept={SOW_FILES}
          multiple
          onChange={(e) => {
            const next = [...(e.target.files ?? [])];
            e.target.value = "";
            if (next.length) (dropFile(f.id), addFiles(next));
          }}
        />
      </label>
      <div className="mo-links row center">
        <button type="button" className="mo-link" onClick={() => dropFile(f.id)}>
          Remove
        </button>
      </div>
    </div>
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
  /** The files that could not be read are open, on a phone. */
  const [see, setSee] = useState(false);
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
  const typeIn = () => go({ k: "add" });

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
              <b>{name ?? LINE.noName}</b>
              <small>{x.file ?? `From ${x.app ?? "Claude"}`}</small>
            </span>
            <Lab hot={asks > 0}>{askWords(asks)}</Lab>
          </button>
        );
      })}
      {[...busy, ...bad].map((f) => (
        <FileRow key={f.id} f={f} type={typeIn} />
      ))}
    </>
  );
  const cant = many(bad.length, "file") + " couldn't be read.";
  if (!wide && see && d && bad.length)
    return bad.length === 1 ? (
      <BadFile f={bad[0]} top={<Back to="Your check" onClick={() => setSee(false)} />} type={typeIn} />
    ) : (
      <div className="mo-narrow">
        <Back to="Your check" onClick={() => setSee(false)} />
        <h1 className="mo-h1" tabIndex={-1}>
          {cant}
        </h1>
        {bad.map((f) => (
          <FileRow key={f.id} f={f} type={typeIn} />
        ))}
      </div>
    );
  if (!d) {
    if (!wide && !busy.length && bad.length === 1) return <BadFile f={bad[0]} top={top} type={typeIn} />;
    const title = (
      <h1 className="mo-h1" tabIndex={-1} aria-live="polite">
        {busy.length ? `Merlin is reading ${busy.length === 1 ? "your SOW" : `${busy.length} SOWs`}.` : bad.length ? cant : "Upload your SOWs."}
      </h1>
    );
    // Only a file that was not sent yet needs the page: the rest are read whatever happens to it.
    const stay = files.some((f) => f.state === "wait") && <p className="mo-line">Keep Merlin open until all are read.</p>;
    // A computer has the two columns of the check from the start: nothing moves when the first SOW is read.
    if (wide && busy.length)
      return (
        <>
          {top}
          {title}
          {stay}
          <div className="mo-sowtwo">
            <div>
              <Drop title="Drop more SOWs here" />
              {list}
            </div>
            <Card className="mo-bones">
              {[70, 55, 62, 48, 58].map((w) => (
                <div key={w} aria-hidden="true">
                  <div className="mo-bone tag" />
                  <div className="mo-bone" style={{ width: `${w}%`, height: 16 }} />
                </div>
              ))}
            </Card>
          </div>
        </>
      );
    return (
      <div className="mo-narrow">
        {top}
        {title}
        {stay}
        <div style={{ marginTop: 16 }}>
          {!busy.length && <Drop title={bad.length ? "Pick another file" : "Pick your SOWs"} />}
          {list}
        </div>
        {!busy.length && !bad.some((f) => f.type) && (
          <B full onClick={typeIn}>
            Type it in
          </B>
        )}
      </div>
    );
  }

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
      cant={
        !wide && bad.length > 0 ? (
          <p className="mo-cant" role="alert">
            {cant}{" "}
            <button type="button" className="mo-link" onClick={() => setSee(true)}>
              See {bad.length === 1 ? "it" : "them"}
            </button>
          </p>
        ) : null
      }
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
function One({ d, wide, top, cant, list, over, answers, setAnswers, web, setWeb, change, setChange, last, note, keep, drop }: { d: SowDraft; wide: boolean; top: ReactNode; /** Files that could not be read, said over the headline. */ cant: ReactNode; list: ReactNode; over: string | null; answers: SowAnswers; setAnswers: (a: SowAnswers) => void; web: string | null; setWeb: (w: string | null) => void; change: boolean; setChange: (on: boolean) => void; last: boolean; /** One plain line that came back with the file. */ note: string | null; keep: (k: Kept) => void; drop: () => void }) {
  const { page } = useMo();
  const open = nextAsk(d, answers);
  /** A name the file only points at is there to check, and one tap goes on. */
  const first = (a: SowAsk | null): Answer | undefined => (guessOf(a) ? { value: guessOf(a)!.name } : undefined);
  const [now, setNow] = useState<Answer | undefined>(() => first(open));
  /** In the box of "Who is this SOW with?". */
  const [who, setWho] = useState<CompanyValue | null>(() => guessOf(open));
  /** Changed by hand under "Change something", and whether its box is open. */
  const [other, setOther] = useState<CompanyValue | null | undefined>(undefined);
  const [renaming, setRenaming] = useState(false);
  /** Why what was typed is no answer yet. */
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => (setNow(first(open)), setWho(guessOf(open))), [open?.k]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setBad(null), [now]);
  // The next question is a new screen: from its top, and read out.
  const head = useTop(open?.k ?? "check");
  const name = nameIn(d, answers);
  const site = other?.website ?? web ?? d.site ?? null;
  const face = { ...faceOf(d, name), site };
  const rest = open && now ? { ...answers, [open.k]: now } : answers;
  const more = open && now ? nextAsk(d, rest) : null;
  /** Work on top of what they pay now, not in place of it: asked on the screen that keeps the SOW. */
  const [extra, setExtra] = useState(false);
  const instead = useInstead(d, rest, !open || (asksLeft(d, answers) <= 1 && (!more || more.k === open.k)));
  const mine = { ...(other && other.name !== name ? { name: other.name } : {}), ...(site && site !== d.site ? { site } : {}), ...(instead && extra ? { extra: true } : {}) };
  const app = d.from === "app";
  const next = app ? "Save, next client" : "Save, next SOW";
  const off = (
    <button type="button" className="mo-link" onClick={drop}>
      Remove this {app ? "client" : "SOW"}
    </button>
  );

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
        backTo={over ?? (app ? "Your check" : "Your SOW")}
        op={(set) => ({ op: "keepDraft", id: d.id, ...(Object.keys(answers).length ? { answers } : {}), set, ...mine })}
        save={last ? "Save" : next}
        onSave={(o) => keep({ answers, ...(o?.op === "keepDraft" && o.set ? { set: o.set } : {}), ...mine })}
        last={(t) => instead && t.kind !== "project" && <Instead words={instead} extra={extra} set={setExtra} />}
        top={renaming && <ClientField label="Client" value={other === undefined ? (name ? { name, website: site } : null) : other} onChange={setOther} autoFocus />}
        foot={
          <div className="mo-links row center">
            {!renaming && (
              <button type="button" className="mo-link" onClick={() => (setRenaming(true), placeAt())}>
                Change the company
              </button>
            )}
            {off}
          </div>
        }
      />
    );
  }

  const { at: nth, of, left } = askAt(d, answers);
  const step = of > 1 ? `Question ${nth} of ${of}` : null;
  const goesOn = filled(now) ? !!more && more.k !== open?.k : left > 1;
  const answer = () => {
    if (!filled(now)) return setBad(open!.need ?? "Pick an answer first.");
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
    <B go full={!wide} onClick={answer}>
      {goesOn ? "Next question" : last ? "Save" : next}
    </B>
  ) : (
    <B go full={!wide} onClick={() => keep({ answers, ...mine })}>
      {DRAFT.yes}
    </B>
  );
  const title = open ? open.q : DRAFT.right(face.name);
  // Until the client is known the file's name says which SOW this is.
  const file = !name && d.file ? fileShort(d.file) : null;
  const line = file ? (over ? `${over}: ${file}` : file) : over;
  // A question has the line that came with the file; the check says what is kept.
  const kept = open ? note : d.from === "sow" ? (wide ? "Merlin keeps these terms, not your files." : DRAFT.kept) : null;
  if (wide)
    return (
      <>
        {top}
        <h1 className="mo-h1" ref={head} tabIndex={-1}>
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
                <AskBox a={open} step={step} on={now} set={setNow} who={who} setWho={setWho} />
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
            {open && <div className="mo-links row center">{off}</div>}
          </Card>
        </div>
        {kept && <p className="mo-foot left">{kept}</p>}
      </>
    );
  return (
    <div className="mo-narrow">
      {top}
      {cant}
      {line && <p className="mo-over">{line}</p>}
      <h1 className="mo-h1" ref={head} tabIndex={-1}>
        {title}
      </h1>
      {open && (
        <Card>
          <AskBox a={open} step={step} on={now} set={setNow} who={who} setWho={setWho} />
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
      {kept && <p className="mo-foot">{kept}</p>}
      {open && <div className="mo-links row center">{off}</div>}
    </div>
  );
}
