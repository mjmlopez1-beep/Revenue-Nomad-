"use client";

/**
 * What the new Messages draws in more than one place (RN_MSG2): a pod's picture made of its members' faces, a company's logo, the
 * line that says why now, and a shared company's card.
 */
import { useState } from "react";
import type { ConversationRec, MessageRec, SharedCo } from "@/lib/tableTypes";
import { sizeWords } from "@/lib/pods/core";
import { Avatar } from "../../../ui/Avatar";
import { CompanyLogo, useToast } from "../../../ui/shared";
import { pipelineAct, usePipeline } from "../../pipelineStore";
import { act as podAct } from "../../pods/api";
import { useApp } from "../../shell/pages";
import { Ic } from "../../ui3/icons";
import { useRecord } from "../../ui3/recordStore";
import { useUi } from "../../ui";
import { loadThread } from "../data";
import { freshSide, usePodSide } from "./side";

type PodPerson = NonNullable<NonNullable<ConversationRec["pod"]>["people"]>[number];

/** One face, round, at any size. */
export function Face({ p, s, cls }: { p: { name: string; id?: string | null; pic?: PodPerson["pic"] | null }; s: number; cls?: string }) {
  return <Avatar className={`m2-av${cls ? ` ${cls}` : ""}`} name={p.name} id={p.id} pic={p.pic} px={s} style={{ width: s, height: s }} label="" />;
}

/** Up to four pod-mates on a square, the others before the member. A pod of one shows them alone. */
export function PodPic({ people, s }: { people: readonly PodPerson[]; s: number }) {
  const who = [...people].sort((a, b) => Number(!!a.me) - Number(!!b.me)).slice(0, 4);
  const one = who.length < 2;
  const c = one ? s - 12 : (s - 6) / 2;
  return (
    <span className={`m2-pic${one ? " one" : ""}`} style={{ width: s, height: s, gridTemplateColumns: one ? `${c}px` : `${c}px ${c}px` }} aria-hidden>
      {who.map((p) => (
        <Face key={p.id} p={p} s={c} />
      ))}
    </span>
  );
}

/** Who a conversation is with, as a picture. */
export function ConvPic({ c, s }: { c: ConversationRec; s: number }) {
  return c.pod ? <PodPic people={c.pod.people ?? []} s={s} /> : <Face p={c.with} s={s} />;
}

/** A company's own logo, by its public id (/api/logo reads it from the company's own site), or a lock while its name is. */
export function CoLogo({ id, name, locked, s }: { id: string; name: string; locked?: boolean; s: number }) {
  return (
    <span className={`m2-logo${locked ? " locked" : ""}`} style={{ width: s, height: s, fontSize: s >= 40 ? "var(--m-fs-16)" : "var(--m-fs-14)" }} aria-hidden>
      {locked ? <Ic n="lock" size={Math.round(s * 0.46)} /> : <CompanyLogo name={name} domain={null} seed={id} letters={1} />}
    </span>
  );
}

/** "Kestrel Bio is hiring a VP of Sales." under its own name reads "Hiring a VP of Sales". */
export function whyWords(line: string | null | undefined, name: string): string {
  const t = (line ?? "").trim().replace(/\.$/, "");
  const rest = t.startsWith(`${name} is `) ? t.slice(name.length + 4) : t.startsWith(`${name} `) ? t.slice(name.length + 1) : t;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
/** "Biotech, 51 to 200 people". */
export const factWords = (x: { industry?: string | null; size?: string | null }): string => [x.industry, x.size ? `${sizeWords(x.size)} people` : null].filter(Boolean).join(", ");

/** A company somebody shared: what this reader may see of it, and one next step. */
export function CompanyCard({ co, conv, pod, wait }: { co: SharedCo; conv: string; pod?: string; /** On its way: nothing to tap yet. */ wait?: boolean }) {
  const app = useApp();
  const ui = useUi();
  const toast = useToast();
  const rec = useRecord(co.locked || wait ? null : co.id);
  const { view: pipe } = usePipeline();
  const side = usePodSide(pod && !wait ? pod : null);
  const [busy, setBusy] = useState(false);
  const there = pod ? !!side?.on.includes(co.id) : !!pipe?.entries.some((e) => e.company === co.id);
  const why = rec?.reason ? whyWords(rec.reason.line, co.name) : "";
  const run = async (f: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    const r = await f();
    setBusy(false);
    if (r.message) toast(r.message, !r.ok);
  };
  const unlock = () =>
    run(async () => {
      const ok = await ui.unlock({ entity: "company", id: co.id, field: "identity" });
      if (ok !== false) await loadThread(conv, 40, true);
      return { ok: true, message: "" };
    });
  const add = () =>
    run(async () => {
      if (!pod) return pipelineAct({ type: "pipeline.add", companyIds: [co.id] });
      try {
        const r = await podAct({ op: "card", pod, company: co.id });
        await freshSide(pod);
        return { ok: true, message: r.message };
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : "That didn't go through. Try again." };
      }
    });
  return (
    <div className={`m2-cc${wait ? " wait" : ""}`} data-shared={co.locked ? "locked" : "open"}>
      <CoLogo id={co.id} name={co.name} locked={co.locked} s={44} />
      <div>
        {co.locked || wait ? (
          <b>{co.name}</b>
        ) : (
          <button type="button" className="m2-cc-n" onClick={() => app.openCompany(co.id)}>
            {co.name}
          </button>
        )}
        {factWords(co) && <small>{factWords(co)}</small>}
        {why && <small className="hot">{why}</small>}
      </div>
      {wait ? null : co.locked ? (
        <button type="button" className="m2-btn soft" disabled={busy} onClick={() => void unlock()}>
          Unlock company
        </button>
      ) : there ? (
        <span className="m2-done">
          <Ic n="check" size={16} />
          {pod ? "On the board" : "In your pipeline"}
        </span>
      ) : (
        <button type="button" className={`m2-btn${pod ? " soft" : ""}`} disabled={busy} onClick={() => void add()}>
          {pod ? "Add to board" : "Add to pipeline"}
        </button>
      )}
    </div>
  );
}

/** A message in the list: what was written, or "Marcus shared Kestrel Bio." */
export function lastSaid(c: ConversationRec): string {
  const m: MessageRec | undefined = c.messages[c.messages.length - 1];
  if (!m) return c.pod ? (c.pod.members.length ? "No messages yet" : "Just you so far") : "";
  if (m.removed) return "An admin removed this message.";
  const who = m.mine ? "You" : c.pod ? m.who : "";
  if (m.co) return `${who || c.with.first} shared ${m.co.locked ? "a locked company" : m.co.name}.`;
  return who ? `${who}: ${m.text}` : m.text;
}
