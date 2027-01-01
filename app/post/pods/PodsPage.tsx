"use client";
/**
 * Pods (lib/pods, RN_PODS): your pods, starting and joining one, and every screen inside a pod. Inside a pod the
 * member moves between four sections, Overview, Companies, Board and Talk: on a desktop from the pod rail beside the
 * folded sidebar (PodNav.tsx PodRail, drawn by the shell from podNav.ts), on a phone from the pod bar under the top bar
 * and its sheet (PodBar). The screen rides in the address (?p=pods&pod=<id>&pv=<screen>&co=<id>, live.ts), each move
 * is a history entry so Back goes back a screen, and a link or a reload opens the same pod and screen. The Pods item
 * itself (?p=pods) opens the right pod (live.ts landing) on Overview. An open pod stays fresh: on
 * focus, when the tab shows again, and by a gentle poll. "Only your pod sees this" is drawn once, at the foot of the
 * screen, by this page alone, and never under a card only the member sees.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Avatar } from "../../ui/Avatar";
import { useApp, takeOpenedPods, podsOpenedDone, podWasAsked } from "../shell/pages";
import { HowThis } from "../HowThis";
import { NAMES_SWITCH } from "@/lib/policy/words";
import { NAMES_HERE, ONLY_POD, POD_INVITE_SAY, count, plural, podCountSay, reachHead, shareCopy, wayInSay, type PodLevel } from "@/lib/pods/core";
import { act, getJoin, getList, getPod, type CardView, type PodPageView, type PodsListView, type TargetView } from "./api";
import { Closest, Legend, NetworkMap, Ring } from "./PodViz";
import { dayWords, Board, GiveTake, Invite, MateNet, Needs, Pitch, Plan, Reach, Share, Talk } from "./PodMore";
import { Back, Failed, Logo, PodAdds, Pill, Stat, Tag, useFlash, type Go, type Run, type Screen } from "./parts";
import { FAILED_LOAD, MEMORY_KEY, keepFresh, landing, podOf, readMemory, remember, screenFromQuery, searchFor, toTop } from "./live";
import { BOARD_COLUMNS, type BoardColumn } from "@/lib/pods/core";
import { Lane, useOver } from "../../ui/instant";
import { podNav } from "./podNav";
import { PodBar } from "./PodNav";
import { onCommunityHome } from "../ui3/communityHome";
import "./pods.css";


/** The screen to open on: the address the app opened with (a link, a reload), else the address as it stands. */
function firstScreen(): Screen {
  const q = takeOpenedPods() ?? (typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null);
  return screenFromQuery(q);
}
/** This app's own history depth on the entry (TradingPost.tsx entryDepth): a pod's screens are all one level, the page's. */
const depthHere = () => {
  const d = (typeof window !== "undefined" && window.history.state?.tpd) as unknown;
  return typeof d === "number" ? d : 1;
};
/**
 * The open screen rides in the address (live.ts searchFor). A move to another screen is an entry of its own ("push"), so
 * the browser's Back returns to the screen before; opening the right pod from the Pods item takes the item's own entry
 * ("replace"), so Back from it leaves Pods.
 */
function writeScreen(s: Screen, how: "push" | "replace") {
  if (typeof window === "undefined") return;
  try {
    const next = `${window.location.pathname}${searchFor(window.location.search, s)}${window.location.hash}`;
    if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    if (how === "push") window.history.pushState({ ...window.history.state, tpd: depthHere(), tpSheet: undefined }, "", next);
    else window.history.replaceState(window.history.state, "", next);
  } catch {
    /* an address that can't be written leaves the screen in the page alone */
  }
}
/** Which pod was last open and the section each was left on, kept in this browser (live.ts PodMemory). */
function loadMemory() {
  try {
    return readMemory(window.localStorage.getItem(MEMORY_KEY));
  } catch {
    return readMemory(null);
  }
}
function keepMemory(s: Screen) {
  try {
    window.localStorage.setItem(MEMORY_KEY, JSON.stringify(remember(loadMemory(), s, new Date().toISOString())));
  } catch {
    /* private windows keep nothing: the Pods item then opens by the pods' own activity */
  }
}
/** What makes two screens the same place: a section inside one pod is a place of its own (each opens at its top). */
const placeOf = (s: Screen) => (s.k === "pod" ? `pod:${s.id}:${s.tab}` : `${s.k}:${"id" in s ? s.id : ""}:${"co" in s ? s.co ?? "" : ""}:${"mate" in s ? s.mate : ""}`);

/** The look of Dec 28, 2026 (RN_COMM3, ui3/work/community/new/Pods3.tsx): the ground every screen stands on, and a pod's own page with its tabs. */
export interface PodsLook {
  Ground: ComponentType<{ children: ReactNode }>;
  Pod: ComponentType<{ pod: PodPageView; list: PodsListView | null; screen: Screen; go: Go; run: Run; /** Something on this screen is the member's alone. */ onlyYou: boolean; /** Companies or Settings, as they are. */ children: ReactNode }>;
}

