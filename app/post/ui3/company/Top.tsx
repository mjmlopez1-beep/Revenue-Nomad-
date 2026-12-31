"use client";

/**
 * The company page's top card (approved mockup, Dec 22, 2026): where the company stands, the one next step as the headline,
 * the page's one lime button, Not now, and who the way in goes through. Its words and its button come from the company
 * record (pageModel.ts topOf over lib/company/record.ts), so they are the ones Home, Pipeline and Warm Paths show.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { dayAt } from "@/lib/localDay";
import { draftOpen } from "../../journey";
import dynamic from "next/dynamic";
import onDemand from "../../onDemand";
import type { CompanyRecord } from "@/lib/company/record";
import type { PipelineRec, PipelineView } from "@/lib/pipeline";
import { picTitle } from "@/lib/paths/ties";
import { sigAgeDays } from "@/lib/radar/types";
import { useToast } from "../../../ui/shared";
import { Bone } from "../../bones";
import type { CoInfo } from "../../model";
import { openConversation } from "../../Messages";
import { AskReply } from "../../PipelineParts";
import { pipelineAct } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { useUi } from "../../ui";
import { useCoActs } from "../data";
import { clientOf } from "../dealState";
import { askClient } from "../work/pipeline/new/tabAt";
import { picOf } from "../coIntel";
import { setDealFocus } from "../dealFocus";
import { Ic } from "../icons";
import { Av } from "../parts";
import { PersonBtn } from "../PersonCard";
import { NextStepSheet } from "../NextStep";
import { UnlockCoButton } from "../UnlockCoButton";
import { LockedPair, lockedPairOn } from "../../LockedPair";
import { CompanyNoteSheet } from "../CompanyPeople";
import { openDealPaper } from "../dealPaper";
import { chainOf, sectionId, stagesOf, topOf, type TopCard } from "./pageModel";
import type { RadarRow } from "@/lib/radar/types";

const FollowUpSheet = onDemand((loading) => dynamic(() => import("../../FollowUpSheet").then((m) => m.FollowUpSheet), { ssr: false, loading }));
const WonSheet = onDemand((loading) => dynamic(() => import("../../WonSheet").then((m) => m.WonSheet), { ssr: false, loading }));

/** The page's one note: the way in's, a row's own route, or none open. */
export type NoteAsk = { route: string | null } | null;

/** All the card works out, for another drawing of it (RN_LOOK5, look5/Company5.tsx): the words, the button's move and the rest stay here. */
export interface TopDraw {
  t: TopCard;
  rec: Pick<CompanyRecord, "status" | "wayIn" | "nextStep">;
  stages: ReturnType<typeof stagesOf>;
  chain: ReturnType<typeof chainOf>;
  /** Where to look for who decides, when nobody is on file. */
  find: string | null;
  /** The answer to an intro they asked for. */
  asked: ReactNode;
  unlock: ReactNode;
  /** A new lead waits in its own card above: no button here. */
  hide: boolean;
  busy: boolean;
  go: () => void;
  openNote: () => void;
  later: (() => void) | null;
}

