"use client";
/**
 * Pods (lib/pods, RN_PODS): your pods, starting and joining one, and every screen inside a pod. The pod's screens live
 * in this component's own state and ride in the address (?p=pods&pod=<id>&pv=<screen>&co=<id>, live.ts), so a link or a
 * reload opens the same pod, tab and screen. An open pod stays fresh: on focus, when the tab shows again, and by a gentle poll.
 * "Only your pod sees this" is drawn once, at the foot of every screen, by this page alone.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Avatar } from "../../ui/Avatar";
import { useApp, takeOpenedPods, podsOpenedDone } from "../shell/pages";
import { HowThis } from "../HowThis";
import { ONLY_POD, POD_MAX_SAY, count, plural, shareCopy, type PodLevel } from "@/lib/pods/core";
import { act, getJoin, getList, getPod, type PodPageView, type PodsListView, type TargetView } from "./api";
import { Closest, Legend, NetworkMap, Ring } from "./PodViz";
import { Board, GiveTake, Invite, MateNet, Needs, Pitch, Plan, Reach, Share, Talk } from "./PodMore";
import { Back, Failed, Logo, PodAdds, NUM_WORD, Pill, Stat, TABS, Tag, useFlash, type Go, type Run, type Screen, type Tab } from "./parts";
import { FAILED_LOAD, keepFresh, screenFromQuery, searchFor, toTop } from "./live";
import "./pods.css";


/** The screen to open on: the address the app opened with (a link, a reload), else the address as it stands. */
function firstScreen(): Screen {
  const q = takeOpenedPods() ?? (typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null);
  return screenFromQuery(q);
}
/** The open screen rides in the address (live.ts searchFor), on the current history entry, so a reload reopens it. */
function writeScreen(s: Screen) {
  if (typeof window === "undefined") return;
  try {
    const next = `${window.location.pathname}${searchFor(window.location.search, s)}${window.location.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", next);
  } catch {
    /* an address that can't be written leaves the screen in the page alone */
  }
}
/** What makes two screens the same place: a tab inside one pod is the same place (the tabs stay where they are). */
const placeOf = (s: Screen) => (s.k === "pod" ? `pod:${s.id}` : `${s.k}:${"id" in s ? s.id : ""}:${"co" in s ? s.co ?? "" : ""}:${"mate" in s ? s.mate : ""}`);

export function PodsPage() {
  const [screen, setScreen] = useState<Screen>(firstScreen);
  const rootRef = useRef<HTMLDivElement>(null);
  const go = useCallback((s: Screen) => {
    podsOpenedDone();
    setScreen(s);
    writeScreen(s);
  }, []);
  // Every screen opens at its top, after it is drawn (the page may scroll inside the app's own frame).
  const place = placeOf(screen);
  const firstPlace = useRef(true);
  useLayoutEffect(() => {
    if (firstPlace.current) return void (firstPlace.current = false);
    toTop(rootRef.current, window);
  }, [place]);
  const flash = useFlash();
  const podId = "id" in screen && screen.k !== "join" ? screen.id : null;
  const only = screen.k === "pod" && screen.tab === "targets" && screen.only ? screen.only : null;
  const co = screen.k === "closest" ? screen.co : null;
  const [show, setShow] = useState(0);
  const [pod, setPod] = useState<PodPageView | null>(null);
  const [podErr, setPodErr] = useState<string | null>(null);
  const asked = useRef({ n: 0, stamp: null as string | null });
  // Only the newest read's answer is kept. A gentle poll sends the stamp on screen and changes nothing while it still holds.
  const load = useCallback(
    async (gentle: boolean) => {
      if (!podId) return;
      const mine = ++asked.current.n;
      try {
        const next = await getPod(podId, { show, co, only, since: gentle ? asked.current.stamp : null });
        if (mine !== asked.current.n) return;
        if (next) {
          asked.current.stamp = next.stamp;
          setPod(next);
        }
        setPodErr(null);
      } catch (e) {
        if (mine === asked.current.n && !gentle) setPodErr((e as Error).message);
      }
    },
    [podId, show, co, only],
  );
  const reload = useCallback(() => load(false), [load]);
  useEffect(() => {
    setShow(0);
  }, [podId, only]);
  useEffect(() => {
    if (!podId) {
      asked.current.stamp = null;
      return setPod(null);
    }
    if (pod?.id !== podId) {
      asked.current.stamp = null;
      setPod(null);
    }
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);
  // While a pod is open: fresh on focus and when the tab shows again, and a gentle poll, paused while hidden.
  useEffect(() => {
    if (!podId || typeof window === "undefined") return;
    return keepFresh(() => void load(false), () => void load(true), { win: window, doc: document, setInterval: (fn, ms) => window.setInterval(fn, ms), clearInterval: (t) => window.clearInterval(t) });
  }, [podId, load]);
  const run = useCallback(
    async (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => {
      try {
        const r = await act(body);
        // The card changed under the member: nothing was applied. Show the pod as it stands and say what happened.
        if (r.stale) {
          flash.say(r.message, true);
          if (r.fresh && r.fresh.id === podId && !only && !show) {
            asked.current.n++;
            asked.current.stamp = r.fresh.stamp;
            setPod(r.fresh);
          } else await reload();
          return null;
        }
        flash.say(r.message);
        await reload();
        after?.(r);
        return r;
      } catch (e) {
        flash.say((e as Error).message, true);
        return null;
      }
    },
    [reload, flash, podId, only, show],
  );
  const more = useCallback(() => setShow((n) => Math.max(n, pod?.listed.shown ?? 0) + (pod?.listed.page ?? 60)), [pod]);

  let body: ReactNode;
  if (screen.k === "list") body = <PodsList go={go} run={run} />;
  else if (screen.k === "start") body = <Start go={go} run={run} />;
  else if (screen.k === "join") body = <Join id={screen.id} link={screen.link} go={go} run={run} />;
  else if (screen.k === "share") body = <Share go={go} run={run} />;
  else if (podErr && !pod)
    body = (
      <div className="pd-page">
        <Back onClick={() => go({ k: "list" })}>Pods</Back>
        <Failed text={podErr} onRetry={() => void reload()} />
      </div>
    );
  else if (!pod) body = <div className="pd-page pd-wait" aria-busy="true">Opening the pod</div>;
  else if (screen.k === "pod") body = <PodHome pod={pod} tab={screen.tab} go={go} run={run} more={more} />;
  else if (screen.k === "invite") body = <Invite pod={pod} go={go} run={run} />;
  else if (screen.k === "closest") body = <ClosestScreen pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "map") body = <MapScreen pod={pod} go={go} run={run} />;
  else if (screen.k === "plan") body = <Plan pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "pitch") body = <Pitch pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "give") body = <GiveTake pod={pod} go={go} />;
  else body = <MateNet pod={pod} mate={screen.mate} go={go} run={run} />;
  return (
    <div className="pd-root" ref={rootRef}>
      {flash.node}
      {body}
      <p className="pd-only">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4.5 7V5.5a3.5 3.5 0 0 1 7 0V7M3.5 7h9v6.5h-9z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {ONLY_POD}
      </p>
    </div>
  );
}

/* ---------- Your pods ---------- */

function PodsList({ go, run }: { go: Go; run: Run }) {
  const [list, setList] = useState<PodsListView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => (setErr(null), getList().then(setList, (e: Error) => setErr(e.message || FAILED_LOAD))), []);
  useEffect(() => void load(), [load]);
  if (err) return <div className="pd-page"><Failed text={err} onRetry={() => void load()} /></div>;
  if (!list) return <div className="pd-page pd-wait" aria-busy="true">Loading your pods</div>;
  const left = list.perMember - list.pods.length;
  return (
    <div className="pd-page">
      <div className="pd-head">
        <div>
          <h1 className="pd-h1">Your pods</h1>
          <p className="pd-sub">A small group of fractionals who share one ideal client.</p>
        </div>
        <div className="pd-head-acts">
          <span className="pd-count">{`${list.pods.length} of ${list.perMember} pods`}</span>
          <button type="button" className="pd-btn ghost" onClick={() => go({ k: "share" })}>What you share</button>
        </div>
      </div>
      <div className="pd-grid">
        {list.pods.map((p) => (
          <article key={p.id} className="pd-card">
            <Tag tone={p.isLeader ? "dark" : "green"}>{p.isLeader ? "You lead it" : `${p.leader} leads it`}</Tag>
            <h2 className="pd-h2">{p.name}</h2>
            <div className="pd-avs">
              {p.members.map((m) => (
                <Avatar key={m.id} name={m.name} id={m.id} pic={m.pic} s={32} label={m.name} />
              ))}
              <span className="pd-muted">{count(p.size, "person", "people")}</span>
            </div>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "pod", id: p.id, tab: "targets" })}>Open the pod</button>
            </div>
          </article>
        ))}
        {left > 0 ? (
          <article className="pd-card dashed">
            <Tag tone="gold">{`${left} ${left === 1 ? "spot" : "spots"} left`}</Tag>
            <h2 className="pd-h2">{left === 1 ? "Room for one more pod" : `Room for ${left} more pods`}</h2>
            <p className="pd-line">{`You can be in up to ${list.perMember} pods.`}</p>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "start" })}>Start a pod</button>
            </div>
          </article>
        ) : null}
      </div>
      {list.invites.length ? (
        <section className="pd-sec">
          <h2 className="pd-h3">Invites waiting</h2>
          <div className="pd-grid">
            {list.invites.map((i) => (
              <article key={i.id} className="pd-card">
                <Tag>{`Invite from ${i.fromName}`}</Tag>
                <h2 className="pd-h2">{i.name}</h2>
                <p className="pd-line">{`${i.size} of 8 people so far.`}</p>
                <div className="pd-acts">
                  <button type="button" className="pd-btn primary" onClick={() => go({ k: "join", id: i.id, link: "" })}>Join the pod</button>
                  <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "decline", pod: i.id }, () => void load())}>Not now</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* ---------- Start a pod ---------- */

function Start({ go, run }: { go: Go; run: Run }) {
  const [name, setName] = useState<string | null>(null);
  const [list, setList] = useState<PodsListView | null>(null);
  useEffect(() => void getList().then((l) => (setList(l), setName((n) => n ?? l.defaultName)), () => setName((n) => n ?? "")), []);
  const full = !!list && list.pods.length >= list.perMember;
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <h1 className="pd-h1">Start a pod</h1>
      <section className="pd-card">
        <Tag>Step 1</Tag>
        <h2 className="pd-h2">Name your pod</h2>
        <label className="pd-field">
          <span>The pod&apos;s name</span>
          <input className="pd-input" value={name ?? ""} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="For example, SaaS and Fintech, 51 to 200 people" />
        </label>
        <p className="pd-line">Merlin took the name from your ideal client.</p>
      </section>
      <section className="pd-card">
        <Tag>Step 2</Tag>
        <h2 className="pd-h2">Invite your pod next</h2>
        <p className="pd-line">{`${POD_MAX_SAY}, by name or by link.`}</p>
        {full ? <p className="pd-warn">You can be in up to 3 pods. Leave one to start another.</p> : null}
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" disabled={full || name === null} onClick={() => void run({ op: "start", name }, (r) => r.pod && go({ k: "invite", id: r.pod }))}>
            Start the pod
          </button>
        </div>
      </section>
    </div>
  );
}

/* ---------- Join: the one question ---------- */

function Join({ id, link, go, run }: { id: string; link: string; go: Go; run: Run }) {
  const [j, setJ] = useState<{ name: string; leader: string; size: number; max: number; already: boolean; reach: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => void getJoin(id, link).then(setJ, (e: Error) => setErr(e.message)), [id, link]);
  if (err) return <div className="pd-page pd-narrow"><Back onClick={() => go({ k: "list" })}>Pods</Back><h1 className="pd-h1">{err}</h1></div>;
  if (!j) return <div className="pd-page pd-wait" aria-busy="true">Opening the invite</div>;
  const join = (share: boolean) => void run({ op: "join", pod: id, link, share }, () => go({ k: "pod", id, tab: "targets" }));
  // The words say what is true for the setting in force: names, or counts only.
  const say = shareCopy(j.reach);
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <p className="pd-eyebrow">{`Joining ${j.leader}'s pod`}</p>
      <h1 className="pd-h1">{j.name}</h1>
      <section className="pd-card">
        <Tag tone="gold">Who you know</Tag>
        <h2 className="pd-h2">{say.ask}</h2>
        <p className="pd-line">{say.line}</p>
        <div className="pd-sample" aria-label="What a pod-mate sees">
          <span className="pd-sample-k">What a pod-mate sees</span>
          <span className="pd-sample-v"><b>{say.sampleLead}</b> {say.sampleRest}</span>
        </div>
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" onClick={() => join(true)}>{say.yes}</button>
          <button type="button" className="pd-btn ghost" onClick={() => join(false)}>Not now</button>
        </div>
        <HowThis>{say.how}</HowThis>
      </section>
    </div>
  );
}

