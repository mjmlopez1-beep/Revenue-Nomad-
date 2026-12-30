"use client";

/**
 * Pods in the look of Dec 28, 2026 (RN_COMM3): PodsPage as it is (its reads, its actions, its addresses, its privacy), with a
 * pod's own page drawn here: the pod's name, one sentence, and the tabs Overview, Companies, Board, Messages, Members and Settings.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NAMES_HERE, ONLY_POD, count, shareCopy } from "@/lib/pods/core";
import { PodsPage, whenWord, type PodsLook } from "../../../../pods/PodsPage";
import { PodSwitcher } from "../../../../pods/PodNav";
import type { PodPageView, PodsListView, TargetView } from "../../../../pods/api";
import { Logo, type Go, type Run, type Screen, type Section } from "../../../../pods/parts";
import { useApp } from "../../../../shell/pages";
import { WIc } from "../../icons";
import { Av } from "../../parts";
import { AddCompany, Board3 } from "./PodBoard3";
import { PodTalk3 } from "./PodTalk3";
import { Ground, Head, num } from "./pieces3";
import { podLine, setupSteps } from "./words3";
import "../../pipeline/new/pipe2.css";
import "../../pipeline/bi/bi.css";
import "./community3.css";
import "./pods3.css";

type Mate = PodPageView["members"][number];
export const mateAv = (m: Mate, s: number) => <Av key={m.id} name={m.name} id={m.id} pic={m.pic} s={s} />;

export function Pods3() {
  return <PodsPage look={LOOK} />;
}
const LOOK: PodsLook = { Ground: ({ children }) => <Ground cls="cx3-pods">{children}</Ground>, Pod: Pod3 };

function Pod3({ pod, list, screen, go, run, onlyYou, children }: { pod: PodPageView; list: PodsListView | null; screen: Screen; go: Go; run: Run; onlyYou: boolean; children: ReactNode }) {
  const [adding, setAdding] = useState(false);
  const [switching, setSwitching] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const tab: Section | "settings" = screen.k === "pod" ? screen.tab : "settings";
  // On a phone the tabs scroll sideways: the open one is in view.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = bar.current;
    const on = b?.querySelector<HTMLElement>("[aria-current]");
    if (b && on) b.scrollLeft += on.getBoundingClientRect().left - b.getBoundingClientRect().left - (b.clientWidth - on.offsetWidth) / 2;
  }, [tab]);
  const alone = pod.size < 2;
  const canInvite = pod.isLeader && pod.room > 0;
  const to = (t: Section) => () => go({ k: "pod", id: pod.id, tab: t });
  const tabs: { key: Section; label: string; n?: ReactNode; say?: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "companies", label: "Companies", n: pod.companiesNew > 0 ? <span className="cx3-tag g">{num(pod.companiesNew)} new</span> : null },
    { key: "board", label: "Board", n: num(pod.board.live) },
    { key: "talk", label: "Messages", n: pod.talkNew > 0 && tab !== "talk" ? <span className="cx3-tag g">{num(pod.talkNew)} new</span> : null },
    { key: "members", label: "Members", n: num(pod.size) },
  ];
  return (
    <>
      <Head
        title={
          <span className="cx3-podname">
            <button type="button" ref={btn} aria-haspopup="menu" aria-expanded={switching} onClick={() => setSwitching((x) => !x)}>
              {pod.name}
              <WIc n="down" />
              <span className="sr-only">, switch pod</span>
            </button>
          </span>
        }
        line={podLine(pod, tab)}
      >
        <button type="button" className="cx3-stk" aria-label={`See the ${count(pod.size, "member", "members")}`} onClick={to("members")}>
          {pod.members.map((m) => mateAv(m, 34))}
        </button>
        {alone ? <b>{count(pod.room, "open spot", "open spots")}</b> : canInvite ? null : <b>{`${pod.size} of ${pod.max} people`}</b>}
        {!alone && canInvite && (
          <button type="button" className="bi-btn" onClick={() => go({ k: "invite", id: pod.id })}>
            + Invite a fractional
          </button>
        )}
        {tab === "board" && (
          <button type="button" className="bi-btn lime" data-board-add onClick={() => setAdding(true)}>
            + Add a company
          </button>
        )}
      </Head>
      {switching && (
        <div className="cx3-switch">
          <PodSwitcher pod={pod} list={list} go={go} onClose={() => setSwitching(false)} anchor={btn.current} />
        </div>
      )}
      <nav className="bi-tabs cx3-tabs" aria-label="Pod pages">
        <div ref={bar}>
          {tabs.map((t) => (
            <button key={t.key} type="button" data-sec={t.key} aria-current={tab === t.key ? "page" : undefined} onClick={to(t.key)}>
              {t.label}
              {t.n != null && <span className="cx3-tabn">{t.n}</span>}
            </button>
          ))}
        </div>
        <div>
          {!onlyYou && (
            <small className="cx3-only">
              <WIc n="lock" />
              {ONLY_POD}
            </small>
          )}
          <button type="button" data-sec="settings" aria-current={tab === "settings" ? "page" : undefined} onClick={() => go({ k: "settings", id: pod.id })}>
            Settings
          </button>
        </div>
      </nav>
      {tab === "overview" && <Overview3 pod={pod} go={go} run={run} onAdd={() => (go({ k: "pod", id: pod.id, tab: "board" }), setAdding(true))} />}
      {tab === "board" && <Board3 pod={pod} go={go} run={run} />}
      {tab === "talk" && <PodTalk3 pod={pod} run={run} />}
      {tab === "members" && <Members3 pod={pod} go={go} run={run} />}
      {children}
      {adding && <AddCompany pod={pod} run={run} onClose={() => setAdding(false)} />}
    </>
  );
}

/* ---------- Overview ---------- */

