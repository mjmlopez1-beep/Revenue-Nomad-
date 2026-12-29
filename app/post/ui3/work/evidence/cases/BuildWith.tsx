"use client";
/**
 * The first way in: the member's own Claude or ChatGPT builds their case studies through Merlin's connection. Connect it when it
 * isn't, open it with the request filled in, then show each case study as it is saved. The member presses Send there and checks
 * every page here.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { useToast } from "../../../../../ui/shared";
import { CHATGPT, CLAUDE } from "@/lib/externalSteps";
import * as evidence from "../../../../evidence/api";
import { CONNECT_PAGE, CONNECT_POLL_MS, appName, type App } from "../../../../../onboard/connectApps";
import { copyWords } from "../share/api";
import { WIc } from "../../icons";
import { Failed } from "../../parts";
import type { CaseRow, CasesView } from "./api";
import { HID, hidden, REQUEST, docOf, nameOf, openWith, questionsLeft } from "./model";
import { Shot } from "./Shot";

/** Nothing saved after this long: the screen says so and offers the questions. */
export const QUIET_MS = 10 * 60_000;
const KEY = "rn_cases_app";
export interface Asked {
  app: App;
  at: string;
}
export const asked = {
  get(): Asked | null {
    try {
      const x = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Asked | null;
      return x && (x.app === "claude" || x.app === "chatgpt") && Date.parse(x.at) > Date.now() - 86_400_000 ? x : null;
    } catch {
      return null;
    }
  },
  set(x: Asked | null) {
    try {
      if (x) window.localStorage.setItem(KEY, JSON.stringify(x));
      else window.localStorage.removeItem(KEY);
    } catch {
      /* a private window keeps nothing */
    }
  },
};
const APPS = { claude: /claude(?![\s_-]*code)/i, chatgpt: /chatgpt|openai/i };
/** What this app has saved since the member asked. */
export const landed = (v: CasesView, x: Asked) => v.cases.filter((r) => !!r.from && APPS[x.app].test(r.from) && Date.parse(r.createdAt) >= Date.parse(x.at) - 60_000);

export function AppButtons({ go, cls = "" }: { go: (a: App) => void; cls?: string }) {
  return (
    <>
      {(["claude", "chatgpt"] as const).map((a) => (
        <button key={a} type="button" className={`m-btn m-btn-primary cst-b1 ${cls}`} data-build={a} onClick={() => go(a)}>
          <BrandLogo brand={a} size={24} named /> {`Build with ${appName(a)}`}
        </button>
      ))}
    </>
  );
}

/** A case study just built, by their app or from their Revenue Nomad profile: the page, and what it still needs. */
export function Got({ r, me, done, onOpen }: { r: CaseRow; me: CasesView["me"]; done: string; onOpen: () => void }) {
  const d = docOf(r.c, me);
  return (
    <article className="cst-tile" data-got={nameOf(r.c)}>
      <Shot d={d} h={0.86} />
      <div>
        <h2>{nameOf(r.c)}</h2>
        {hidden(r.c) ? <p className="cst-hid">{HID}</p> : null}
        <p>{r.at === "ready" ? done : r.gaps.length ? `${r.gaps.length} ${r.gaps.length === 1 ? "part is" : "parts are"} missing` : d.pages === 2 ? "Every part is filled in" : "Every part of page 1 is filled in"}</p>
        <button type="button" className="m-btn m-btn-primary" onClick={onOpen}>
          {r.at === "ready" ? "Open it" : r.gaps.length ? `Answer ${questionsLeft(r)}` : "Check it"}
        </button>
      </div>
    </article>
  );
}