/* ---------- one pod ---------- */

/**
 * The pod's head: its name, one primary action, and one settings menu that holds every admin control (invite, rename,
 * sharing, leave) and the two side screens. Under it, the pod in one row: each pod-mate with their function, and the
 * first function nobody covers as one small chip.
 */
function PodHead({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const c = useApp();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leader = pod.members.find((m) => m.leader);
  const gap = pod.coverage.gaps[0];
  const canInvite = pod.isLeader && pod.room > 0;
  // One primary action: a pod of one invites; a pod with people opens its map.
  const primary = canInvite && pod.size < 2 ? { t: "Invite people", go: () => go({ k: "invite", id: pod.id }) } : { t: "See the map", go: () => go({ k: "map", id: pod.id }) };
  const pick = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  return (
    <>
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <div className="pd-head pd-home-head">
        <div className="pd-grow">
          {renaming !== null ? (
            <form
              className="pd-rename"
              onSubmit={(e) => {
                e.preventDefault();
                void run({ op: "rename", pod: pod.id, name: renaming }, () => setRenaming(null));
              }}
            >
              <input className="pd-input" value={renaming} maxLength={80} onChange={(e) => setRenaming(e.target.value)} aria-label="The pod's name" autoFocus />
              <button type="submit" className="pd-btn primary">Save the name</button>
              <button type="button" className="pd-btn ghost" onClick={() => setRenaming(null)}>Cancel</button>
            </form>
          ) : (
            <h1 className="pd-h1 pd-home-h1">{pod.name}</h1>
          )}
          <p className="pd-sub">{`${pod.isLeader ? "You lead it" : `${leader?.first ?? "Someone"} leads it`} · ${pod.size} of ${count(pod.max, "person", "people")}`}</p>
        </div>
        <div className="pd-head-acts">
          <button type="button" className="pd-btn primary" onClick={primary.go}>{primary.t}</button>
          <div className="pd-menu">
            <button type="button" className="pd-btn ghost" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>Pod settings</button>
            {menu ? (
              <>
                <button type="button" className="pd-menu-back" aria-label="Close the menu" onClick={() => setMenu(false)} />
                <div className="pd-menu-list" role="menu">
                  {pod.isLeader ? <button type="button" role="menuitem" onClick={pick(() => go({ k: "invite", id: pod.id }))}>Invite people</button> : null}
                  {pod.isLeader ? <button type="button" role="menuitem" onClick={pick(() => setRenaming(pod.name))}>Rename the pod</button> : null}
                  <button type="button" role="menuitem" onClick={pick(() => go({ k: "share" }))}>What you share</button>
                  <button type="button" role="menuitem" onClick={pick(() => go({ k: "give", id: pod.id }))}>Give and take</button>
                  <button type="button" role="menuitem" onClick={pick(() => c.openPage("warm" as never))}>My network</button>
                  <button type="button" role="menuitem" className="warn" onClick={pick(() => setLeaving(true))}>Leave the pod</button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
      {leaving ? (
        <section className="pd-card pd-ask" role="alertdialog" aria-label="Leave the pod">
          <Tag tone="gold">Leave the pod</Tag>
          <h2 className="pd-h2">{`Leave ${pod.name}?`}</h2>
          <p className="pd-line">Your pod stops seeing who you know at once.</p>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" onClick={() => void run({ op: "leave", pod: pod.id }, () => go({ k: "list" }))}>Yes, leave</button>
            <button type="button" className="pd-btn ghost" onClick={() => setLeaving(false)}>Stay in the pod</button>
          </div>
        </section>
      ) : null}
      <ul className="pd-strip" aria-label="Who is in the pod, and what each covers">
        {pod.members.map((m) => (
          <li key={m.id}>
            <Avatar name={m.name} id={m.id} pic={m.pic} s={32} label={m.name} />
            <span>
              <b>{m.me ? "You" : m.first}</b>
              <i>{m.fn ?? "No function yet"}</i>
            </span>
          </li>
        ))}
        {gap ? (
          <li className="gap">
            {canInvite ? (
              <button type="button" onClick={() => go({ k: "invite", id: pod.id })}>{`${gap} open`}</button>
            ) : (
              <span>{`${gap} open`}</span>
            )}
          </li>
        ) : null}
      </ul>
    </>
  );
}

/** How many pod-mates have a way in: "1 pod-mate has a way in", "3 pod-mates have a way in". */
const wayIn = (n: number) => `${n} ${plural(n, "pod-mate has", "pod-mates have")} a way in`;

/** The pod's first screen leads with the companies: the closest few, each with one next action. */
function TopTargets({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  if (!pod.top.length) return null;
  return (
    <section className="pd-sec pd-top">
      <h2 className="pd-h3">Top opportunities</h2>
      <div className="pd-topgrid">
        {pod.top.map((t) => (
          <article key={t.id} className="pd-card pd-opp">
            <Pill label={t.label} />
            <div className="pd-bc-top">
              <Logo t={t} />
              <h3 className="pd-h2">{t.name}</h3>
            </div>
            <p className="pd-line">{wayIn(t.together)}</p>
            <div className="pd-acts">
              {t.board ? (
                <button type="button" className="pd-btn primary" onClick={() => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }))}>Open the plan</button>
              ) : (
                <button type="button" className="pd-btn primary" onClick={() => void run({ op: "card", pod: pod.id, company: t.id })}>Add to board</button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function PodHome({ pod, tab, go, run, more }: { pod: PodPageView; tab: Tab; go: Go; run: Run; more: () => void }) {
  const say = shareCopy(pod.reach);
  const [needsFor, setNeedsFor] = useState<TargetView | null>(null);
  return (
    <div className="pd-page pd-home">
      <PodHead pod={pod} go={go} run={run} />
      {pod.listed.only ? null : <PodAdds pod={pod} go={go} />}
      <TopTargets pod={pod} go={go} run={run} />
      {pod.forYou.length ? (
        <ul className="pd-foryou" aria-label="For you">
          {pod.forYou.map((f, i) => (
            <li key={i}>
              <button
                type="button"
                className="pd-fy"
                onClick={() => (f.go === "board" ? go({ k: "pod", id: pod.id, tab: "board" }) : f.go.startsWith("plan:") ? go({ k: "plan", id: pod.id, co: f.go.slice(5) }) : f.go === "messages" ? go({ k: "pod", id: pod.id, tab: "talk" }) : undefined)}
              >
                <span className={`pd-fy-dot ${f.tone}`} aria-hidden="true" />
                {f.text}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {pod.myShare === null ? (
        <section className="pd-card pd-ask">
          <Tag tone="gold">Who you know</Tag>
          <h2 className="pd-h2">{say.ask}</h2>
          <p className="pd-line">{say.line}</p>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" onClick={() => void run({ op: "share", pod: pod.id, on: true })}>{say.yes}</button>
            <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "share", pod: pod.id, on: false })}>Not now</button>
          </div>
        </section>
      ) : null}
      <div className="pd-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`pd-tabb${tab === t.key ? " on" : ""}`} onClick={() => go({ k: "pod", id: pod.id, tab: t.key })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "targets" ? <Targets pod={pod} go={go} onNeeds={setNeedsFor} run={run} more={more} /> : null}
      {tab === "board" ? <Board pod={pod} go={go} run={run} /> : null}
      {tab === "reach" ? <Reach pod={pod} go={go} run={run} /> : null}
      {tab === "talk" ? <Talk pod={pod} run={run} /> : null}
      {needsFor ? <Needs pod={pod} t={needsFor} onClose={() => setNeedsFor(null)} run={run} /> : null}
    </div>
  );
}

function Targets({ pod, go, onNeeds, run, more }: { pod: PodPageView; go: Go; onNeeds: (t: TargetView) => void; run: Run; more: () => void }) {
  const p = pod.paths;
  const l = pod.listed;
  // Who's closest may carry one company from past the listed page: the list itself stays the listed page.
  const rows = pod.targets.slice(0, l.shown);
  const left = l.total - l.shown;
  return (
    <section className="pd-sec">
      {l.only === "adds" ? (
        <div className="pd-head">
          <h2 className="pd-h2">{`Your pod adds ${count(l.total, "company", "companies")}`}</h2>
          <button type="button" className="pd-btn ghost" onClick={() => go({ k: "pod", id: pod.id, tab: "targets" })}>Show every target</button>
        </div>
      ) : null}
      <Legend />
      {rows.length === 0 ? <p className="pd-empty">No targets yet. Pod-mates who share who they know add paths here.</p> : null}
      <ul className="pd-targets">
        {rows.map((t) => (
          <li key={t.id} className="pd-trow">
            <button type="button" className="pd-trow-main" onClick={() => go({ k: "closest", id: pod.id, co: t.id })}>
              <Logo t={t} />
              <span className="pd-tname">{t.name}</span>
              <span className="pd-tpills">
                <Pill label={t.label} />
                {t.warmest ? <Pill label="Warmest" /> : null}
              </span>
              <span className="pd-tline">{t.line}</span>
              <span className="pd-trings">
                {pod.members.map((m) => (
                  <Ring key={m.id} m={m} level={(t.ties.find((y) => y.mate === m.id)?.level ?? "none") as PodLevel} s={34} />
                ))}
              </span>
            </button>
            <span className="pd-trow-acts">
              {t.inside.includes(pod.me) ? (
                <button type="button" className="pd-btn ghost sm" onClick={() => onNeeds(t)}>{`${t.locked ? "This company" : t.name} needs...`}</button>
              ) : null}
              {t.board ? null : (
                <button type="button" className="pd-btn ghost sm" onClick={() => void run({ op: "card", pod: pod.id, company: t.id })}>Add to board</button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <div className="pd-cut">
          <span>{`Showing ${l.shown.toLocaleString("en-US")} of ${count(l.total, "target", "targets")}`}</span>
          <button type="button" className="pd-btn ghost sm" onClick={more}>{`Show ${Math.min(left, l.page)} more`}</button>
        </div>
      ) : null}
      <section className="pd-card pd-paths">
        <Tag>What your pod&apos;s paths show</Tag>
        <h2 className="pd-h2">{`${pod.withPath} ${pod.withPath === 1 ? "target has" : "targets have"} a way in through your pod`}</h2>
        <div className="pd-stats">
          <Stat n={p.inside} label="Inside now" />
          <Stat n={p.worked + p.knows} label="1 step" />
          <Stat n={p.two} label="2 steps" />
          <Stat n={p.three} label="3 or more of you" />
        </div>
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" onClick={() => go({ k: "map", id: pod.id })}>See the network map</button>
        </div>
      </section>
    </section>
  );
}
/* ---------- Who's closest ---------- */

function ClosestScreen({ pod, co, go, run }: { pod: PodPageView; co: string; go: Go; run: Run }) {
  const t = pod.targets.find((x) => x.id === co);
  if (!t)
    return (
      <div className="pd-page">
        <Back onClick={() => go({ k: "pod", id: pod.id, tab: "targets" })}>Pod targets</Back>
        <h1 className="pd-h1">That company isn&apos;t one of your pod targets now.</h1>
      </div>
    );
  const plan = () => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }));
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "targets" })}>Pod targets</Back>
      <p className="pd-eyebrow">Who&apos;s closest</p>
      <h1 className="pd-h1">{t.name}</h1>
      <p className="pd-lede">
        <Pill label={t.label} />
        {t.warmest ? <Pill label="Warmest" /> : null} {t.line}
      </p>
      <Legend />
      <div className="pd-two">
        <section className="pd-card pd-cl-card">
          <Closest t={t} members={pod.members} />
        </section>
        <aside className="pd-side">
          <section className="pd-card">
            <Tag tone="dark">Best way in</Tag>
            <h2 className="pd-h2">{t.line}</h2>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary wide" onClick={plan}>Open the plan</button>
            </div>
          </section>
          <section className="pd-card">
            <ul className="pd-thick">
              <li><span style={{ height: 2 }} />1 of you</li>
              <li><span style={{ height: 4 }} />2 of you</li>
              <li><span style={{ height: 6 }} />3 or more</li>
            </ul>
            <HowThis>Each line runs from a pod-mate into the company. A thicker line means more of you share that path. A dashed line is 2 steps.</HowThis>
          </section>
        </aside>
      </div>
    </div>
  );
}

/* ---------- Network map ---------- */

/** A described company inside a sentence: "a SaaS company of 51 to 200 people". */
const lower = (name: string) => (/^A company/.test(name) ? `a${name.slice(1)}` : `a ${name}`);

function MapScreen({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  // The picture and the short lists draw the closest few. Every number is the server's, counted across every target
  // with a path (pod.withPath, pod.map), never from the listed page.
  const withPath = pod.targets.slice(0, pod.listed.shown).filter((t) => t.together > 0);
  const shown = withPath.slice(0, 12);
  const n = pod.members.length;
  const who = NUM_WORD[n] ?? String(n);
  const head = pod.map.alone.companies > 0 && pod.map.together.companies >= 2 * pod.map.alone.companies ? `${who} of you reach ${Math.floor(pod.map.together.companies / pod.map.alone.companies)} times more companies` : `${who} of you reach ${count(pod.map.together.companies, "company", "companies")}`;
  const together = pod.map.together2;
  const best = withPath.slice(0, 5);
  const reach = new Map(pod.map.byMate.map((m) => [m.mate, m.companies] as const));
  const reachOf = (id: string) => reach.get(id) ?? 0;
  // Most reach first, so the pod sees in one look who reaches the most companies; ties by name.
  const nameOf = (m: (typeof pod.members)[number]) => (m.me ? "You" : m.first);
  const byReach = [...pod.members].sort((a, b) => reachOf(b.id) - reachOf(a.id) || nameOf(a).localeCompare(nameOf(b)));
  // The plan's company is the member's pick, named on the card: nothing is planned by position.
  const [planFor, setPlanFor] = useState("");
  const picked = best.find((t) => t.id === planFor) ?? null;
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "targets" })}>{pod.name}</Back>
      <p className="pd-eyebrow">Pod network map</p>
      <h1 className="pd-h1">{head}</h1>
      <div className="pd-two">
        <section className="pd-card">
          {shown.length ? <NetworkMap pod={pod} shown={shown} /> : <p className="pd-empty">No paths yet. Pod-mates who share who they know fill this map.</p>}
          <ul className="pd-legend">
            <li><span className="pd-dot pd-dot-glow" aria-hidden="true" />3 or more of you get in</li>
            <li><span className="pd-dot pd-dot-ring" aria-hidden="true" />2 of you</li>
            <li><span className="pd-dot pd-dot-small" aria-hidden="true" />1 of you</li>
          </ul>
          <p className="pd-muted">{`Showing your ${shown.length} closest ${plural(shown.length, "target", "targets")} of ${pod.withPath.toLocaleString("en-US")}.`}</p>
        </section>
        <aside className="pd-side">
          <section className="pd-card">
            <Tag>How reach adds up</Tag>
            <div className="pd-add">
              <span className="pd-add-k">Alone</span>
              <span><b>{pod.map.alone.companies}</b> {plural(pod.map.alone.companies, "company", "companies")}</span>
              <span><b>{pod.map.alone.ways}</b> {plural(pod.map.alone.ways, "way in", "ways in")}</span>
            </div>
            <div className="pd-add big">
              <span className="pd-add-k">{`With your pod of ${n}`}</span>
              <span><b>{pod.map.together.companies}</b> {plural(pod.map.together.companies, "company", "companies")}</span>
              <span><b>{pod.map.together.ways}</b> {plural(pod.map.together.ways, "way in", "ways in")}</span>
            </div>
            <div className="pd-three">
              <b>{pod.map.three}</b>
              <span>{`${plural(pod.map.three, "company", "companies")} where 3 or more of you can get in`}</span>
            </div>
            <PodAdds pod={pod} go={go} />
          </section>
        </aside>
      </div>
      <div className="pd-grid three">
        <section className="pd-card">
          <Tag tone="dark">Target together</Tag>
          <ul className="pd-list">
            {together.length ? together.map((t) => (
              <li key={t.id}><Logo t={t} /><span className="pd-grow">{t.name}</span><span className="pd-pill pd-pill-warm">{`${t.together} of you`}</span></li>
            )) : <li className="pd-muted">None yet with 2 or more of you.</li>}
          </ul>
        </section>
        <section className="pd-card">
          <Tag>Best way in at each</Tag>
          <ul className="pd-list">
            {best.map((t) => (
              <li key={t.id}><span className="pd-grow">{t.name}</span><span className="pd-muted">{t.line}</span></li>
            ))}
          </ul>
        </section>
        <section className="pd-card">
          <Tag tone="gold">Reach by pod-mate</Tag>
          <ul className="pd-list">
            {byReach.map((m) => (
              <li key={m.id}>
                <Avatar name={m.name} id={m.id} pic={m.pic} s={28} label={m.first} />
                <span className="pd-grow">{nameOf(m)}</span>
                <span><b>{reachOf(m.id)}</b> {plural(reachOf(m.id), "company", "companies")}</span>
              </li>
            ))}
          </ul>
          <p className="pd-muted">Most reach first</p>
        </section>
      </div>
      {best.length ? (
        <section className="pd-card pd-planpick">
          <Tag tone="dark">Next step</Tag>
          <h2 className="pd-h2">{picked ? `Plan your way into ${picked.locked ? lower(picked.name) : picked.name}` : "Pick a company to plan"}</h2>
          <label className="pd-field">
            <span>The company to plan</span>
            <select className="pd-select" value={planFor} onChange={(e) => setPlanFor(e.target.value)}>
              <option value="">Pick a company</option>
              {best.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" disabled={!picked} onClick={() => picked && void run({ op: "plan", pod: pod.id, company: picked.id }, () => go({ k: "plan", id: pod.id, co: picked.id }))}>
              {picked && !picked.locked && picked.name.length <= 24 ? `Plan ${picked.name}` : "Open the plan"}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
