"use client";
/**
 * Pods (lib/pods, RN_PODS): your pods, starting and joining one, and every screen inside a pod. The pod's screens live
 * in this component's own state; the address may name one when the app opens (?p=pods&pod=<id>&pv=<screen>&co=<id>).
 * "Only your pod sees this" is drawn once, at the foot of every screen, by this page alone.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Avatar } from "../../ui/Avatar";
import { useApp, takeOpenedPods, podsOpenedDone } from "../shell/pages";
import { HowThis } from "../HowThis";
import { ONLY_POD, POD_MAX_SAY, count, gapLine, plural, type PodLevel } from "@/lib/pods/core";
import { act, getJoin, getList, getPod, type PodPageView, type PodsListView, type TargetView } from "./api";
import { Closest, Legend, NetworkMap, Ring } from "./PodViz";
import { Board, GiveTake, Invite, MateNet, Needs, Pitch, Plan, Reach, Share, Talk } from "./PodMore";
import { Back, Logo, NUM_WORD, Pill, Stat, TABS, Tag, useFlash, type Go, type Run, type Screen, type Tab } from "./parts";
import "./pods.css";


function firstScreen(): Screen {
  const q = takeOpenedPods();
  if (!q) return { k: "list" };
  const pod = q.get("pod") ?? "";
  const pv = q.get("pv") ?? "";
  const co = q.get("co") ?? "";
  if (q.get("join")) return { k: "join", id: q.get("join")!, link: q.get("link") ?? "" };
  if (pv === "share") return { k: "share" };
  if (pv === "start") return { k: "start" };
  if (!pod) return { k: "list" };
  if (pv === "closest" && co) return { k: "closest", id: pod, co };
  if (pv === "plan" && co) return { k: "plan", id: pod, co };
  if (pv === "map") return { k: "map", id: pod };
  if (pv === "pitch") return { k: "pitch", id: pod, co: co || null };
  if (pv === "give") return { k: "give", id: pod };
  if (pv === "invite") return { k: "invite", id: pod };
  if (pv === "mate" && q.get("mate")) return { k: "mate", id: pod, mate: q.get("mate")! };
  if (pv === "board" || pv === "reach" || pv === "talk") return { k: "pod", id: pod, tab: pv };
  return { k: "pod", id: pod, tab: "targets" };
}

export function PodsPage() {
  const [screen, setScreen] = useState<Screen>(firstScreen);
  const go = useCallback((s: Screen) => {
    podsOpenedDone();
    setScreen(s);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, []);
  const flash = useFlash();
  const podId = "id" in screen && screen.k !== "join" ? screen.id : null;
  const [pod, setPod] = useState<PodPageView | null>(null);
  const [podErr, setPodErr] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!podId) return;
    try {
      setPod(await getPod(podId));
      setPodErr(null);
    } catch (e) {
      setPodErr((e as Error).message);
    }
  }, [podId]);
  useEffect(() => {
    if (!podId) return setPod(null);
    if (pod?.id !== podId) setPod(null);
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podId]);
  const run = useCallback(
    async (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => {
      try {
        const r = await act(body);
        flash.say(r.message);
        await reload();
        after?.(r);
        return r;
      } catch (e) {
        flash.say((e as Error).message, true);
        return null;
      }
    },
    [reload, flash],
  );

  let body: ReactNode;
  if (screen.k === "list") body = <PodsList go={go} run={run} />;
  else if (screen.k === "start") body = <Start go={go} run={run} />;
  else if (screen.k === "join") body = <Join id={screen.id} link={screen.link} go={go} run={run} />;
  else if (screen.k === "share") body = <Share go={go} run={run} />;
  else if (podErr && !pod)
    body = (
      <div className="pd-page">
        <Back onClick={() => go({ k: "list" })}>Pods</Back>
        <h1 className="pd-h1">{podErr}</h1>
      </div>
    );
  else if (!pod) body = <div className="pd-page pd-wait" aria-busy="true">Opening the pod</div>;
  else if (screen.k === "pod") body = <PodHome pod={pod} tab={screen.tab} go={go} run={run} reload={reload} />;
  else if (screen.k === "invite") body = <Invite pod={pod} go={go} run={run} />;
  else if (screen.k === "closest") body = <ClosestScreen pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "map") body = <MapScreen pod={pod} go={go} run={run} />;
  else if (screen.k === "plan") body = <Plan pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "pitch") body = <Pitch pod={pod} co={screen.co} go={go} run={run} />;
  else if (screen.k === "give") body = <GiveTake pod={pod} go={go} />;
  else body = <MateNet pod={pod} mate={screen.mate} go={go} run={run} />;
  return (
    <div className="pd-root">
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
  const load = useCallback(() => getList().then(setList, (e: Error) => setErr(e.message)), []);
  useEffect(() => void load(), [load]);
  if (err) return <div className="pd-page"><h1 className="pd-h1">{err}</h1></div>;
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
  const [j, setJ] = useState<{ name: string; leader: string; size: number; max: number; already: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => void getJoin(id, link).then(setJ, (e: Error) => setErr(e.message)), [id, link]);
  if (err) return <div className="pd-page pd-narrow"><Back onClick={() => go({ k: "list" })}>Pods</Back><h1 className="pd-h1">{err}</h1></div>;
  if (!j) return <div className="pd-page pd-wait" aria-busy="true">Opening the invite</div>;
  const join = (share: boolean) => void run({ op: "join", pod: id, link, share }, () => go({ k: "pod", id, tab: "targets" }));
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <p className="pd-eyebrow">{`Joining ${j.leader}'s pod`}</p>
      <h1 className="pd-h1">{j.name}</h1>
      <section className="pd-card">
        <Tag tone="gold">Who you know</Tag>
        <h2 className="pd-h2">Let your pod see who you know?</h2>
        <p className="pd-line">Pod-mates see a name, title and company. Never an email or phone.</p>
        <div className="pd-sample" aria-label="What a pod-mate sees">
          <span className="pd-sample-k">What a pod-mate sees</span>
          <span className="pd-sample-v"><b>A person you know</b> Their title at their company</span>
        </div>
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" onClick={() => join(true)}>Yes, show them</button>
          <button type="button" className="pd-btn ghost" onClick={() => join(false)}>Not now</button>
        </div>
        <HowThis>Change it any time in What you share. Names show only when you and the pod-mate both said yes.</HowThis>
      </section>
    </div>
  );
}

/* ---------- one pod ---------- */

