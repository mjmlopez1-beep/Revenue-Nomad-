"use client";

/**
 * "Build it with Claude or ChatGPT" (RN_MONEY_BUILD): the member's own one asks who pays them and saves drafts (lib/moneyBuild.ts).
 * Here: the card on the first step, the page with what to say to it, and the drafts as rows of the table, each to be checked. A
 * draft is in no number until Keep. What is changed in its boxes waits here with it, and is saved by that same tap.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sinceDay } from "@/lib/money";
import type { MoneyAnswer, MoneyOp, MoneyPage, SowDraft, TermInput } from "@/lib/moneyTypes";
import { BUILD } from "@/lib/moneyWords";
import { copyText } from "../../../../hooks";
import { openSettings } from "../../../../settings/at";
import { useAppMaybe } from "../../../../shell/pages";
import { useToast } from "../../../../../ui/shared";
import { useMo } from "../nav";
import { Back, Logo, asDollars, fresh } from "../parts";
import { loadMoney, money } from "../store";
import { redrawn } from "./edits";
import { Btn } from "./Home";
import { MONTHLY, NOTICE, Pick, Price, keyOf, sinces, typed, untils, type Typed } from "./Setup";

const Marks = () => (
  <span className="bi-marks" aria-hidden="true">
    <img src="/brands/claude.png" alt="" />
    <img src="/brands/chatgpt.png" alt="" />
  </span>
);

/* ---------- step 1: the card ---------- */

export function BuildCard({ go }: { go: () => void }) {
  return (
    <section className="bi-ask" data-build>
      <Marks />
      <div>
        <h2>{BUILD.title}</h2>
        <small>{BUILD.line}</small>
      </div>
      <Btn lime onClick={go}>
        {BUILD.go}
      </Btn>
    </section>
  );
}

/* ---------- what to say to it ---------- */

