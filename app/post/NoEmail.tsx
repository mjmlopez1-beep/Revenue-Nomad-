"use client";

/**
 * "No email on file for <first name>": what every Open in Gmail becomes when the person's address isn't
 * on file for the member (lib/moveNote.ts gmailLink is null then). Never a bare Gmail, never an empty To.
 * It says so plainly and offers the one right next step:
 *
 *   on Merlin, locked     Unlock it · 1 credit (the record's own unlock: it quotes, asks first, offers Undo)
 *   not on Merlin yet     Find <first name> on LinkedIn (owner audit 2026-12-03): the note is copied and a LinkedIn
 *                         people search for their name and company opens in a new tab, by the member's tap only;
 *                         "Add their email, earn 1 credit" when the member knows it (the record's own add-a-fact
 *                         editor); the find-email button (the member's own Clay, their credits, the result
 *                         private to them), always: not connected, it says how to connect Clay
 *   a fellow member       Message on Merlin, where the page has it
 *
 * Copy the note stays beside it on every page that shows this. Nothing is sent from here.
 */
import { useState, type ReactNode } from "react";
import { linkedinSearchLink } from "@/lib/moveNote";
import { useUiMaybe } from "./ui";
import { copyText } from "./hooks";
import { EARN_WORDS, earnMark, earnOf, type ClayNever } from "./ui3/personModel";
import { ClayAdd, ClayButton, ClayValue, useClayFind } from "./clay/Clay";
import type { ClayKind } from "@/lib/clay/types";
import "./noemail.css";

/** "No email on file for Dana." */
export const noEmailWords = (first: string | null | undefined) => `No email on file for ${first?.trim() || "them"}.`;
/**
 * "Dana's email: 1 credit to see it." The one line for an email on Merlin that is locked for the member, wherever it is
 * said (the company's ways in, the note's To, this line): never "on file" on one screen and "no email" on the next
 * (fresh-eyes new-cmo-warm-intro-3).
 */
export const lockedEmailWords = (first: string | null | undefined) => `${first?.trim() ? `${first.trim()}'s` : "Their"} email: 1 credit to see it.`;

export interface NoEmailProps {
  first: string | null | undefined;
  /** The person's record on Merlin (PersonRec.id), when there is one at a company the member can see. */
  personId?: string | null;
  /** Their email is on Merlin, locked for this member (1 credit opens it). */
  locked?: boolean;
  /** Their name shows and their company is open: Enrich with Clay may be offered. */
  clay?: boolean;
  /**
   * Who Enrich with Clay looks up (app/post/recipient.ts useClayTarget): their record, or the member's own contact
   * with no record on Merlin. Offered whenever it is set; the server refuses California, outside the US and opted out.
   */
  clayAt?: { kind: ClayKind; id: string; never?: ClayNever | null } | null;
  /** Another way to reach them the page has (Message on Merlin). */
  also?: ReactNode;
  /** The new design's buttons (m-btn) or the classic ones (btn). */
  look?: "ui3" | "classic";
  /**
   * Find them on LinkedIn: their full name, the company as the member sees it (null at a locked one, never named), and the
   * note as it reads now. The note is copied and a people search opens in a new tab.
   */
  find?: { name: string; company: string | null; note: string; /** Their LinkedIn profile, where the member can see it: opened instead of a search. */ profile?: string | null } | null;
  /** The note was used (copied for LinkedIn): the page's own "used" (the company goes into the pipeline at Sent). */
  onUsed?: () => void;
  /** Their record's email is empty and the member may add it: the company's public id, for what adding it earns. */
  addAt?: string | null;
}

