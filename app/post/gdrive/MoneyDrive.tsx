"use client";

/**
 * Money's clients from their agreements (RN_GDRIVE): one strip over the table, for the offer, the files on their way and what was
 * found, and a "Draft" row in the table for each client found. Nothing counts until the member taps Keep. A draft with a question
 * left opens the check that asks it (money/Sow.tsx).
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { sinceDay } from "@/lib/money";
import { asksLeft } from "@/lib/moneySow/draft";
import type { MoneyPage, SowDraft, TermInput } from "@/lib/moneyTypes";
import { draftsPage } from "@/lib/gdrive/found";
import { DRIVE_UI } from "@/lib/gdrive/words";
import { useAppMaybe } from "../shell/pages";
import { MONTHLY, NOTICE, Pick, Price, sinces, untils, type Typed } from "../ui3/work/money/bi/Setup";
import { editedOf } from "../ui3/work/money/bi/Build";
import { editsAt, onEdits, redrawn } from "../ui3/work/money/bi/edits";
import { Btn } from "../ui3/work/money/bi/Home";
import { useMo } from "../ui3/work/money/nav";
import { Logo, asDollars, dollars } from "../ui3/work/money/parts";
import { loadMoney } from "../ui3/work/money/store";
import { AskCard, Drive, DriveButton, FileRow, offerSays, UploadButton } from "./parts";
import { clearItems, landed, seenWord, useDrive } from "./store";

/** What was changed in a draft's boxes, until it is kept. */
const edits = redrawn(new Map<string, Typed>());
/** One agreement by the month is checked in the table. Anything else, or a question left, has its own page. */
const plain = (d: SowDraft) => !asksLeft(d) && !!d.name && d.term.kind === "retainer" && (d.term.every ?? 1) === 1 && !d.term.steps?.length && !d.also;
const readOf = (d: SowDraft): Typed => {
  const t = d.term;
  return {
    ...(t.cents ? { amount: asDollars(t.cents / 100) } : {}),
    until: t.until ?? MONTHLY,
    ...(t.unsure?.includes("notice") ? { notice: "unsure" } : t.notice !== undefined && t.notice !== null ? { notice: String(t.notice) } : t.early === undefined ? { notice: "0" } : {}),
    ...(t.start ? { since: t.start.slice(0, 7) } : {}),
  };
};
function changed(d: SowDraft, today: string): TermInput | undefined {
  const e = edits.get(d.id);
  if (!e) return undefined;
  const now = { ...readOf(d), ...e };
  return {
    ...(e.amount ? { amount: e.amount } : {}),
    ...(e.until ? { until: e.until === MONTHLY ? null : e.until } : {}),
    ...(e.notice ? { notice: e.notice === "unsure" ? ("unsure" as const) : Number(e.notice) } : {}),
    ...(e.since ? { start: sinceDay(e.since, { until: now.until }, today) } : {}),
  };
}

export function useMoneyDrive() {
  const { page } = useMo();
  const on = !!useAppMaybe()?.me.gdrive;
  const s = useDrive(on, on);
  const n = s.view?.found.length;
  const was = useRef(n);
  // A client was found: Money has the draft too.
  useEffect(() => {
    if (was.current !== n && n !== undefined) (was.current = n), void loadMoney(true);
  }, [n]);
  return { ...s, on, drafts: on ? page.drafts : [] };
}
type D = ReturnType<typeof useMoneyDrive>;
/** Every draft in the table, as it would pay with what its boxes say now, for the chart over it. In no total. */
export function useDraftsPage(d: D, told: readonly SowDraft[]): MoneyPage | null {
  const { page } = useMo();
  const at = useSyncExternalStore(onEdits, editsAt, () => 0);
  return useMemo(() => {
    if (!d.on || !(d.drafts.length + told.length)) return null;
    return draftsPage([...d.drafts.map((x) => ({ d: x, set: changed(x, page.today) })), ...told.map((x) => ({ d: x, set: editedOf(x, page.today) }))], page.today);
    // `at`: a box was changed.
  }, [d.on, d.drafts, told, page.today, at]);
}