const podLane = new Lane<PodPageView>("pod", "Your pod's board");
/** What these taps set, for the line that says one didn't save before they signed out. */
const SEES = "What your pod sees";
/** What a tap on the board, or on what this pod sees, looks like at once: refused, it goes back and says why. Null: it waits for the server (it asks somebody, adds, or can't be undone). */
export function podShown(b: Record<string, unknown>): { key: string; what?: string; show: (v: PodPageView) => PodPageView } | null {
  const card = (f: (c: CardView) => CardView | null) => (v: PodPageView): PodPageView => (v.id === b.pod ? { ...v, board: { ...v.board, cards: v.board.cards.flatMap((c) => (c.id === b.card ? (f(c) ?? []) : c)) } } : v);
  const key = `${b.pod}:${b.card ?? ""}:`;
  switch (b.op) {
    case "move":
      // Lost and Not now take it off the board.
      return { key: `${key}at`, show: card((c) => (BOARD_COLUMNS.some((x) => x.key === b.column) ? { ...c, column: b.column as BoardColumn } : null)) };
    case "archive":
      return b.on === true ? { key: `${key}at`, show: card(() => null) } : null;
    case "help":
      return { key: `${key}help`, show: card((c) => ({ ...c, helpingMe: b.on === true })) };
    case "hideCard":
      return { key: `${key}hide`, show: (v) => (v.id === b.pod ? { ...v, board: { ...v.board, hidden: b.on ? [...new Set([...v.board.hidden, String(b.card)])] : v.board.hidden.filter((x) => x !== b.card) } } : v) };
    case "share": {
      const names = b.on === true && b.names === true;
      return { key: `${key}share`, what: SEES, show: (v) => (v.id === b.pod ? { ...v, myShare: b.on === true, myNames: names, askNames: false, ...(names ? { namesOn: true } : {}) } : v) };
    }
    case "keepCount":
      return { key: `${key}share`, what: SEES, show: (v) => (v.id === b.pod ? { ...v, askNames: false, myNames: false } : v) };
    // Every pod at once: the same switch Settings has.
    case "names":
      return { key: "names", what: SEES, show: (v) => ({ ...v, namesOn: b.on === true, myNames: b.on === true && v.myShare !== false }) };
    case "filter":
      return { key: `${key}filter`, show: (v) => (v.id === b.pod ? { ...v, board: { ...v.board, filter: b.filter as PodPageView["board"]["filter"] } } : v) };
    default:
      return null;
  }
}