export function BuildWith({ app, view, reload, onBack, onApp, onQuestions, onCheck, onGaps }: { app: App; view: CasesView; reload: () => Promise<unknown>; onBack: () => void; onApp: (a: App) => void; onQuestions: () => void; onCheck: (r: CaseRow) => void; onGaps: (r: CaseRow) => void }) {
  const toast = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState<Asked | null>(() => ((x) => (x?.app === app ? x : null))(asked.get()));
  const [now, setNow] = useState(() => Date.now());
  const [opened, setOpened] = useState(false);
  const name = appName(app);
  const other: App = app === "claude" ? "chatgpt" : "claude";
  const got = sent ? landed(view, sent) : [];
  const link = `${typeof window === "undefined" ? "" : window.location.origin}/api/mcp`;
  const busy = useRef(false);

  const look = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const r = await evidence.agents();
    busy.current = false;
    if (evidence.failed(r)) return setErr(r.error);
    setErr("");
    setOn(r.some((x) => APPS[app].test(x.name)));
  }, [app]);
  useEffect(() => void look(), [look]);
  // While this page is in view: is it connected yet, and what has been saved.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (on === false) void look();
      else if (on && sent) void reload();
    }, CONNECT_POLL_MS);
    return () => window.clearInterval(t);
  }, [on, sent, look, reload]);

  const copy = async (t: string, said: string) => ((ok) => toast(ok ? said : "Copy didn’t work, so select the words and copy them", !ok))(await copyWords(t));
  const start = () => {
    const x = { app, at: new Date().toISOString() };
    asked.set(x);
    setNow(Date.now());
    setSent(x);
  };
  const back = (
    <button type="button" className="cst-lk cst-back" onClick={onBack}>
      <WIc n="back" /> Evidence Bank
    </button>
  );
  if (on === null) return <>{back}{err ? <Failed what="Merlin could not look up your apps" error={err} retry={() => void look()} /> : <h1>{`Looking for ${name}`}</h1>}</>;
  if (got.length)
    return (
      <div data-built>
        {back}
        <h1>{`${name} built ${got.length} case ${got.length === 1 ? "study" : "studies"}`}</h1>
        <p className="cst-sub">{got.length === 1 ? "Only you can see it until you check it" : "Only you can see them until you check each one"}</p>
        <div className="cst-tiles">
          {got.map((r) => (
            <Got key={r.id} r={r} me={view.me} done="You checked it" onOpen={() => (r.gaps.length ? onGaps(r) : onCheck(r))} />
          ))}
        </div>
      </div>
    );
  if (!on)
    return (
      <div className="cst-nr2" data-connect={app}>
        {back}
        <h1>{`Connect ${name} to Merlin first`}</h1>
        <p className="cst-sub">{`Merlin opens your request when ${name} is connected`}</p>
        <ol className="cst-steps">
          <li>
            <b>Copy your Merlin link</b>
            <code>{link.replace(/^https?:\/\//, "")}</code>
            <button type="button" className="m-btn m-btn-primary" onClick={() => void copy(link, "Your Merlin link is copied")}>
              Copy the link
            </button>
          </li>
          <li>
            <b>{`Add the link in ${name}`}</b>
            {(app === "claude" ? CLAUDE.steps.slice(0, 2) : CHATGPT.steps.slice(0, 2)).map((x) => (
              <p key={x}>{x}</p>
            ))}
            <a className="m-btn m-btn-secondary" href={CONNECT_PAGE[app]} target="_blank" rel="noopener">
              <BrandLogo brand={app} size={20} named /> {`Open ${name}`}
            </a>
          </li>
          <li>
            <b>{(app === "claude" ? CLAUDE.steps[2] : CHATGPT.steps[2]).replace(/\.$/, "")}</b>
            <p className="cst-wait" role="status">
              <i aria-hidden="true" /> {`Waiting for ${name}`}
            </p>
          </li>
        </ol>
      </div>
    );
  if (!sent)
    return (
      <div className="cst-nr2" data-send={app}>
        {back}
        <h1>{`Press Send in ${name}`}</h1>
        <p className="cst-sub">Your request is already filled in there</p>
        <div className="cst-ask">
          <span>
            <BrandLogo brand={app} size={24} named /> {name}
          </span>
          <p>{REQUEST}</p>
        </div>
        <div className="cst-acts">
          <a className="m-btn m-btn-primary cst-b1" href={openWith(app)} target="_blank" rel="noopener" onClick={() => (setOpened(true), start())} data-open-app>
            <BrandLogo brand={app} size={24} named /> {`Open ${name}`}
          </a>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => (void copy(REQUEST, "The request is copied"), start())}>
            Copy the request
          </button>
        </div>
      </div>
    );
  if (now - Date.parse(sent.at) > QUIET_MS)
    return (
      <div className="cst-nr2" data-nothing>
        {back}
        <section className="cst-card">
          <span className="cst-tab">Nothing saved yet</span>
          <div>
            <h2 className="cst-big">{`${name} has not saved a case study`}</h2>
            <p>Your answers to 6 questions make the same page</p>
            <button type="button" className="m-btn m-btn-primary cst-b1 full" onClick={() => (asked.set(null), onQuestions())}>
              Start the questions
            </button>
            <button type="button" className="m-btn m-btn-secondary cst-b1 full" onClick={() => (asked.set(null), onApp(other))}>
              <BrandLogo brand={other} size={24} named /> {`Try ${appName(other)}`}
            </button>
            <button type="button" className="cst-lk gr" onClick={() => (asked.set(null), setSent(null))}>
              {`Ask ${name} again`}
            </button>
          </div>
        </section>
      </div>
    );
  return (
    <div data-waiting={app}>
      {back}
      <h1>{opened ? `Press Send, and ${name} builds your case studies` : `${name} is building your case studies`}</h1>
      <p className="cst-sub">Each one shows here when it is saved</p>
      <div className="cst-tiles cst-ghosts" aria-hidden="true">
        {[0, 1, 2].map((x) => (
          <article key={x} className="cst-tile">
            <i />
            <i />
            <i />
          </article>
        ))}
      </div>
      <div className="cst-acts">
        <a className="m-btn m-btn-secondary cst-b1" href={openWith(app)} target="_blank" rel="noopener">
          <BrandLogo brand={app} size={24} named /> {`Open ${name}`}
        </a>
        <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onQuestions}>
          Answer questions instead
        </button>
      </div>
    </div>
  );
}