const Tab = ({ cls, children }: { cls?: string; children: ReactNode }) => <span className={`cx3-tag${cls ? ` ${cls}` : ""}`}>{children}</span>;

function One({ tag, cls, pic, head, line, card, children }: { tag: string; cls?: string; pic?: ReactNode; head: string; line?: string; card: string; children?: ReactNode }) {
  return (
    <section className="bi-card bi-pd cx3-one" data-card={card}>
      <Tab cls={cls}>{tag}</Tab>
      <div className="cx3-one-h">
        {pic}
        <h2>{head}</h2>
      </div>
      {line && <small>{line}</small>}
      {children && <div className="cx3-one-a">{children}</div>}
    </section>
  );
}

function Overview3({ pod, go, run, onAdd }: { pod: PodPageView; go: Go; run: Run; onAdd: () => void }) {
  const c = useApp();
  const steps = setupSteps(pod);
  const alone = pod.size < 2;
  const asks = pod.forYou.filter((f) => f.tone === "ask");
  const ask = asks[0] ?? null;
  const first = pod.opened[0] ?? null;
  const rest = pod.opened.slice(1, 6);
  const news = pod.changed.find((x) => x.kind === "move" || x.kind === "card") ?? null;
  const newsCo = news ? pod.board.cards.find((x) => !x.company.locked && news.text.includes(x.company.name))?.company : null;
  const mateIn = (text: string) => pod.members.find((m) => !m.me && text.startsWith(`${m.first} `)) ?? null;
  const say = shareCopy(false);
  const share = pod.myShare === null && !pod.myNames;
  const openAsk = (f: PodPageView["forYou"][number]) => (f.go === "board" ? go({ k: "pod", id: pod.id, tab: "board" }) : f.go.startsWith("plan:") ? go({ k: "plan", id: pod.id, co: f.go.slice(5) }) : f.go === "messages" ? c.openPage("messages" as never) : go({ k: "pod", id: pod.id, tab: "talk" }));
  const asker = ask ? mateIn(ask.text) : null;
  const askSay = !ask ? "" : ask.go === "board" ? "Open the board" : ask.go.startsWith("plan:") ? "Open the plan" : asker ? `Answer ${asker.first}` : "Open Messages";
  const plan = (t: TargetView) => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }));
  const reach = [
    { label: "You alone", n: pod.map.alone.companies, cls: "" },
    { label: "With your pod", n: pod.map.together.companies, cls: "all" },
  ];
  const most = Math.max(1, ...reach.map((r) => r.n));
  const needs = share ? (
    <One tag="Needs you" cls="g" head={say.ask} line={say.line} card="needs">
      <button type="button" className={`bi-btn${steps.show ? "" : " lime"}`} onClick={() => void run({ op: "share", pod: pod.id, on: true })}>{say.yes}</button>
      <button type="button" className="bi-btn" onClick={() => void run({ op: "share", pod: pod.id, on: false })}>Not now</button>
    </One>
  ) : pod.askNames ? (
    <One tag="Needs you" cls="g" head={NAMES_HERE.ask} line={NAMES_HERE.line} card="needs">
      <button type="button" className={`bi-btn${steps.show ? "" : " lime"}`} onClick={() => void run({ op: "share", pod: pod.id, on: true, names: true, google: true })}>{NAMES_HERE.yes}</button>
      <button type="button" className="bi-btn" onClick={() => void run({ op: "keepCount", pod: pod.id })}>{NAMES_HERE.no}</button>
    </One>
  ) : ask ? (
    <One tag="Needs you" cls="g" pic={asker ? mateAv(asker, 44) : null} head={`${ask.text}.`} line={asks.length > 1 ? `${asks.length - 1} more ${asks.length === 2 ? "ask waits" : "asks wait"} after this one.` : undefined} card="needs">
      <button type="button" className={`bi-btn${steps.show ? "" : " lime"}`} onClick={() => openAsk(ask)}>{askSay}</button>
    </One>
  ) : (
    <One tag="Needs you" cls="g" head="Nothing waits on you right now." card="needs" />
  );
  const setup = steps.show && (
    <section className="bi-card cx3-setup" data-card="setup">
      <h2>Set up your pod in 3 steps.</h2>
      <ol>
        <Step n={1} done={steps.invite} title="Invite a fractional" line="Each person opens the companies they know." now>
          {!steps.invite && pod.isLeader && pod.room > 0 && (
            <button type="button" className="bi-btn lime" onClick={() => go({ k: "invite", id: pod.id })}>Invite a fractional</button>
          )}
        </Step>
        <Step n={2} done={steps.company} title="Add a company" line="Put one company you want on the board." now={steps.invite && !steps.company}>
          {!steps.company && <button type="button" className={`bi-btn${steps.invite ? " lime" : ""}`} onClick={onAdd}>Add a company</button>}
        </Step>
        <Step n={3} title="Say hello" line={steps.hello === "later" ? "You can write once somebody has joined." : "Write the first message to your pod."} now={steps.invite && steps.company} later={steps.hello === "later"}>
          {steps.hello === "now" && <button type="button" className={`bi-btn${steps.company ? " lime" : ""}`} data-hello onClick={() => go({ k: "pod", id: pod.id, tab: "talk" })}>Write a message</button>}
        </Step>
      </ol>
    </section>
  );
  const changed = (
    <section className="bi-card bi-pd cx3-feed" aria-label="What changed">
      <h2>What changed</h2>
      <ul>
        {pod.changed.slice(0, 4).map((x, i) => {
          const m = x.mate ? pod.members.find((y) => y.id === x.mate) : null;
          return (
            <li key={`${x.at}:${i}`}>
              {m ? mateAv(m, 28) : <Av name="?" s={28} hid />}
              <span className="cx3-ft">{x.text}</span>
              <small>{whenWord(x.at)}</small>
            </li>
          );
        })}
      </ul>
      {!pod.changed.length && <p className="bi-mute">Nothing has changed yet.</p>}
    </section>
  );
  if (alone)
    return (
      <div className="cx3-ov">
        {setup}
        {(share || pod.askNames || ask) && needs}
        {pod.changed.length > 0 && changed}
      </div>
    );
  return (
    <div className="cx3-ov">
      {setup}
      <div className="cx3-three">
        {needs}
        {first ? (
          <One tag="Pod unlocked" cls="b" pic={<Logo t={first} lg />} head={openedHead(first)} card="opened">
            <button type="button" className="bi-btn" onClick={() => plan(first)}>Plan account</button>
            <button type="button" className="bi-btn" onClick={() => go({ k: "closest", id: pod.id, co: first.id })}>See paths</button>
          </One>
        ) : (
          <One tag="Pod unlocked" cls="b" head="A company opens here when a pod-mate knows someone there." card="opened">
            <button type="button" className="bi-btn" onClick={() => go({ k: "pod", id: pod.id, tab: "companies" })}>See every company</button>
          </One>
        )}
        <One tag="On the board" pic={newsCo ? <Logo t={newsCo} lg /> : null} head={news ? `${news.text}.` : pod.board.live ? `${count(pod.board.live, "company is", "companies are")} on the board.` : "The board is empty so far."} card="board">
          <button type="button" className="bi-btn" onClick={() => go({ k: "pod", id: pod.id, tab: "board" })}>Open the board</button>
        </One>
      </div>
      <div className={`cx3-half${rest.length ? "" : " alone"}`}>
        {rest.length > 0 && (
          <section className="bi-card cx3-tab" aria-label="Companies your pod opened">
            <h2 className="cx3-th2">Companies your pod opened</h2>
            <ul className="cx3-rows">
              {rest.map((t) => (
                <li key={t.id} data-co={t.id}>
                  <button type="button" className="cx3-p" onClick={() => go({ k: "closest", id: pod.id, co: t.id })}>
                    <Logo t={t} />
                    <span>
                      <b>{t.name}</b>
                      <small>{t.line}</small>
                    </span>
                  </button>
                  <button type="button" className="bi-btn low" onClick={() => plan(t)}>
                    Plan account<span className="sr-only"> for {t.name}</span>
                  </button>
                </li>
              ))}
            </ul>
            {pod.map.adds > rest.length + 1 && (
              <button type="button" className="bi-more" onClick={() => go({ k: "pod", id: pod.id, tab: "companies", only: "adds" })}>{`See all ${num(pod.map.adds)}`}</button>
            )}
          </section>
        )}
        <div>
          <section className="bi-card bi-pd" data-card="reach">
            <div className="cx3-rh">
              <h2>Your reach</h2>
              <button type="button" className="bi-lk" onClick={() => go({ k: "map", id: pod.id })}>See who opens what</button>
            </div>
            {reach.map((r) => (
              <div key={r.label} className="cx3-reach">
                <span>{r.label}</span>
                <i aria-hidden="true"><i className={r.cls} style={{ width: `${(r.n / most) * 100}%` }} /></i>
                <b>{count(r.n, "company", "companies")}</b>
              </div>
            ))}
          </section>
          {changed}
        </div>
      </div>
    </div>
  );
}

