"use client";

/** A person's contact pills and the one next step for them, the same in the table, on a card and in a seat's window. */
import { type ReactNode } from "react";
import { knows, nameOf, yourEmail, type PeopleRow } from "../../people/peopleModel";
import { PERSON_NO_ADD, personCoverOf, personUnseen } from "../../model";
import type { CompanyRecord } from "@/lib/company/record";
import { CONTACT_PRICE } from "@/lib/priceWords";
import { nameKey } from "../coIntel";
import { useUi } from "../../ui";
import { Btn, Coin, Mu, UnlockBtn, UnlockCo } from "./parts";
import { T, firstName } from "./words";

/** Who can introduce the member to this very person, as their company's record has it: never somebody who only knows a colleague. */
export function viaOf(r: PeopleRow, rec: CompanyRecord | null | undefined): string | null {
  const w = rec?.wayIn;
  if (!w || w.kind !== "intro" || r.i.c.hidden || knows(r)) return null;
  const via = w.nodes.find((n) => n.role === "via")?.label;
  const to = w.nodes.find((n) => n.role === "decides")?.label;
  const nm = nameOf(r);
  return via && to && nm && nameKey(to) === nameKey(nm) ? via : null;
}
/** Whether this email or phone can be added by the member: nothing on file, and the person is one they can see. */
export const canAdd = (r: PeopleRow, f: "email" | "phone"): boolean => !r.own && !!r.p && r.p.cells[f]?.s === "empty" && !(personUnseen(r.p.cells) && PERSON_NO_ADD.includes(f));

function Pill({ r, f, l }: { r: PeopleRow; f: "email" | "phone"; l: string }) {
  const ui = useUi();
  const mine = f === "email" ? yourEmail(r) : null;
  const cell = r.own ? undefined : r.p?.cells[f];
  const v = mine ?? (cell?.s === "value" ? cell.v : null);
  const who = nameOf(r) ?? "this person";
  const t = { entity: "contact" as const, id: r.p?.id ?? "", field: f };
  if (v)
    return (
      <a className="t2-pill open" href={f === "email" ? `mailto:${v}` : `tel:${v.replace(/[^\d+]/g, "")}`} title={v} aria-label={`${l}: ${v}`} onClick={(e) => e.stopPropagation()}>
        {l}
      </a>
    );
  if (cell?.s === "locked" && !personCoverOf(r.i, r.e, r.p!, f))
    return (
      <button type="button" className="t2-pill buy" aria-label={`Get ${who}\u2019s ${l.toLowerCase()} for ${CONTACT_PRICE} credits`} onClick={(e) => (e.stopPropagation(), void ui.unlock(t))}>
        {l} <Coin />
        {CONTACT_PRICE}
      </button>
    );
  if (canAdd(r, f))
    return (
      <button type="button" className="t2-pill add" aria-label={`Add ${who}\u2019s ${l.toLowerCase()}`} onClick={(e) => (e.stopPropagation(), ui.edit(e.currentTarget, t))}>
        + {l}
      </button>
    );
  return null;
}
export function Contact({ r }: { r: PeopleRow }) {
  if (r.i.c.hidden && !r.own) return <Mu>{T.after}</Mu>;
  if (r.own && !r.k?.email) return <Mu>No email yet</Mu>;
  return (
    <span className="t2-pills">
      <Pill r={r} f="email" l="Email" />
      <Pill r={r} f="phone" l="Phone" />
    </span>
  );
}

export interface PersonActs {
  write: (r: PeopleRow) => void;
  /** The company's one way in, through somebody. */
  ask: (r: PeopleRow) => void;
  open: (r: PeopleRow, el: HTMLElement) => void;
}
/** The one next step: the first of these that works for this person today. */
export function PersonNext({ r, via, acts, long }: { r: PeopleRow; via: string | null; acts: PersonActs; long?: boolean }): ReactNode {
  const ui = useUi();
  const who = nameOf(r) ?? "this person";
  const wr = long ? T.writeNote : T.write;
  const cell = r.own ? undefined : r.p?.cells.email;
  const t = { entity: "contact" as const, id: r.p?.id ?? "", field: "email" };
  if (r.i.c.hidden && !r.own) return <UnlockCo i={r.i} short={!long} />;
  if (r.k?.away) return <Btn l={T.view} aria={who} act="view" go={(el) => acts.open(r, el)} />;
  if (!nameOf(r)) return r.p?.cells.name?.s === "locked" && !personCoverOf(r.i, r.e, r.p, "name") ? <UnlockBtn l={long ? T.unlockName : T.unlock} aria="this person\u2019s name" t={{ ...t, field: "name" }} /> : <Btn l={T.view} aria="this person" act="view" go={(el) => acts.open(r, el)} />;
  if (knows(r) || yourEmail(r) || cell?.s === "value") return <Btn l={wr} aria={who} act="write" go={() => acts.write(r)} />;
  if (via) return <Btn l={`Ask ${firstName(via)}`} aria={`an introduction to ${who}`} act="ask" go={() => acts.ask(r)} />;
  if (cell?.s === "locked" && !personCoverOf(r.i, r.e, r.p!, "email")) return <UnlockBtn l={T.getEmail} aria={who} t={t} />;
  if (canAdd(r, "email")) return <Btn white l={T.addEmail} aria={who} act="add" go={(el) => ui.edit(el, t)} />;
  return <Btn l={T.view} aria={who} act="view" go={(el) => acts.open(r, el)} />;
}
