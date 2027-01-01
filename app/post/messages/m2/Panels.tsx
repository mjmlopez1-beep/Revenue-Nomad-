"use client";

/** The right side of the new Messages (RN_MSG2): what a pod is after and who is in it, or what the other person opens for the member. And a pod of one. */
import { useMemo, useState } from "react";
import type { ConversationRec, FractionalRec } from "@/lib/tableTypes";
import { columnLabel } from "@/lib/pods/core";
import { useToast, val } from "../../../ui/shared";
import { usePeers } from "../../peersStore";
import { act as podAct } from "../../pods/api";
import { openPod, useApp } from "../../shell/pages";
import { useTargets } from "../../ui3/data";
import { Ic } from "../../ui3/icons";
import type { DoorCtx } from "../../ui3/work/community/doors";
import { bothAt, fitWords, fitsPod, opensFor, type Fit } from "./doors2";
import { CoLogo, Face } from "./parts2";
import { freshSide, usePodSide } from "./side";

/** The member's targets and what hires now for them, as Fractionals' own cards read them (community/FractionalsView.tsx). */
export function useDoorCtx(): DoorCtx & { ready: boolean } {
  const t = useTargets();
  const { view: peers } = usePeers();
  return useMemo(() => {
    const targets = new Set<string>();
    const hiring = new Set<string>();
    for (const r of t.rows) {
      if (r.own) continue;
      if (r.open || r.saved) targets.add(r.i.c.id);
      else if (r.hire && !r.hidden) hiring.add(r.i.c.id);
    }
    return { targets, hiring, muted: new Set((peers?.muted ?? []).map((m) => m.id)), ready: !t.loading };
  }, [t.rows, t.loading, peers?.muted]);
}
function useNames() {
  const { byId } = useApp();
  return (id: string) => {
    const i = byId.get(id);
    return i && !i.c.hidden ? i : null;
  };
}

/* ---------- a pod ---------- */