/** "Dana works there now" with its company in the sentence, for the card that names it only there. */
const openedHead = (t: TargetView): string => {
  const at = t.locked ? "this company" : t.name;
  return / there\b/.test(t.line) ? `${t.line.replace(/ there\b/, ` at ${at}`)}.` : `${t.line.replace(/ their /, " the ")} at ${at}.`;
};

function Step({ n, title, line, done, now, later, children }: { n: number; title: string; line: string; done?: boolean; now?: boolean; later?: boolean; children?: ReactNode }) {
  return (
    <li className={done ? "done" : later ? "later" : now ? "now" : undefined}>
      <i aria-hidden="true">{done ? <WIc n="check" /> : n}</i>
      <span>
        <b>{title}</b>
        <small>{line}</small>
      </span>
      {done ? <span className="cx3-tag g">Done</span> : children}
    </li>
  );
}

/* ---------- Members ---------- */

function Members3({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <section className="bi-card cx3-tab" aria-label="Members">
      <ul className="cx3-rows cx3-mates">
        {[...pod.members].sort((a, b) => Number(b.me) - Number(a.me) || Number(b.leader) - Number(a.leader)).map((m) => (
          <li key={m.id}>
            <span className="cx3-p">
              {mateAv(m, 40)}
              <span>
                <b>{m.name}</b>
                <small>{[m.me ? "You" : "", m.title || m.fn || ""].filter(Boolean).join(", ")}</small>
              </span>
            </span>
            {m.leader && <span className="cx3-tag">Leader</span>}
            {asking === m.id ? (
              <span className="cx3-sure" role="group" aria-label={`Remove ${m.first}?`}>
                {`Remove ${m.first}?`}
                <button type="button" className="bi-btn low" onClick={() => (setAsking(null), void run({ op: "remove", pod: pod.id, member: m.id }))}>Yes, remove</button>
                <button type="button" className="bi-btn low" onClick={() => setAsking(null)}>Keep</button>
              </span>
            ) : (
              <>
                {pod.isLeader && !m.me && (
                  <button type="button" className="bi-lk cx3-red" onClick={() => setAsking(m.id)}>
                    Remove<span className="sr-only"> {m.first}</span>
                  </button>
                )}
                <button type="button" className="bi-btn low" onClick={() => go(m.me ? { k: "share" } : { k: "mate", id: pod.id, mate: m.id })}>
                  {m.me ? "What you share" : "See network"}
                  {!m.me && <span className="sr-only"> of {m.first}</span>}
                </button>
              </>
            )}
          </li>
        ))}
        {pod.invited.map((i) => (
          <li key={i.id}>
            <span className="cx3-p">
              <Av name={i.name} id={i.id} s={40} />
              <span>
                <b>{i.name}</b>
                <small>Has not joined yet</small>
              </span>
            </span>
            <span className="cx3-tag b">Invited</span>
            {pod.isLeader && (
              <button type="button" className="bi-btn low" onClick={() => void run({ op: "uninvite", pod: pod.id, member: i.id })}>
                Take back<span className="sr-only"> the invite to {i.name}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
