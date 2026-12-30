"use client";

/** Ask the member's own Claude or ChatGPT who they know, and add the ones the member knows of what it found (lib/google keepWaiting). */
import { useEffect, useRef, useState } from "react";
import { askLinks } from "@/lib/agentAsk";
import { DEEPER_HOW, DEEPER_PROMPT, addedHead, foundHead, foundTab, plural, wayStep, type W2Added, type W2Found, type W2FoundBy, type W2Home } from "@/lib/paths/warm2Core";
import { BrandLogo } from "../../../ui/BrandLogo";
import { useToast } from "../../../ui/shared";
import { copyText } from "../../hooks";
import { HowThis } from "../../HowThis";
import { loadKnown, loadPaths } from "../../network/usePaths";
import { Av, Wait } from "../parts";
import { Logo, type Act } from "./bits";
import { staleW2, useW2, w2Post } from "./data";
import { Sheet } from "./Notes";

type App = "claude" | "chatgpt";
const NAME: Record<App, string> = { claude: "Claude", chatgpt: "ChatGPT" };

export function DeeperCard({ on }: { on: NonNullable<W2Home["deeper"]> }) {
  const [app, setApp] = useState<App | null>(null);
  const apps = (["claude", "chatgpt"] as const).filter((a) => on[a]);
  return (
    <section className="m-panel m-panel-b w2-src" data-w2-deeper>
      <p className="w2-tab gold">Go deeper</p>
      <h2 className="m-h3">Find people you forgot you know.</h2>
      <p className="m-sub">{`${apps.map((a) => NAME[a]).join(" or ")} checks your own email history.`}</p>
      <div className="w2-btns">
        {apps.map((a) => (
          <button key={a} type="button" className={"m-btn m-btn-secondary"} onClick={() => setApp(a)}>
            <BrandLogo brand={a} size={18} named />
            {`Ask ${NAME[a]}`}
          </button>
        ))}
      </div>
      {app ? <AskSheet2 app={app} onClose={() => setApp(null)} /> : null}
    </section>
  );
}

/**
 * The words travel in the link (lib/agentAsk.ts), so nothing has to be copied or pasted, and it is a plain link, so no browser
 * holds the new tab back. Merlin is told first, when the sheet opens: what the app saves then waits for the member's Keep.
 * And told again at the tap, so a sheet left open for days still waits for them (lib/google askedDeeper).
 */
function AskSheet2({ app, onClose }: { app: App; onClose: () => void }) {
  const toast = useToast();
  const [ready, setReady] = useState<"wait" | "yes" | "no">("wait");
  const [err, setErr] = useState("");
  const [turn, setTurn] = useState(0);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let on = true;
    setReady("wait");
    void w2Post({ op: "w2ask" }).then((r) => {
      if (!on) return;
      if (!r.ok) setErr(r.error);
      setReady(r.ok ? "yes" : "no");
    });
    return () => {
      on = false;
    };
  }, [turn]);
  const goes = () => {
    setGone(true);
    void w2Post({ op: "w2ask" });
  };
  const copy = async () => {
    const ok = await copyText(DEEPER_PROMPT);
    toast(ok ? `Copied. Paste it into ${NAME[app]}.` : "That didn't copy. Select the words and copy them yourself.", !ok);
  };
  return (
    <Sheet tab="Go deeper" title={gone ? `Now press send in ${NAME[app]}.` : `Ask ${NAME[app]} who you know.`} onClose={onClose}>
      <span className="sr-only" role="status">
        {gone ? `Now press send in ${NAME[app]}.` : ""}
      </span>
      <blockquote className="w2-prompt">{DEEPER_PROMPT}</blockquote>
      <div className="w2-sheet-b">
        {ready === "no" ? (
          <>
            <p className="w2-err" role="alert">
              {err}
            </p>
            <button
              type="button"
              className="m-btn m-btn-primary"
              onClick={(e) => {
                // This button goes while Merlin asks again: the title keeps the keyboard's place in the sheet.
                e.currentTarget.closest("[role=dialog]")?.querySelector("h2")?.focus();
                setTurn((n) => n + 1);
              }}
            >
              Try again
            </button>
          </>
        ) : ready === "wait" ? (
          <button type="button" className="m-btn m-btn-primary" disabled>
            <BrandLogo brand={app} size={18} named />
            {`Open ${NAME[app]}`}
          </button>
        ) : (
          <a className="m-btn m-btn-primary" href={askLinks(DEEPER_PROMPT)[app]} target="_blank" rel="noopener noreferrer" data-w2-ask={app} onClick={goes}>
            <BrandLogo brand={app} size={18} named />
            {`Open ${NAME[app]}`}
          </a>
        )}
        {gone ? (
          <button type="button" className="m-btn m-btn-ghost" onClick={() => void copy()}>
            Copy the words
          </button>
        ) : null}
      </div>
      <HowThis>{DEEPER_HOW(NAME[app])}</HowThis>
    </Sheet>
  );
}

/** Shown first of the asks: people already found are waiting. The sheet is Home's, so it stays when this card goes. */
export function FoundCard({ n, by, names, lime, onOpen }: { n: number; by: W2FoundBy; names: string[]; /** The page has no other main button. */ lime: boolean; onOpen: () => void }) {
  return (
    <section className="m-panel m-panel-b w2-src" data-w2-found={n}>
      <p className="w2-tab">New people</p>
      <div className="w2-faces" aria-hidden="true">
        {names.map((x, k) => (
          <Av key={k} name={x} s={48} />
        ))}
      </div>
      <h2 className="m-h3">{foundHead(n, by)}</h2>
      <div className="w2-btns">
        <button type="button" className={`m-btn ${lime ? "m-btn-primary" : "m-btn-secondary"}`} onClick={onOpen}>
          See who they are
        </button>
      </div>
    </section>
  );
}