function PodHead({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const c = useApp();
  const [renaming, setRenaming] = useState<string | null>(null);
  const leader = pod.members.find((m) => m.leader);
  return (
    <>
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <div className="pd-head">
        <div>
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
            <h1 className="pd-h1">{pod.name}</h1>
          )}
          <p className="pd-sub">{`${pod.isLeader ? "You lead it" : `${leader?.first ?? "Someone"} leads it`} · ${pod.size} of ${count(pod.max, "person", "people")}`}</p>
        </div>
        <div className="pd-head-acts">
          <div className="pd-avs tight">
            {pod.members.map((m) => (
              <Avatar key={m.id} name={m.name} id={m.id} pic={m.pic} s={34} label={m.name} />
            ))}
          </div>
          <button type="button" className="pd-btn ghost" onClick={() => go({ k: "give", id: pod.id })}>Give and take</button>
          <button type="button" className="pd-btn ghost" onClick={() => c.openPage("warm" as never)}>My network</button>
          <button type="button" className="pd-btn ghost" onClick={() => go({ k: "share" })}>What you share</button>
          {pod.isLeader ? (
            <>
              <button type="button" className="pd-btn ghost" onClick={() => go({ k: "invite", id: pod.id })}>Invite people</button>
              <button type="button" className="pd-btn ghost" onClick={() => setRenaming(pod.name)}>Rename</button>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}

function PodHome({ pod, tab, go, run, reload }: { pod: PodPageView; tab: Tab; go: Go; run: Run; reload: () => Promise<void> }) {
  const [needsFor, setNeedsFor] = useState<TargetView | null>(null);
  const byId = useMemo(() => new Map(pod.members.map((m) => [m.id, m])), [pod.members]);
  return (
    <div className="pd-page">
      <PodHead pod={pod} go={go} run={run} />
      {pod.myShare === null ? (
        <section className="pd-card pd-ask">
          <Tag tone="gold">Who you know</Tag>
          <h2 className="pd-h2">Let your pod see who you know?</h2>
          <p className="pd-line">Pod-mates see a name, title and company. Never an email or phone.</p>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" onClick={() => void run({ op: "share", pod: pod.id, on: true })}>Yes, show them</button>
            <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "share", pod: pod.id, on: false })}>Not now</button>
          </div>
        </section>
      ) : null}
      {pod.forYou.length ? (
        <section className="pd-sec">
          <h2 className="pd-h3">For you</h2>
          <ul className="pd-foryou">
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
        </section>
      ) : null}
      <section className="pd-card pd-cover">
        <Tag>Who covers what</Tag>
        <h2 className="pd-h2">{`Your pod covers ${count(pod.coverage.covered.length, "function", "functions")}`}</h2>
        <div className="pd-tiles">
          {pod.coverage.covered.map((c) => (
            <div key={c.fn} className="pd-tile">
              <b>{c.fn}</b>
              <span className="pd-avs">
                {c.ids.map((id) => byId.get(id)).filter(Boolean).map((m) => (
                  <Avatar key={m!.id} name={m!.name} id={m!.id} pic={m!.pic} s={28} label={m!.first} />
                ))}
                <span className="pd-muted">{c.ids.map((id) => (byId.get(id)?.me ? "You" : byId.get(id)?.first)).join(", ")}</span>
              </span>
            </div>
          ))}
          {pod.coverage.gaps.slice(0, 1).map((g) => (
            <div key={g} className="pd-tile gap">
              <b>{g}</b>
              <span className="pd-gap">{gapLine(g)}</span>
              {pod.isLeader && pod.room > 0 ? (
                <button type="button" className="pd-btn primary sm" onClick={() => go({ k: "invite", id: pod.id })}>{`Invite a ${g} leader`}</button>
              ) : null}
            </div>
          ))}
        </div>
      </section>
      <div className="pd-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`pd-tabb${tab === t.key ? " on" : ""}`} onClick={() => go({ k: "pod", id: pod.id, tab: t.key })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "targets" ? <Targets pod={pod} go={go} onNeeds={setNeedsFor} run={run} /> : null}
      {tab === "board" ? <Board pod={pod} go={go} run={run} /> : null}
      {tab === "reach" ? <Reach pod={pod} run={run} /> : null}
      {tab === "talk" ? <Talk pod={pod} run={run} reload={reload} /> : null}
      {needsFor ? <Needs pod={pod} t={needsFor} onClose={() => setNeedsFor(null)} run={run} /> : null}
      <div className="pd-leave">
        <button type="button" className="pd-link" onClick={() => void run({ op: "leave", pod: pod.id }, () => go({ k: "list" }))}>Leave the pod</button>
      </div>
    </div>
  );
}