export function PodPanel({ c }: { c: ConversationRec }) {
  const app = useApp();
  const pod = c.pod!;
  // The member first, then the others as the pod has them.
  const people = [...(pod.people ?? [])].sort((a, b) => Number(!!b.me) - Number(!!a.me));
  const side = usePodSide(pod.id);
  return (
    <>
      {side && side.total > 0 && (
        <section className="m2-sec" aria-labelledby="m2-board">
          <header>
            <h3 id="m2-board">On the board</h3>
            <button type="button" className="m2-lk" onClick={() => openPod(app.openPage, pod.id, "board")}>
              See all {side.total}
            </button>
          </header>
          <ul>
            {side.board.slice(0, 4).map((x) => (
              <li key={x.id}>
                <button type="button" className="m2-pr" onClick={() => app.openCompany(x.id)}>
                  <CoLogo id={x.id} name={x.name} locked={x.locked} s={36} />
                  <span>
                    <b>{x.name}</b>
                    {x.line && <small>{x.line}</small>}
                  </span>
                  <i className={`m2-tag${x.stage === "won" ? " go" : x.stage === "replied" || x.stage === "meeting" || x.stage === "proposal" ? " bl" : ""}`}>{columnLabel(x.stage)}</i>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="m2-sec" aria-labelledby="m2-people">
        <header>
          <h3 id="m2-people">{people.length === 1 ? "1 person" : `${people.length} people`}</h3>
          {pod.lead && (
            <button type="button" className="m2-lk" onClick={() => openPod(app.openPage, pod.id, "invite")}>
              Invite
            </button>
          )}
        </header>
        <ul>
          {people.map((p) => (
            <li key={p.id} className="m2-pr">
              <Face p={p} s={36} />
              <span>
                <b>{p.name}</b>
                {(p.fn || p.title) && <small>{p.fn || p.title}</small>}
              </span>
              {p.me && <em>You</em>}
            </li>
          ))}
        </ul>
      </section>
      {/* A phone's head has no room for the menu that has it on a wide screen. */}
      {app.phone && (
        <section className="m2-sec foot">
          <button type="button" className="m2-btn soft" onClick={() => openPod(app.openPage, pod.id, "settings")}>
            Pod settings
          </button>
        </section>
      )}
    </>
  );
}

/* ---------- one person ---------- */

/** What the panel beside a one-to-one conversation has to show. Null: nothing, and there is no panel. */
function useOpens(rec: FractionalRec | null, dir: readonly FractionalRec[] | null) {
  const x = useDoorCtx();
  const named = useNames();
  return useMemo(() => {
    const mine = dir?.find((r) => r.you) ?? null;
    const opens = opensFor(rec, mine, x).filter((o) => named(o.co));
    const both = bothAt(rec, mine).filter((id) => named(id));
    return opens.length || both.length ? { opens, both } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, dir, x]);
}
/** `rec`: them in the directory; null for someone who is not in it, who then has no panel. `label`: the panel as a column of its own. */
export function PersonPanel({ first, rec, dir, label }: { first: string; rec: FractionalRec | null; dir: readonly FractionalRec[] | null; label?: string }) {
  const app = useApp();
  const named = useNames();
  const x = useOpens(rec, dir);
  if (!x) return null;
  const row = (id: string, sub: string, tag?: "target" | "hiring") => {
    const i = named(id)!;
    return (
      <li key={id}>
        <button type="button" className="m2-pr" onClick={() => app.openCompany(id)}>
          <CoLogo id={id} name={i.c.name} s={36} />
          <span>
            <b>{i.c.name}</b>
            {sub && <small>{sub}</small>}
          </span>
          {tag && <i className={`m2-tag ${tag === "target" ? "go" : "bl"}`}>{tag === "target" ? "Your target" : "Hiring now"}</i>}
        </button>
      </li>
    );
  };
  const all = (
    <>
      {x.opens.length > 0 && (
        <section className="m2-sec" aria-labelledby="m2-opens">
          <h3 id="m2-opens">{first} can introduce you to</h3>
          <ul>{x.opens.map((o) => row(o.co, o.now ? "Works there now" : "Worked there", o.tag))}</ul>
        </section>
      )}
      {x.both.length > 0 && (
        <section className="m2-sec" aria-labelledby="m2-both">
          <h3 id="m2-both">You both worked at</h3>
          <ul>{x.both.map((id) => row(id, val(named(id)!.c.cells.industry) ?? ""))}</ul>
        </section>
      )}
    </>
  );
  return label ? (
    <aside className="m2-side dm" aria-label={label}>
      {all}
    </aside>
  ) : (
    all
  );
}

/* ---------- a pod of one ---------- */

export function SoloPod({ c, dir }: { c: ConversationRec; dir: readonly FractionalRec[] | null }) {
  const app = useApp();
  const toast = useToast();
  const x = useDoorCtx();
  const named = useNames();
  const pod = c.pod!;
  const side = usePodSide(pod.id);
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const known = useMemo(() => new Set([...(side?.invited ?? []), ...asked]), [side?.invited, asked]);
  // The order is made once the reads are in, and holds: nobody moves under a tap.
  const fits = useMemo(() => {
    if (!dir || !side || !x.ready) return null;
    const was = new Set(side.invited);
    const all = fitsPod(dir, x, 4 + was.size);
    return [...all.filter((f) => !was.has(f.r.memberId!)), ...all.filter((f) => was.has(f.r.memberId!))].slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir, !side, x.ready]);
  const words = (f: Fit) => fitWords(f, (id) => named(id)?.c.name ?? null);
  const invite = async (r: FractionalRec) => {
    setBusy(r.memberId!);
    try {
      const a = await podAct({ op: "invite", pod: pod.id, member: r.memberId });
      setAsked((s) => new Set(s).add(r.memberId!));
      toast(a.message);
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn't go through. Try again.", true);
    } finally {
      setBusy(null);
    }
  };
  const copy = async () => {
    try {
      let link = side?.link;
      // The link has ended: the same tap makes a new one, as the pod's Invite page does.
      if (!link) {
        await podAct({ op: "newLink", pod: pod.id });
        await freshSide(pod.id);
        link = (await fetch(`/api/pods?side=${encodeURIComponent(pod.id)}`, { cache: "no-store" }).then((r) => r.json())).link as string | undefined;
      }
      if (!link) throw new Error();
      await navigator.clipboard.writeText(`${window.location.origin}/?p=pods&join=${encodeURIComponent(pod.id)}&link=${encodeURIComponent(link)}`);
      setCopied(true);
      toast("Invite link copied.");
    } catch {
      toast("The link didn't copy. Try again.", true);
    }
  };
  const button = (r: FractionalRec, big?: boolean) => {
    const done = known.has(r.memberId!);
    return (
      <button type="button" className={`m2-btn${big ? " big" : " soft"}`} disabled={done || busy === r.memberId} aria-label={done ? `${r.first ?? r.name} is invited` : `Invite ${r.name}`} onClick={() => void invite(r)}>
        {done ? "Invited" : big ? `Invite ${r.first ?? r.name}` : "Invite"}
      </button>
    );
  };
  const [top, ...more] = fits ?? [];
  return (
    <div className="m2-solo" data-solo>
      <div>
        <h3 className="m2-solo-h">Add your first pod-mate.</h3>
        {!fits && <div className="m2-solo-w" aria-hidden />}
        {top && (
          <div className="m2-solo-c">
            <Face p={{ name: top.r.name!, id: top.r.memberId, pic: top.r.pic }} s={64} />
            <div>
              <b>{top.r.name}</b>
              {top.r.title && <small>{top.r.title}</small>}
              {words(top) && <small className="go">{words(top)}</small>}
            </div>
            {button(top.r, true)}
          </div>
        )}
        {more.length > 0 && (
          <>
            <header className="m2-solo-m">
              <h4>More who fit</h4>
              <button type="button" className="m2-lk" onClick={() => app.openPage("fractionals")}>
                See everyone
              </button>
            </header>
            <ul>
              {more.map((f) => (
                <li key={f.r.id}>
                  <Face p={{ name: f.r.name!, id: f.r.memberId, pic: f.r.pic }} s={40} />
                  <span>
                    <b>{f.r.name}</b>
                    {words(f) && <small>{words(f)}</small>}
                  </span>
                  {button(f.r)}
                </li>
              ))}
            </ul>
          </>
        )}
        {fits && !top && (
          <button type="button" className="m2-btn big" onClick={() => openPod(app.openPage, pod.id, "invite")}>
            Find a member
          </button>
        )}
        <button type="button" className="m2-lk m2-solo-l" onClick={() => void copy()}>
          <Ic n={copied ? "check" : "link"} size={17} />
          Copy invite link
        </button>
      </div>
    </div>
  );
}