const SHOW = 6;
/** The sheet's main button. With everyone removed it says so: a button that promises their network never drops anybody. */
const keepSay = (stay: number, of: number, busy: boolean) => (stay ? (busy ? "Opening your network" : "Explore network") : busy ? "Removing" : of === 1 ? "Remove 1 person" : `Remove all ${of}`);
export function KeepSheet({ onClose, onAct, onCo, onList }: { onClose: () => void; onAct: Act; onCo: (id: string) => void; onList: (k: "now" | "keep") => void }) {
  const toast = useToast();
  const r = useW2<{ on: true; by: W2FoundBy; list: W2Found[] }>("found");
  const list = r.data?.list ?? null;
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const going = useRef(false);
  const [done, setDone] = useState<W2Added | null>(null);
  const rows = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (list && !list.length && !done && !busy) onClose();
  }, [list, done, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  // "See 4 more" goes as they show: the first of them takes the keyboard's place.
  useEffect(() => {
    if (all) rows.current?.querySelectorAll<HTMLElement>("li button")[SHOW]?.focus();
  }, [all]);
  if (done) return <Added a={done} onClose={onClose} onAct={onAct} onCo={onCo} onList={onList} />;
  const stay = (list ?? []).filter((x) => !off.has(x.id));
  const go = async () => {
    // Two taps before the button is drawn as working are one.
    if (going.current) return;
    going.current = true;
    setBusy(true);
    const a = await w2Post<W2Added>({ op: "w2keep", keys: stay.map((x) => x.id), shown: (list ?? []).map((x) => x.id) });
    going.current = false;
    setBusy(false);
    if (!a.ok) return toast(a.error, true);
    void loadPaths(true);
    void loadKnown(true);
    if (a.j.kept || a.j.left) setDone(a.j);
    else {
      toast(a.j.message);
      onClose();
    }
    staleW2();
  };
  return (
    <Sheet tab={list ? foundTab(list.length, r.data!.by) : "New people"} title="See who they can intro you to." onClose={onClose}>
      {!list ? (
        r.failed ? <p className="w2-err" role="alert">{r.failed}</p> : <Wait line="Loading the people" shape="list" rows={3} />
      ) : (
        <>
          <p className="m-sub">Remove anyone you don&apos;t know.</p>
          <ul className="w2-keep" ref={rows}>
            {(all ? list : list.slice(0, SHOW)).map((x) => {
              const out = off.has(x.id);
              const at = x.company ?? x.title;
              return (
                <li key={x.id} className={out ? "out" : undefined} data-w2-person>
                  <Av name={x.name} s={44} />
                  <span>
                    <b>{x.name}</b>
                    {x.rel || at ? (
                      <small className={at ? undefined : "only"}>
                        {x.rel ? <span className="w2-rel-in">{at ? `${x.rel}, ` : x.rel}</span> : null}
                        {at}
                      </small>
                    ) : null}
                  </span>
                  {x.rel ? <em className="w2-rel">{x.rel}</em> : null}
                  <button
                    type="button"
                    className="w2-rm"
                    disabled={busy}
                    aria-label={`${out ? "Put back" : "Remove"} ${x.name}`}
                    onClick={() =>
                      setOff((o) => {
                        const n = new Set(o);
                        if (!n.delete(x.id)) n.add(x.id);
                        return n;
                      })
                    }
                  >
                    {out ? "Put back" : "Remove"}
                  </button>
                </li>
              );
            })}
          </ul>
          {!all && list.length > SHOW ? (
            <button type="button" className="m-btn m-btn-ghost" onClick={() => setAll(true)}>
              {`See ${list.length - SHOW} more`}
            </button>
          ) : null}
          <div className="w2-sheet-b w2-stick">
            <button type="button" className="m-btn m-btn-primary" disabled={busy} aria-busy={busy} onClick={() => void go()}>
              {keepSay(stay.length, list.length, busy)}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** What adding them opened: the companies, each with its first step. A locked company has no name and nobody named on it. */
function Added({ a, onClose, onAct, onCo, onList }: { a: W2Added; onClose: () => void; onAct: Act; onCo: (id: string) => void; onList: (k: "now" | "keep") => void }) {
  // A page still open after a rollback gets an answer with no companies in it.
  const cos = a.cos ?? [];
  return (
    <Sheet tab={a.n ? `${plural(a.kept, "person", "people")} added` : "New people"} title={addedHead(a)} onClose={onClose}>
      {a.kept && a.left ? <p className="m-sub">{`The other ${a.left} can be added tomorrow.`}</p> : null}
      {cos.length ? (
        <ul className="w2-keep" data-w2-added={a.n}>
          {cos.map(({ co, way }) => {
            const step = way && wayStep(way);
            // Someone in a seat there, or not in touch for long, is greeted and never asked: the button says what it opens.
            const label = step && !step.still ? (step.kind === "catchup" || step.kind === "follow" ? step.label : `Ask ${way.who.first}`) : null;
            return (
              <li key={co.id}>
                <Logo co={co} s={40} />
                <span>
                  <b>{co.name ?? "Locked company"}</b>
                  {!co.name && co.facts ? <small>{co.facts}</small> : null}
                </span>
                <button type="button" className="m-btn m-btn-secondary" aria-label={`${label ?? "See company"}: ${co.name ?? "Locked company"}`} onClick={() => (label ? onAct(way!, co) : onCo(co.id))}>
                  {label ?? "See company"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="w2-sheet-b">
        <button type="button" className="m-btn m-btn-primary" onClick={() => (a.list ? onList(a.list) : onClose())}>
          {a.list ? "See all intros" : "Done"}
        </button>
      </div>
    </Sheet>
  );
}