export function PodsPage({ look }: { look?: PodsLook } = {}) {
  const [named, setScreen] = useState<Screen>(firstScreen);
  // Members is a page of its own only in the look that has it; elsewhere it is on Overview, as any address nobody knows is.
  const screen = useMemo<Screen>(() => (!look && named.k === "pod" && named.tab === "members" ? { k: "pod", id: named.id, tab: "overview" } : named), [named, look]);
  const rootRef = useRef<HTMLDivElement>(null);
  const go = useCallback((s: Screen, how: "push" | "replace" = "push") => {
    podsOpenedDone();
    setScreen(s);
    writeScreen(s, how);
  }, []);
  // Opened at a pod by another page (openPod): its screen goes in the address, once the page's own is there.
  useEffect(() => {
    if (!podWasAsked()) return;
    const t = setTimeout(() => go(named, "replace"), 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Back and Forward between the pod's screens: the address names the screen.
  useEffect(() => {
    const onPop = () => {
      const q = new URLSearchParams(window.location.search);
      if (q.get("p") !== "pods") return;
      podsOpenedDone();
      setScreen(screenFromQuery(q));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // The Pods item: open the right pod (none: the list; one: that pod; several: the latest), on Overview.
  const [homeErr, setHomeErr] = useState<string | null>(null);
  const [homeTry, setHomeTry] = useState(0);
  useEffect(() => {
    if (screen.k !== "home") return;
    let off = false;
    setHomeErr(null);
    getList().then(
      (l) => void (!off && go(landing(l.pods, loadMemory()), "replace")),
      (e: Error) => void (!off && setHomeErr(e.message || FAILED_LOAD)),
    );
    return () => void (off = true);
  }, [screen.k, homeTry, go]);
  // The menu's Pods line, tapped inside Pods: back to where it opens.
  const at = useRef(screen);
  at.current = screen;
  useEffect(() => (look ? onCommunityHome("pods", () => (at.current.k === "pod" && at.current.tab === "overview" ? toTop(rootRef.current, window) : go({ k: "home" }))) : undefined), [look, go]);
  // Inside a pod: it is the last one.
  useEffect(() => {
    if (screen.k !== "home") keepMemory(screen);
  }, [screen]);
  // Every screen opens at its top, after it is drawn (the page may scroll inside the app's own frame).
  const place = placeOf(screen);
  const firstPlace = useRef(true);
  useLayoutEffect(() => {
    if (firstPlace.current) return void (firstPlace.current = false);
    toTop(rootRef.current, window);
  }, [place]);
  const flash = useFlash();
  const podId = podOf(screen);
  const only = screen.k === "pod" && screen.tab === "companies" && screen.only ? screen.only : null;
  const co = screen.k === "closest" ? screen.co : null;
  const [show, setShow] = useState(0);
  const [podHeld, setPod] = useState<PodPageView | null>(null);
  // A card moved, hidden or helped with shows at once and saves behind it (app/ui/instant.ts).
  const pod = useOver(podLane, podHeld);
  const podNow = useRef(podHeld);
  podNow.current = podHeld;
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
  // Every pod and invite, for the switcher: read when a pod opens, and again after a change to the pods themselves.
  const [list, setList] = useState<PodsListView | null>(null);
  const [listTick, setListTick] = useState(0);
  useEffect(() => {
    if (!podId) return;
    let off = false;
    getList().then((l) => void (!off && setList(l)), () => undefined);
    return () => void (off = true);
  }, [podId, listTick, pod?.talkNew]);
  // One tap, one send: the same action still waiting on the server is not sent twice. Taps show at once (pd-busy).
  const inflight = useRef(new Set<string>());
  const [busy, setBusy] = useState(0);
  const run = useCallback(
    async (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => {
      const now = podShown(body);
      if (now) {
        let got: { message: string; pod?: string } | null = null;
        // What follows (the stage on a phone, the panel closing) follows the tap, not the answer.
        after?.({ message: "" });
        const t = await podLane.tap({
          ...now,
          save: async () => {
            // Sent as moved from the stage the server last said, so picks in a row are never refused for each other.
            const at = podNow.current?.board.cards.find((x) => x.id === body.card)?.column;
            got = await send({ ...body, ...(body.from !== undefined && at ? { from: at } : {}) });
            return { ok: !!got, message: "" };
          },
        });
        return t.ok && !t.overtaken ? got : null;
      }
      return send(body, after);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reload, flash, podId, only, show],
  );
  const send = useCallback(
    async (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => {
      const key = JSON.stringify(body);
      if (inflight.current.has(key)) return null;
      inflight.current.add(key);
      const quiet = body.op === "read" || body.op === "seen";
      if (!quiet) setBusy((n) => n + 1);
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
        if (["start", "join", "decline", "leave", "rename", "invite", "remove"].includes(String(body.op))) setListTick((n) => n + 1);
        after?.(r);
        return r;
      } catch (e) {
        flash.say((e as Error).message, true);
        return null;
      } finally {
        inflight.current.delete(key);
        if (!quiet) setBusy((n) => n - 1);
      }
    },
    [reload, flash, podId, only, show],
  );
  const more = useCallback(() => setShow((n) => Math.max(n, pod?.listed.shown ?? 0) + (pod?.listed.page ?? 60)), [pod]);
  // Companies looked at: what the pod opened for the member is no longer new (once a visit, and only when something is).
  const seenFor = useRef("");
  useEffect(() => {
    if (!pod || screen.k !== "pod" || screen.tab !== "companies" || pod.companiesNew <= 0 || seenFor.current === pod.id) return;
    seenFor.current = pod.id;
    void run({ op: "seen", pod: pod.id });
  }, [pod, screen, run]);
  // The rail beside the sidebar (desktop) reads the open pod; nothing is published outside a pod, so the full sidebar returns.
  const inPod = !!pod && pod.id === podId;
  useEffect(() => {
    podNav.set(inPod ? { pod: pod!, screen, list, go, run } : null);
  }, [inPod, pod, screen, list, go, run]);
  useEffect(() => () => podNav.set(null), []);

  let body: ReactNode;
  if (screen.k === "home")
    body = homeErr ? (
      <div className="pd-page"><Failed text={homeErr} onRetry={() => setHomeTry((n) => n + 1)} /></div>
    ) : (
      <div className="pd-page pd-wait" aria-busy="true">Opening your pod</div>
    );
  else if (screen.k === "list") body = <PodsList go={go} run={run} />;
  else if (screen.k === "start") body = <Start go={go} run={run} />;
  else if (screen.k === "join") body = <Join id={screen.id} link={screen.link} go={go} run={run} />;
  else if (screen.k === "share") body = <Share go={go} run={run} />;
  else if (podErr && !pod)
    body = (
      <div className="pd-page">
        <Back onClick={() => go({ k: "list" })}>All pods</Back>
        <Failed text={podErr} onRetry={() => void reload()} />
      </div>
    );
  else if (!pod) body = <div className="pd-page pd-wait" aria-busy="true">Opening the pod</div>;
  else if (screen.k === "pod") body = <PodSection pod={pod} screen={screen} go={go} run={run} more={more} framed={!!look} />;
  else if (screen.k === "settings") body = <Settings pod={pod} go={go} run={run} framed={!!look} />;
  else if (screen.k === "invite") body = <Invite pod={pod} go={go} run={run} />;
  else if (screen.k === "closest") body = <ClosestScreen pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "map") body = <MapScreen pod={pod} go={go} run={run} />;
  else if (screen.k === "plan") body = <Plan pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "pitch") body = <Pitch pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "give") body = <GiveTake pod={pod} go={go} />;
  else body = <MateNet pod={pod} mate={screen.mate} go={go} run={run} />;
  // A screen with a card only the member sees (the leader's activity, their own rate in Talk, what they share) never says the pod sees it all.
  const onlyYou = screen.k === "share" || (screen.k === "invite" && !!pod?.isLeader) || (screen.k === "pod" && screen.tab === "talk" && !!pod?.talk.some((m) => m.pitch));
  const framed = !!look && !!pod && (screen.k === "pod" || screen.k === "settings");
  // Said once: at the foot, except where a pod's own tabs already say it.
  const foot = onlyYou || framed ? null : (
    <p className="pd-only">
      {!look && (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4.5 7V5.5a3.5 3.5 0 0 1 7 0V7M3.5 7h9v6.5h-9z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      )}
      {ONLY_POD}
    </p>
  );
  if (look)
    return (
      <look.Ground>
        <div className={`pd-root${busy > 0 ? " pd-busy" : ""}`} ref={rootRef}>
          {flash.node}
          {framed ? <look.Pod pod={pod!} list={list} screen={screen} go={go} run={run} onlyYou={onlyYou}>{body}</look.Pod> : body}
          {foot}
        </div>
      </look.Ground>
    );
  return (
    <div className={`pd-root${inPod ? " pd-inpod" : ""}${busy > 0 ? " pd-busy" : ""}`} ref={rootRef}>
      {inPod ? <PodBar pod={pod!} list={list} screen={screen} go={go} /> : null}
      {flash.node}
      {body}
      {foot}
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
          <section key={p.id} className="pd-card">
            <Tag tone={p.isLeader ? "dark" : "green"}>{p.isLeader ? "You lead it" : `${p.leader} leads it`}</Tag>
            <h2 className="pd-h2">{p.name}</h2>
            <div className="pd-avs">
              {p.members.map((m) => (
                <Avatar key={m.id} name={m.name} id={m.id} pic={m.pic} s={32} label={m.name} />
              ))}
              <span className="pd-muted" data-count>{podCountSay(p)}</span>
            </div>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "pod", id: p.id, tab: "overview" })}>Open the pod</button>
            </div>
          </section>
        ))}
        {left > 0 ? (
          <section className="pd-card dashed">
            <Tag tone="gold">{`${left} ${left === 1 ? "spot" : "spots"} left`}</Tag>
            <h2 className="pd-h2">{left === 1 ? "Room for one more pod" : `Room for ${left} more pods`}</h2>
            <p className="pd-line">{`You can be in up to ${list.perMember} pods.`}</p>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "start" })}>Start a pod</button>
            </div>
          </section>
        ) : null}
      </div>
      {list.invites.length ? (
        <section className="pd-sec">
          <h2 className="pd-h3">Invites waiting</h2>
          <div className="pd-grid">
            {list.invites.map((i) => (
              <section key={i.id} className="pd-card">
                <Tag>{`Invite from ${i.fromName}`}</Tag>
                <h2 className="pd-h2">{i.name}</h2>
                <p className="pd-line">{`${podCountSay(i)}.`}</p>
                <div className="pd-acts">
                  <button type="button" className="pd-btn primary" onClick={() => go({ k: "join", id: i.id, link: "" })}>Join the pod</button>
                  <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "decline", pod: i.id }, () => void load())}>Not now</button>
                </div>
              </section>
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
      <Back onClick={() => go({ k: "list" })}>All pods</Back>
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
        <p className="pd-line">{`${POD_INVITE_SAY}, by name or by link.`}</p>
        {full ? <p className="pd-warn">You can be in up to 3 pods. Leave one to start another.</p> : null}
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" disabled={full || name === null} onClick={() => void run({ op: "start", name }, (r) => r.pod && go({ k: "invite", id: r.pod }, "replace"))}>
            Start the pod
          </button>
        </div>
      </section>
    </div>
  );
}

