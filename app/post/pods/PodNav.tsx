"use client";
/**
 * Getting around inside a pod (owner-approved mockups, Dec 15, 2026: podrail-desktop, podrail-switcher, podrail-phone).
 *
 *   PodRail       desktop: a second rail beside the folded sidebar. The pod switcher at the top, the four sections with
 *                 what is new in each, the members, Invite a fractional, Pod settings, and Back to Merlin at the foot.
 *   PodSwitcher   the switcher's popover: every pod with a dot for unread Talk, invites waiting with Join, All pods,
 *                 Create another pod.
 *   PodBar        phones: a bar under the top bar (the pod, the section in lime). A tap opens the pod sheet: the switcher,
 *                 the four sections, the members and Invite, and Pod settings.
 *
 * The page (PodsPage) owns the screen. These only call its go().
 */
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../../ui/Avatar";
import { useLayer } from "../../ui/layer";
import { Ic, type IconName } from "../ui3/icons";
import { count, podBadge, PODS_PER_MEMBER } from "@/lib/pods/core";
import type { PodPageView, PodsListView } from "./api";
import { SECTIONS, type Go, type Screen, type Section } from "./parts";
import "./podnav.css";

const SECTION_ICON: Record<Section, IconName> = { overview: "grid", companies: "building", board: "pipe", talk: "chat" };

/** What the bar says the member is on: the section, or the screen inside the pod. */
export function screenLabel(s: Screen): string {
  switch (s.k) {
    case "pod":
      return SECTIONS.find((x) => x.key === s.tab)?.label ?? "Overview";
    case "plan":
      return "Account plan";
    case "closest":
      return "Who's closest";
    case "map":
      return "Network map";
    case "invite":
      return "Invite";
    case "settings":
      return "Pod settings";
    case "give":
      return "Give and take";
    case "mate":
      return "Their network";
    case "pitch":
      return "Pitch as a pod";
    default:
      return "Overview";
  }
}

/** "5 fractionals". */
export const fractionals = (n: number) => count(n, "fractional", "fractionals");

/** What is new in a section: Companies the pod opened that the member hasn't seen, Talk unread. */
function newIn(pod: PodPageView, k: Section): { n: number; pill: boolean } {
  if (k === "companies") return { n: pod.companiesNew, pill: true };
  if (k === "talk") return { n: pod.talkNew, pill: false };
  return { n: 0, pill: false };
}

function Badge({ name, big }: { name: string; big?: boolean }) {
  return (
    <span className={`pr-badge${big ? " big" : ""}`} aria-hidden="true">
      {podBadge(name)}
    </span>
  );
}

function NewMark({ n, pill }: { n: number; pill: boolean }) {
  if (n <= 0) return null;
  return pill ? <span className="pr-new">{`${n.toLocaleString("en-US")} new`}</span> : <span className="pr-dotn" aria-label={`${n} new`}>{n > 99 ? "99+" : n}</span>;
}

const onSection = (s: Screen, k: Section) => s.k === "pod" && s.tab === k;

