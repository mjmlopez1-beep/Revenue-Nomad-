"use client";
/**
 * The pod's other screens: Invite, the Board, Our reach, Talk, an account plan, Pitch as a pod, Give and take,
 * a pod-mate's network, "<Company> needs..." and What you share. Nothing is sent without the member's tap.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePlace } from "../../ui/place";
import { Avatar } from "../../ui/Avatar";
import { HowThis } from "../HowThis";
import { BOARD_CLOSES, BOARD_COLUMNS, BOARD_FILTERS, CARDS_FULL, LINK_DAYS, linkEndsSoon, podCountSay, NEEDS_PICK, PITCH_PICK, ONLY_YOU_RATE, PREVIEW_OFF, RATE_UNITS, STEP_SAY, count, plural, shareCopy, type BoardColumn, type RateUnit, type StepStatus } from "@/lib/pods/core";
import { findMembers, getMate, getReach, getShare, type CardView, type FoundMember, type MateNetwork, type PodPageView, type ReachResult, type ShareViewData, type TargetView } from "./api";
import { Back, Failed, Logo, Pill, Stat, Tag, type Go, type Run } from "./parts";
import { NAMES_SWITCH } from "@/lib/policy/words";
import { Lane, useOver } from "../../ui/instant";
import { useApp } from "../shell/pages";
import { openConversation } from "../messages/data";
import { FAILED_LOAD, FAILED_SEARCH, latestOnly, type Loaded } from "./live";
import { LEVEL_SAY } from "./PodViz";

const firstOf = (pod: PodPageView, id: string) => {
  const m = pod.members.find((x) => x.id === id);
  return m ? (m.me ? "You" : m.first) : "A former pod-mate";
};

/* ---------- Invite ---------- */