/* ---------- Join: what this pod will see, or the one question ---------- */

function Join({ id, link, go, run }: { id: string; link: string; go: Go; run: Run }) {
  const [j, setJ] = useState<{ name: string; leader: string; size: number; max: number; already: boolean; reach: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => void getJoin(id, link).then(setJ, (e: Error) => setErr(e.message)), [id, link]);
  if (err) return <div className="pd-page pd-narrow"><Back onClick={() => go({ k: "list" })}>All pods</Back><h1 className="pd-h1">{err}</h1></div>;
  if (!j) return <div className="pd-page pd-wait" aria-busy="true">Opening the invite</div>;
  const join = (share: boolean) => void run({ op: "join", pod: id, link, share: share && j.reach ? null : share }, () => go({ k: "pod", id, tab: "overview" }, "replace"));
  // Names are on already, so joining needs no answer of its own (null).
  // The words say what is true for this member: they show names (reach), or this pod asks for a count.
  const say = shareCopy(j.reach);
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => go({ k: "list" })}>All pods</Back>
      <p className="pd-eyebrow">{`Joining ${j.leader}'s pod`}</p>
      <h1 className="pd-h1">{j.name}</h1>
      <section className="pd-card">
        <Tag tone="gold">Who you know</Tag>
        <h2 className="pd-h2">{say.ask}</h2>
        <p className="pd-line pd-need-line">{say.line}</p>
        {!say.sampleLead ? null : (
          <div className="pd-sample" aria-label="What a pod-mate sees">
            <span className="pd-sample-k">What a pod-mate sees</span>
            <span className="pd-sample-v"><b>{say.sampleLead}</b> {say.sampleRest}</span>
          </div>
        )}
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" onClick={() => join(true)}>{say.yes}</button>
          <button type="button" className="pd-btn ghost" onClick={() => join(false)}>{say.no ?? "Not now"}</button>
        </div>
        <HowThis>{say.how}</HowThis>
      </section>
    </div>
  );
}

