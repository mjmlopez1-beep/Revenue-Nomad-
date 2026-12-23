"use client";

/** Ask the member's own Claude or ChatGPT who they know, and keep the right ones of what it found (lib/google keepWaiting). */
import { useEffect, useState } from "react";
import { DEEPER_HOW, DEEPER_PROMPT, plural, type W2Found, type W2Home } from "@/lib/paths/warm2Core";
import { NEW_CHAT } from "../../../onboard/connectApps";
import { BrandLogo } from "../../../ui/BrandLogo";
import { useToast } from "../../../ui/shared";
import { copyText } from "../../hooks";
import { HowThis } from "../../HowThis";
import { loadKnown, loadPaths } from "../../network/usePaths";
import { Av, Wait } from "../parts";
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
        {apps.map((a, k) => (
          <button key={a} type="button" className={`m-btn ${k ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => setApp(a)}>
            <BrandLogo brand={a} size={18} named />
            {`Ask ${NAME[a]}`}
          </button>
        ))}
      </div>
      {app ? <AskSheet2 app={app} onClose={() => setApp(null)} /> : null}
    </section>
  );
}

function AskSheet2({ app, onClose }: { app: App; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const go = async () => {
    // The new tab belongs to the tap: opened first, filled once Merlin knows to hold what comes back for the member's Keep.
    const tab = window.open("about:blank", "_blank");
    setBusy(true);
    const copied = await copyText(DEEPER_PROMPT);
    const r = await w2Post({ op: "w2ask" });
    setBusy(false);
    if (!r.ok) {
      tab?.close();
      return toast(r.error, true);
    }
    if (tab) (tab.opener = null), (tab.location.href = NEW_CHAT[app]);
    else setOpen(true);
    toast(copied ? `Copied. Paste it into ${NAME[app]}.` : "That didn't copy. Select the words and copy them yourself.", !copied);
    if (tab && copied) onClose();
  };
  return (
    <Sheet tab="Go deeper" title={`Ask ${NAME[app]} who you know.`} onClose={onClose}>
      <blockquote className="w2-prompt">{DEEPER_PROMPT}</blockquote>
      <div className="w2-sheet-b">
        {open ? (
          <a className="m-btn m-btn-primary" href={NEW_CHAT[app]} target="_blank" rel="noreferrer" onClick={onClose}>
            {`Open ${NAME[app]}`}
          </a>
        ) : (
          <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void go()}>
            <BrandLogo brand={app} size={18} named />
            {`Copy and open ${NAME[app]}`}
          </button>
        )}
      </div>
      <HowThis>{DEEPER_HOW(NAME[app])}</HowThis>
    </Sheet>
  );
}

/** Shown first of the asks: people already found are waiting. */
export function FoundCard({ n }: { n: number }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="m-panel m-panel-b w2-src" data-w2-found={n}>
      <p className="w2-tab gold">New people</p>
      <h2 className="m-h3">{`${plural(n, "person", "people")} to check.`}</h2>
      <p className="m-sub">Nobody counts until you keep them.</p>
      <div className="w2-btns">
        <button type="button" className="m-btn m-btn-primary" onClick={() => setOpen(true)}>
          Check them
        </button>
      </div>
      {open ? <KeepSheet onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

const SHOW = 8;
export function KeepSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const r = useW2<{ on: true; list: W2Found[] }>("found");
  const list = r.data?.list ?? null;
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (list && !list.length) onClose();
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (list ?? []).filter((x) => !off.has(x.id));
  const go = async () => {
    setBusy(true);
    const a = await w2Post<{ message: string }>({ op: "w2keep", keys: keep.map((x) => x.id) });
    setBusy(false);
    toast(a.ok ? a.j.message : a.error, !a.ok);
    if (!a.ok) return;
    void loadPaths(true);
    void loadKnown(true);
    staleW2();
    onClose();
  };
  return (
    <Sheet tab={list ? `Found ${plural(list.length, "person", "people")}` : "New people"} title="Keep the right ones." onClose={onClose}>
      {!list ? (
        r.failed ? <p className="w2-err" role="alert">{r.failed}</p> : <Wait line="Loading the people" shape="list" rows={3} />
      ) : (
        <>
          <ul className="w2-keep">
            {(all ? list : list.slice(0, SHOW)).map((x) => (
              <li key={x.id}>
                <label>
                  <Av name={x.name} s={40} />
                  <span>
                    <b>{x.name}</b>
                    <small>{x.line || x.title}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={!off.has(x.id)}
                    onChange={() =>
                      setOff((o) => {
                        const n = new Set(o);
                        if (!n.delete(x.id)) n.add(x.id);
                        return n;
                      })
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
          {!all && list.length > SHOW ? (
            <button type="button" className="m-btn m-btn-ghost" onClick={() => setAll(true)}>
              {`See ${list.length - SHOW} more`}
            </button>
          ) : null}
          <div className="w2-sheet-b">
            <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void go()}>
              {keep.length ? `Keep ${plural(keep.length, "person", "people")}` : "Keep nobody"}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