/** The four sections, as links the rail and the sheet both draw. */
function Sections({ pod, screen, go, after }: { pod: PodPageView; screen: Screen; go: Go; after?: () => void }) {
  return (
    <ul className="pr-secs">
      {SECTIONS.map((x) => {
        const n = newIn(pod, x.key);
        const on = onSection(screen, x.key);
        return (
          <li key={x.key}>
            <button type="button" className={`pr-sec${on ? " on" : ""}`} aria-current={on ? "page" : undefined} data-sec={x.key} onClick={() => (after?.(), go({ k: "pod", id: pod.id, tab: x.key }))}>
              <Ic n={SECTION_ICON[x.key]} />
              <span className="pr-sec-l">{x.label}</span>
              <NewMark n={n.n} pill={n.pill} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- the switcher ---------- */

export function PodSwitcher({ pod, list, go, onClose, anchor }: { pod: PodPageView; list: PodsListView | null; go: Go; onClose: () => void; anchor: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "close", restore: () => anchor });
  useEffect(() => {
    const out = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node) && onClose();
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, [anchor, onClose]);
  const pick = (s: Screen) => () => (onClose(), go(s));
  const pods = list?.pods ?? [{ id: pod.id, name: pod.name, size: pod.size, talkNew: pod.talkNew }];
  const full = (list?.pods.length ?? 1) >= (list?.perMember ?? PODS_PER_MEMBER);
  return (
    <div className="pr-pop" role="menu" aria-label="Your pods" ref={ref}>
      <ul className="pr-pods">
        {pods.map((p) => {
          const unread = p.id === pod.id ? pod.talkNew : p.talkNew;
          return (
            <li key={p.id}>
              <button type="button" role="menuitem" className={`pr-podrow${p.id === pod.id ? " on" : ""}`} aria-current={p.id === pod.id ? "true" : undefined} onClick={pick({ k: "pod", id: p.id, tab: "overview" })} data-pod={p.id}>
                <Badge name={p.name} />
                <span className="pr-podtx">
                  <b>{p.name}</b>
                  <small>{unread > 0 ? `${fractionals(p.size)} · ${count(unread, "new message", "new messages")}` : fractionals(p.size)}</small>
                </span>
                {unread > 0 ? <span className="pr-unread" aria-label="New messages" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {list?.invites.length ? (
        <ul className="pr-pods pr-invites">
          {list.invites.map((i) => (
            <li key={i.id} className="pr-invite">
              <span className="pr-badge mail" aria-hidden="true">
                <Ic n="mail" />
              </span>
              <span className="pr-podtx">
                <b>{`Invite to ${i.name}`}</b>
                <small>{`From ${i.fromName}`}</small>
              </span>
              <button type="button" role="menuitem" className="pd-btn dark" onClick={pick({ k: "join", id: i.id, link: "" })}>Join</button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="pr-popfoot">
        <button type="button" role="menuitem" className="pr-popact" onClick={pick({ k: "list" })}>
          <Ic n="grid" />
          All pods
        </button>
        <button type="button" role="menuitem" className="pr-popact" disabled={full} onClick={pick({ k: "start" })}>
          <Ic n="plus" />
          Create another pod
        </button>
        {full ? <p className="pr-poplimit">{`You can be in up to ${PODS_PER_MEMBER} pods.`}</p> : null}
      </div>
    </div>
  );
}

/** The switcher's button: the pod's badge, name and member count, and the chevron. */
function SwitchButton({ pod, open, onClick, btnRef, sub }: { pod: PodPageView; open: boolean; onClick: () => void; btnRef: React.RefObject<HTMLButtonElement | null>; sub?: string }) {
  return (
    <button type="button" className="pr-switch" aria-haspopup="menu" aria-expanded={open} onClick={onClick} ref={btnRef} aria-label={`${pod.name}, switch pod`}>
      <Badge name={pod.name} big />
      <span className="pr-podtx">
        <b>{pod.name}</b>
        <small>{sub ?? fractionals(pod.size)}</small>
      </span>
      <Ic n="down" className="pr-chev" />
    </button>
  );
}

/** The members, each opening their network (or, for the member, what they share). */
function Members({ pod, go, after }: { pod: PodPageView; go: Go; after?: () => void }) {
  return (
    <ul className="pr-mates" aria-label="Members">
      {pod.members.map((m) => (
        <li key={m.id}>
          <button type="button" className="pr-mate" onClick={() => (after?.(), go(m.me ? { k: "share" } : { k: "mate", id: pod.id, mate: m.id }))}>
            <Avatar name={m.name} id={m.id} pic={m.pic} s={32} label="" />
            <span className="pr-mate-n">{m.me ? "You" : m.name}</span>
            <span className="pr-mate-f">{m.fn ?? ""}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- desktop: the pod rail ---------- */

export function PodRail({ pod, list, screen, go, onHome }: { pod: PodPageView; list: PodsListView | null; screen: Screen; go: Go; onHome: () => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const canInvite = pod.isLeader && pod.room > 0;
  return (
    <aside className="pr-rail" aria-label={`${pod.name} pod`}>
      <div className="pr-top">
        <SwitchButton pod={pod} open={open} onClick={() => setOpen((x) => !x)} btnRef={btn} />
        {open ? <PodSwitcher pod={pod} list={list} go={go} onClose={() => setOpen(false)} anchor={btn.current} /> : null}
      </div>
      <nav className="pr-nav" aria-label="Pod sections">
        <Sections pod={pod} screen={screen} go={go} />
        <h2 className="pr-label">Members</h2>
        <Members pod={pod} go={go} />
        {canInvite ? (
          <button type="button" className="pr-invitebtn" onClick={() => go({ k: "invite", id: pod.id })}>
            <Ic n="plus" />
            Invite a fractional
          </button>
        ) : null}
      </nav>
      <div className="pr-foot">
        <button type="button" className={`pr-footbtn${screen.k === "settings" ? " on" : ""}`} aria-current={screen.k === "settings" ? "page" : undefined} onClick={() => go({ k: "settings", id: pod.id })}>
          <Ic n="gear" />
          Pod settings
        </button>
        <button type="button" className="pr-footbtn" onClick={onHome}>
          <Ic n="back" />
          Back to Merlin
        </button>
      </div>
    </aside>
  );
}

/* ---------- phones: the pod bar and the pod sheet ---------- */

export function PodBar({ pod, list, screen, go }: { pod: PodPageView; list: PodsListView | null; screen: Screen; go: Go }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="pr-mbar">
        <button type="button" className="pr-mbar-btn" ref={btn} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} aria-label={`${pod.name}, ${screenLabel(screen)}. Open the pod menu`}>
          <Badge name={pod.name} big />
          <span className="pr-podtx">
            <b>{pod.name}</b>
            <small className="pr-lime">{screenLabel(screen)}</small>
          </span>
          {pod.companiesNew + pod.talkNew > 0 ? <span className="pr-unread" aria-hidden="true" /> : null}
          <Ic n="down" className="pr-chev" />
        </button>
      </div>
      {open ? <PodSheet pod={pod} list={list} screen={screen} go={go} onClose={() => setOpen(false)} anchor={btn.current} /> : null}
    </>
  );
}

function PodSheet({ pod, list, screen, go, onClose, anchor }: { pod: PodPageView; list: PodsListView | null; screen: Screen; go: Go; onClose: () => void; anchor: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [switching, setSwitching] = useState(false);
  const sw = useRef<HTMLButtonElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap", restore: () => anchor });
  const canInvite = pod.isLeader && pod.room > 0;
  const to = (s: Screen) => (onClose(), go(s));
  return (
    <div className="pr-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pr-sheet" role="dialog" aria-modal="true" aria-label={`${pod.name} pod`} ref={ref}>
        <span className="pr-grab" aria-hidden="true" />
        <div className="pr-top">
          <SwitchButton pod={pod} open={switching} onClick={() => setSwitching((x) => !x)} btnRef={sw} sub="Switch pod" />
          {switching ? <PodSwitcher pod={pod} list={list} go={to} onClose={() => setSwitching(false)} anchor={sw.current} /> : null}
        </div>
        <Sections pod={pod} screen={screen} go={go} after={onClose} />
        <div className="pr-sheet-mates">
          <h2 className="pr-label">Members</h2>
          <div className="pr-avrow">
            <ul className="pr-avs">
              {pod.members.map((m) => (
                <li key={m.id}>
                  <button type="button" className="pr-avbtn" aria-label={m.me ? "You: what you share" : `${m.name}'s network`} onClick={() => to(m.me ? { k: "share" } : { k: "mate", id: pod.id, mate: m.id })}>
                    <Avatar name={m.name} id={m.id} pic={m.pic} s={40} label="" />
                  </button>
                </li>
              ))}
            </ul>
            {canInvite ? (
              <button type="button" className="pr-plusinvite" onClick={() => to({ k: "invite", id: pod.id })}>
                <Ic n="plus" />
                Invite
              </button>
            ) : null}
          </div>
        </div>
        <button type="button" className="pr-footbtn" onClick={() => to({ k: "settings", id: pod.id })}>
          <Ic n="gear" />
          Pod settings
        </button>
      </div>
    </div>
  );
}
