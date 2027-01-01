"use client";

/** The panel beside a conversation: who they are, where they have worked, and the company in question with what to do about it. */
import { useRef, useState, type ReactNode } from "react";
import type { FractionalRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { introSays } from "../IntroLine";
import { STAGE_WORDS, type IntroRec, type PipelineRec } from "@/lib/pipeline";
import { bestBuyer } from "@/lib/moves";
import { HIDDEN_COMPANY } from "@/lib/tableFields";
import { Avatar } from "../../ui/Avatar";
import { LockedName, useToast, val } from "../../ui/shared";
import { FactCell, useLayer } from "../ui";
import { useApp } from "../shell/pages";
import { pipelineAct } from "../pipelineStore";
import { CO_ACT_WORDS } from "../ui3/coActs";
import { clientOf } from "../ui3/dealState";
import { Ic } from "../ui3/icons";
import { CoMark } from "../ui3/work/parts";

export interface About {
  who: { id?: string; name: string; first: string; title: string; pic?: Pic };
  rec: FractionalRec | null;
  /** What they do, and where. */
  role: string;
  /** The company in question, when there is one: what it is here, its words when the member can't see it, and the seat. */
  co: { id: string; label: string; words: string; seat: string } | null;
  /** An intro asked for here, and where it stands. */
  intro: IntroRec | null;
  /** The company both know (its name), said on its row. */
  both: string | null;
}

export function Details({ x, entries, onProfile, onPass, onClose }: { x: About; entries: PipelineRec[]; onProfile: () => void; onPass: (id: string) => void; onClose: () => void }) {
  const app = useApp();
  const worked = (x.rec?.seats ?? [])
    .flatMap((s) => (s.co && s.co !== x.co?.id ? [{ s, info: app.byId.get(s.co) }] : []))
    .filter((r) => r.info && !r.info.c.hidden)
    .filter((r, i, a) => a.findIndex((y) => y.info === r.info) === i)
    .sort((a, b) => Number(b.info!.c.name === x.both) - Number(a.info!.c.name === x.both))
    .slice(0, 3);
  return (
    <>
      <div className="ms2-dt-h">
        <Avatar className="ms2-av" name={x.who.name} id={x.who.id} pic={x.rec?.pic ?? x.who.pic} px={44} label="" />
        <div className="ms2-who">
          <h2>{x.who.name}</h2>
          <span>{x.role}</span>
        </div>
        <button type="button" className="ms2-ib" aria-label="Close" onClick={onClose}>
          <Ic n="x" />
        </button>
      </div>
      {x.who.id && (
        <button type="button" className="m-btn m-btn-secondary" onClick={onProfile}>
          See {x.who.first}&apos;s card
        </button>
      )}
      {worked.length > 0 && (
        <section>
          <span className="ms2-tab moss">Where {x.who.first} has worked</span>
          {worked.map(({ s, info }) => (
            <button key={s.co} type="button" className="ms2-co-row" onClick={() => app.openCompany(s.co!)}>
              <CoMark i={info} s={44} />
              <b>{info!.c.name}</b>
              <span>{info!.c.name === x.both ? "You know them too." : s.now ? "Works there now." : "Worked there before."}</span>
            </button>
          ))}
        </section>
      )}
      {x.co && <Company x={x.co} intro={x.intro ? introSays(x.intro, x.who.first) : ""} entries={entries} onPass={onPass} />}
    </>
  );
}

/** On a phone, and over a narrow window: the same panel on top. */
export function DetailsLayer({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap" });
  return (
    <div ref={ref} className="ms2-dt ms2-dt-over" role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  );
}

function Company({ x, intro, entries, onPass }: { x: NonNullable<About["co"]>; intro: string; entries: PipelineRec[]; onPass: (id: string) => void }) {
  const app = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const info = app.byId.get(x.id) ?? null;
  const named = !!info && !info.c.hidden;
  const entry = entries.find((e) => e.company === x.id) ?? null;
  const people = info && val(info.c.cells.employees);
  const facts = info ? (named ? [val(info.c.cells.industry), people ? `${people} people` : null].filter(Boolean).join(", ") : info.teaser) : "";
  const buyer = info && named ? bestBuyer(info.c, app.me.function) : null;
  const name = named ? info!.c.name : x.words && x.words !== HIDDEN_COMPANY ? x.words : "A locked company";
  const add = async () => {
    setBusy(true);
    const r = await pipelineAct({ type: "pipeline.add", companyIds: [x.id] });
    setBusy(false);
    toast(r.message, !r.ok);
  };
  return (
    <section>
      <span className="ms2-tab">{x.label}</span>
      <div className="ms2-co-row">
        <CoMark i={info} name={name} s={44} />
        <b>{named || !info ? name : <LockedName seed={x.id} />}</b>
        <span>{facts}</span>
      </div>
      <dl className="ms2-facts">
        {x.seat && (
          <>
            <dt>Seat</dt>
            <dd>{x.seat}</dd>
          </>
        )}
        {buyer && (
          <>
            <dt>Decision maker</dt>
            <dd>
              <FactCell t={{ entity: "contact", id: buyer.p.id, field: "name" }} cell={buyer.p.cells.name} noun="name and title" at={name} />
              {buyer.p.cells.name?.s === "value" && val(buyer.p.cells.title) ? `, ${val(buyer.p.cells.title)}` : ""}
            </dd>
          </>
        )}
        {buyer && buyer.p.cells.name?.s === "value" && buyer.p.cells.email && buyer.p.cells.email.s !== "empty" && (
          <>
            <dt>Work email</dt>
            <dd>
              <FactCell t={{ entity: "contact", id: buyer.p.id, field: "email" }} cell={buyer.p.cells.email} at={name} />
            </dd>
          </>
        )}
        {intro && (
          <>
            <dt>Intro</dt>
            <dd>{intro}</dd>
          </>
        )}
        {entry && (
          <>
            <dt>Pipeline</dt>
            <dd>{STAGE_WORDS[entry.stage]}</dd>
          </>
        )}
      </dl>
      {info && !named && <FactCell t={{ entity: "company", id: x.id, field: "identity" }} cell={{ s: "locked", ver: 0 }} />}
      {(named || !info) && (
        <button type="button" className="m-btn m-btn-secondary" onClick={() => app.openCompany(x.id)}>
          Open {named ? name : "the company"}
        </button>
      )}
      {named && !entry && !clientOf(app.me, x.id) && (
        <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void add()}>
          {CO_ACT_WORDS.pipeline}
        </button>
      )}
      {named && (
        <button type="button" className="m-btn m-btn-secondary" onClick={() => onPass(x.id)}>
          Refer it
        </button>
      )}
    </section>
  );
}