export function Invite({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Loaded<FoundMember[], string>>({ status: "idle" });
  const [copied, setCopied] = useState(false);
  // Only the newest search's answer shows, and a search that failed says so.
  const search = useMemo(() => latestOnly((name: string) => findMembers(pod.id, name), setRes, FAILED_SEARCH), [pod.id]);
  useEffect(() => {
    if (q.trim().length < 2) return search.stop(), setRes({ status: "idle" });
    const t = setTimeout(() => void search.run(q), 200);
    return () => clearTimeout(t);
  }, [q, search]);
  const found = res.status === "ok" ? res.data : res.status === "loading" ? res.was ?? [] : [];
  const setFound = (fn: (xs: FoundMember[]) => FoundMember[]) => setRes((x) => (x.status === "ok" ? { ...x, data: fn(x.data) } : x));
  const link = typeof window !== "undefined" ? `${window.location.origin}/?p=pods&join=${encodeURIComponent(pod.id)}&link=${encodeURIComponent(pod.link)}` : "";
  const ending = !!pod.link && linkEndsSoon(pod.linkUntil, Date.now());
  // The server makes a new link for the full time and the one before it stops working.
  const renew = () => void run({ op: "newLink", pod: pod.id }, () => setCopied(false));
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>{pod.name}</Back>
      <h1 className="pd-h1">Invite your pod</h1>
      <div className="pd-two">
        <div className="pd-stack">
          <section className="pd-card">
            <Tag>Invite by name</Tag>
            <h2 className="pd-h2">{pod.room > 0 ? `${pod.room} ${plural(pod.room, "spot", "spots")} left` : "This pod is full"}</h2>
            <label className="pd-field">
              <span>A member&apos;s name</span>
              <input className="pd-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type 2 letters or more" />
            </label>
            {pod.room <= 0 ? <p className="pd-warn">A pod holds up to 8 people, invites included.</p> : null}
            {res.status === "failed" ? <Failed text={res.error} onRetry={() => void search.run(res.asked)} /> : null}
            {res.status === "ok" && !res.data.length ? <p className="pd-muted">No member on Merlin by that name.</p> : null}
            <ul className="pd-list">
              {found.map((m) => (
                <li key={m.id}>
                  <Avatar name={m.name} id={m.id} pic={m.pic} s={36} label={m.name} />
                  <span className="pd-grow">
                    <b>{m.name}</b>
                    <span className="pd-muted">{[m.title, m.fn].filter(Boolean).join(" · ")}</span>
                  </span>
                  {m.state === "free" ? (
                    <button type="button" className="pd-btn primary sm" disabled={pod.room <= 0} onClick={() => void run({ op: "invite", pod: pod.id, member: m.id }, () => setFound((xs) => xs.map((x) => (x.id === m.id ? { ...x, state: "invited" } : x))))}>
                      Send invite
                    </button>
                  ) : (
                    <span className="pd-muted">{m.state === "in" ? "In the pod" : "Invited"}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {pod.isLeader ? (
            <section className="pd-card">
              <Tag>Or share a link</Tag>
              {pod.link ? (
                <>
                  <h2 className="pd-h2">{ending ? `Your link ends ${dayWords(pod.linkUntil)}` : `Your link works until ${dayWords(pod.linkUntil)}`}</h2>
                  {ending ? <p className="pd-line">A renewed link replaces this one.</p> : null}
                  <div className="pd-acts">
                    {ending ? <button type="button" className="pd-btn primary" onClick={renew}>Renew link</button> : null}
                    <button type="button" className="pd-btn ghost" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? "Link copied" : "Copy the link"}</button>
                    <button type="button" className="pd-btn ghost" onClick={() => void run({ op: "linkOff", pod: pod.id }, () => setCopied(false))}>Turn off link</button>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="pd-h2">{pod.linkEnded ? `Your link ended ${dayWords(pod.linkEnded)}` : "Your invite link is off"}</h2>
                  <div className="pd-acts">
                    <button type="button" className="pd-btn primary" onClick={renew}>{pod.linkEnded ? "Renew link" : "Make a new link"}</button>
                  </div>
                </>
              )}
              <HowThis>{`A link works for ${LINK_DAYS} days. Anyone with it can join while there is room. A member you removed can't use any link. Invite them by name to let them back.`}</HowThis>
            </section>
          ) : null}
          {pod.isLeader ? <PodLog pod={pod} /> : null}
        </div>
        <aside className="pd-side">
          <section className="pd-card">
            <Tag tone="dark">Your pod so far</Tag>
            <h2 className="pd-h3" data-count>{podCountSay(pod)}</h2>
            <ul className="pd-list">
              {pod.members.map((m) => (
                <li key={m.id}>
                  <Avatar name={m.name} id={m.id} pic={m.pic} s={32} label={m.name} />
                  <span className="pd-grow">{m.me ? "You" : m.name}</span>
                  {m.leader ? <Tag tone="dark">Leader</Tag> : pod.isLeader ? (
                    <button type="button" className="pd-link" onClick={() => void run({ op: "remove", pod: pod.id, member: m.id })}>Remove</button>
                  ) : null}
                </li>
              ))}
              {pod.invited.map((i) => (
                <li key={i.id}>
                  <span className="pd-grow">{i.name}</span>
                  <Tag tone="gold">Invited</Tag>
                  <button type="button" className="pd-link" onClick={() => void run({ op: "uninvite", pod: pod.id, member: i.id })}>Take back</button>
                </li>
              ))}
            </ul>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>Open the pod</button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** "Dec 29": a date in words, for the link's last day. */
export const dayWords = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

/** Pod activity: who joined, left, was removed or invited, and the links. The leader's only (the server sends it to nobody else). */
function PodLog({ pod }: { pod: PodPageView }) {
  const [all, setAll] = usePlace<boolean>(`pod.log.${pod.id}`, false);
  const rows = all ? pod.log : pod.log.slice(0, 5);
  return (
    <section className="pd-card">
      <Tag tone="dark">Only you see this</Tag>
      <h2 className="pd-h2">Pod activity</h2>
      {pod.log.length ? (
        <ul className="pd-list pd-log">
          {rows.map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <span className="pd-grow">{e.text}</span>
              <time className="pd-muted" dateTime={e.at}>{dayWords(e.at)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pd-line">Nothing yet.</p>
      )}
      {pod.log.length > 5 ? (
        <div className="pd-acts">
          <button type="button" className="pd-btn ghost sm" aria-expanded={all} onClick={() => setAll((x) => !x)}>{all ? "Show less" : `Show all ${pod.log.length}`}</button>
        </div>
      ) : null}
    </section>
  );
}

/* ---------- "<Company> needs..." ---------- */

export function Needs({ pod, t, onClose, run }: { pod: PodPageView; t: TargetView; onClose: () => void; run: Run }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const full = picked.length >= NEEDS_PICK;
  const co = t.locked ? "This company" : t.name;
  return (
    <div className="pd-modal" role="dialog" aria-modal="true" aria-label={`${co} needs`}>
      <div className="pd-modal-in">
        <h2 className="pd-h2">{`${co} needs...`}</h2>
        <p className="pd-line" aria-live="polite">{picked.length ? `Pick up to ${NEEDS_PICK}. ${picked.join(" and ")} ${picked.length === 1 ? "is" : "are"} picked.` : `Pick up to ${NEEDS_PICK}.`}</p>
        <div className="pd-fns">
          {pod.needFns.map((f) => {
            const on = picked.includes(f.fn);
            return (
              <button key={f.fn} type="button" aria-pressed={on} disabled={!on && full} className={`pd-fn${on ? " on" : ""}`} onClick={() => setPicked((xs) => (on ? xs.filter((x) => x !== f.fn) : [...xs, f.fn]))}>
                <b>{f.fn}</b>
                <span>{f.ids.length ? `In your pod: ${f.ids.map((id) => firstOf(pod, id)).join(", ")}` : "Nobody in the pod yet"}</span>
              </button>
            );
          })}
        </div>
        <label className="pd-field">
          <span>A note for the pod (optional)</span>
          <textarea className="pd-input" rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" disabled={!picked.length} onClick={() => void run({ op: "need", pod: pod.id, company: t.id, fns: picked, note }, () => onClose())}>Tell the pod</button>
          <button type="button" className="pd-btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Board ---------- */

const STAGE_LIST = BOARD_COLUMNS.map((c) => c.label);
/** The board's stages in words, from the pipeline's own (never typed here): "Target, Sent, Replied, Meeting, Proposal and Won". */
const LINE_SAY = `${STAGE_LIST.slice(1, -1).join(", ")} and ${STAGE_LIST[STAGE_LIST.length - 1]}`;
const CLOSE_SAY = BOARD_CLOSES.map((c) => c.label).join(" and ");

export function Board({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const [showHidden, setShowHidden] = usePlace<boolean>(`pod.hidden.${pod.id}`, false);
  const [showArchived, setShowArchived] = usePlace<boolean>(`pod.archived.${pod.id}`, false);
  const f = pod.board.filter;
  const hidden = new Set(pod.board.hidden);
  const cards = pod.board.cards.filter((c) => (f === "mine" ? c.mine : f === "helping" ? c.helpingMe : true));
  const shown = cards.filter((c) => showHidden || !hidden.has(c.id));
  const hiddenLive = pod.board.cards.filter((c) => hidden.has(c.id)).length;
  const byCol = (k: BoardColumn) => shown.filter((c) => c.column === k);
  // Phones show one stage at a time, picked from a row of stages with counts. It opens on the first stage with a card.
  const [stage, setStage] = usePlace<BoardColumn>(`pod.stage.${pod.id}`, () => BOARD_COLUMNS.find((c) => pod.board.cards.some((x) => x.column === c.key))?.key ?? BOARD_COLUMNS[0].key);
  const full = pod.board.live >= pod.board.max;
  // Every change to a card says the stage it was in on this screen, so a card a pod-mate just moved is never changed blind.
  const move = (c: CardView, to: string) => void run({ op: "move", pod: pod.id, card: c.id, column: to, from: c.column }, () => (BOARD_COLUMNS.some((x) => x.key === to) ? setStage(to as BoardColumn) : undefined));
  return (
    <section className="pd-sec">
      <div className="pd-head">
        <h1 className="pd-h1">Board</h1>
        <div className="pd-seg" role="group" aria-label="Show">
          {BOARD_FILTERS.map((x) => (
            <button key={x.key} type="button" aria-pressed={f === x.key} className={f === x.key ? "on" : ""} onClick={() => void run({ op: "filter", pod: pod.id, filter: x.key })}>{x.label}</button>
          ))}
        </div>
      </div>
      <HowThis>{`The board uses your pipeline's stages: ${LINE_SAY}. ${STAGE_LIST[0]} is the pod's own, before anyone takes the card. ${CLOSE_SAY} move a card to Archived. Moving a card here never changes your own pipeline.`}</HowThis>
      {full ? <p className="pd-warn">{CARDS_FULL}</p> : null}
      <div className="pd-stagepick" role="tablist" aria-label="Stage">
        {BOARD_COLUMNS.map((col) => (
          <button key={col.key} type="button" role="tab" aria-selected={stage === col.key} className={stage === col.key ? "on" : ""} onClick={() => setStage(col.key)}>
            {col.label} <b>{byCol(col.key).length}</b>
          </button>
        ))}
      </div>
      <div className="pd-cols">
        {BOARD_COLUMNS.map((col) => {
          const list = byCol(col.key);
          return (
            <div key={col.key} className={`pd-col${stage === col.key ? " on" : ""}`}>
              <h3 className="pd-colh">{col.label} <span className="pd-muted">{list.length}</span></h3>
              {list.length === 0 ? <p className="pd-muted">None yet.</p> : null}
              {list.map((c) => (
                <section key={c.id} className={`pd-bcard${hidden.has(c.id) ? " dim" : ""}`}>
                  <div className="pd-bc-top">
                    <Logo t={c.company} />
                    <b>{c.company.name}</b>
                  </div>
                  <div className="pd-bc-tags">
                    {c.fromInside ? <Tag tone="gold">From inside</Tag> : null}
                    {c.for.length ? <Tag>{`For: ${c.for.join(", ")}`}</Tag> : null}
                    {c.fns.map((x) => <Tag key={x} tone="dark">{x}</Tag>)}
                  </div>
                  {c.note ? <p className="pd-bc-note">{`${c.by}: ${c.note}`}</p> : null}
                  {c.own ? <p className="pd-bc-note">{`In your pipeline: ${c.own}`}</p> : null}
                  <div className="pd-bc-help">
                    {c.helping.map((id) => {
                      const m = pod.members.find((x) => x.id === id);
                      return m ? <Avatar key={id} name={m.name} id={m.id} pic={m.pic} s={24} label={`${m.first} is helping`} /> : null;
                    })}
                  </div>
                  <div className="pd-bc-acts">
                    <select className="pd-select" aria-label="Move to" value={c.column} onChange={(e) => move(c, e.target.value)}>
                      {BOARD_COLUMNS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                      {BOARD_CLOSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                    </select>
                    <button type="button" className="pd-link" onClick={() => void run({ op: "help", pod: pod.id, card: c.id, on: !c.helpingMe })}>{c.helpingMe ? "Stop helping" : "I'll help"}</button>
                    <button type="button" className="pd-link" onClick={() => void run({ op: "plan", pod: pod.id, company: c.company.id }, () => go({ k: "plan", id: pod.id, co: c.company.id }))}>Plan</button>
                    <button type="button" className="pd-link" onClick={() => void run({ op: "hideCard", pod: pod.id, card: c.id, on: !hidden.has(c.id) })}>{hidden.has(c.id) ? "Show" : "Hide"}</button>
                    <button type="button" className="pd-link" onClick={() => void run({ op: "archive", pod: pod.id, card: c.id, on: true, from: c.column })}>Archive</button>
                  </div>
                </section>
              ))}
            </div>
          );
        })}
      </div>
      <div className="pd-bfoot">
        <span className="pd-muted">{`${pod.board.live.toLocaleString("en-US")} of ${count(pod.board.max, "card", "cards")}`}</span>
        {hiddenLive ? (
          <button type="button" className="pd-link" onClick={() => setShowHidden((x) => !x)}>{showHidden ? "Leave hidden cards out" : `Show ${hiddenLive} hidden`}</button>
        ) : null}
        {pod.board.archived.length ? (
          <button type="button" className="pd-link" aria-expanded={showArchived} onClick={() => setShowArchived((x) => !x)}>{showArchived ? "Close Archived" : `Archived (${pod.board.archived.length})`}</button>
        ) : null}
      </div>
      {showArchived && pod.board.archived.length ? (
        <section className="pd-card pd-archived">
          <Tag tone="dark">Archived</Tag>
          <h3 className="pd-h2">{`${count(pod.board.archived.length, "card", "cards")} off the board`}</h3>
          <ul className="pd-list">
            {pod.board.archived.map((c) => (
              <li key={c.id}>
                <Logo t={c.company} />
                <span className="pd-grow">
                  <b>{c.company.name}</b>
                  <span className="pd-muted">{`${c.archived?.why ?? "Archived"} by ${c.archived?.by ?? "a pod-mate"}`}</span>
                </span>
                <button type="button" className="pd-btn ghost sm" disabled={full} onClick={() => void run({ op: "archive", pod: pod.id, card: c.id, on: false })}>Bring back</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

/* ---------- Our reach ---------- */

const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
export function Reach({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [res, setRes] = useState<Loaded<ReachResult, { q: string; role: string }>>({ status: "idle" });
  const [pick, setPick] = useState<Record<string, string>>({});
  // Only the newest search's answer shows. A search that failed says so and keeps what was asked, to try again.
  const search = useMemo(() => latestOnly((a: { q: string; role: string }) => getReach(pod.id, a.q, a.role), setRes, FAILED_SEARCH), [pod.id]);
  useEffect(() => {
    void search.run({ q: "", role: "" });
    return () => search.stop();
  }, [search]);
  // The pod changed while this is open (someone hidden, left or turned names off): what was asked is read again, so nothing stays on screen that is gone.
  const asked = useRef({ q: "", role: "" });
  const stamp = useRef(pod.stamp);
  useEffect(() => {
    if (stamp.current === pod.stamp) return;
    stamp.current = pod.stamp;
    void search.run(asked.current);
  }, [pod.stamp, search]);
  const data = res.status === "ok" ? res.data : null;
  const names = data?.reach ?? pod.reach;
  const cutPeople = !!data && names && data.shown.people < data.total.people;
  const cut = !!data && (cutPeople || data.shown.companies < data.total.companies);
  return (
    <section className="pd-sec">
      <form className="pd-search" onSubmit={(e) => (e.preventDefault(), (asked.current = { q, role }), void search.run({ q, role }))}>
        <label className="pd-field">
          <span>Company</span>
          <input className="pd-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="A name or a website, like acme.com" />
        </label>
        {names ? (
          <label className="pd-field">
            <span>Role or title</span>
            <input className="pd-input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="For example, CFO" />
          </label>
        ) : null}
        <button type="submit" className="pd-btn primary">Search</button>
      </form>
      {!names ? (
        <div className="pd-cut">
          <span>{shareCopy(false).reachNote}</span>
          <button type="button" className="pd-btn ghost sm" onClick={() => go({ k: "pod", id: pod.id, tab: "talk" })}>Ask in Messages</button>
        </div>
      ) : null}
      {res.status === "loading" ? <p className="pd-muted" aria-busy="true">Searching your pod</p> : null}
      {res.status === "failed" ? <Failed text={res.error} onRetry={() => void search.run(res.asked)} /> : null}
      {data && !data.companies.length ? <p className="pd-empty">{data.showing === "search" ? "No pod-mate knows anyone that matches." : "No pod-mate knows anyone at your targets yet."}</p> : null}
      {data && data.companies.length ? (
        <p className="pd-muted">
          {cut
            ? cutPeople
              ? `Showing ${data.shown.people} of ${count(data.total.people, "person", "people")}. Search a company or a role to see the rest.`
              : `Showing ${data.shown.companies} of ${count(data.total.companies, "company", "companies")}. Search a company to see the rest.`
            : data.showing === "search" ? "Every match." : "Your targets first."}
        </p>
      ) : null}
      <div className="pd-stack">
        {data?.companies.map((c) => (
          <section key={c.id} className="pd-card">
            <div className="pd-bc-top">
              <Logo t={c} />
              <h3 className="pd-h2">{c.name}</h3>
            </div>
            {c.knows ? <p className="pd-line">{`${andList(c.knows.map((k) => k.first))} ${c.knows.length === 1 ? "knows" : "know"} someone here.`}</p> : null}
            <ul className="pd-list">
              {c.people.map((p, i) => {
                const k = `${c.id}:${i}`;
                const chosen = p.knowers.find((x) => x.mate === pick[k]) ?? (p.ask ? p.knowers.find((x) => x.mate === p.ask!.mate) : null);
                const key = chosen?.key;
                return (
                  <li key={k} className="pd-person">
                    <span className="pd-grow">
                      <b>{p.name}</b>
                      <span className="pd-muted">{p.title}</span>
                    </span>
                    <span className="pd-knowers">
                      {p.knowers.map((x) => {
                        const m = pod.members.find((y) => y.id === x.mate);
                        return m ? <Avatar key={x.mate} name={m.name} id={m.id} pic={m.pic} s={26} label={`${x.first} knows them, ${x.label}`} /> : null;
                      })}
                      <span className="pd-muted">{`Known by ${p.knowers.map((x) => x.first).join(", ")}`}</span>
                    </span>
                    {p.knowers.length > 1 ? (
                      <select className="pd-select" aria-label="Who to ask" value={chosen?.mate ?? ""} onChange={(e) => setPick((m) => ({ ...m, [k]: e.target.value }))}>
                        {p.knowers.map((x) => <option key={x.mate} value={x.mate}>{`${x.first}, ${x.label}`}</option>)}
                      </select>
                    ) : null}
                    {chosen && key ? (
                      <button type="button" className="pd-btn primary sm" onClick={() => void run({ op: "ask", pod: pod.id, mate: chosen.mate, key, company: c.id })}>{`Ask ${chosen.first} for an intro`}</button>
                    ) : chosen ? (
                      <span className="pd-muted">{`Ask ${chosen.first} in Messages`}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {c.count ? <p className={c.people.length || c.knows ? "pd-muted" : "pd-line"}>{c.people.length || c.knows ? `Other pod-mates know ${count(c.count, "person", "people")} here.` : `Your pod knows ${count(c.count, "person", "people")} here`}</p> : null}
          </section>
        ))}
      </div>
    </section>
  );
}

/* ---------- Talk ---------- */

/** Talk draws the newest 200: the way to the rest, in Messages. */
export function EarlierTalk({ pod, cls }: { pod: PodPageView; cls: string }) {
  const { openPage } = useApp();
  if (!pod.talkEarlier) return null;
  return (
    <button type="button" className={cls} onClick={() => openConversation(openPage, `pod_${pod.id}`)}>
      See earlier messages
    </button>
  );
}

export function Talk({ pod, run }: { pod: PodPageView; run: Run }) {
  const [text, setText] = useState("");
  // What was just sent and is still on its way shows at once; one send at a time; a failure puts the words back.
  const [sending, setSending] = useState<{ key: number; text: string; at: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const keyN = useRef(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const send = async () => {
    const t = text.trim();
    if (!t || busy.current) return;
    busy.current = true;
    const item = { key: ++keyN.current, text: t, at: new Date().toISOString() };
    setText("");
    setFailed(false);
    setSending((l) => [...l, item]);
    try {
      const r = await run({ op: "talk", pod: pod.id, text: t });
      if (!r) {
        setFailed(true);
        setText((cur) => (cur.trim() ? cur : t));
      }
    } finally {
      setSending((l) => l.filter((x) => x.key !== item.key));
      busy.current = false;
    }
  };
  const unsend = async (id: string) => {
    setAsking(null);
    setGone((g) => [...g, id]);
    const r = await run({ op: "unsend", pod: pod.id, id });
    if (!r) setGone((g) => g.filter((x) => x !== id));
  };
  // The page keeps the pod fresh (PodsPage: focus, the tab showing again, a gentle poll). New messages are marked read as they show.
  const seen = useRef("");
  const last = pod.talk[pod.talk.length - 1]?.id ?? "";
  useEffect(() => {
    if (seen.current === `${pod.id}:${last}`) return;
    seen.current = `${pod.id}:${last}`;
    void run({ op: "read", pod: pod.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pod.id, last]);
  // Talk opens on the newest message, and stays there while the member is at the end. Someone reading further up is never moved.
  const thread = useRef<HTMLUListElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    if (thread.current && (atEnd.current || sending.length)) thread.current.scrollTop = thread.current.scrollHeight;
  }, [pod.id, last, sending.length]);
  const when = (at: string) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <section className="pd-two">
      <div className="pd-card pd-talk">
        <ul className="pd-thread" ref={thread} onScroll={(e) => void (atEnd.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 80)}>
          {pod.talk.length === 0 ? <li className="pd-muted">No messages yet. Say hello to your pod.</li> : null}
          {pod.talkEarlier ? <li><EarlierTalk pod={pod} cls="pd-btn ghost sm" /></li> : null}
          {pod.talk.filter((m) => !gone.includes(m.id)).map((m) => {
            const who = pod.members.find((x) => x.id === m.mate);
            return (
              <li key={m.id} className={m.mine ? "mine" : ""}>
                {who ? <Avatar name={who.name} id={who.id} pic={who.pic} s={32} label={who.first} /> : <span className="pd-av-gone" aria-hidden="true" />}
                <div>
                  <span className="pd-who">{m.who} <span className="pd-muted">{when(m.at)}</span></span>
                  <p className="pd-msg">{m.text}</p>
                  {m.pitch ? <PitchMine key={`${m.pitch.id}:${m.pitch.rate?.amount ?? ""}:${m.pitch.rate?.unit ?? ""}`} pod={pod} p={m.pitch} run={run} /> : null}
                  {m.mine && !m.pitch && !/^I started a pod proposal for /.test(m.text) ? (
                    asking === m.id ? (
                      <span className="pd-del-ask">
                        Delete this message?
                        <button type="button" className="pd-btn ghost sm pd-keep" onClick={() => void unsend(m.id)}>Yes</button>
                        <button type="button" className="pd-btn ghost sm pd-keep" onClick={() => setAsking(null)}>No</button>
                      </span>
                    ) : (
                      <button type="button" className="pd-del" onClick={() => setAsking(m.id)}>Delete</button>
                    )
                  ) : null}
                </div>
              </li>
            );
          })}
          {sending.map((x) => {
            const me = pod.members.find((y) => y.me);
            return (
              <li key={`s${x.key}`} className="mine pd-sending" aria-live="polite">
                {me ? <Avatar name={me.name} id={me.id} pic={me.pic} s={32} label={me.first} /> : <span className="pd-av-gone" aria-hidden="true" />}
                <div>
                  <span className="pd-who">You <span className="pd-muted">Sending</span></span>
                  <p className="pd-msg">{x.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <form className="pd-compose" onSubmit={(e) => (e.preventDefault(), void send())}>
          <textarea className="pd-input" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write to the pod" aria-label="Write to the pod" />
          {failed ? <span className="pd-muted" role="alert">Didn't send.</span> : null}
          <button type="submit" className="pd-btn primary pd-keep" disabled={!text.trim()}>Send</button>
        </form>
      </div>
      <aside className="pd-side">
        <section className="pd-card">
          <Tag>{podCountSay(pod)}</Tag>
          <ul className="pd-list">
            {pod.members.map((m) => (
              <li key={m.id}>
                <Avatar name={m.name} id={m.id} pic={m.pic} s={28} label={m.first} />
                <span className="pd-grow">{m.me ? "You" : m.name}</span>
                <span className="pd-muted">{m.fn ?? ""}</span>
              </li>
            ))}
          </ul>
          <p className="pd-muted">The thread is in Messages too, under Teams.</p>
        </section>
      </aside>
    </section>
  );
}

/**
 * The reader's own part in a pitch, under its notice: their role, and their own rate. The rate is private. The server
 * only ever sends a member their own (lib/pods/index.ts myPitch), so no pod-mate sees it, here or anywhere, and nothing
 * is added up.
 */
export function PitchMine({ pod, p, run }: { pod: PodPageView; p: NonNullable<PodPageView["talk"][number]["pitch"]>; run: Run }) {
  const [amount, setAmount] = useState(p.rate ? String(p.rate.amount) : "");
  const [unit, setUnit] = useState<RateUnit>(p.rate?.unit ?? "hour");
  const n = Number(amount.replace(/[^0-9.]/g, ""));
  return (
    <form className="pd-rate" onSubmit={(e) => (e.preventDefault(), n > 0 && void run({ op: "rate", pod: pod.id, pitch: p.id, amount: n, unit }))}>
      <span className="pd-rate-k">
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M4.5 7V5.5a3.5 3.5 0 0 1 7 0V7M3.5 7h9v6.5h-9z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {ONLY_YOU_RATE}
      </span>
      <b>{p.role ? `Your role: ${p.role.seat || "a pod-mate"}, ${count(p.role.hours, "hour", "hours")} a week` : "Your own rate for this pitch"}</b>
      <span className="pd-rate-in">
        <label className="pd-field">
          <span>Your rate in dollars</span>
          <input className="pd-input sm" inputMode="numeric" value={amount} maxLength={9} onChange={(e) => setAmount(e.target.value)} placeholder="For example, 150" />
        </label>
        <label className="pd-field">
          <span>For each</span>
          <select className="pd-select" value={unit} onChange={(e) => setUnit(e.target.value as RateUnit)}>
            {RATE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <button type="submit" className="pd-btn ghost sm" disabled={!(n > 0)}>Save my rate</button>
        {p.rate ? <button type="button" className="pd-link" onClick={() => void run({ op: "rate", pod: pod.id, pitch: p.id, amount: null })}>Remove my rate</button> : null}
      </span>
    </form>
  );
}

/* ---------- an account plan ---------- */

export function Plan({ pod, co, go, run }: { pod: PodPageView; co: string; go: Go; run: Run }) {
  const plan = pod.plans.find((p) => p.company.id === co);
  const [text, setText] = useState("");
  const [owner, setOwner] = useState(pod.me);
  // A plan link to a company with no plan yet makes it (one per company, lib/pods "plan"). A failure says so, with Try again.
  const [failed, setFailed] = useState(false);
  const make = () => {
    setFailed(false);
    void run({ op: "plan", pod: pod.id, company: co }).then((r) => void (!r && setFailed(true)));
  };
  useEffect(() => {
    if (!plan) make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [co]);
  const next: Record<StepStatus, StepStatus> = { todo: "doing", doing: "done", done: "todo" };
  if (!plan && failed)
    return (
      <div className="pd-page">
        <Back onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>{pod.name}</Back>
        <Failed text="The plan didn't open." onRetry={make} />
      </div>
    );
  if (!plan) return <div className="pd-page pd-wait" aria-busy="true">Opening the plan</div>;
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>{pod.name}</Back>
      <p className="pd-eyebrow">Account plan</p>
      <h1 className="pd-h1">{plan.company.name}</h1>
      <section className="pd-card pd-best">
        <Tag tone="dark">Best way in</Tag>
        <h2 className="pd-h2">{plan.best}</h2>
      </section>
      <div className="pd-two">
        <section className="pd-card">
          <div className="pd-head">
            <Tag>Steps</Tag>
            <span className="pd-muted">{`${plan.done} of ${plan.steps.length} done`}</span>
          </div>
          <ol className="pd-steps">
            {plan.steps.map((s) => (
              <li key={s.id}>
                <span className="pd-stepn">{s.n}</span>
                <span className="pd-grow">
                  <b>{s.text}</b>
                  <span className="pd-muted">{s.ownerName}</span>
                </span>
                <button type="button" className={`pd-status ${s.status}`} title="Tap to change" onClick={() => void run({ op: "stepStatus", pod: pod.id, company: co, step: s.id, status: next[s.status] })}>{STEP_SAY[s.status]}</button>
              </li>
            ))}
          </ol>
          {plan.steps.length === 0 ? <p className="pd-muted">No steps yet. Add the first one below.</p> : null}
          <form className="pd-addstep" onSubmit={(e) => (e.preventDefault(), text.trim() && void run({ op: "step", pod: pod.id, company: co, text, owner }, () => setText("")))}>
            <input className="pd-input" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="The next step" aria-label="The next step" />
            <select className="pd-select" aria-label="Whose step" value={owner} onChange={(e) => setOwner(e.target.value)}>
              {pod.members.map((m) => <option key={m.id} value={m.id}>{m.me ? "You" : m.first}</option>)}
            </select>
            <button type="submit" className="pd-btn ghost" disabled={!text.trim()}>Add a step</button>
          </form>
        </section>
        <aside className="pd-side">
          <section className="pd-card">
            <Tag tone="gold">What each pod-mate brings</Tag>
            <ul className="pd-list">
              {plan.brings.map((b) => {
                const m = pod.members.find((x) => x.id === b.mate);
                return m ? (
                  <li key={b.mate}>
                    <Avatar name={m.name} id={m.id} pic={m.pic} s={28} label={m.first} />
                    <span className="pd-grow"><b>{m.me ? "You" : m.first}</b> <span className="pd-muted">{b.fn ?? ""}</span></span>
                    <span className="pd-muted">{LEVEL_SAY[b.level]}</span>
                  </li>
                ) : null;
              })}
            </ul>
            <div className="pd-acts">
              <button type="button" className="pd-btn primary" onClick={() => go({ k: "pitch", id: pod.id, co })}>Pitch as a pod</button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

/* ---------- Pitch as a pod ---------- */

export function Pitch({ pod, co, go, run }: { pod: PodPageView; co: string | null; go: Go; run: Run }) {
  // The company the plan is about always leads, however the pod's paths to it stand.
  const lead = co ? pod.targets.find((t) => t.id === co) : null;
  const choices = [...(lead ? [lead] : []), ...pod.targets.filter((t) => t.together > 0 && t !== lead)].slice(0, 10);
  const [client, setClient] = useState<string | null>(co ?? choices[0]?.id ?? null);
  const mates = pod.members.filter((m) => !m.me);
  const [team, setTeam] = useState<Record<string, { seat: string; hours: number }>>({});
  const picked = Object.keys(team);
  const full = picked.length >= PITCH_PICK;
  const hours = picked.reduce((n, id) => n + (team[id].hours || 0), 0);
  // A pod of one: nobody to pick, so the way on is the invite, not a form that can't be sent.
  if (!mates.length)
    return (
      <div className="pd-page pd-narrow">
        <Back onClick={() => (co ? go({ k: "plan", id: pod.id, co }) : go({ k: "pod", id: pod.id, tab: "overview" }))}>Back</Back>
        <h1 className="pd-h1">Pitch as a pod</h1>
        <section className="pd-card" data-pitch-alone>
          <Tag>Your pod</Tag>
          <h2 className="pd-h2">You are the only one in this pod so far</h2>
          <p className="pd-line">A joint pitch needs at least one pod-mate.</p>
          <div className="pd-acts">
            <button type="button" className="pd-btn primary" onClick={() => go({ k: "invite", id: pod.id })}>Invite a fractional</button>
          </div>
        </section>
      </div>
    );
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => (co ? go({ k: "plan", id: pod.id, co }) : go({ k: "pod", id: pod.id, tab: "overview" }))}>Back</Back>
      <h1 className="pd-h1">Pitch as a pod</h1>
      <section className="pd-card">
        <Tag>Step 1</Tag>
        <h2 className="pd-h2">Pick the client</h2>
        <ul className="pd-list">
          {choices.map((t) => (
            <li key={t.id}>
              <label className="pd-radio">
                <input type="radio" name="client" checked={client === t.id} onChange={() => setClient(t.id)} />
                <Logo t={t} />
                <span className="pd-grow">{t.name}</span>
                <Pill label={t.label} />
              </label>
            </li>
          ))}
        </ul>
      </section>
      <section className="pd-card">
        <Tag>Step 2</Tag>
        <h2 className="pd-h2">Pick your pod-mates</h2>
        <p className="pd-line" aria-live="polite">{full ? `Pick up to ${PITCH_PICK}. That's ${PITCH_PICK} picked.` : `Pick up to ${PITCH_PICK}.`}</p>
        <ul className="pd-list">
          {mates.map((m) => {
            const on = !!team[m.id];
            return (
              <li key={m.id} className="pd-pick">
                <label className="pd-radio">
                  <input type="checkbox" checked={on} disabled={!on && full} onChange={() => setTeam((x) => { const y = { ...x }; if (on) delete y[m.id]; else y[m.id] = { seat: m.fn ?? "", hours: 10 }; return y; })} />
                  <Avatar name={m.name} id={m.id} pic={m.pic} s={28} label={m.first} />
                  <span className="pd-grow">{m.name}</span>
                </label>
                {on ? (
                  <span className="pd-pick-in">
                    <input className="pd-input sm" aria-label={`${m.first}'s seat`} value={team[m.id].seat} maxLength={60} onChange={(e) => setTeam((x) => ({ ...x, [m.id]: { ...x[m.id], seat: e.target.value } }))} placeholder="Seat" />
                    <input className="pd-input xs" aria-label={`${m.first}'s hours a week`} type="number" min={1} max={40} value={team[m.id].hours} onChange={(e) => setTeam((x) => ({ ...x, [m.id]: { ...x[m.id], hours: Number(e.target.value) } }))} />
                    <span className="pd-muted">hrs a week</span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="pd-line"><b>{`${picked.length} ${picked.length === 1 ? "seat" : "seats"}, ${hours} hours a week`}</b></p>
        <div className="pd-acts">
          <button type="button" className="pd-btn primary" disabled={!client || !picked.length} onClick={() => void run({ op: "pitch", pod: pod.id, company: client, team: picked.map((id) => ({ id, ...team[id] })) }, () => go({ k: "pod", id: pod.id, tab: "talk" }, "replace"))}>
            Send for pod review
          </button>
        </div>
        <HowThis>The pod sees the pitch in Messages. A draft starts in your Proposals when your plan includes them. Nothing goes to the client until you send it.</HowThis>
      </section>
    </div>
  );
}

/* ---------- Give and take ---------- */

export function GiveTake({ pod, go }: { pod: PodPageView; go: Go }) {
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "pod", id: pod.id, tab: "overview" })}>{pod.name}</Back>
      <h1 className="pd-h1">Give and take</h1>
      <p className="pd-muted">Sorted by name</p>
      <div className="pd-grid">
        {pod.members.map((m) => (
          <section key={m.id} className="pd-card">
            <div className="pd-bc-top">
              <Avatar name={m.name} id={m.id} pic={m.pic} s={40} label={m.first} />
              <span className="pd-grow">
                <b>{m.me ? "You" : m.name}</b>
                <span className="pd-muted">{m.fn ?? m.title}</span>
              </span>
            </div>
            <div className="pd-stats">
              <Stat n={m.give.intros} label={plural(m.give.intros, "Intro made", "Intros made")} />
              <Stat n={m.give.passed} label={plural(m.give.passed, "Opening shared", "Openings shared")} />
              <Stat n={m.give.received} label={plural(m.give.received, "Opening received", "Openings received")} />
            </div>
            {!m.me ? (
              <div className="pd-acts">
                <button type="button" className="pd-btn ghost" onClick={() => go({ k: "mate", id: pod.id, mate: m.id })}>{`See ${m.first}'s network`}</button>
              </div>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}

/* ---------- a pod-mate's network ---------- */

export function MateNet({ pod, mate, go, run }: { pod: PodPageView; mate: string; go: Go; run: Run }) {
  const [data, setData] = useState<MateNetwork | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fits, setFits] = usePlace<boolean>(`mate.fits.${mate}`, true);
  const [fn, setFn] = usePlace<string>(`mate.fn.${mate}`, "");
  const [ind, setInd] = usePlace<string>(`mate.industry.${mate}`, "");
  const load = useCallback(() => (setErr(null), getMate(pod.id, mate).then(setData, (e: Error) => setErr(e.message || FAILED_LOAD))), [pod.id, mate]);
  // Read again when the pod changed while this is open.
  useEffect(() => void load(), [load, pod.stamp]);
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => (!fits || r.fits) && (!fn || r.fns.includes(fn)) && (!ind || r.industry === ind)), [data, fits, fn, ind]);
  const fns = useMemo(() => [...new Set((data?.rows ?? []).flatMap((r) => r.fns))].sort(), [data]);
  return (
    <div className="pd-page">
      <Back onClick={() => go({ k: "give", id: pod.id })}>Give and take</Back>
      {err ? <Failed text={err} onRetry={() => void load()} /> : !data ? <p className="pd-wait">Loading</p> : (
        <>
          <h1 className="pd-h1">{`${data.first}'s companies that fit you`}</h1>
          {data.sharing && data.reach ? <p className="pd-muted">{`${data.first} shows this pod names of people they know.`}</p> : null}
          <div className="pd-filters">
            <div className="pd-seg" role="group" aria-label="Which">
              <button type="button" aria-pressed={fits} className={fits ? "on" : ""} onClick={() => setFits(true)}>Fits me</button>
              <button type="button" aria-pressed={!fits} className={!fits ? "on" : ""} onClick={() => setFits(false)}>All</button>
            </div>
            <select className="pd-select" aria-label="Function" value={fn} onChange={(e) => setFn(e.target.value)}>
              <option value="">Every function</option>
              {fns.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select className="pd-select" aria-label="Industry" value={ind} onChange={(e) => setInd(e.target.value)}>
              <option value="">Every industry</option>
              {data.industries.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          {rows.length === 0 ? <p className="pd-empty">{fits ? "None that fit you yet. Try All." : "Nothing to show yet."}</p> : null}
          {data.total > data.rows.length ? <p className="pd-muted">{`Showing ${data.rows.length} of ${count(data.total, "row", "rows")}. Pick a function or an industry to narrow it.`}</p> : null}
          <div className="pd-table" role="table">
            <div className="pd-tr pd-th" role="row">
              <span role="columnheader">Company</span>
              <span role="columnheader">{`${data.first}'s tie`}</span>
              <span role="columnheader">Relationship</span>
              <span role="columnheader">Why it&apos;s an opening for you</span>
              <span role="columnheader" />
            </div>
            {rows.map((r, i) => (
              <div key={i} className="pd-tr" role="row">
                <span role="cell" className="pd-bc-top"><Logo t={r.company} /><b>{r.company.name}</b></span>
                <span role="cell">{r.tie.title}</span>
                <span role="cell">{r.tie.label ? <Tag tone={r.tie.label === "Strong" || r.tie.label === "Warm" ? "green" : "gold"}>{r.tie.label}</Tag> : r.tie.kind === "seat" ? <Tag tone="dark">Seat</Tag> : null}</span>
                <span role="cell" className="pd-muted">{r.why}</span>
                <span role="cell">
                  {r.key ? <button type="button" className="pd-btn primary sm" onClick={() => void run({ op: "ask", pod: pod.id, mate: data.mate, key: r.key, company: r.company.id })}>{`Ask ${data.first} for an intro`}</button> : null}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- What you share ---------- */

const shareLane = new Lane<ShareViewData>("pod-share", "What you share with your pod");
/** What the page shows for a tap on it. */
export function shareShown(v: ShareViewData, b: Record<string, unknown>): ShareViewData {
  const on = b.on === true;
  switch (b.op) {
    case "share":
      return { ...v, pods: v.pods.map((p) => (p.id === b.pod ? { ...p, share: on, names: on && b.names === true } : p)) };
    case "names":
      return { ...v, names: on };
    case "source":
      return b.source === "google" ? { ...v, google: on } : { ...v, file: on };
    case "hide": {
      const p = [...v.people, ...v.hidden].find((x) => x.key === b.key);
      const [people, hidden] = [v.people.filter((x) => x.key !== b.key), v.hidden.filter((x) => x.key !== b.key)];
      if (!p) return v;
      return on ? { ...v, people, hidden: [...hidden, p], preview: v.preview.filter((x) => x.key !== b.key) } : { ...v, people: [...people, p], hidden };
    }
    default:
      return v;
  }
}
export function Share({ go, run }: { go: Go; run: Run }) {
  const c = useApp();
  const [held, setD] = useState<ShareViewData | null>(null);
  // Each switch shows the tap at once. Its tap comes off once the page has read it back (app/ui/instant.ts).
  const d = useOver(shareLane, held);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // A read that failed says so (and keeps what was on screen): never an endless "Loading".
  const load = useCallback(() => (setErr(null), getShare().then(setD, (e: Error) => setErr(e.message || FAILED_LOAD))), []);
  useEffect(() => void load(), [load]);
  const again = (body: Record<string, unknown>) =>
    void shareLane.tap({
      key: `${body.op}:${body.pod ?? body.source ?? body.key ?? ""}`,
      show: (v) => shareShown(v, body),
      save: async () => {
        const r = await run(body);
        if (r) await load();
        return { ok: !!r, message: "" };
      },
    }).then((r) => r.ok && body.op === "names" && void c.refresh());
  const found = q.trim().length >= 2 ? (d?.people ?? []).filter((p) => `${p.name} ${p.company}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <div className="pd-page pd-narrow">
      <Back onClick={() => go({ k: "list" })}>Pods</Back>
      <h1 className="pd-h1">What you share</h1>
      {err ? <Failed text={err} onRetry={() => void load()} /> : null}
      {!d ? (err ? null : <p className="pd-wait">Loading</p>) : (
        <>
          {d.pods.map((p) => (
            <section key={p.id} className="pd-card pd-switchrow">
              <span className="pd-grow"><b>{shareCopy(p.share === true ? p.names : d.names).switchLabel}</b><span className="pd-muted">{p.name}</span></span>
              <Switch on={p.share === true || p.names} label={`${shareCopy(p.share === true ? p.names : d.names).switchLabel}: ${p.name}`} onChange={(on) => again({ op: "share", pod: p.id, on, names: d.names })} />
            </section>
          ))}
          {/* The one switch for names, every pod at once: the same one Settings has. */}
          {d.on ? (
            <section className="pd-card pd-switchrow">
              <span className="pd-grow"><b>{NAMES_SWITCH.label}</b><span className="pd-muted">{d.names ? NAMES_SWITCH.on : NAMES_SWITCH.turnOn}</span></span>
              <Switch on={d.names} label={NAMES_SWITCH.label} onChange={(on) => again({ op: "names", on })} />
            </section>
          ) : null}
          <section className="pd-card">
            <Tag>Sources</Tag>
            <div className="pd-switchrow">
              <span className="pd-grow"><b>Google contacts</b><span className="pd-muted">{`${count(d.counts.google, "person", "people")} at companies on Merlin`}</span></span>
              <Switch on={d.google} label="Google contacts" onChange={(on) => again({ op: "source", source: "google", on })} />
            </div>
            <div className="pd-switchrow">
              <span className="pd-grow"><b>Your connections file</b><span className="pd-muted">{`${count(d.counts.file, "person", "people")} at companies on Merlin`}</span></span>
              <Switch on={d.file} label="Your connections file" onChange={(on) => again({ op: "source", source: "file", on })} />
            </div>
          </section>
          <section className="pd-card">
            <Tag tone="gold">Preview</Tag>
            <h2 className="pd-h2">What a pod-mate sees</h2>
            <ul className="pd-list">
              {d.preview.map((p) => <li key={p.key}><b>{p.name}</b> <span className="pd-muted">{[p.title, p.company].filter(Boolean).join(" at ")}</span></li>)}
              {d.previewCounts.map((p) => <li key={p.company}><b>{count(p.n, "person", "people")}</b> <span className="pd-muted">{`you know at ${p.company}`}</span></li>)}
              {d.preview.length + d.previewCounts.length === 0 ? <li className="pd-muted">{d.sharing ? shareCopy(d.reach).previewNone : PREVIEW_OFF}</li> : null}
            </ul>
          </section>
          <section className="pd-card">
            <Tag tone="dark">Hide a person</Tag>
            <label className="pd-field">
              <span>A name or a company</span>
              <input className="pd-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type 2 letters or more" />
            </label>
            <ul className="pd-list">
              {found.map((p) => (
                <li key={p.key}>
                  <span className="pd-grow"><b>{p.name}</b> <span className="pd-muted">{p.company}</span></span>
                  <button type="button" className="pd-btn ghost sm" onClick={() => again({ op: "hide", key: p.key, on: true })}>Hide from pods</button>
                </li>
              ))}
            </ul>
            <h3 className="pd-h3">Hidden from your pods</h3>
            <ul className="pd-list">
              {d.hidden.length === 0 ? <li className="pd-muted">Nobody hidden.</li> : null}
              {d.hidden.map((p) => (
                <li key={p.key}>
                  <span className="pd-grow"><b>{p.name}</b> <span className="pd-muted">{p.company}</span></span>
                  <button type="button" className="pd-link" onClick={() => again({ op: "hide", key: p.key, on: false })}>Show again</button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`pd-switch${on ? " on" : ""}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}