export function TopCardView({ i, name, locked, crystal, record, failed, reload, deal, pipe, radar, today, note, setNote, lead, draw }: {
  i: CoInfo;
  /** The name the member may see, or null. */
  name: string | null;
  locked: boolean;
  crystal: boolean;
  record: CompanyRecord | null;
  failed: boolean;
  reload: () => void;
  deal: PipelineRec | null;
  pipe: PipelineView | null;
  radar: RadarRow | null;
  today: string;
  note: NoteAsk;
  setNote: (n: NoteAsk) => void;
  /** A new lead waits in its own card above, which has the button that answers them. */
  lead?: boolean;
  draw?: (d: TopDraw) => ReactNode;
}) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const acts = useCoActs();
  const [busy, setBusy] = useState(false);
  const [follow, setFollow] = useState(false);
  const [won, setWon] = useState(false);
  const [plain, setPlain] = useState(false);
  const run = async (a: Parameters<typeof pipelineAct>[0], undo?: Parameters<typeof pipelineAct>[0]) => {
    if (busy) return;
    setBusy(true);
    const r = await pipelineAct(a);
    setBusy(false);
    toast(r.message, !r.ok, r.ok && undo ? { action: { label: "Undo", onClick: () => void pipelineAct(undo).then((u) => toast(u.message, !u.ok)) } } : undefined);
  };
  if (!record && !locked)
    return (
      <section className={draw ? "l5-hero l5-hero-wait" : "m-panel cop-top"} id={sectionId("top")} data-co-top={failed ? "failed" : "wait"} aria-busy={!failed}>
        {failed ? (
          <>
            <h2 className="cop-h1">Your next step didn&apos;t load.</h2>
            <button type="button" className="m-btn m-btn-primary" onClick={reload}>
              Try again
            </button>
          </>
        ) : (
          <>
            <span className="sr-only">Loading your next step</span>
            <Bone w="100%" h={32} />
            <Bone w="60%" h={28} />
            <Bone w={140} h={44} />
          </>
        )}
      </section>
    );
  const client = clientOf(c.me, i.c.id);
  const rec = record ?? { status: { key: "none" as const, word: "", line: "", at: null, ask: null }, wayIn: { kind: "locked" as const, nodes: [], head: "", button: "", route: null }, nextStep: { key: "open" as const, label: "", due: null, late: 0 } };
  const t = topOf({ name, locked, unlock: !!ui.me.home4, empty: !!i.c.empty, record: rec, deal, client, today, daysSince: (iso) => Math.max(0, sigAgeDays(dayAt(iso), today) ?? 0) });
  const stages = locked ? null : stagesOf(rec.status.key);
  const chain = locked || t.act === "reopen" || t.tab === "Your client" ? [] : chainOf(rec.wayIn, rec.status, deal?.to ?? null);
  const add = async () => {
    setBusy(true);
    const r = await acts.addPipe(i.c.id);
    setBusy(false);
    // The card itself moves on to the next step: the toast only says what happened.
    toast(r.message || (r.ok ? "Added to your pipeline." : "That didn't go through. Try again."), !r.ok);
  };
  const openNote = () => {
    if (draftOpen(c.start.journey)) void c.act({ type: "journeyMark", what: "draft" }, { quiet: true, silentError: true });
    setNote({ route: null });
  };
  const go = () => {
    switch (t.act) {
      case "add":
        return void add();
      case "way":
        return openNote();
      case "answer":
        return rec.status.ask?.conversation ? openConversation(ui.openPage, rec.status.ask.conversation) : c.openPage("messages");
      case "nudge":
      case "follow":
        return setFollow(true);
      case "sign":
        return deal?.paper ? openDealPaper(c, deal.paper) : c.openPage("pipeline");
      case "deal":
        return deal && (setDealFocus(deal.id), c.openPage("pipeline"));
      case "money":
        return client?.money ? (askClient(client.money), c.openPage("pipeline")) : undefined;
      case "terms":
        return setWon(true);
      case "reopen":
        return deal ? void run({ type: "pipeline.reopen", id: deal.id, from: deal.stage }) : void add();
      default:
    }
  };
  const later = () => {
    if (!deal) return;
    if (t.notNow === "close") return void run({ type: "pipeline.close", id: deal.id, stage: "notnow" }, { type: "pipeline.reopen", id: deal.id, from: "notnow" });
    void run({ type: "pipeline.snooze", id: deal.id, tomorrow: true });
  };
  const find = t.act === "way" && rec.wayIn.kind === "find" ? rec.wayIn.href ?? null : null;
  const sheets = (
    <>
      {note && (
        <NextStepSheet key={note.route ?? "own"} id={i.c.id} rec={record} route={note.route} onClose={() => setNote(null)} onNone={() => (setNote(null), setPlain(true))} />
      )}
      {plain && <CompanyNoteSheet i={i} radar={radar} onClose={() => setPlain(false)} />}
      {follow && deal && <FollowUpSheet f={pipe?.due.find((f) => f.id === deal.id) ?? null} rec={deal} me={ui.me} onClose={() => setFollow(false)} />}
      {won && deal && <WonSheet rec={deal} onClose={() => setWon(false)} />}
      <Hail status={rec.status.word || (locked ? "Locked" : "Not a target yet")} />
    </>
  );
  // Here from Free's Slack post (lib/radar/one.ts): credits and Pro side by side.
  const unlock = ui.fromOne?.id === i.c.id && lockedPairOn(ui.me, true) ? <LockedPair id={i.c.id} /> : <UnlockCoButton i={i} crystal={crystal} coin={!!ui.me.home4} />;
  if (draw)
    return (
      <>
        {draw({ t, rec, stages, chain, find, asked: deal?.ask && rec.status.key === "sent" ? <AskReply rec={deal} /> : null, unlock: ui.fromOne?.id === i.c.id && lockedPairOn(ui.me, true) ? unlock : <UnlockCoButton i={i} crystal={crystal} coin className="l5-go" />, hide: !!lead && deal?.stage === "replied", busy, go, openNote, later: t.notNow && deal ? later : null })}
        {sheets}
      </>
    );
  return (
    <section className="m-panel cop-top" id={sectionId("top")} aria-labelledby="co-top-h" data-co-top={t.act} data-co-status={locked ? "locked" : rec.status.key}>
      {stages && (
        <ol className="cop-stages" aria-label="Where this company stands">
          {stages.map((s) => (
            <li key={s.key} className={s.at} aria-current={s.at === "on" ? "step" : undefined}>
              <span>{s.word}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="cop-top-b">
        <div className="cop-top-t">
          <p className={`m-eyebrow cop-label${t.act === "reopen" ? " quiet" : ""}`}>{t.tab}</p>
          <h2 className="cop-h1" id="co-top-h">
            {t.head}
          </h2>
          {rec.nextStep.late > 0 && !locked ? (
            <p className="cop-late" data-late>
              {rec.nextStep.late} {rec.nextStep.late === 1 ? "day" : "days"} overdue
            </p>
          ) : null}
          {deal?.ask && rec.status.key === "sent" ? <AskReply rec={deal} /> : null}
          <div className="cop-acts">
            {locked ? (
              unlock
            ) : find ? (
              <a className="m-btn m-btn-primary" href={find} target="_blank" rel="noopener noreferrer" data-co-go={t.act}>
                {t.button}
              </a>
            ) : (lead && deal?.stage === "replied") || !t.button ? null : (
              <button type="button" className="m-btn m-btn-primary" onClick={go} disabled={busy} aria-busy={busy || undefined} data-co-go={t.act} {...(t.act === "add" ? { "data-co-act": "pipeline" } : t.act === "way" ? { "data-draft-note": "" } : {})}>
                {t.button}
              </button>
            )}
            {t.notNow && deal ? (
              <button type="button" className="m-btn m-btn-secondary" onClick={later} disabled={busy} data-co-notnow={t.notNow}>
                {t.notNow === "later" ? "Later" : "Not now"}
              </button>
            ) : null}
            {find ? (
              <button type="button" className="m-btn m-btn-secondary" onClick={() => ui.openAdd({ companyId: i.c.id, mode: "person" })}>
                Add a contact
              </button>
            ) : null}
          </div>
        </div>
        {chain.length > 1 ? (
          <div className="cop-way" data-co-way={rec.wayIn.kind}>
            <ol className="cop-chain" data-n={chain.length} aria-label={`Your way into ${name ?? "this company"}`}>
              {chain.map((n, k) => (
                <li key={k} className={n.role}>
                  {n.role === "you" ? (
                    <>
                      <span className="cop-you">You</span>
                      <b>You</b>
                    </>
                  ) : /^(Who decides|Whoever|Their )/.test(n.label) ? (
                    <>
                      <Av name="" s={40} hid />
                      <b>{n.label}</b>
                    </>
                  ) : (
                    // A name opens the same card as everywhere.
                    <PersonBtn r={{ companyId: i.c.id, label: n.label, named: true, sub: n.sub }} className="cop-node">
                      <Av name={n.label} s={40} pic={picOf(i, n.label)} />
                      <b>{n.label}</b>
                    </PersonBtn>
                  )}
                  {n.sub ? <small title={n.sub}>{picTitle(n.sub)}</small> : null}
                </li>
              ))}
            </ol>
            {t.act === "add" ? <p className="cop-way-l">{rec.wayIn.head}</p> : null}
          </div>
        ) : null}
      </div>
      {sheets}
    </section>
  );
}

/** The stage said to a screen reader when it changes, never on the first draw. */
function Hail({ status }: { status: string }) {
  const was = useRef(status);
  const [say, setSay] = useState("");
  useEffect(() => {
    if (was.current === status) return;
    was.current = status;
    setSay(`Now at ${status}.`);
  }, [status]);
  return (
    <span className="sr-only" role="status">
      {say}
    </span>
  );
}