/* ---------- one pod ---------- */

/** A pod's section: Overview, Companies, Board or Talk. The rail and the pod bar move between them; nothing here repeats them. */
function PodSection({ pod, screen, go, run, more, framed }: { pod: PodPageView; screen: Extract<Screen, { k: "pod" }>; go: Go; run: Run; more: () => void; /** The page around it draws every section but Companies. */ framed?: boolean }) {
  const [needsFor, setNeedsFor] = useState<TargetView | null>(null);
  const tab = screen.tab === "members" ? "overview" : screen.tab;
  if (framed)
    return tab === "companies" ? (
      <div className="pd-page">
        <Companies pod={pod} screen={screen} go={go} run={run} more={more} onNeeds={setNeedsFor} framed />
        {needsFor ? <Needs pod={pod} t={needsFor} onClose={() => setNeedsFor(null)} run={run} /> : null}
      </div>
    ) : null;
  return (
    <div className={`pd-page pd-sec-${tab}`}>
      {tab === "overview" ? <Overview pod={pod} go={go} run={run} /> : null}
      {tab === "companies" ? <Companies pod={pod} screen={screen} go={go} run={run} more={more} onNeeds={setNeedsFor} /> : null}
      {tab === "board" ? <Board pod={pod} go={go} run={run} /> : null}
      {tab === "talk" ? (
        <>
          <h1 className="pd-h1">Messages</h1>
          <Talk pod={pod} run={run} />
        </>
      ) : null}
      {needsFor ? <Needs pod={pod} t={needsFor} onClose={() => setNeedsFor(null)} run={run} /> : null}
    </div>
  );
}

