"use client";

/**
 * What you sell (RN_P3_TEMPLATES): a proposal that won, kept as the start of the next one, with nothing typed.
 *
 *   Kinds   "You win 5 of 11.": each kind they sell, what it costs, how often it wins, and Merlin's still to set up.
 *   Start   "Show Merlin a proposal that won.": upload it, ask Claude or ChatGPT for it, or use one of Merlin's.
 *   Who     "Who was this for?", only when the file does not say.
 *   Price   "Which one is your price?", only when the file has more than one amount that could be it, or none at all.
 *   Check   "Is this how you sell?": what they charge, their own section titles, what stays and what came out. A line that may still be
 *           about the old client is shown once more before anything is saved.
 *   Saved   the page it makes, drawn by the client page's own code.
 *
 * The file is read on Merlin's own server and never kept. Nothing is saved before "Looks right". It goes up once: an answer on the way
 * goes alone, and only when Merlin no longer holds what it read does the file go along with it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { NEW_CHAT } from "@/app/onboard/connectApps";
import { Page3 } from "@/app/sign/Client3";
import type { CheckRow, KeptTemplate, PriceTap, TemplateCheck } from "@/lib/proposals/p3/fromFile";
import type { Sell3 } from "@/lib/proposals/p3/server";
import { BILLED, BILLED_SAY, billedBy, choiceWords, kindFor, priceWords, signIn, type Billed } from "@/lib/proposals/p3/priceSay";
import { SELLS_NAME, TPL_SELLS, type P3Library, type PriceRead, type TplPack, type TplSells } from "@/lib/proposals/p3/types";
import { useLayer } from "../../../ui/layer";
import { HowThis } from "../../HowThis";
import { api, type Res } from "../api";
import { Ic } from "../icons";
import { TPL_ACCEPT, answer, readFile, type Answers } from "./tpl-api";
import "./templates.css";

/** What the member asks Claude or ChatGPT for, word for word. */
const ASK = "Find the last proposal I won and write it out in full, word for word. Start each section title with ##. Leave nothing out.";
const FIRST_ROWS = 8;
const FIRST_NAMES = 3;
const FIRST_OUT = 8;

interface File_ { blob: Blob; name: string }
/** Their answer to "Which one is your price?": one price, none, or packages their client picks from. */
interface Said { sells: TplSells; price: PriceRead | null; packs?: TplPack[] }
type View =
  | { at: "kinds" }
  | { at: "start" }
  | { at: "apps" }
  | { at: "ready" }
  | { at: "reading" }
  | { at: "who"; file: File_; a: Answers; ask: string[]; key?: string }
  | { at: "agree"; file: File_; a: Answers; q: NonNullable<TemplateCheck["agree"]>; key?: string }
  | { at: "price"; c: TemplateCheck }
  | { at: "check"; c: TemplateCheck; said?: Said }
  | { at: "saved"; k: KeptTemplate; fresh: boolean };

export function Templates({ library, onLibrary, onUse, onBack }: { library: P3Library; onLibrary: (l: P3Library) => void; onUse: (template: string) => void; onBack: () => void }) {
  const has = library.templates.some((t) => t.sells);
  const [view, setView] = useState<View>({ at: has ? "kinds" : "start" });
  const [sell, setSell] = useState<{ kinds: Sell3[]; sent: number; won: number; work: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const pick = useRef<HTMLInputElement | null>(null);
  const load = useCallback(async () => {
    const r = await api<{ kinds: Sell3[]; sent: number; won: number; work: boolean }>({ op: "sell" });
    if (!r.error) setSell(r);
  }, []);
  useEffect(() => void load(), [load]);
  // Each screen starts at its top, and a screen reader says its headline.
  const at = view.at;
  useEffect(() => {
    window.scrollTo({ top: 0 });
    root.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [at]);
  const go = (v: View) => (setErr(null), setView(v));
  const home = () => (has || library.templates.some((t) => t.sells) ? go({ at: "kinds" }) : onBack());

  /** What came of the file: one question first, or the check. */
  const next = (r: TemplateCheck, f: File_, a: Answers) => {
    if (r.ask.length) return setView({ at: "who", file: f, a, ask: r.ask, key: r.key });
    if (r.agree) return setView({ at: "agree", file: f, a, q: r.agree, key: r.key });
    setView({ at: r.asksPrice ? "price" : "check", c: r });
  };
  const read = async (f: File_, a: Answers = {}) => {
    const from = view;
    setErr(null), setView({ at: "reading" });
    const r = await readFile(f.blob, f.name, a);
    if (r.error) return setErr(r.error), setView(from.at === "who" || from.at === "agree" ? { ...from, key: undefined } : { at: "start" });
    next(r, f, a);
  };
  /** Their answer to a question on the way. Merlin still holds what it read, so the answer goes alone. Too late: the file goes with it, and nobody is asked again. */
  const say = async (a: Answers) => {
    if (busy || (view.at !== "who" && view.at !== "agree")) return;
    const [v, all] = [view, { ...view.a, ...a }];
    if (!v.key) return void read(v.file, all);
    setBusy(true), setErr(null);
    const r = await answer(v.key, all);
    setBusy(false);
    if (r.status === 410) return void read(v.file, all);
    if (r.error) return setErr(r.error), setView({ ...v, key: undefined });
    next(r, v.file, all);
  };
  /** Back to the start: what was read is gone at once. */
  const over = () => {
    if ((view.at === "who" || view.at === "agree") && view.key) void api({ op: "forgetTemplate" });
    go({ at: "start" });
  };
  const ready = async (kind: TplSells) => {
    if (busy) return;
    setBusy(true), setErr(null);
    const r = await api<TemplateCheck>({ op: "startKind", kind });
    setBusy(false);
    if (r.error) return setErr(r.error);
    go({ at: "check", c: r });
  };
  const keep = async (id: string, changes: Record<string, unknown>) => {
    setBusy(true), setErr(null);
    const k = await api<KeptTemplate>({ op: "keepTemplate", id, changes });
    setBusy(false);
    if (k.error) return setErr(k.error);
    onLibrary(k.library), void load();
    go({ at: "saved", k, fresh: true });
  };
  const show = async (id: string) => {
    setErr(null);
    const k = await api<KeptTemplate>({ op: "openTemplate", id });
    if (k.error) return setErr(k.error);
    go({ at: "saved", k, fresh: false });
  };
  const drop = async (id: string) => {
    const l = await api<P3Library>({ op: "dropSaved", saved: id });
    if (l.error) return setErr(l.error);
    onLibrary(l), void load();
    go({ at: l.templates.some((t) => t.sells) ? "kinds" : "start" });
  };
  const upload = () => pick.current?.click();

  let body: ReactNode;
  if (view.at === "kinds") body = <Kinds sell={sell} err={err} busy={busy} onBack={onBack} onShow={(id) => void show(id)} onSet={(k) => void ready(k)} onUpload={() => go({ at: "start" })} />;
  else if (view.at === "start") body = <Start err={err} work={!!sell?.work} onBack={home} back={has ? "What you sell" : "Proposals"} onUpload={upload} onFile={(f) => void read(f)} onApps={() => go({ at: "apps" })} onReady={() => go({ at: "ready" })} />;
  else if (view.at === "apps") body = <Apps onBack={() => go({ at: "start" })} onUpload={upload} onRead={(t) => void read({ blob: new Blob([t], { type: "text/markdown" }), name: "proposal.md" })} />;
  else if (view.at === "ready") body = <Ready err={err} busy={busy} onBack={() => go({ at: "start" })} onPick={(k) => void ready(k)} />;
  else if (view.at === "reading") body = <Reading />;
  else if (view.at === "who") body = <Who ask={view.ask} err={err} busy={busy} onBack={over} onPick={(client) => void say({ client })} />;
  else if (view.at === "agree") body = <Agree q={view.q} err={err} busy={busy} onBack={over} onSay={(yes) => void say({ say: yes })} />;
  else if (view.at === "price") body = <WhichPrice sells={view.c.sells} prices={view.c.prices} onBack={() => go({ at: "start" })} onSay={(sells, price, packs) => go({ at: "check", c: view.c, said: { sells, price, packs } })} />;
  else if (view.at === "check") body = <Check key={view.c.id} c={view.c} said={view.said} err={err} busy={busy} onBack={() => go({ at: view.c.source === "file" ? "start" : "ready" })} onKeep={(ch) => void keep(view.c.id, ch)} />;
  else body = <Saved k={view.k} fresh={view.fresh} err={err} onBack={() => go({ at: "kinds" })} onUse={() => onUse(view.k.template.id)} onMore={() => go({ at: "start" })} onDrop={() => void drop(view.k.template.id)} />;
  return (
    <div className="tpl" ref={root} data-view={view.at}>
      {/* One file field for every "Upload" button, so a tap opens the phone's own file picker right away. */}
      <input ref={pick} type="file" accept={TPL_ACCEPT} hidden data-tpl-file onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void read({ blob: f, name: f.name });
      }} />
      {body}
    </div>
  );
}