export function DriveBar({ d }: { d: D }) {
  const { page, act } = useMo();
  const [busy, setBusy] = useState(false);
  const { view, word, items, ask, drafts } = d;
  const going = items.filter((x) => x.state === "wait" || x.state === "reading");
  const bad = items.filter((x) => x.state === "no");
  // Read through with nothing to say: the drafts in the table are what is left of it.
  useEffect(landed, []);
  const over = items.length > 0 && !going.length && !bad.length && !ask;
  useEffect(() => {
    if (over) clearItems();
  }, [over]);
  if (ask) return <div className="gd-in"><AskCard more={ask.more} /></div>; // prettier-ignore
  if (going.length)
    return (
      <>
        <section className="gd-strip" data-drive-bar="reading">
          <span className="gd-spin" aria-hidden="true" />
          <div role="status">
            <h2 className="gd-h">{DRIVE_UI.reading(items.length)}</h2>
          </div>
        </section>
      </>
    );
  const wrong = bad.length ? (
    <ul className="gd-c list gd-in">
      {bad.map((x) => (
        <FileRow key={x.id} x={x} onType={() => document.querySelector<HTMLButtonElement>(".bi-addbtn button")?.click()} />
      ))}
    </ul>
  ) : null;
  if (drafts.length) {
    const drive = drafts.every((x) => view?.files.some((f) => f.draft === x.id));
    const ready = drafts.filter(plain);
    const all = async (keep: boolean) => {
      setBusy(true);
      for (const x of keep ? ready : drafts) {
        const set = keep ? changed(x, page.today) : undefined;
        const a = await act(keep ? { op: "keepDraft", id: x.id, ...(set ? { set } : {}) } : { op: "dropDraft", id: x.id });
        if (!a.ok) break;
        edits.delete(x.id);
      }
      setBusy(false);
    };
    return (
      <>
        <section className="gd-strip found" data-drive-bar="found">
          {drive ? <Drive size={28} /> : null}
          <div>
            <h2 className="gd-h">{DRIVE_UI.waiting(drafts.length, drive)}</h2>
          </div>
          {drafts.length > 1 ? (
            <span className="gd-a">
              <button type="button" className="gd-b" disabled={busy} onClick={() => void all(false)}>
                Remove all
              </button>
              {ready.length > 1 ? (
                <button type="button" className="gd-b lime" disabled={busy} onClick={() => void all(true)}>
                  {ready.length < drafts.length ? `Keep ${ready.length}` : ready.length === 2 ? "Keep both" : "Keep all"}
                </button>
              ) : null}
            </span>
          ) : (
            <span className="gd-a">
              <DriveButton view={view} from="money" back="/?p=pipeline" cls="gd-b" />
              <UploadButton onFiles={clearItems} />
            </span>
          )}
        </section>
        {wrong}
      </>
    );
  }
  const says = offerSays(view, word);
  return (
    <>
      <section className="gd-strip" data-drive-bar="offer">
        <span className="gd-t">
          <Drive size={28} />
        </span>
        <div role={word ? "status" : undefined}>
          <h2 className="gd-h">{says.title}</h2>
          {says.line ? <p className="gd-l">{says.line}</p> : null}
        </div>
        <span className="gd-a">
          <DriveButton view={view} from="money" back="/?p=pipeline" go={seenWord} />
          <UploadButton onFiles={clearItems} />
        </span>
      </section>
      {wrong}
    </>
  );
}

export const DriveDrafts = ({ d }: { d: D }) => (
  <>
    {d.drafts.map((x) => (
      <DriveDraft key={x.id} d={x} />
    ))}
  </>
);
function DriveDraft({ d }: { d: SowDraft }) {
  const { page, act, go } = useMo();
  const [, again] = useState(0);
  const [busy, setBusy] = useState(false);
  const name = d.name ?? "This client";
  const now = { ...readOf(d), ...edits.get(d.id) };
  const set = (x: Typed) => (edits.set(d.id, { ...edits.get(d.id), ...x }), again((n) => n + 1));
  const one = plain(d);
  const left = asksLeft(d);
  const send = async (keep: boolean) => {
    setBusy(true);
    const s = keep ? changed(d, page.today) : undefined;
    const a = await act(keep ? { op: "keepDraft", id: d.id, ...(s ? { set: s } : {}) } : { op: "dropDraft", id: d.id });
    if (a.ok) edits.delete(d.id);
    else setBusy(false);
  };
  return (
    <tr className="gd-draft" data-drive-draft={d.id}>
      <td>
        <span className="bi-who">
          <Logo f={{ name: d.name ?? "?", short: name, company: null, site: d.site ?? null }} s={28} />
          <span>
            {d.name ?? d.file ?? name}
            <br />
            <span className="gd-tag draft">Draft</span>
          </span>
        </span>
      </td>
      {one ? (
        <>
          <td data-l="Earned monthly">
            <Price label={`Earned monthly from ${name}`} value={now.amount ?? ""} empty="Add price" save={async (t) => ((dollars(t) ?? 0) > 0 ? (set({ amount: t }), null) : "Type a price, like $8,500.")} />
          </td>
          <td data-l="Contract ends">
            <Pick label={`${name} is signed until`} value={now.until} empty="Pick a day" items={untils(page.today, now.until === MONTHLY ? undefined : now.until)} set={(k) => set({ until: k })} />
          </td>
          <td data-l="Notice to opt out">
            <Pick label={`Notice ${name} gives to opt out`} value={now.notice} empty="Add notice" items={now.notice && !NOTICE.some((n) => n.k === now.notice) ? [{ k: now.notice, t: `${now.notice} days` }, ...NOTICE] : NOTICE} set={(k) => set({ notice: k })} />
          </td>
          <td data-l="Start date">
            <Pick label={`Start date for ${name}`} value={now.since} empty="Pick a month" items={sinces(page.today, now.since)} set={(k) => set({ since: k })} />
          </td>
        </>
      ) : (
        <td colSpan={4}>{left ? DRIVE_UI.left(left) : null}</td>
      )}
      <td className="r">
        <button type="button" className="bi-lk" aria-label={`Remove the draft for ${name}`} disabled={busy} onClick={() => void send(false)}>
          Remove
        </button>
        {one ? (
          <Btn className="low" aria-label={`Keep ${name}`} disabled={busy} onClick={() => void send(true)}>
            Keep
          </Btn>
        ) : (
          <Btn className="low" aria-label={`Check ${name}`} onClick={() => go({ k: "sow", id: d.id })}>
            {left ? "Answer" : "Check"}
          </Btn>
        )}
      </td>
    </tr>
  );
}
