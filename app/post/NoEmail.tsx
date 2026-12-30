"use client";

/**
 * "No email on file for <first name>": what every Open in Gmail becomes when the person's address isn't
 * on file for the member (lib/moveNote.ts gmailLink is null then). Never a bare Gmail, never an empty To.
 * It says so plainly and offers the one right next step:
 *
 *   on Merlin, locked     Unlock it (ContactUnlock: the record's own unlock: it quotes, asks first, offers Undo)
 *   not on Merlin yet     Find <first name> on LinkedIn (owner audit 2026-12-03): the note is copied and a LinkedIn
 *                         people search for their name and company opens in a new tab, by the member's tap only;
 *                         "Add their email" (CONTACT_EARN) when the member knows it (the record's own add-a-fact
 *                         editor); the find-email button (the member's own Clay, their credits, the result
 *                         private to them), always: not connected, it says how to connect Clay
 *   a fellow member       Message on Merlin, where the page has it
 *
 * Copy the note stays beside it on every page that shows this. Nothing is sent from here.
 */
import { CONTACT_SAY, FREE_SAY } from "@/lib/priceWords";
import { useState, type ReactNode } from "react";
import { linkedinSearchLink } from "@/lib/moveNote";
import { ContactUnlock, useUiMaybe } from "./ui";
import { copyText } from "./hooks";
import { CLAY_NEVER_WORDS, earnAmt, earnMark, earnOf, type ClayNever } from "./ui3/personModel";
import { ClayAdd, ClayButton, ClayValue, useClayFind } from "./clay/Clay";
import { useClay } from "./clayClient";
import { useHeldEmail } from "./recipient";
import type { ClayKind } from "@/lib/clay/types";
import "./noemail.css";

/** The note sheet's Clay button: what it does, Clay's mark after it. */
export const CLAY_FIND_EMAIL = "Find email with Clay";
/** "No email yet for Dana." With nobody named: "No email yet." */
export const noEmailWords = (first: string | null | undefined) => (first?.trim() ? `No email yet for ${first.trim()}.` : "No email yet.");
/**
 * "Dana's email: 3 credits to see it." (CONTACT_SAY). The one line for an email on Merlin that is locked for the member, wherever it is
 * said (the company's ways in, the note's To, this line): never "on file" on one screen and "no email" on the next
 * (fresh-eyes new-cmo-warm-intro-3).
 */
export const lockedEmailWords = (first: string | null | undefined) => `${first?.trim() ? `${first.trim()}'s` : "Their"} email: ${CONTACT_SAY} to see it.`;
/** The same for an email Your first reply opens free: "Dana's email: free to see." */
export const freeEmailWords = (first: string | null | undefined) => `${first?.trim() ? `${first.trim()}'s` : "Their"} email: ${FREE_SAY} to see.`;
/** The same beside the button that opens it, which says the price: "Dana's email is on Merlin." */
export const heldEmailWords = (first: string | null | undefined) => `${first?.trim() ? `${first.trim()}'s` : "Their"} email is on Merlin.`;

export interface NoEmailProps {
  first: string | null | undefined;
  /** The person's record on Merlin (PersonRec.id), when there is one at a company the member can see. */
  personId?: string | null;
  /** Their email is on Merlin, locked for this member (CONTACT_PRICE opens it). */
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
  /** The new design's buttons (m-btn), the classic ones (btn), or the note sheet's own (big, clear buttons in order). */
  look?: "ui3" | "classic" | "sheet";
  /**
   * Find them on LinkedIn: their full name, the company as the member sees it (null at a locked one, never named), and the
   * note as it reads now. The note is copied and a people search opens in a new tab.
   */
  find?: { name: string; company: string | null; note: string; /** Their LinkedIn profile, where the member can see it: opened instead of a search. */ profile?: string | null } | null;
  /** The note was used (copied for LinkedIn): the page's own "used" (the company goes into the pipeline at Sent). */
  onUsed?: () => void;
  /** Their full name and the company's public id: the line then looks for a locked email on Merlin itself, so it never says "No email yet" over one the member can unlock. */
  name?: string | null;
  companyId?: string | null;
  /** Their record's email is empty and the member may add it: the company's public id, for what adding it earns. */
  addAt?: string | null;
  /**
   * The note sheet's own look (owner, 2026-12-13): one plain line saying why there is no email (`why`, e.g. "Your LinkedIn
   * connections file didn't include Justin's email."), then the real options as clear buttons in order: find the email
   * (with its cost), Enrich with Clay (only once the member connected Clay), Copy note, and their LinkedIn.
   */
  why?: string | null;
  /** Their record's email is empty and the email finder can look for it (free, private to the member). */
  findFree?: boolean;
  /** Copy the note: the sheet's own Copy, placed in the order above. */
  copy?: () => void;
  /** Opened from Home's plan (ui3/planNote.tsx): "first" is why, and the strong button alone; "rest" is what waits behind Other ways. */
  part?: "first" | "rest";
  /** With `part`: the sheet's strong button is its own, so everything here waits behind Other ways but this. */
  lead?: "copy";
  /** Their locked email opens free: the note's To line says so, and the button says the price. Nothing more here. */
  free?: boolean;
}