const Back = ({ to, onClick }: { to: string; onClick: () => void }) => (
  <button type="button" className="tpl-back" onClick={onClick}><Ic n="back" s={16} /> {to}</button>
);
const Err = ({ say }: { say: string | null }) => (say ? <p className="tpl-err" role="alert">{say}</p> : null);

/* ---------- what you sell ---------- */

function Kinds({ sell, err, busy, onBack, onShow, onSet, onUpload }: { sell: { kinds: Sell3[]; sent: number; won: number } | null; err: string | null; busy: boolean; onBack: () => void; onShow: (id: string) => void; onSet: (k: TplSells) => void; onUpload: () => void }) {
  return (
    <section className="tpl-one">
      <Back to="Proposals" onClick={onBack} />
      <h1 tabIndex={-1}>{sell && sell.sent ? `You win ${sell.won} of ${sell.sent}.` : "What you sell."}</h1>
      <Err say={err} />
      {!sell ? <div className="tpl-wait" aria-busy="true" /> : (
        <ul className="tpl-kinds">
          {sell.kinds.map((k) => (
            <li key={k.id ?? k.sells} className="tpl-card">
              <div className="tpl-kind-t"><b>{k.name}</b><span>{k.line}</span></div>
              {k.id ? (
                <>
                  {k.sent ? (
                    <div className="tpl-won">
                      <b>Won {k.won} of {k.sent}</b>
                      {k.sent <= 12 ? <span aria-hidden>{Array.from({ length: k.sent }, (_, i) => <i key={i} className={i < k.won ? "on" : ""} />)}</span> : null}
                    </div>
                  ) : null}
                  <button type="button" className="tpl-soft sm" aria-label={`Open ${k.name}`} onClick={() => onShow(k.id!)}>Open</button>
                </>
              ) : (
                <button type="button" className="tpl-soft sm" disabled={busy} aria-label={`Set up ${k.name}`} onClick={() => onSet(k.sells)}>Set up</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="tpl-soft wide" onClick={onUpload}><Ic n="plus" s={18} /> Add one that won</button>
    </section>
  );
}

/* ---------- the start ---------- */

function Start({ err, work, back, onBack, onUpload, onFile, onApps, onReady }: { err: string | null; work: boolean; back: string; onBack: () => void; onUpload: () => void; onFile: (f: File_) => void; onApps: () => void; onReady: () => void }) {
  const [over, setOver] = useState(false);
  return (
    <section
      className="tpl-one"
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault(), setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile({ blob: f, name: f.name });
      }}
    >
      <Back to={back} onClick={onBack} />
      <h1 tabIndex={-1}>Show Merlin a proposal that won.</h1>
      <Err say={err} />
      <div className="tpl-ways">
        <button type="button" className={`tpl-way${over ? " over" : ""}`} data-way="upload" onClick={onUpload}>
          <span className="tpl-ic" aria-hidden><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V5M7 9.500L12 4.500l5 5M5 19.500h14" /></svg></span>
          <span className="tpl-way-t"><b>{err ? "Pick another file" : "Upload it"}</b><span>PDF, Word or slides</span></span>
          <Ic n="chev" s={18} />
        </button>
        <button type="button" className="tpl-way" data-way="apps" onClick={onApps}>
          <span className="tpl-ic" aria-hidden><BrandLogo brand="claude" size={20} named /><BrandLogo brand="chatgpt" size={20} named /></span>
          <span className="tpl-way-t"><b>Ask Claude or ChatGPT</b><span>If that&apos;s where you wrote it</span></span>
          <Ic n="chev" s={18} />
        </button>
        <button type="button" className="tpl-way" data-way="ready" onClick={onReady}>
          <span className="tpl-ic" aria-hidden><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v14H4zM4 10h16M9 10v9" /></svg></span>
          <span className="tpl-way-t"><b>Use one of Merlin&apos;s</b><span>{work ? "6 kinds, filled with your work" : "6 kinds, ready to use"}</span></span>
          <Ic n="chev" s={18} />
        </button>
      </div>
      <div className="tpl-note"><span>Merlin keeps your words and takes out the client&apos;s name and numbers.</span></div>
      <HowThis>Merlin reads the file on its own server and never saves it. If Merlin has a question for you, it remembers the words until you answer, 5 minutes at most. Nothing is sent anywhere unless you say yes. You check every section before anything is saved, and only you can see what is kept.</HowThis>
    </section>
  );
}

function Apps({ onBack, onUpload, onRead }: { onBack: () => void; onUpload: () => void; onRead: (t: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState("");
  const words = useRef<HTMLParagraphElement | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ASK);
      setCopied(true);
    } catch {
      // The browser said no: the words are selected, so the member can copy them.
      if (words.current) window.getSelection()?.selectAllChildren(words.current);
    }
  };
  return (
    <section className="tpl-one">
      <Back to="Back" onClick={onBack} />
      <h1 tabIndex={-1}>Ask Claude or ChatGPT for it.</h1>
      <div className="tpl-card tpl-step">
        <span className="tpl-lab">1. Copy these words</span>
        <p ref={words} className="tpl-say">{ASK}</p>
        <button type="button" className={copied ? "tpl-soft wide" : "tpl-go wide"} onClick={() => void copy()}><Ic n={copied ? "check" : "copy"} s={18} /> {copied ? "Copied" : "Copy the words"}</button>
        <div className="tpl-two">
          <a className="tpl-soft" href={NEW_CHAT.claude} target="_blank" rel="noreferrer"><BrandLogo brand="claude" size={18} named /> Open Claude</a>
          <a className="tpl-soft" href={NEW_CHAT.chatgpt} target="_blank" rel="noreferrer"><BrandLogo brand="chatgpt" size={18} named /> Open ChatGPT</a>
        </div>
      </div>
      <div className="tpl-card tpl-step">
        <label className="tpl-lab" htmlFor="tpl-paste">2. Paste the answer here</label>
        <textarea id="tpl-paste" className="tpl-paste" rows={6} maxLength={400_000} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className={text.trim().length > 200 ? "tpl-go wide" : "tpl-soft wide"} disabled={text.trim().length < 200} onClick={() => onRead(text)}>Read it</button>
        <button type="button" className="tpl-link" onClick={onUpload}>Upload a file instead</button>
      </div>
    </section>
  );
}

function Ready({ err, busy, onBack, onPick }: { err: string | null; busy: boolean; onBack: () => void; onPick: (k: TplSells) => void }) {
  return (
    <section className="tpl-one">
      <Back to="Back" onClick={onBack} />
      <h1 tabIndex={-1}>Which one do you sell?</h1>
      <Err say={err} />
      <div className="tpl-ways">
        {TPL_SELLS.map((k) => (
          <button key={k} type="button" className="tpl-way thin" data-kind={k} disabled={busy} onClick={() => onPick(k)}>
            <span className="tpl-way-t"><b>{SELLS_NAME[k]}</b><span>{KIND_LINE[k]}</span></span>
            <Ic n="chev" s={18} />
          </button>
        ))}
      </div>
    </section>
  );
}
const KIND_LINE: Record<TplSells, string> = { retainer: "The same fee every month", audit: "An audit, then a monthly fee", project: "One price for one job", advisory: "A few hours a month", cover: "Until they hire", sprint: "90 days on one goal" };

function Reading() {
  return (
    <section className="tpl-one" aria-busy="true">
      <h1 tabIndex={-1}>Reading your proposal.</h1>
      <div className="tpl-card tpl-reading" role="status" aria-label="Reading your proposal">
        {[88, 72, 94, 60, 82, 40].map((w, i) => <i key={i} style={{ width: `${w}%`, animationDelay: `${i * 0.12}s` }} />)}
      </div>
    </section>
  );
}

function Who({ ask, err, busy, onBack, onPick }: { ask: string[]; err: string | null; busy: boolean; onBack: () => void; onPick: (name: string) => void }) {
  return (
    <section className="tpl-one" aria-busy={busy}>
      <Back to="Back" onClick={onBack} />
      <h1 tabIndex={-1}>Who was this for?</h1>
      <p className="tpl-line">Merlin takes their name out of every line.</p>
      <Err say={err} />
      <div className="tpl-ways">
        {ask.map((n) => <button key={n} type="button" className="tpl-way thin" data-tpl-who disabled={busy} onClick={() => onPick(n)}><span className="tpl-way-t"><b>{n}</b></span><Ic n="chev" s={18} /></button>)}
      </div>
      <button type="button" className="tpl-soft wide" data-tpl-who="none" disabled={busy} onClick={() => onPick("")}>None of these</button>
    </section>
  );
}

/** Asked only when the file leaves it open. A price nobody confirmed is never shown as theirs. */
function WhichPrice({ sells, prices, onBack, onSay }: { sells: TplSells; prices: PriceTap[]; onBack: () => void; onSay: (sells: TplSells, price: PriceRead | null, packs?: TplPack[]) => void }) {
  const [none, setNone] = useState(!prices.length);
  const [add, setAdd] = useState(false);
  /** The words around it, when they say more than the button does. */
  const hint = (p: PriceTap) => {
    const said = new Set(`${p.say} it is the a an by for my our your we i you price fee cost costs`.toLowerCase().split(/[^\p{L}\d]+/u));
    return p.line.toLowerCase().split(/[^\p{L}\d]+/u).some((w) => /\p{L}{3}/u.test(w) && !said.has(w)) ? p.line : "";
  };
  const packs = prices.flatMap((p) => (p.pack ? [p.pack] : []));
  return (
    <section className="tpl-one">
      <Back to="Back" onClick={() => (none && prices.length ? setNone(false) : onBack())} />
      <h1 tabIndex={-1}>{none ? "What do you charge?" : prices.length > 1 ? "Which one is your price?" : "Is this your price?"}</h1>
      {none && !prices.length ? <p className="tpl-line">Merlin found no price in your file.</p> : null}
      {none ? (
        <div className="tpl-stack">
          <button type="button" className="tpl-go wide" data-tpl-price="add" onClick={() => setAdd(true)}>Add my price</button>
          <button type="button" className="tpl-soft wide" data-tpl-price="blank" onClick={() => onSay(sells, null)}>Leave it blank</button>
        </div>
      ) : (
        <>
          <div className="tpl-ways">
            {prices.map((p, i) => <button key={i} type="button" className="tpl-way thin" data-tpl-price={i + 1} onClick={() => onSay(kindFor(p.price, sells), p.price)}><span className="tpl-way-t"><b>{p.say}</b>{hint(p) ? <span>{hint(p)}</span> : null}</span><Ic n="chev" s={18} /></button>)}
          </div>
          {packs.length > 1 && packs.length === prices.length ? <button type="button" className="tpl-soft wide" data-tpl-price="packs" onClick={() => onSay(sells, null, packs)}>My client picks one</button> : null}
          <button type="button" className="tpl-soft wide" data-tpl-price="none" onClick={() => setNone(true)}>{prices.length > 1 ? "None of these" : "No, it isn't"}</button>
        </>
      )}
      {add ? <PriceSheet sells={sells} price={null} onClose={() => setAdd(false)} onDone={onSay} /> : null}
    </section>
  );
}

/** Asked once, before anyone but Merlin sees the words. */
function Agree({ q, err, busy, onBack, onSay }: { q: NonNullable<TemplateCheck["agree"]>; err: string | null; busy: boolean; onBack: () => void; onSay: (say: "yes" | "no") => void }) {
  return (
    <section className="tpl-one" aria-busy={busy}>
      <Back to="Back" onClick={onBack} />
      <span className="tpl-lab">{q.tab}</span>
      <h1 tabIndex={-1}>{q.title}</h1>
      <p className="tpl-line">{q.line}</p>
      <Err say={err} />
      <div className="tpl-stack">
        <button type="button" className="tpl-go wide" data-tpl-say="yes" disabled={busy} onClick={() => onSay("yes")}>{q.yes}</button>
        <button type="button" className="tpl-soft wide" data-tpl-say="no" disabled={busy} onClick={() => onSay("no")}>{q.no}</button>
      </div>
      <HowThis>{q.more}</HowThis>
    </section>
  );
}

/* ---------- the check ---------- */

/** Words with their blanks drawn as blanks: "a call each Friday with [who you work with]". */
const BLANK: Record<string, string> = { "[client]": "client", "[client contact]": "their contact", "[contact]": "contact", "[date]": "date", "[amount]": "price", "[name]": "name", "[number]": "number", "[your tool]": "your tool", "[place]": "place", "[detail]": "detail" };
/** The same in a label nobody sees, only hears. */
const spoken = (t: string) => t.replace(/\[[^\]]+\]/g, (m) => BLANK[m] ?? m);
const Say = ({ t }: { t: string }) => <>{t.split(/(\[(?:client contact|client|contact|date|amount|name|number|your tool|place|detail)\])/).map((x, i) => (BLANK[x] ? <i key={i} className="tpl-blank">{BLANK[x]}</i> : x))}</>;
type Gone_ = CheckRow["gone"][number];
/** A line that came out, with its names back in the blanks. */
const withNames = (g: Gone_) => {
  let i = 0;
  return g.text.replace(/\[name\]/g, (m) => g.names[i++] ?? m);
};
/** A line with the word that may be about the old client marked in it. */
const Marked = ({ t, word }: { t: string; word: string }) => {
  const i = t.indexOf(word);
  return i < 0 ? <Say t={t} /> : <><Say t={t.slice(0, i)} /><mark className="tpl-mark">{word}</mark><Say t={t.slice(i + word.length)} /></>;
};
/** Rows of a table read as "label: words". */
const flat = (t: string) => t.replace(/ \| /g, ": ");

/** One line on the check screen. A tap takes it out, and Undo stands where the thumb already is. `hook` tells the tap that is meant from any other. */
interface Item { id: string; p: number; text: string; out: boolean; head?: boolean; word?: string; /** Out because every line under it is. */ follows?: boolean; flip: () => void }
function TapLine({ x, theirs, title, onSeen }: { x: Item; theirs: string; title?: string; onSeen?: () => void }) {
  const ref = useRef<HTMLLIElement | null>(null);
  const tapped = useRef(false);
  const seen = useRef(onSeen);
  useEffect(() => void (seen.current = onSeen));
  // The button they tapped is gone: the one in its place takes the focus, so a keyboard can undo at once.
  useLayoutEffect(() => {
    if (tapped.current) ref.current?.querySelector("button")?.focus({ preventScroll: true });
    tapped.current = false;
  }, [x.out]);
  const doubted = !!x.word;
  useEffect(() => {
    if (!doubted || !ref.current || !seen.current) return;
    const o = new IntersectionObserver((e) => e.some((y) => y.isIntersecting) && seen.current?.(), { rootMargin: "0px 0px -90px 0px", threshold: 0.9 });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [doubted]);
  const flip = () => ((tapped.current = true), x.flip());
  const words = x.word && !x.out ? <Marked t={flat(x.text)} word={x.word} /> : <Say t={flat(x.text)} />;
  return (
    <li ref={ref} className={`tpl-tap${x.out ? " out" : x.word ? " doubt" : ""}${x.head ? " head" : ""}`}>
      {x.out ? (
        <>
          <span>{title ? <small className="of"><Say t={title} /></small> : null}<s>{words}</s><small>Taken out</small></span>
          {x.follows ? null : <button type="button" className="tpl-soft sm" data-tpl-undo aria-label={`Undo: put back ${spoken(x.text).slice(0, 80)}`} onClick={flip}>Undo</button>}
        </>
      ) : (
        <button type="button" className="t" data-tpl-strike onClick={flip}>
          <span>{title ? <small className="of"><Say t={title} /></small> : null}<span className="sr-only">Take out: </span>{words}{x.word ? <small>May be about {theirs}</small> : null}</span>
          <Ic n="x" s={16} />
        </button>
      )}
    </li>
  );
}
/** Open from the start: every section with a line Merlin doubts, else the first short one of their own words. */
function firstOpen(c: TemplateCheck): number[] {
  // Nobody but Merlin read it: every line that stays is on the screen.
  if (c.alone) return c.rows.flatMap((r, i) => ((r.from === "yours" || r.price) && r.lines?.length ? [i] : []));
  const yours = c.rows.flatMap((r, i) => (r.from === "yours" && r.lines?.length ? [i] : []));
  const doubted = yours.filter((i) => c.rows[i].doubt?.length);
  return doubted.length ? doubted : yours.filter((i) => c.rows[i].lines!.length <= FIRST_ROWS).slice(0, 1);
}

function Check({ c, said, err, busy, onBack, onKeep }: { c: TemplateCheck; said?: Said; err: string | null; busy: boolean; onBack: () => void; onKeep: (changes: Record<string, unknown>) => void }) {
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(() => firstOpen(c));
  const [all, setAll] = useState(() => !!c.alone || open.some((i) => i >= FIRST_ROWS));
  const [allNames, setAllNames] = useState(false);
  const [from, setFrom] = useState<Record<number, "yours" | "new">>({});
  const [off, setOff] = useState<number[]>([]);
  const [back, setBack] = useState<string[]>([]);
  const [drop, setDrop] = useState<string[]>([]);
  const [sells, setSells] = useState<TplSells>(said?.sells ?? c.sells);
  const [price, setPrice] = useState<PriceRead | null>(said ? said.price : c.price);
  const [packs, setPacks] = useState<TplPack[]>(said?.packs ?? c.packs);
  /** Lines put back by a tap ("part:line"), and those of them taken out again. */
  const [kept, setKept] = useState<string[]>([]);
  const [again, setAgain] = useState<string[]>([]);
  /** Lines of theirs taken out ("part:line:sentence"), and every line they ever took out here, for the list of what is out. */
  const [cut, setCut] = useState<string[]>([]);
  const [ever, setEver] = useState<string[]>([]);
  const [heard, setHeard] = useState("");
  /** The doubted lines that were on the screen. One that never was is shown before anything is saved. */
  const seen = useRef(new Set<string>());
  const [allOut, setAllOut] = useState(false);
  const [see, setSee] = useState<null | "price" | "packs" | "out" | "stories" | "last">(null);
  const mine = c.source === "merlin" ? "Merlin's words" : c.alone ? "Check it" : "Your words";
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  // A line goes back when each name in it is theirs. A line without one goes back when they say so.
  const byName = (g: Gone_) => g.names.length > 0 && g.names.every((n) => back.includes(n));
  const wasBack = (g: Gone_, p: number) => g.l !== undefined && (byName(g) || kept.includes(`${p}:${g.l}`));
  const isBack = (g: Gone_, p: number) => wasBack(g, p) && !again.includes(`${p}:${g.l}`);
  // Every line of a part may have come out for one name: said to be theirs, it is their part again.
  const fromOf = (i: number): CheckRow["from"] => from[i] ?? (c.rows[i].from === "new" && !c.rows[i].price && c.rows[i].gone.some((g) => wasBack(g, i)) ? "yours" : c.rows[i].from);
  const keepsWords = (i: number) => fromOf(i) === "yours" || !!c.rows[i].price;
  const flipCut = (id: string) => (setHeard(cut.includes(id) ? "Line put back" : "Line taken out"), setCut(flip(cut, id)), setEver([...new Set([...ever, id])]));
  /** A part's lines as they stand: its own, and those put back, each where it stood. */
  const itemsOf = (p: number): Item[] => {
    const r = c.rows[p];
    if (!keepsWords(p)) return [];
    const own = (r.lines ?? []).map((l) => {
      const id = `${p}:${l.at}:${l.s ?? ""}`;
      const d = (r.doubt ?? []).find((x) => x.at === l.at && (l.s === undefined || x.s === undefined || x.s === l.s));
      return { at: l.at, s: l.s ?? 0, x: { id, p, text: l.text, out: cut.includes(id), flip: () => flipCut(id), ...(l.head ? { head: true } : {}), ...(d ? { word: d.word } : {}) } as Item };
    });
    const put = r.gone.filter((g) => wasBack(g, p)).map((g) => ({ at: g.at ?? 9999, s: (g.s ?? -1) - 0.5, x: { id: `${p}:g${g.l}`, p, text: withNames(g), out: !isBack(g, p), flip: () => keepLine(g, p) } as Item }));
    const list = [...own, ...put].sort((a, b) => a.at - b.at || a.s - b.s).map((y) => y.x);
    // A small heading whose every line is out goes with them.
    list.forEach((x, i) => {
      if (!x.head || x.out) return;
      const next = list.findIndex((y, k) => k > i && y.head);
      const under = list.slice(i + 1, next < 0 ? undefined : next);
      if (under.length && under.every((y) => y.out)) (x.out = true), (x.follows = true);
    });
    return list;
  };
  const pill = (i: number) => {
    const r = c.rows[i];
    if (r.price) return price || packs.length ? "Your price" : "New each time";
    const f = fromOf(i);
    if (f === "yours") return itemsOf(i).every((x) => x.out) ? "New each time" : mine;
    return f === "match" ? "Best match" : f === "sign" ? "Signed online" : "New each time";
  };
  const tone = (i: number) => (pill(i) === "New each time" || (c.alone && pill(i) === mine) ? "new" : fromOf(i));
  const canTurn = (i: number) => c.rows[i].from === "yours" || !!c.rows[i].spare || fromOf(i) === "yours";
  const turn = (i: number) => setFrom({ ...from, [i]: fromOf(i) === "yours" ? "new" : "yours" });
  // What a package holds is in the package, when the client picks one.
  const out = c.rows.flatMap((r, p) => r.gone.filter((g) => !(g.pack && packs.length)).map((g) => ({ p, g, in: isBack(g, p) })));
  /** "Keep this line": as it was, with the names in it. A line without names goes back with its blanks. */
  const keepLine = (g: Gone_, p: number) => {
    const id = `${p}:${g.l}`;
    setHeard(isBack(g, p) ? "Line taken out" : "Line put back");
    if (isBack(g, p)) return setAgain([...again, id]);
    setAgain(again.filter((x) => x !== id));
    if (wasBack(g, p)) return;
    if (!g.names.length) setKept([...kept, id]);
    else setBack([...new Set([...back, ...g.names])]);
  };
  // Names Merlin could not place are out until the member says they are theirs. Names it left in can still come out.
  const unsure = new Map<string, string>();
  out.forEach(({ g }) => g.l !== undefined && g.names.forEach((n) => unsure.has(n) || unsure.set(n, spoken(withNames(g)))));
  const lines = c.rows.flatMap((r) => r.body.split("\n"));
  const names = [
    ...[...unsure].map(([name, line]) => ({ name, line, in: back.includes(name), flip: () => setBack(back.includes(name) ? back.filter((x) => x !== name) : [...back, name]) })),
    ...c.still.filter((n) => !unsure.has(n)).map((name) => ({ name, line: (lines.find((l) => l.includes(name)) ?? name).replace(/^(?:## |- )/, ""), in: !drop.includes(name), flip: () => setDrop(drop.includes(name) ? drop.filter((x) => x !== name) : [...drop, name]) })),
  ];
  /** Everything that is out, section by section: what Merlin took, then what they took. */
  const allTaken = c.rows.flatMap((r, p) => [
    ...out.filter((x) => x.p === p).map(({ g, in: isIn }) => ({ id: `${p}:g${g.l ?? g.text}`, p, text: withNames(g), out: !isIn, can: g.l !== undefined, flip: () => keepLine(g, p) })),
    ...itemsOf(p).filter((x) => ever.includes(x.id)).map((x) => ({ ...x, can: true })),
  ]);
  const cutNow = c.rows.flatMap((r, p) => itemsOf(p)).filter((x) => !x.id.includes(":g") && cut.includes(x.id)).length;
  const outNow = allTaken.filter((x) => x.out).length;
  const takenSay = c.taken ? [c.taken, cutNow ? `${cutNow} ${cutNow === 1 ? "line" : "lines"}` : ""].filter(Boolean).join(", ") : `${outNow} ${outNow === 1 ? "line" : "lines"}`;
  // Lines of theirs with a word in them that may be about the old client. Merlin can't tell, so the member reads them once more.
  const doubts = c.rows.flatMap((r, p) => (off.includes(p) ? [] : itemsOf(p).filter((x) => x.word)));
  const [last, setLast] = useState<string[]>([]);
  const theirs = c.client ?? "your old client";
  const rows = c.rows.map((r, i) => ({ r, i }));
  const shown = all || edit ? rows : rows.slice(0, FIRST_ROWS);
  const looks = () => {
    const missed = doubts.filter((x) => !x.out && !seen.current.has(x.id)).map((x) => x.id);
    if (!missed.length) return save();
    missed.forEach((id) => seen.current.add(id));
    setLast(missed);
    setSee("last");
  };
  const save = () =>
    onKeep({
      ...(sells !== c.sells ? { sells } : {}),
      ...(c.asksPrice || price !== c.price || packs !== c.packs ? { price, packs } : {}),
      // A part that is theirs again by a line put back says so, or its other lines would be written new.
      from: { ...Object.fromEntries(c.rows.flatMap((r, i) => (fromOf(i) !== r.from ? [[i, fromOf(i)]] : []))), ...from },
      off,
      back: out.filter((x) => x.in).map(({ p, g }) => ({ p, l: g.l, names: g.names })),
      cut: c.rows.flatMap((r, p) => (keepsWords(p) ? (r.lines ?? []) : []).filter((l) => cut.includes(`${p}:${l.at}:${l.s ?? ""}`)).map((l) => ({ p, at: l.at, ...(l.s === undefined ? {} : { s: l.s }) }))),
      drop,
    });
  const hint = open.find((i) => shown.some((x) => x.i === i) && !off.includes(i) && itemsOf(i).length);
  /** What an open section holds: its lines to tap, or one sentence on where its words come from. */
  const section = (i: number) => {
    const list = off.includes(i) ? [] : itemsOf(i);
    const f = fromOf(i);
    return (
      <div className="tpl-in">
        {list.length ? (
          <>
            {hint === i ? <p>Tap a line to take it out.</p> : null}
            <ul className="tpl-taps">{list.map((x) => <TapLine key={x.id} x={x} theirs={theirs} onSeen={() => void seen.current.add(x.id)} />)}</ul>
          </>
        ) : <p>{off.includes(i) ? "Not in this template." : c.rows[i].price ? "Your price goes here." : f === "match" ? "Merlin picks the case studies that fit each new client." : f === "sign" ? "Your client signs on the page." : c.rows[i].long ? "Too long to keep, so it is written new for each client." : "Written new for each client, so nothing from this one is kept."}</p>}
        {f === "new" && c.rows[i].spare && !off.includes(i) ? <button type="button" className="tpl-soft sm" onClick={() => turn(i)}>Keep {c.source === "merlin" ? "Merlin's" : "your"} words</button> : null}
      </div>
    );
  };
  return (
    <section className="tpl-one tpl-check">
      <Back to="Back" onClick={onBack} />
      <h1 tabIndex={-1}>{edit ? "Tap a section to change it." : "Is this how you sell?"}</h1>
      {c.alone && !edit ? (
        <div className="tpl-card tpl-alone" data-tpl-alone>
          <span className="tpl-lab">Read without Anthropic</span>
          <h2>Check every line before you save it</h2>
          <p>The old client&rsquo;s name, dates or prices may still be in it.</p>
        </div>
      ) : null}
      <div className="tpl-cols">
        {/* What they charge comes first: nobody says "Looks right" to a price they have not seen. */}
        <div className="tpl-card tpl-facts tpl-top">
          <button type="button" data-tpl-charge onClick={() => setSee(packs.length ? "packs" : "price")}><span><small>You charge</small>{packs.length ? packs.map((p) => <b key={p.name}>{p.name}, {choiceWords(p.price)}</b>) : <b>{priceWords(price) || "Not set yet"}</b>}</span><em>{price || packs.length ? "Change" : "Add"}</em></button>
          {signIn({ price, packs }) ? <p className="tpl-dollars" data-tpl-dollars>New proposals are in dollars and will ask for your price.</p> : null}
        </div>
        <div className="tpl-card tpl-rows">
          <ul>
            {shown.map(({ r, i }) => (
              <li key={i} className={off.includes(i) ? "off" : ""} data-from={fromOf(i)}>
                {edit ? (
                  <>
                    <span className="tpl-row-t"><Say t={r.title} /></span>
                    {off.includes(i) ? null : canTurn(i) ? (
                      <button type="button" className={`tpl-pill turn ${tone(i)}`} aria-label={`${spoken(r.title)}: ${pill(i)}. Change`} onClick={() => turn(i)}>{pill(i)} <Ic n="chev" s={14} /></button>
                    ) : <span className={`tpl-pill ${tone(i)}`}>{pill(i)}</span>}
                    <button type="button" className="tpl-x" aria-label={off.includes(i) ? `Put ${spoken(r.title)} back` : `Leave ${spoken(r.title)} out`} onClick={() => setOff(off.includes(i) ? off.filter((x) => x !== i) : [...off, i])}>{off.includes(i) ? "Put back" : <Ic n="x" s={16} />}</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="tpl-row" aria-expanded={open.includes(i)} onClick={() => setOpen(open.includes(i) ? open.filter((x) => x !== i) : [...open, i])}>
                      <span className="tpl-row-t"><Say t={r.title} /></span>
                      <span className={`tpl-pill ${off.includes(i) ? "" : tone(i)}`}>{off.includes(i) ? "Left out" : pill(i)}</span>
                      <Ic n="chev" s={16} />
                    </button>
                    {open.includes(i) ? section(i) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
          {rows.length > shown.length ? <button type="button" className="tpl-link" onClick={() => setAll(true)}>See all {rows.length}</button> : null}
        </div>
        <div className="tpl-side">
          {names.length ? (
            <div className="tpl-card tpl-names">
              <h2>Which names are yours to keep?</h2>
              <ul>
                {(allNames ? names : names.slice(0, FIRST_NAMES)).map((n) => (
                  <li key={n.name}>
                    <span><b>{n.name}</b><small>{n.line === n.name ? "" : n.line}</small></span>
                    <button type="button" role="switch" aria-checked={n.in} aria-label={`Keep ${n.name}`} className="tpl-switch" onClick={n.flip}><i /><span aria-hidden>{n.in ? "Kept" : "Out"}</span></button>
                  </li>
                ))}
              </ul>
              {!allNames && names.length > FIRST_NAMES ? <button type="button" className="tpl-link" onClick={() => setAllNames(true)}>See all {names.length}</button> : null}
            </div>
          ) : null}
          {c.taken || allTaken.length || c.stories.length ? <div className="tpl-card tpl-facts">
            {c.taken || allTaken.length ? <button type="button" data-tpl-out onClick={() => setSee("out")}><span><small>Taken out</small><b>{takenSay}</b></span><em>See</em></button> : null}
            {c.stories.length ? <button type="button" onClick={() => setSee("stories")}><span><small>{c.bank ? "For your Evidence Bank" : "Stories Merlin found"}</small><b>{c.stories.length} {c.stories.length === 1 ? "story" : "stories"}</b></span><em>See</em></button> : null}
          </div> : null}
        </div>
      </div>
      <div className="tpl-foot">
        {/* Beside the button they tapped: at the top of a long page nobody would see it. */}
        <Err say={err} />
        {edit ? (
          <button type="button" className="tpl-go" onClick={() => setEdit(false)}>Done</button>
        ) : (
          <>
            <button type="button" className="tpl-soft" onClick={() => setEdit(true)}>Change</button>
            <button type="button" className="tpl-go" data-tpl-keep disabled={busy} onClick={looks}>{busy ? "Saving" : c.alone ? "I checked it all" : "Looks right"}</button>
          </>
        )}
      </div>
      {see === "price" ? <PriceSheet sells={sells} price={price} onClose={() => setSee(null)} onDone={(s, p) => (setSells(s), setPrice(p), setPacks([]), setSee(null))} /> : null}
      {see === "packs" ? <PacksSheet packs={packs} onClose={() => setSee(null)} onOne={() => setSee("price")} onDone={(l) => (setPacks(l.length > 1 ? l : []), setPrice((l.length > 1 ? l.find((p) => p.pick) : l[0])?.price ?? null), setSee(null))} /> : null}
      <p className="sr-only" role="status">{heard}</p>
      {see === "last" ? (
        <Sheet
          title={last.length === 1 ? "Read this line once more" : `Read these ${last.length} lines once more`}
          onClose={() => setSee(null)}
          foot={<button type="button" className="tpl-go wide" data-tpl-save disabled={busy} onClick={save}>{busy ? "Saving" : "Save it"}</button>}
        >
          <Err say={err} />
          <ul className="tpl-taps">{doubts.filter((x) => last.includes(x.id)).map((x) => <TapLine key={x.id} x={x} theirs={theirs} title={c.rows[x.p].title} />)}</ul>
        </Sheet>
      ) : null}
      {see === "out" ? (
        <Sheet title="Taken out" onClose={() => setSee(null)}>
          {c.client && !c.alone ? <p>Every {c.client} name, price and date is out of your words.</p> : null}
          {allTaken.length ? (
            <ul className="tpl-lines">
              {(allOut ? allTaken : allTaken.slice(0, FIRST_OUT)).map((x, i, l) => (
                <li key={x.id} className={x.out ? "out" : ""}>
                  <span>{i && l[i - 1].p === x.p ? null : <small><Say t={c.rows[x.p].title} /></small>}<Say t={flat(x.text)} /></span>
                  {!x.can || off.includes(x.p) ? null : <button type="button" className="tpl-soft sm" data-tpl-line aria-pressed={!x.out} onClick={x.flip}>{x.out ? "Keep this line" : "Take it out"}</button>}
                </li>
              ))}
            </ul>
          ) : null}
          {!allOut && allTaken.length > FIRST_OUT ? <button type="button" className="tpl-link" onClick={() => setAllOut(true)}>See all {allTaken.length}</button> : null}
        </Sheet>
      ) : null}
      {see === "stories" ? (
        <Sheet title={c.bank ? "For your Evidence Bank" : "Stories Merlin found"} onClose={() => setSee(null)}>
          <p>{c.bank ? "Saved as private drafts when you save the template." : "Evidence Bank is on the Close plan, so these are not saved."}</p>
          <ul className="tpl-list">{c.stories.map((s) => <li key={s}>{s}</li>)}</ul>
        </Sheet>
      ) : null}
    </section>
  );
}

function Sheet({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayer(ref, { onEscape: onClose });
  return (
    <div className="tpl-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tpl-sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="tpl-sheet-h"><h2>{title}</h2><button type="button" className="tpl-x" aria-label="Close" onClick={onClose}><Ic n="x" s={18} /></button></div>
        <div className="tpl-sheet-b">{children}</div>
        {foot ? <div className="tpl-sheet-f">{foot}</div> : null}
      </div>
    </div>
  );
}

const STEP: Record<Billed, number> = { monthly: 500, quarterly: 1000, weekly: 250, daily: 50, hourly: 5, yearly: 5000, total: 500 };
const BILLED_CHIP: Record<Billed, string> = { monthly: "Month", quarterly: "Quarter", weekly: "Week", daily: "Day", hourly: "Hour", yearly: "Year", total: "One price" };
const USUAL: Record<TplSells, Billed> = { retainer: "monthly", audit: "monthly", project: "total", advisory: "hourly", cover: "monthly", sprint: "total" };
/** What they sell and what it costs, all by tapping. The amount can be typed too. */
function PriceSheet({ sells, price, onClose, onDone }: { sells: TplSells; price: PriceRead | null; onClose: () => void; onDone: (s: TplSells, p: PriceRead | null) => void }) {
  const was = billedBy(price);
  const [kind, setKind] = useState<TplSells>(sells);
  const [by, setBy] = useState<Billed>(was ?? USUAL[sells]);
  // Each way of billing keeps its own amount: a look at "Day" never turns a month's fee into a day's.
  const [all, setAll] = useState<Partial<Record<Billed, number>>>(() => Object.fromEntries(BILLED.map((b) => [b, price?.[b] ?? 0])));
  const [first, setFirst] = useState<number>(price?.first?.amount ?? 0);
  const [months, setMonths] = useState<number>(price?.months ?? 0);
  const [hours, setHours] = useState<number>(price?.hours ?? 0);
  const [days, setDays] = useState<number>(price?.days ?? 0);
  const amt = all[by] ?? 0;
  /** "$9,000 a month for 3 months, then $4,000": both amounts can change. */
  const steps = kind !== "audit" && by === "monthly" && price?.first && !price.first.once ? price.first.months : 0;
  const apart = by !== "total" && !steps && (kind === "audit" || !!price?.first?.once);
  const pick = (k: TplSells) => (setKind(k), setBy(k === sells && was ? was : USUAL[k]));
  const done = () => {
    // Nothing touched: what the file says it comes to still holds.
    if (price && by === was && amt === (price[by] ?? 0) && first === (price.first?.amount ?? 0) && months === (price.months ?? 0) && hours === (price.hours ?? 0) && days === (price.days ?? 0) && (apart || steps || !price.first)) return onDone(kind, price);
    const p: PriceRead = {
      ...(price?.sign ? { sign: price.sign } : {}),
      ...(price?.share ? { share: price.share } : {}),
      ...(price?.renews && by !== "total" ? { renews: price.renews } : {}),
      ...(amt ? { [by]: amt } : {}),
      ...(first && steps ? { first: { amount: first, months: steps } } : first && apart ? { first: { amount: first, months: 1, once: true as const } } : {}),
      ...(by === "hourly" && hours ? { hours } : {}),
      ...(by === "daily" && days ? { days, ...(amt ? { total: amt * days } : {}) } : {}),
      ...(by !== "hourly" && by !== "daily" && months ? { months } : {}),
    };
    onDone(kind, amt || p.first ? p : null);
  };
  return (
    <Sheet title="What do you charge?" onClose={onClose} foot={<button type="button" className="tpl-go wide" onClick={done}>Use this price</button>}>
      <div className="tpl-chips" role="radiogroup" aria-label="What you sell">
        {TPL_SELLS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => pick(k)}>{SELLS_NAME[k]}</button>)}
      </div>
      <div className="tpl-pick by" role="radiogroup" aria-label="How you bill">
        <span>Billed by</span>
        <div>{BILLED.map((b) => <button key={b} type="button" role="radio" aria-checked={by === b} onClick={() => setBy(b)}>{BILLED_CHIP[b]}</button>)}</div>
      </div>
      {apart ? <Amount label={kind === "audit" ? "The audit" : "Set-up, once"} v={first} set={setFirst} step={500} sign={price?.sign} /> : steps ? <Amount label={steps === 1 ? "The first month" : `The first ${steps} months`} v={first} set={setFirst} step={500} sign={price?.sign} /> : null}
      <Amount label={by === "total" ? "The whole price" : `${apart || steps ? "Then " : ""}${BILLED_SAY[by]}`.replace(/^./, (x) => x.toUpperCase())} v={amt} set={(v) => setAll({ ...all, [by]: v })} step={STEP[by]} sign={price?.sign} />
      {by === "hourly" ? <Pick label="Hours a month" all={[5, 10, 20, 40]} v={hours} set={setHours} none="As needed" /> : by === "daily" ? <Pick label="Days in all" all={[5, 10, 20, 40]} v={days} set={setDays} none="As needed" /> : <Pick label="For how long" all={by === "total" ? [1, 2, 3, 6] : [3, 6, 9, 12]} v={months} set={setMonths} none="No end" unit="months" />}
    </Sheet>
  );
}
/** Two or three packages, each with its own price. One left is one price. */
function PacksSheet({ packs, onClose, onOne, onDone }: { packs: TplPack[]; onClose: () => void; onOne: () => void; onDone: (l: TplPack[]) => void }) {
  const [list, setList] = useState<TplPack[]>(packs);
  const set = (i: number, by: Billed, v: number) => setList(list.map((p, k) => (k === i ? { ...p, price: { ...p.price, ...(by !== "total" ? { total: undefined, days: undefined, rate: undefined } : {}), [by]: v || undefined } } : p)));
  const ready = list.length > 0 && list.every((p) => billedBy(p.price));
  return (
    <Sheet title="Your packages" onClose={onClose} foot={<button type="button" className="tpl-go wide" disabled={!ready} onClick={() => onDone(list)}>{list.length > 1 ? "Use these prices" : "Use this price"}</button>}>
      {list.map((p, i) => {
        const by = billedBy(packs.find((x) => x.name === p.name)!.price)!;
        return (
          <div key={p.name} className="tpl-pack">
            <Amount label={`${p.name}, ${BILLED_SAY[by]}`} v={p.price[by] ?? 0} set={(v) => set(i, by, v)} step={STEP[by]} sign={p.price.sign} />
            {list.length > 1 ? <button type="button" className="tpl-link" aria-label={`Leave ${p.name} out`} onClick={() => setList(list.filter((_, k) => k !== i))}>Leave it out</button> : null}
          </div>
        );
      })}
      <button type="button" className="tpl-soft wide" onClick={onOne}>Charge one price</button>
    </Sheet>
  );
}
function Amount({ label, v, set, step, sign = "$" }: { label: string; v: number; set: (n: number) => void; step: number; sign?: string }) {
  return (
    <div className="tpl-amt">
      <span id={`amt-${label}`}>{label}</span>
      <div>
        <button type="button" aria-label={`Less, ${label.toLowerCase()}`} disabled={v <= 0} onClick={() => set(Math.max(0, v - step))}>−</button>
        <input inputMode="numeric" aria-labelledby={`amt-${label}`} value={v ? `${sign}${v.toLocaleString("en-US")}` : ""} placeholder={`${sign}0`} onChange={(e) => set(Math.min(10_000_000, Number(e.target.value.replace(/\D/g, "")) || 0))} />
        <button type="button" aria-label={`More, ${label.toLowerCase()}`} onClick={() => set(v + step)}>+</button>
      </div>
    </div>
  );
}
function Pick({ label, all, v, set, none, unit }: { label: string; all: number[]; v: number; set: (n: number) => void; none: string; unit?: string }) {
  const list = v && !all.includes(v) ? [...all, v].sort((a, b) => a - b) : all;
  return (
    <div className="tpl-pick" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div>{[...list, 0].map((n) => <button key={n} type="button" role="radio" aria-checked={v === n} onClick={() => set(n)}>{n ? `${n}${unit ? ` ${n === 1 ? unit.replace(/s$/, "") : unit}` : ""}` : none}</button>)}</div>
    </div>
  );
}

/* ---------- saved ---------- */

function Saved({ k, fresh, err, onBack, onUse, onMore, onDrop }: { k: KeptTemplate; fresh: boolean; err: string | null; onBack: () => void; onUse: () => void; onMore: () => void; onDrop: () => void }) {
  const [sure, setSure] = useState(false);
  const name = k.template.name;
  return (
    <section className="tpl-one">
      <Back to="What you sell" onClick={onBack} />
      <Picture k={k} />
      <h1 tabIndex={-1}>{fresh ? `Your ${name[0].toLowerCase()}${name.slice(1)} is ready.` : `${name}.`}</h1>
      <p className="tpl-line">{fresh && k.stories ? `${k.stories} ${k.stories === 1 ? "story is a draft" : "stories are drafts"} in your Evidence Bank.` : k.priceSay || "Add your price when you write one."}</p>
      <Err say={err} />
      <div className="tpl-stack">
        <button type="button" className="tpl-go wide" onClick={onUse}>Use it now</button>
        {fresh ? <button type="button" className="tpl-soft wide" onClick={onMore}>Add another kind</button> : sure ? (
          <div className="tpl-two"><button type="button" className="tpl-soft" onClick={() => setSure(false)}>Keep it</button><button type="button" className="tpl-soft danger" onClick={onDrop}>Yes, remove it</button></div>
        ) : <button type="button" className="tpl-soft wide" onClick={() => setSure(true)}>Remove it</button>}
      </div>
    </section>
  );
}
/** The page this makes, small: the client page's own code, from the member's own words. */
function Picture({ k }: { k: KeptTemplate }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0);
  const [wide, setWide] = useState(390);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const w = el.clientWidth;
      const page = w < 480 ? 390 : 1000;
      setWide(page), setScale(w / page);
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return (
    <div className="tpl-pic" ref={box} role="img" aria-label={`The first screen of your ${k.template.name.toLowerCase()} proposal`}>
      <div className="tpl-pic-in" inert style={{ width: wide, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}>
        <Page3 c={k.page} pick={{ optionId: null, on: [] }} title={k.template.name} prepared={null} openUntil={null} />
      </div>
    </div>
  );
}
export type { Res };