export function NoEmail({ first, personId, locked, clay, clayAt, also, look = "classic", find, onUsed, addAt }: NoEmailProps) {
  const ui = useUiMaybe();
  const btn = look === "ui3" ? "m-btn m-btn-secondary m-btn-sm" : "btn";
  const canAdd = !locked && !!personId && !!addAt && !!ui;
  const clayFor = locked ? null : clayAt ?? (clay && personId ? { kind: "p" as const, id: personId } : null);
  return (
    <div className="ne" data-noemail role="status">
      <span className="ne-t">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
        {locked ? lockedEmailWords(first) : noEmailWords(first)}
      </span>
      <span className="ne-a">
        {locked && personId && ui ? (
          <button type="button" className={btn} title="It's on Merlin. Merlin quotes the price and asks before it spends, and you can undo it." onClick={() => void ui.unlock({ entity: "contact", id: personId, field: "email" })}>
            See the email · 1 credit
          </button>
        ) : null}
        {!locked && find ? <FindOnLinkedIn find={find} first={first ?? null} btn={btn} onUsed={onUsed} /> : null}
        {canAdd ? <AddEmail personId={personId!} companyId={addAt!} first={first ?? null} btn={btn} /> : null}
        {clayFor ? <NoEmailClay kind={clayFor.kind} id={clayFor.id} first={first ?? null} never={"never" in clayFor ? clayFor.never ?? null : null} addAt={canAdd && clayFor.kind === "p" && clayFor.id === personId ? addAt! : null} /> : null}
        {also}
      </span>
    </div>
  );
}

/** "Find Dana on LinkedIn": the note copied, a LinkedIn people search in a new tab (a plain link: nothing is sent), and a line saying so. */
export function FindOnLinkedIn({ find, first, btn, onUsed }: { find: NonNullable<NoEmailProps["find"]>; first: string | null; btn: string; onUsed?: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const href = find.profile && /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\//i.test(find.profile) ? find.profile : linkedinSearchLink(find.name, find.company);
  if (!href) return null;
  const who = first?.trim() || find.name.trim().split(/\s+/)[0];
  return (
    <>
      <a
        className={btn}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-find-linkedin
        title={`Copies your note and opens ${find.profile ? `${who}'s LinkedIn` : `a LinkedIn search for ${find.name}`} in a new tab. Nothing is sent.`}
        onClick={() => {
          // The copy starts inside the tap, so the browser allows it; the link opens the search as it would anyway.
          void copyText(find.note).then((ok) => {
            setCopied(ok);
            if (ok) onUsed?.();
          });
        }}
      >
        Find {who} on LinkedIn
      </a>
      {copied !== null && (
        <span className="ne-sub ne-line" role="status" data-note-copied={copied ? "1" : "0"}>
          {copied ? `Your note is copied. Paste it in a LinkedIn message to ${who}.` : "The note didn't copy. Use Copy note, then paste it in a LinkedIn message."}
        </span>
      )}
    </>
  );
}

/** "Add their email, earn 1 credit": the record's own add-a-fact editor, in place. What it earns is what the server pays (earnOf). */
function AddEmail({ personId, companyId, first, btn }: { personId: string; companyId: string; first: string | null; btn: string }) {
  const ui = useUiMaybe();
  if (!ui) return null;
  const earn = earnOf(ui.me, { entity: "contact", field: "email", companyId });
  return (
    <button
      type="button"
      className={btn.startsWith("m-btn") ? "m-give" : btn}
      data-add-email
      {...earnMark(earn ? EARN_WORDS[earn] : "")}
      aria-label={`Add ${first ? `${first}'s` : "their"} email${earn ? `, ${EARN_WORDS[earn]}` : ""}`}
      onClick={(e) => ui.edit(e.currentTarget, { entity: "contact", id: personId, field: "email" })}
    >
      Add their email{earn ? `, ${EARN_WORDS[earn]}` : ""}
    </button>
  );
}

/**
 * Not on Merlin yet: the find-email button, always (Clay connected or not: it then says how to connect Clay; someone
 * never sent to Clay: switched off, with why), and the value as soon as Clay finds it (the page's To follows it).
 */
function NoEmailClay({ kind, id, first, never, addAt }: { kind: ClayKind; id: string; first: string | null; never: ClayNever | null; /** Their record's company: what Clay found can be added in one tap. */ addAt: string | null }) {
  const f = useClayFind(kind, id, "email", first ?? undefined);
  if (f.value) return <ClayValue value={f.value} label="Email" add={addAt ? <ClayAdd fact={{ entity: "contact", id, field: "email" }} value={f.value} at={{ companyId: addAt }} who={first} /> : null} />;
  return (
    <span className="ne-clay">
      <span className="ne-sub">Not on Merlin yet.</span>
      <ClayButton f={f} kind={kind} id={id} field="email" who={first} never={never} />
      {f.line}
    </span>
  );
}