function Targets({ pod, go, onNeeds, run }: { pod: PodPageView; go: Go; onNeeds: (t: TargetView) => void; run: Run }) {
  const p = pod.paths;
  return (
    <section className="pd-sec">
      <Legend />
      {pod.targets.length === 0 ? <p className="pd-empty">No targets yet. Pod-mates who share who they know add paths here.</p> : null}
      <ul className="pd-targets">
        {pod.targets.map((t) => (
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

function MapScreen({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const withPath = pod.targets.filter((t) => t.together > 0);
  const shown = withPath.slice(0, 12);
  const n = pod.members.length;
  const who = NUM_WORD[n] ?? String(n);
  const head = pod.map.alone.companies > 0 && pod.map.together.companies >= 2 * pod.map.alone.companies ? `${who} of you reach ${Math.floor(pod.map.together.companies / pod.map.alone.companies)} times more companies` : `${who} of you reach ${count(pod.map.together.companies, "company", "companies")}`;
  const together = withPath.filter((t) => t.together >= 2).sort((a, b) => b.together - a.together).slice(0, 5);
  const best = withPath.slice(0, 5);
  const reachOf = (id: string) => withPath.filter((t) => t.ties.some((y) => y.mate === id)).length;
  // Most reach first, so the pod sees in one look who reaches the most companies; ties by name.
  const nameOf = (m: (typeof pod.members)[number]) => (m.me ? "You" : m.first);
  const byReach = [...pod.members].sort((a, b) => reachOf(b.id) - reachOf(a.id) || nameOf(a).localeCompare(nameOf(b)));
  const top = withPath[0];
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
          <p className="pd-muted">{`Showing your ${shown.length} closest ${plural(shown.length, "target", "targets")} of ${withPath.length}.`}</p>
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
      {top ? (
        <div className="pd-center">
          <button type="button" className="pd-btn primary lg" onClick={() => void run({ op: "plan", pod: pod.id, company: top.id }, () => go({ k: "plan", id: pod.id, co: top.id }))}>Turn this into a plan</button>
        </div>
      ) : null}
    </div>
  );
}