type Now = { claude: boolean; chatgpt: boolean; drafts: number; words: string | null; amounts: string | null };
export const NAMES = { claude: "Claude", chatgpt: "ChatGPT" } as const;
/** The logo of the app that sent something, when Merlin knows which it was. */
export const logoOf = (app: string | null): string | null => ((k) => (k ? `/brands/${k}.png` : null))((["claude", "chatgpt"] as const).find((k) => NAMES[k] === app));
const ASK_MS = 5_000;
/** Which one is connected and what it saved so far, asked while the page is looked at: the member is in Claude or ChatGPT meanwhile. */
function useBuild(): Now | null {
  const [now, setNow] = useState<Now | null>(null);
  useEffect(() => {
    let on = true;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/money/build", { cache: "no-store" });
        const j = r.ok ? ((await r.json()) as Now) : null;
        if (on && j) setNow(j);
      } catch {
        // Asked again in a moment.
      }
    };
    void ask();
    const t = setInterval(() => void ask(), ASK_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
  return now;
}

/** The page with what to say. `fill`: from Earned, for one of the two, with the request for amounts by month. */
export function Build({ setup, fill }: { setup?: true; fill?: { app: "claude" | "chatgpt"; year: number } }) {
  const { back, backTo, swap } = useMo();
  const app = useAppMaybe();
  const toast = useToast();
  const now = useBuild();
  const both = fill ? [fill.app] : (["claude", "chatgpt"] as const);
  const on = both.filter((k) => now?.[k]).map((k) => NAMES[k]);
  const say = fill ? BUILD.fillSay(fill.year) : BUILD.say;
  const came = fill ? now?.amounts : now?.words;
  // The table is one screen back when this was opened from it. The page has the drafts before it is shown.
  const check = () => void loadMoney(true).then(() => (fill || backTo === "Your clients" ? back() : swap({ k: "drafts" })));
  const connect = (k: "claude" | "chatgpt") => app && openSettings(app.openPage, "conn", k);
  const copy = async () => {
    const ok = await copyText(say);
    toast(ok ? `Copied. Paste it in ${on.length === 1 ? on[0] : fill ? NAMES[fill.app] : "Claude or ChatGPT"}.` : "Copy didn't work. Select the text and copy it.", !ok);
  };
  return (
    <div className="bi-page bi-build">
      <Back to={backTo} onClick={back} />
      <header className="bi-hd">
        <h1 tabIndex={-1}>{fill ? BUILD.fillHead(NAMES[fill.app]) : BUILD.head}</h1>
      </header>
      {came && (
        <section className="bi-ask draft" role="status">
          <h2>{came}</h2>
          <Btn lime onClick={check}>
            Check them
          </Btn>
        </section>
      )}
      <div className="bi-steps2">
        <section className="bi-card bi-pd">
          <span className="bi-tag calm">Step 1</span>
          <h2>{on.length ? `${on.join(" and ")} ${on.length === 1 ? "is" : "are"} connected` : fill ? `Connect ${NAMES[fill.app]}` : "Connect the one you use"}</h2>
          {on.length < both.length && (
            <div className="bi-act left">
              {!now?.claude && fill?.app !== "chatgpt" && (
                <Btn lime={!on.length && !came} onClick={() => connect("claude")}>
                  <img src="/brands/claude.png" alt="" />
                  Connect Claude
                </Btn>
              )}
              {!now?.chatgpt && fill?.app !== "claude" && (
                <Btn lime={!!fill && !came} onClick={() => connect("chatgpt")}>
                  <img src="/brands/chatgpt.png" alt="" />
                  Connect ChatGPT
                </Btn>
              )}
            </div>
          )}
        </section>
        <section className="bi-card bi-pd">
          <span className="bi-tag calm">Step 2</span>
          <h2>Paste this in {fill ? NAMES[fill.app] : on.length === 1 ? on[0] : "Claude or ChatGPT"}</h2>
          <p className="bi-say">{say}</p>
          <div className="bi-act left">
            <Btn lime={on.length > 0 && !came} onClick={() => void copy()}>
              Copy these words
            </Btn>
          </div>
        </section>
      </div>
      {!fill && (
        <section className="bi-ask plain">
          <h2>No Claude or ChatGPT?</h2>
          <Btn onClick={() => (setup || backTo === "Your clients" ? back() : swap({ k: "add" }))}>Add them yourself</Btn>
        </section>
      )}
    </div>
  );
}

/* ---------- the drafts, in the table ---------- */

/** What was changed in a draft's boxes, by the draft. */
const edits = redrawn(new Map<string, Typed>());
const faceOf = (d: SowDraft) => ({ name: d.name ?? "", short: d.name ?? "", company: null, site: d.site ?? null });
const said = (d: SowDraft): Typed => ({
  amount: d.term.cents ? asDollars(d.term.cents / 100) : undefined,
  until: d.term.until ?? (d.told?.monthly ? MONTHLY : undefined),
  notice: d.term.notice === undefined ? undefined : String(d.term.notice),
  since: d.term.start?.slice(0, 7),
});
/** "Keep": the draft as its boxes read now. */
function keepOf(d: SowDraft, today: string): MoneyOp {
  const x = edits.get(d.id) ?? {};
  const until = x.until ?? said(d).until;
  const since = x.since ?? (x.until ? said(d).since : undefined);
  const set: TermInput = {
    ...(x.amount ? { amount: x.amount } : {}),
    ...(x.until ? { until: x.until === MONTHLY ? null : x.until } : {}),
    ...(x.notice ? { notice: x.notice === "unsure" ? "unsure" : Number(x.notice) } : {}),
    ...(since ? { start: sinceDay(since, { until }, today) } : {}),
  };
  return { op: "keepDraft", id: d.id, ...(Object.keys(set).length ? { set } : {}) };
}
/** What its boxes change in the draft. */
export function editedOf(d: SowDraft, today: string): TermInput | undefined {
  const op = keepOf(d, today);
  return op.op === "keepDraft" ? op.set : undefined;
}
/** Kept: what has no price yet is in its row, with the rest of what was said beside "Add pay". */
function kept(d: SowDraft) {
  const x = { ...said(d), ...edits.get(d.id) };
  if (!x.amount) typed.set(keyOf(faceOf(d)), x);
  if (!d.site) fresh.add((d.name ?? "").toLowerCase());
  edits.delete(d.id);
}

export function DraftBar({ told }: { told: NonNullable<MoneyPage["told"]> }) {
  const { page } = useMo();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const n = told.drafts.length;
  /** Every row, one after another, as if each had been tapped. One that can't be kept stays a draft, and says why. */
  const all = async (op: (d: SowDraft) => MoneyOp, done: (k: number) => string, after?: (d: SowDraft) => void) => {
    setBusy(true);
    const did: string[] = [];
    let k = 0;
    let no: MoneyAnswer | null = null;
    const left: string[] = [];
    for (const d of told.drafts) {
      const a = await money(op(d));
      if (!a.ok) (no ??= a), left.push(d.name ?? "One");
      else {
        k++;
        after?.(d);
        if (a.undo) did.unshift(a.undo);
      }
    }
    setBusy(false);
    const undo = async () => {
      for (const id of did) {
        const u = await money({ op: "undo", id });
        if (!u.ok) return toast(u.say, true);
      }
    };
    // Some went and one didn't: what was done keeps its Undo, and the one that waits is named.
    if (no && !no.ok && !k) toast(no.say, true);
    else if (k) toast(left.length ? `${done(k)} ${BUILD.left(left)}` : done(k), false, did.length ? { action: { label: "Undo", onClick: () => void undo() }, ms: 9000 } : undefined);
  };
  return (
    <section className="bi-ask draft" data-drafts={n}>
      <h2>{told.words}</h2>
      <Btn disabled={busy} onClick={() => void all((d) => ({ op: "dropDraft", id: d.id }), BUILD.removed)}>
        {BUILD.removeAll}
      </Btn>
      <Btn lime disabled={busy} onClick={() => void all((d) => keepOf(d, page.today), BUILD.kept, kept)}>
        {BUILD.keepAll(n)}
      </Btn>
    </section>
  );
}

/** Who a draft is for, and on hover, focus or tap where it came from, as an amount on Earned says it. */
function Whence({ d, children }: { d: SowDraft; children: ReactNode }) {
  const [at, setAt] = useState<{ x: number; y: number; under: boolean } | null>(null);
  useEffect(() => {
    if (!at) return;
    const off = () => setAt(null);
    window.addEventListener("scroll", off, true);
    return () => window.removeEventListener("scroll", off, true);
  }, [at]);
  if (!d.told?.source) return <span className="bi-who">{children}</span>;
  const show = (el: Element) => {
    const b = el.getBoundingClientRect();
    setAt({ x: Math.min(Math.max(b.left + b.width / 2, 116), window.innerWidth - 116), y: b.top < 140 ? b.bottom + 6 : b.top - 6, under: b.top < 140 });
  };
  const id = `from-${d.id}`;
  return (
    <>
      <button type="button" className="bi-who" aria-describedby={at ? id : undefined} onMouseEnter={(e) => show(e.currentTarget)} onMouseLeave={() => setAt(null)} onFocus={(e) => show(e.currentTarget)} onBlur={() => setAt(null)} onClick={(e) => show(e.currentTarget)}>
        {children}
      </button>
      {at && (
        <span role="tooltip" id={id} className={`bi-from${at.under ? " under" : ""}`} data-from style={{ left: at.x, top: at.y }}>
          <b>{d.told.source}</b>
          {d.app && <span>From {d.app}</span>}
        </span>
      )}
    </>
  );
}

export function DraftRow({ d }: { d: SowDraft }) {
  const { page, act } = useMo();
  const [, again] = useState(0);
  const busy = useRef(false);
  const now = { ...said(d), ...edits.get(d.id) };
  const name = d.name ?? "";
  const set = (x: Typed) => (edits.set(d.id, { ...edits.get(d.id), ...x }), again((n) => n + 1));
  const price = async (t: string): Promise<string | null> => {
    if (!(Number(t.replace(/[^\d.]/g, "")) > 0)) return "Type a price, like $8,500.";
    set({ amount: t });
    return null;
  };
  const keep = async () => {
    if (busy.current) return;
    busy.current = true;
    const a = await act(keepOf(d, page.today));
    busy.current = false;
    if (a.ok) kept(d);
  };
  return (
    <tr className="bi-draft" data-draft={d.id}>
      <td>
        <Whence d={d}>
          <Logo f={faceOf(d)} s={28} />
          <span>
            {name} <span className="bi-tag">{BUILD.draft}</span>
          </span>
        </Whence>
        {d.replaces && <small>{d.replaces.words}</small>}
      </td>
      <td data-l="Earned monthly">
        <Price label={`Earned monthly from ${name}`} value={now.amount ?? ""} empty="Add price" save={price} />
      </td>
      <td data-l="Contract ends">
        <Pick label={`${name} contract end`} value={now.until} empty="Pick a day" items={untils(page.today, now.until === MONTHLY ? undefined : now.until)} set={(k) => set({ until: k })} />
      </td>
      <td data-l="Notice to opt out">
        <Pick label={`Notice ${name} gives to opt out`} value={now.notice} empty="Add notice" items={now.notice && !NOTICE.some((n) => n.k === now.notice) ? [{ k: now.notice, t: `${now.notice} days` }, ...NOTICE] : NOTICE} set={(k) => set({ notice: k })} />
      </td>
      <td data-l="Start date">
        <Pick label={`Start date for ${name}`} value={now.since} empty="Pick a month" items={sinces(page.today, now.since)} set={(k) => set({ since: k })} />
      </td>
      <td className="r">
        <button type="button" className="bi-lk" aria-label={`Remove the draft for ${name}`} onClick={() => void act({ op: "dropDraft", id: d.id })}>
          {BUILD.remove}
        </button>
        <Btn className="low" aria-label={`Keep ${name}`} onClick={() => void keep()}>
          {BUILD.keep}
        </Btn>
      </td>
    </tr>
  );
}