/** "Today", "Yesterday", "Mon", or "Dec 3": when something in the pod changed. */
export function whenWord(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const day = (x: Date) => Math.floor((x.getTime() - x.getTimezoneOffset() * 60_000) / 86_400_000);
  const ago = day(new Date(now)) - day(d);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The pod-mates with a way into a company, as small avatars. */
function Mates({ pod, t }: { pod: PodPageView; t: TargetView }) {
  const ms = t.ties.map((y) => pod.members.find((m) => m.id === y.mate)).filter((m): m is PodPageView["members"][number] => !!m && !m.me);
  if (!ms.length) return null;
  return (
    <span className="pd-ov-mates">
      {ms.slice(0, 4).map((m) => (
        <Avatar key={m.id} name={m.name} id={m.id} pic={m.pic} s={28} label={m.first} />
      ))}
    </span>
  );
}

/**
 * Overview: what the pod did for the member. The headline counts the companies a pod-mate opened that the member can't
 * reach alone (never one of their own), as a plain count. Then what needs them, the first company the pod opened with its
 * next step, the board's latest move, what changed, and their reach alone and together. Alone in the pod, it says what
 * inviting someone adds.
 */
function Overview({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const c = useApp();
  const say = shareCopy(false);
  const alone = pod.size < 2;
  const n = pod.map.adds;
  const canInvite = pod.isLeader && pod.room > 0;
  const asks = pod.forYou.filter((f) => f.tone === "ask");
  const ask = asks[0] ?? null;
  const first = pod.opened[0] ?? null;
  const rest = pod.opened.slice(1);
  const boardNews = pod.changed.find((x) => x.kind === "move" || x.kind === "card") ?? null;
  const news = [pod.companiesNew > 0 ? count(pod.companiesNew, "new company", "new companies") : "", asks.length ? `${asks.length} ${plural(asks.length, "ask", "asks")} waiting on you` : ""].filter(Boolean);
  const openAsk = (f: PodPageView["forYou"][number]) => (f.go === "board" ? go({ k: "pod", id: pod.id, tab: "board" }) : f.go.startsWith("plan:") ? go({ k: "plan", id: pod.id, co: f.go.slice(5) }) : f.go === "messages" ? c.openPage("messages" as never) : go({ k: "pod", id: pod.id, tab: "talk" }));
  const askBtn = (f: PodPageView["forYou"][number]) => (f.go === "board" ? "Open the board" : f.go.startsWith("plan:") ? "Open the plan" : f.go === "messages" ? "Answer in Messages" : "Open Messages");
  const plan = (t: TargetView) => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }));
  const mateOf = (id: string | null) => (id ? pod.members.find((m) => m.id === id) ?? null : null);
  return (
    <>
      <header className="pd-ov-head">
        <span className="pd-tag pd-tag-gold pd-ov-tab">Your pod this week</span>
        {alone ? (
          <h1 className="pd-h1 pd-ov-h1">{`${pod.name} is just you so far.`}</h1>
        ) : n > 0 ? (
          <h1 className="pd-h1 pd-ov-h1" data-opened={n}>
            {`${pod.name} opened `}
            <mark>{count(n, "company", "companies")}</mark>
            {" you couldn't reach alone."}
          </h1>
        ) : (
          <h1 className="pd-h1 pd-ov-h1" data-opened={0}>{`${pod.name} hasn't opened a new company for you yet.`}</h1>
        )}
        {news.length ? <p className="pd-sub">{`New for you: ${news.join(", ")}.`}</p> : null}
      </header>
      <div className="pd-ov-grid">
        {pod.myShare === null && !pod.myNames ? (
          <section className="pd-card pd-ov-card" data-card="needs">
            <Tag tone="lime">Needs you</Tag>
            <h2 className="pd-h2">{say.ask}</h2>
            <p className="pd-line pd-need-line">{say.line}</p>
            <div className="pd-acts">
              <button type="button" className="pd-btn dark" onClick={() => void run({ op: "share", pod: pod.id, on: true })}>{say.yes}</button>
              <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "share", pod: pod.id, on: false })}>Not now</button>
            </div>
          </section>
        ) : pod.askNames ? (
          <section className="pd-card pd-ov-card" data-card="needs">
            <Tag tone="lime">Needs you</Tag>
            <h2 className="pd-h2">{NAMES_HERE.ask}</h2>
            <p className="pd-line pd-need-line">{NAMES_HERE.line}</p>
            <div className="pd-acts">
              <button type="button" className="pd-btn dark" onClick={() => void run({ op: "share", pod: pod.id, on: true, names: true, google: true })}>{NAMES_HERE.yes}</button>
              <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "keepCount", pod: pod.id })}>{NAMES_HERE.no}</button>
            </div>
          </section>
        ) : ask ? (
          <section className="pd-card pd-ov-card" data-card="needs">
            <Tag tone="lime">Needs you</Tag>
            <h2 className="pd-h2">{`${ask.text}.`}</h2>
            {asks.length > 1 ? <p className="pd-line">{`${asks.length - 1} more ${plural(asks.length - 1, "ask waits", "asks wait")} after this one.`}</p> : null}
            <div className="pd-acts">
              <button type="button" className="pd-btn dark" onClick={() => openAsk(ask)}>{askBtn(ask)}</button>
            </div>
          </section>
        ) : (
          <section className="pd-card pd-ov-card" data-card="needs">
            <Tag tone="lime">Needs you</Tag>
            <h2 className="pd-h2">Nothing waits on you right now.</h2>
          </section>
        )}
        {alone ? (
          <section className="pd-card pd-ov-card" data-card="invite">
            <Tag tone="gold">What inviting adds</Tag>
            <h2 className="pd-h2">Every fractional you invite opens the companies they know.</h2>
            <p className="pd-line">{`You reach ${count(pod.map.alone.companies, "company", "companies")} alone today.`}</p>
            {canInvite ? (
              <div className="pd-acts">
                <button type="button" className="pd-btn dark" onClick={() => go({ k: "invite", id: pod.id })}>Invite a fractional</button>
              </div>
            ) : null}
          </section>
        ) : first ? (
          <section className="pd-card pd-ov-card" data-card="opened" data-co={first.id}>
            <Tag tone="gold">Pod unlocked</Tag>
            <div className="pd-ov-co">
              <Logo t={first} />
              <b className="pd-ov-coname">{first.name}</b>
              <Mates pod={pod} t={first} />
            </div>
            <h2 className="pd-h2">{`${first.line}.`}</h2>
            <div className="pd-acts">
              <button type="button" className="pd-btn dark" onClick={() => plan(first)}>Plan the account</button>
              <button type="button" className="pd-btn ghost" onClick={() => go({ k: "closest", id: pod.id, co: first.id })}>See the paths</button>
            </div>
          </section>
        ) : (
          <section className="pd-card pd-ov-card" data-card="opened">
            <Tag tone="gold">Pod unlocked</Tag>
            <h2 className="pd-h2">{`${pod.name} opens a company when a pod-mate knows someone there.`}</h2>
            <div className="pd-acts">
              <button type="button" className="pd-btn ghost" onClick={() => go({ k: "pod", id: pod.id, tab: "companies" })}>See every company</button>
            </div>
          </section>
        )}
        <section className="pd-card pd-ov-card" data-card="board">
          <Tag>On the board</Tag>
          <h2 className="pd-h2">{boardNews ? `${boardNews.text}.` : pod.board.live ? `${count(pod.board.live, "card", "cards")} on the board.` : "The board is empty so far."}</h2>
          <div className="pd-acts">
            <button type="button" className="pd-btn dark" onClick={() => go({ k: "pod", id: pod.id, tab: "board" })}>Open the board</button>
          </div>
        </section>
      </div>
      <div className={`pd-ov-grid${alone ? " one" : " two"}`}>
        <section className="pd-card pd-ov-card pd-ov-feed" aria-label="What changed">
          <h2 className="pd-h3">What changed</h2>
          {pod.changed.length ? (
            <ul className="pd-feed">
              {pod.changed.slice(0, 5).map((x, i) => {
                const m = mateOf(x.mate);
                return (
                  <li key={`${x.at}:${i}`}>
                    {m ? <Avatar name={m.name} id={m.id} pic={m.pic} s={32} label="" /> : <span className="pd-av-gone" aria-hidden="true" />}
                    <span className="pd-grow">{x.text}</span>
                    <span className="pd-muted">{whenWord(x.at)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="pd-line">Nothing yet. Board moves and messages show here.</p>
          )}
        </section>
        {/* Alone, "together" is the same number: the card waits for a pod-mate. */}
        {alone ? null : <section className="pd-card pd-ov-card" data-card="reach">
          <Tag tone="lime">Your reach</Tag>
          <h2 className="pd-h2">{`You reach ${count(pod.map.alone.companies, "company", "companies")} alone. Together, ${pod.map.together.companies.toLocaleString("en-US")}.`}</h2>
          <div className="pd-acts">
            <button type="button" className="pd-btn ghost" onClick={() => go({ k: "map", id: pod.id })}>See who opens what</button>
          </div>
        </section>}
      </div>
      {rest.length ? (
        <section className="pd-sec" aria-label="More your pod opened">
          <h2 className="pd-h3">More your pod opened</h2>
          <ul className="pd-targets">
            {rest.map((t) => (
              <li key={t.id} className="pd-trow" data-co={t.id}>
                <button type="button" className="pd-trow-main" onClick={() => go({ k: "closest", id: pod.id, co: t.id })}>
                  <Logo t={t} />
                  <span className="pd-tname">{t.name}</span>
                  <span className="pd-tline">{t.line}</span>
                </button>
                <span className="pd-trow-acts">
                  <button type="button" className="pd-btn ghost sm" onClick={() => plan(t)}>Plan the account</button>
                </span>
              </li>
            ))}
          </ul>
          {n > pod.opened.length ? (
            <div className="pd-acts">
              <button type="button" className="pd-btn ghost" onClick={() => go({ k: "pod", id: pod.id, tab: "companies", only: "adds" })}>{`See all ${n.toLocaleString("en-US")}`}</button>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

/** Companies: the pod's closest few as opportunities, then every company it can reach, or what it opened, or who it knows. */
function Companies({ pod, screen, go, run, more, onNeeds, framed }: { framed?: boolean; pod: PodPageView; screen: Extract<Screen, { k: "pod" }>; go: Go; run: Run; more: () => void; onNeeds: (t: TargetView) => void }) {
  const view = screen.view === "reach" ? "reach" : screen.only === "adds" ? "adds" : "all";
  const views: { key: typeof view; label: string; s: Screen }[] = [
    { key: "all", label: "Every company", s: { k: "pod", id: pod.id, tab: "companies" } },
    { key: "adds", label: "Opened by the pod", s: { k: "pod", id: pod.id, tab: "companies", only: "adds" } },
    { key: "reach", label: "Who we know", s: { k: "pod", id: pod.id, tab: "companies", view: "reach" } },
  ];
  return (
    <>
      <div className="pd-head">
        {framed ? null : <h1 className="pd-h1">Companies</h1>}
        <div className="pd-seg" role="group" aria-label="Show">
          {views.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} className={view === v.key ? "on" : ""} onClick={() => go(v.s)}>{v.label}</button>
          ))}
        </div>
      </div>
      {view === "all" ? <TopTargets pod={pod} go={go} run={run} /> : null}
      {view === "reach" ? <Reach pod={pod} go={go} run={run} /> : <Targets pod={pod} go={go} onNeeds={onNeeds} run={run} more={more} />}
    </>
  );
}

/**
 * Pod settings: everything about the pod itself, in one place the rail and the pod sheet both open. Invite and the
 * invite link and activity log (the leader's), the name, sharing, What you share, Give and take, the network map, and
 * Leave the pod, which asks first.
 */
function Settings({ pod, go, run, framed }: { pod: PodPageView; go: Go; run: Run; framed?: boolean }) {
  const c = useApp();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const sharing = pod.myShare === true || pod.myNames;
  const leader = pod.members.find((m) => m.leader);
  const rows: { key: string; label: string; sub: string; on: () => void; warn?: boolean }[] = [
    // The invite screen holds the invite link and the pod's activity log too.
    ...(pod.isLeader ? [{ key: "invite", label: "Invite, link and activity", sub: pod.link ? `Your link works until ${dayWords(pod.linkUntil)}` : pod.linkEnded ? `Your link ended ${dayWords(pod.linkEnded)}` : "Your link is off", on: () => go({ k: "invite", id: pod.id }) }] : []),
    ...(pod.isLeader ? [{ key: "rename", label: "Rename the pod", sub: pod.name, on: () => setRenaming(pod.name) }] : []),
    { key: "sharing", label: sharing ? "Stop sharing with this pod" : shareCopy(pod.namesOn).switchLabel, sub: !sharing ? "Your pod sees nobody you know" : pod.myNames ? "This pod sees names" : "Your pod sees how many, but not who", on: () => void run({ op: "share", pod: pod.id, on: !sharing, names: pod.namesOn }) },
    // The one switch for names, every pod at once: the same one Settings has.
    ...(pod.reach ? [{ key: "names", label: pod.namesOn ? "Turn names off" : "Turn names on", sub: pod.namesOn ? "In every pod you're in, at once" : NAMES_SWITCH.turnOn, on: () => void run({ op: "names", on: !pod.namesOn }).then((r) => r && void c.refresh()) }] : []),
    { key: "share", label: "What you share", sub: "Your sources and hidden people", on: () => go({ k: "share" }) },
    { key: "give", label: "Give and take", sub: "Intros made and asked", on: () => go({ k: "give", id: pod.id }) },
    { key: "map", label: "Network map", sub: "Who opens what", on: () => go({ k: "map", id: pod.id }) },
    { key: "network", label: "My network", sub: "Who you know, in Merlin", on: () => c.openPage("warm" as never) },
    { key: "leave", label: "Leave the pod", sub: pod.isLeader ? "A pod-mate leads it after you" : `${leader?.first ?? "The leader"} leads it`, on: () => setLeaving(true), warn: true },
  ];
  return (
    <div className="pd-page pd-narrow">
      {framed ? null : (
        <>
          <h1 className="pd-h1">Pod settings</h1>
          <p className="pd-sub">{`${pod.isLeader ? "You lead it" : `${leader?.first ?? "Someone"} leads it`} · ${podCountSay(pod)}`}</p>
        </>
      )}
      {renaming !== null ? (
        <form
          className="pd-card pd-rename"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ op: "rename", pod: pod.id, name: renaming }, () => setRenaming(null));
          }}
        >
          <label className="pd-field">
            <span>The pod&apos;s name</span>
            <input className="pd-input" value={renaming} maxLength={80} onChange={(e) => setRenaming(e.target.value)} autoFocus />
          </label>
          <div className="pd-acts">
            <button type="submit" className="pd-btn dark">Save the name</button>
            <button type="button" className="pd-btn ghost" onClick={() => setRenaming(null)}>Cancel</button>
          </div>
        </form>
      ) : null}
      {leaving ? (
        <section className="pd-card pd-ask" role="alertdialog" aria-label="Leave the pod">
          <Tag tone="gold">Leave the pod</Tag>
          <h2 className="pd-h2">{`Leave ${pod.name}?`}</h2>
          <p className="pd-line">Your pod stops seeing who you know at once.</p>
          <div className="pd-acts">
            <button type="button" className="pd-btn dark" onClick={() => void run({ op: "leave", pod: pod.id }, () => go({ k: "list" }, "replace"))}>Yes, leave</button>
            <button type="button" className="pd-btn ghost" onClick={() => setLeaving(false)}>Stay in the pod</button>
          </div>
        </section>
      ) : null}
      <ul className="pd-setlist">
        {rows.map((r) => (
          <li key={r.key}>
            <button type="button" className={`pd-setrow${r.warn ? " warn" : ""}`} data-set={r.key} onClick={r.on}>
              <b>{r.label}</b>
              <span className="pd-muted">{r.sub}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}


/** The pod's first screen leads with the companies: the closest few, each with one next action. */
function TopTargets({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  if (!pod.top.length) return null;
  return (
    <section className="pd-sec pd-top">
      <h2 className="pd-h3">Top opportunities</h2>
      <div className="pd-topgrid">
        {pod.top.map((t) => (
          <section key={t.id} className="pd-card pd-opp">
            <Pill label={t.label} />
            <div className="pd-bc-top">
              <Logo t={t} />
              <h3 className="pd-h2">{t.name}</h3>
            </div>
            <p className="pd-line">{wayInSay(t.ties, pod.me)}</p>
            <div className="pd-acts">
              {t.board ? (
                <button type="button" className="pd-btn primary" onClick={() => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }))}>Open the plan</button>
              ) : (
                <button type="button" className="pd-btn primary" onClick={() => void run({ op: "card", pod: pod.id, company: t.id })}>Add to board</button>
              )}
            </div>
          </section>
        ))}
      </div>
    </section>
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
          <button type="button" className="pd-btn ghost" onClick={() => go({ k: "pod", id: pod.id, tab: "companies" })}>Show every company</button>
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
        <Back onClick={() => go({ k: "pod", id: pod.id, tab: "companies" })}>Companies</Back>
        <h1 className="pd-h1">That company isn&apos;t one of your pod targets now.</h1>
      </div>
    );
  const plan = () => void run({ op: "plan", pod: pod.id, company: t.id }, () => go({ k: "plan", id: pod.id, co: t.id }));
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "companies" })}>Companies</Back>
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
  const head = reachHead(n, pod.map.alone.companies, pod.map.together.companies);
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
  // Opening a plan: the button says it is working, a second tap waits for the first, and a failure says so beside it
  // with Try again. The server keeps one plan per company (lib/pods "plan"), so a retry never makes a second one.
  const [opening, setOpening] = useState<"" | "busy" | "failed">("");
  const openPlan = async () => {
    if (!picked || opening === "busy") return;
    setOpening("busy");
    const co = picked.id;
    const r = await run({ op: "plan", pod: pod.id, company: co }, () => go({ k: "plan", id: pod.id, co }));
    if (!r) setOpening("failed");
  };
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>{pod.name}</Back>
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
            <select className="pd-select" value={planFor} onChange={(e) => (setPlanFor(e.target.value), setOpening(""))}>
              <option value="">Pick a company</option>
              {best.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" data-plan-open disabled={!picked} aria-busy={opening === "busy"} onClick={() => void openPlan()}>
              {opening === "busy" ? "Opening the plan" : picked && !picked.locked && picked.name.length <= 24 ? `Plan ${picked.name}` : "Open the plan"}
            </button>
          </div>
          {opening === "failed" ? <Failed text="The plan didn't open." onRetry={() => void openPlan()} /> : null}
        </section>
      ) : null}
    </div>
  );
}