export function NoEmail(props: NoEmailProps) {
  if (props.look === "sheet") return <NoEmailSheet {...props} />;
  return <NoEmailLine {...props} />;
}

function NoEmailLine({ first, personId: given, locked: said, clay, clayAt, also, look = "classic", find, onUsed, addAt, name, companyId }: NoEmailProps) {
  const held = useHeldEmail({ name, companyId, personId: given });
  const locked = said || !!held;
  const personId = held ?? given;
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
        {locked ? heldEmailWords(first) : noEmailWords(first)}
      </span>
      <span className="ne-a">
        {locked && personId && ui ? (
          <ContactUnlock id={personId} field="email" who={first} named />
        ) : null}
        {!locked && find ? <FindOnLinkedIn find={find} first={first ?? null} btn={btn} onUsed={onUsed} /> : null}
        {canAdd ? <AddEmail personId={personId!} companyId={addAt!} first={first ?? null} btn={btn} /> : null}
        {clayFor ? <NoEmailClay kind={clayFor.kind} id={clayFor.id} first={first ?? null} never={"never" in clayFor ? clayFor.never ?? null : null} addAt={canAdd && clayFor.kind === "p" && clayFor.id === personId ? addAt! : null} /> : null}
        {also}
      </span>
    </div>
  );
}

/**
 * The note sheet's no-email block: why, in one line, then the options as big buttons in a sensible order, never a dead end.
 *
 *   1. find the email   on Merlin and locked: "Unlock email" (ContactUnlock); empty, and the email finder can look: "Find email · free"
 *   2. Enrich with Clay only when the member connected Clay (someone Merlin never sends to Clay: one line saying why, no button)
 *   3. Add their email  their record's email is empty and the member knows it (CONTACT_EARN, the record's own editor)
 *   4. Copy note        always
 *   5. their LinkedIn   "Open Dana's LinkedIn" with their profile from the member's own file, else "Find Dana on LinkedIn"
 *
 * The first way to reach them is the strong button: the email when it can be had, else their LinkedIn (it copies the note too).
 * The button that opens this sheet reads the same answer (recipient.ts useEmailWays), so it says "Find Dana's email" only
 * when 1 or 2 is here.
 */
function NoEmailSheet({ first, personId, locked, clayAt, find: theirs, onUsed, why, findFree, copy: copyNote, addAt, part, lead: given, free }: NoEmailProps) {
  const ui = useUiMaybe();
  const { status } = useClay();
  const connected = !!status?.on && !!status.connected && !status.broken;
  const clayFor = !locked && connected ? clayAt ?? null : null;
  const canSee = !!locked && !!personId && !!ui;
  const canFind = !locked && !!findFree && !!personId && !!ui;
  const canAdd = !locked && !!personId && !!addAt && !!ui;
  const [finding, setFinding] = useState(false);
  const who = first?.trim() || "them";
  const strongFirst = canSee || canFind || (!!clayFor && !clayFor.never);
  // From Home's plan: the strong one alone, by the rule above (with nobody to look for, Copy note), then the others.
  const lead = given ?? (canSee ? "see" : canFind ? "find" : strongFirst ? "clay" : theirs ? "linkedin" : "copy");
  const on = (opt: string) => !part || (part === "first") === (opt === lead);
  const copy = on("copy") ? copyNote : undefined;
  // Under a note from Home's plan the To line has said that Merlin has the email, and the button says its price.
  const bare = !!locked && (!!free || part === "first");
  const find = on("linkedin") ? theirs : null;
  return (
    <div className={`ne ne-sheet${bare ? " ne-bare" : ""}`} data-noemail role="status">
      {part === "rest" || bare ? null : (
      <span className="ne-t" data-noemail-why>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
        <span>{locked ? heldEmailWords(first) : why || noEmailWords(first)}</span>
      </span>
      )}
      <span className="ne-a">
        {canSee && on("see") ? (
          <span className="ne-wide" data-ne-opt="see">
            <ContactUnlock id={personId!} field="email" who={first} named />
          </span>
        ) : null}
        {canFind && on("find") ? (
          <button
            type="button"
            className="ne-btn ne-primary ne-wide"
            data-ne-opt="find"
            disabled={finding}
            aria-busy={finding}
            title="Merlin looks for it. It may come back empty. Only you see what it finds."
            onClick={async () => {
              setFinding(true);
              await ui!.act({ type: "findEmail", id: personId! });
              setFinding(false);
            }}
          >
            {finding ? "Finding" : "Find email · free"}
          </button>
        ) : null}
        {!clayFor || !on(clayFor.never ? "clay-never" : "clay") ? null : clayFor.never ? (
          // Merlin never sends them to Clay (California, outside the US, no HQ on file): said in one line, nothing offered.
          <span className="ne-sub ne-line ne-wide" data-ne-opt="clay-never" data-clay-never={clayFor.never}>
            {CLAY_NEVER_WORDS[clayFor.never]}
          </span>
        ) : (
          // The member's own Clay: the strong button when it is the first way to get the email (the why line says "No email yet").
          <span className={`ne-wide${canSee || canFind ? "" : " ne-clay-strong"}`} data-ne-opt="clay">
            <NoEmailClay sheet kind={clayFor.kind} id={clayFor.id} first={first ?? null} never={null} addAt={!!addAt && clayFor.kind === "p" && clayFor.id === personId ? addAt : null} />
          </span>
        )}
        {canAdd && on("add") ? (
          <span className="ne-wide" data-ne-opt="add">
            <AddEmail personId={personId!} companyId={addAt!} first={first ?? null} btn="ne-btn ne-wide" />
          </span>
        ) : null}
        {copy ? (
          <button type="button" className={`ne-btn${part === "first" ? " ne-primary" : ""}`} data-ne-opt="copy" onClick={copy}>
            Copy note
          </button>
        ) : null}
        {find ? <FindOnLinkedIn find={find} first={who === "them" ? null : who} btn={`ne-btn${strongFirst ? "" : " ne-primary"}`} onUsed={onUsed} /> : null}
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
        data-ne-opt="linkedin"
        title={`Copies your note and opens ${find.profile ? `${who}'s LinkedIn` : `a LinkedIn search for ${find.name}`} in a new tab. Nothing is sent.`}
        onClick={() => {
          // The copy starts inside the tap, so the browser allows it; the link opens the search as it would anyway.
          void copyText(find.note).then((ok) => {
            setCopied(ok);
            if (ok) onUsed?.();
          });
        }}
      >
        {find.profile && href === find.profile ? <>Open {who}&apos;s LinkedIn</> : <>Find {who} on LinkedIn</>}
      </a>
      {copied !== null && (
        <span className="ne-sub ne-line" role="status" data-note-copied={copied ? "1" : "0"}>
          {copied ? `Your note is copied. Paste it in a LinkedIn message to ${who}.` : "The note didn't copy. Use Copy note, then paste it in a LinkedIn message."}
        </span>
      )}
    </>
  );
}

/** "Add their email" (CONTACT_EARN): the record's own add-a-fact editor, in place. What it earns is what the server pays (earnOf). */
function AddEmail({ personId, companyId, first, btn }: { personId: string; companyId: string; first: string | null; btn: string }) {
  const ui = useUiMaybe();
  if (!ui) return null;
  const earn = earnOf(ui.me, { entity: "contact", field: "email", companyId });
  return (
    <button
      type="button"
      className={btn.startsWith("m-btn") ? "m-give" : btn}
      data-add-email
      {...earnMark(earnAmt(earn, "email", ui.me), `Add ${first ? `${first}'s` : "their"} email`)}
      onClick={(e) => ui.edit(e.currentTarget, { entity: "contact", id: personId, field: "email" })}
    >
      Add their email
    </button>
  );
}

/**
 * Not on Merlin yet: the find-email button, always (Clay connected or not: it then says how to connect Clay; someone
 * never sent to Clay: switched off, with why), and the value as soon as Clay finds it (the page's To follows it).
 */
function NoEmailClay({ kind, id, first, never, addAt, sheet }: { kind: ClayKind; id: string; first: string | null; never: ClayNever | null; /** Their record's company: what Clay found can be added in one tap. */ addAt: string | null; /** The note sheet: its why line already says there is no email, and the button names what it does. */ sheet?: boolean }) {
  const f = useClayFind(kind, id, "email", first ?? undefined);
  if (f.value) return <ClayValue value={f.value} label="Email" add={addAt ? <ClayAdd fact={{ entity: "contact", id, field: "email" }} value={f.value} at={{ companyId: addAt }} who={first} /> : null} />;
  return (
    <span className="ne-clay">
      {sheet ? null : <span className="ne-sub">No email yet.</span>}
      <ClayButton f={f} kind={kind} id={id} field="email" who={first} never={never} label={sheet ? CLAY_FIND_EMAIL : undefined} />
      {f.line}
    </span>
  );
}
