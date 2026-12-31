"use client";

/**
 * The drafted follow-up (lib/pipelineNote.ts): a short note for where the deal is, in the member's
 * voice. Merlin drafts, the member sends: Open in Gmail (Gmail's compose window with To, the subject
 * and the note: only with their address, the last note's or one the member types into To; without one
 * it says "No email on file for <first name>"), another mail app, or Copy note. Using one records nothing: Merlin asks "Did you send it?". Mark as sent counts the follow-up in their pipeline
 * (the "pipeline.followed" action, with Undo), and the next nudge comes 3 business days later.
 *
 * With Approve and send on (lib/send, RN_SEND): To (the address of the last note Merlin sent there,
 * or one they type), and "Approve and send" now or "Tuesday 9am if no reply". A follow-up in the
 * thread of a note Merlin sent goes in that Gmail thread. Once it went, the server counts it as
 * Mark as sent does. Off: exactly as before.
 *
 * Opened from Home's plan (ui3/planNote.tsx) it is the note first, one button to send it, and everything else behind Other ways.
 * Someone already written to whose email Merlin lacks was written to somewhere else: Copy note is the button, and says where to paste it.
 */
import dynamic from "next/dynamic";
import onDemand from "./onDemand";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Me } from "@/lib/tableTypes";
import type { FollowUpRec, PipelineRec } from "@/lib/pipeline";
import { draftFollowUp } from "@/lib/pipelineNote";
import { gmailLink, mailtoLink } from "@/lib/moveNote";
import { dealNext, factsOf } from "@/lib/dealNext";
import { localDay } from "@/lib/localDay";
import { firstOf } from "@/lib/partners";
import { useToast } from "../ui/shared";
import { copyText } from "./hooks";
import { Sheet } from "./ui";
import { askedOf } from "./ui3/dealState";
import { DontMention } from "./ui3/LookNote";
import { labelOf, loadPipeline, markFollowed } from "./pipelineStore";
import { OtherWays, SendAsk, SendIcon, SendPromise, ToInput, WhenPick, draftKey, useApprove, whenAt, type When } from "./send/Send";
import { useSend, whenSent } from "./send/sendStore";
import { canWait } from "@/lib/send/types";
import { NoEmail } from "./NoEmail";
import { useEmailWays, useRecipientEmail } from "./recipient";
import { SentButtons, SentCard, SubjectBox, sentHead, useSentAsk } from "./SentAsk";
import { buyerAt } from "@/lib/moves";
import { companyStory } from "@/lib/outreachStory";
import { useAppMaybe } from "./shell/pages";
import { GatePanel } from "./MoveNote";
import { PLAN_WAYS, PlanNoteTop, usePlanNote } from "./ui3/planNote";
import { planKind } from "./display";
import { isName } from "@/lib/firstReplyWords";
import { openPlans } from "./Billing";
import "./movenote.css";
import { BrandLogo } from "../ui/BrandLogo";

const CompanyNoteSheet = onDemand((loading) => dynamic(() => import("./ui3/CompanyPeople").then((m) => m.CompanyNoteSheet), { ssr: false, loading }));

/** Free: drafted follow-ups are Pro's (owner, Dec 16, 2026). Said in the sheet, where the draft would be. */
export const FOLLOW_UP_PRO = "Pro drafts your follow-ups. Write yours below.";

type FollowUpProps = Parameters<typeof FollowUpNote>[0];
/** Introduced there and nothing written yet: the first note to whoever decides, as every page's next step opens it (ui3/NextStepSheet.tsx). A locked company's is written below. */
export function FollowUpSheet(p: FollowUpProps) {
  const i = useAppMaybe()?.byId.get(p.rec.company) ?? null;
  const by = p.me.proof?.newer && isName(p.rec.intro?.by) ? p.rec.intro.by : null;
  return p.rec.intro?.yes && i && !i.c.hidden ? <CompanyNoteSheet i={i} radar={null} by={by} onClose={p.onClose} /> : <FollowUpNote {...p} />;
}

function FollowUpNote({ f, rec, me, onClose, paper, onReplied, nudge = true, onMaybe, onLater, laterWord = "Not now" }: { /** "Later" on the new Home. */ laterWord?: string; /** Always a draft (lib/pipelineNote.ts nudge): never "Nothing new to add yet". */ nudge?: boolean; /** Copied or opened in their mail, not sent: the page asks "Did you send it?", and nothing is logged here. */ onMaybe?: () => void; /** "Not now", beside the draft. */ onLater?: () => void; /** Merlin can't see a reply on this deal (PipelineRec.ask): the member says it came, and the deal moves to Replied. */ onReplied?: () => void; f: FollowUpRec | null; rec: PipelineRec; me: Me; onClose: () => void; /** Home's next move on a deal: the note is about this proposal or contract. */ paper?: "proposal" | "contract" }) {
  const toast = useToast();
  const plan = usePlanNote();
  const company = rec.name ?? "the company";
  // Waiting on an intro: the nudge goes to the person asked, whoever the deal is for.
  const ask = askedOf(rec);
  // Someone else there wrote back: the thanks is not to the one first written to.
  const facts = factsOf(rec, { today: localDay() });
  const to0 = ask ? ask.by : rec.other || (rec.to.fresh && facts.waits) ? null : rec.to.name;
  // The deal's own next step: a call that didn't happen is never thanked for, a yes is never asked to decide.
  const step = ask || paper ? null : dealNext(facts).key;
  const fresh = !ask && !!facts.fresh;
  const toFirst = to0 ? firstOf(to0) : null;
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  // What a follow-up may add: the company's own record and the member's proof (lib/outreachStory.ts followUpStory).
  const info = useAppMaybe()?.byId.get(rec.company) ?? null;
  const draft = useMemo(() => {
    const story = info && !info.c.hidden ? { company: companyStory(info.c, null, fn), proof: me.proof ?? null, sentDay: (f?.sentAt ?? rec.dates.sent ?? null)?.slice(0, 10) ?? null, as: fn ? `a fractional ${fn} leader` : "a fractional leader" } : null;
    return draftFollowUp(
      { to: to0, company, stage: ask ? "sent" : rec.stage, channel: ask ? "intro" : rec.channel, intro: rec.intro ?? null, days: f?.days ?? 0, follow: rec.follow, me: { first: firstOf(me.name), name: me.name, fn }, ...(paper ? { paper } : {}), story, nudge, step, how: facts.how, fresh },
      me.voice ?? null,
    );
  }, [rec, f, me, company, fn, paper, info, nudge, to0, ask, step, facts.how, fresh]);
  const title = ask ? `A nudge to ${toFirst}` : rec.intro?.yes ? `Your first note to ${toFirst ?? company}` : `A ${fresh ? "first note" : "follow-up"} to ${toFirst ?? (rec.other || (rec.to.fresh && facts.waits) || !labelOf(rec) ? company : labelOf(rec))}`;
  // Free: outreach drafts are for open companies; follow-ups are drafted on Pro and the trial. The member writes their own here.
  const freePlan = planKind(me) === "free";
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(freePlan ? "" : draft.body);
  const send = useSend();
  const approve = useApprove();
  // The last note Merlin sent to this company: the same person, and the follow-up in its thread. Someone else there answered: that thread and address are not theirs.
  const thread = rec.other && !ask ? null : send.view?.threads[rec.company] ?? null;
  const [to, setTo] = useState<string | null>(null);
  // The ways to get their email when none is on file: the same answer, at the same price, as the first note's sheet (recipient.ts useEmailWays).
  const person = useMemo(() => (info && !ask && !rec.other ? buyerAt(info.c, to0) : null), [info, ask, to0, rec.other]);
  const ways = useEmailWays(person ? { id: rec.company, hidden: false, way: person } : null, to0);
  // To: what the member typed, else the last note's address, else the member's own for them from any source (app/post/recipient.ts).
  const own = useRecipientEmail({ companyId: rec.company, name: to0, personId: ways.personId, clayAt: ways.clayAt });
  const toAddr = to ?? thread?.to ?? own?.email ?? "";
  // Typing an address by hand keeps the sheet as it is under their fingers.
  const [typed, setTyped] = useState(false);
  const [waysOpen, setWaysOpen] = useState(false);
  const paste = !!plan?.paste && (typed || (!ways.locked && !(thread?.to ?? own?.email)));
  const [when, setWhen] = useState<When>("now");
  const subjectOut = thread && subject === draft.subject ? `Re: ${thread.subject.replace(/^\s*re:\s*/i, "")}` : subject;
  const wait = canWait(send.view, rec.company, toAddr, subjectOut);
  const approveIt = () =>
    void approve.go(
      !toAddr.trim() ? "Add their email address to send it." : !subject.trim() ? "Add a subject." : !body.trim() ? "The note is empty." : {
        key: draftKey(`followup:${rec.id}:${rec.follow}`, toAddr, subjectOut, body),
        to: toAddr.trim(),
        toName: to0 ?? thread?.toName ?? null,
        subject: subjectOut,
        body,
        kind: "followup",
        company: rec.company,
        pipelineId: rec.id,
        effect: { type: "pipeline.followed", id: rec.id },
        at: wait ? whenAt(when) : null,
      },
      (it) => {
        whenSent(it.id, () => void loadPipeline(true));
        onClose();
      },
    );
  // Open in Gmail: To (the last note's address, or one typed), the subject and the follow-up; never an empty To.
  const gmail = gmailLink(toAddr, send.on ? subjectOut : subject, body);
  // Approve and send is the one main button: the other ways sit behind one link, as in the first note's sheet.
  const tuck = send.on && !!gmail;
  // From Home's plan, with nothing better to lead: Open in Gmail alone, and the rest behind Other ways.
  const planMail = !!plan && !!gmail && !send.on;
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = box.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [body]);
  // Copied, or opened in their mail: nothing is counted until the member says it went (owner audit, Dec 22, 2026).
  const sent = () => void markFollowed(toast, rec.id);
  const sentAsk = useSentAsk(() => (sent(), onClose()), onClose, plan);
  const used = (before = "") => {
    plan?.used({ to: to0 ? { name: to0, ...(ask ? {} : { role: rec.to.role }) } : {}, follow: rec.id });
    if (onMaybe) (before && toast(before), onMaybe());
    else sentAsk.ask(before);
  };
  const copy = async () => {
    if (await copyText(body)) used("Follow-up copied.");
    else toast("That didn't copy. Select the note and copy it yourself.", true);
  };
  const markSent = (
    <button type="button" className={`btn ${plan || tuck ? "mn-go" : "mn-done"}`} onClick={() => (sent(), onClose())}>
      Mark as sent
    </button>
  );
  const noEmail = (part?: "first" | "rest") => (
    <NoEmail
      look="sheet"
      first={toFirst}
      personId={ways.personId}
      locked={ways.locked}
      clayAt={ways.clayAt}
      find={to0 ? { name: to0, company: rec.name, note: body, profile: null } : null}
      addAt={ways.addAt}
      findFree={ways.findFree}
      onUsed={() => used()}
      copy={plan && !paste ? () => void copy() : undefined}
      part={part}
      lead={paste ? "copy" : undefined}
    />
  );
  const promise = (
    <p className="mn-promise">
      <SendPromise
        off={
          <span>
            {plan ? "Nothing goes out until you press Send in your own mail." : <b>Merlin never sends for you.</b>}
          </span>
        }
      />
    </p>
  );
  // "Not now" and "They replied": beside Mark as sent, or behind Other ways from Home's plan.
  const answers = (
    <>
      {onLater ? (
        <button type="button" className={`btn ${plan ? "mn-go" : "mn-done"}`} data-follow-later onClick={onLater}>
          {laterWord}
        </button>
      ) : null}
      {onReplied ? (
        <button type="button" className={`btn ${plan ? "mn-go" : "mn-done"}`} data-they-replied onClick={onReplied}>
          They replied
        </button>
      ) : null}
    </>
  );
  // Who it goes to and its subject: over the note, or under it from Home's plan, where the note comes first.
  const address = (
    <>
      <ToInput id="fu-to" value={toAddr} onChange={(v) => (setTo(v), paste && setTyped(true))} name={to0} from={send.on && thread && toAddr.trim().toLowerCase() === thread.to ? "Goes in the same Gmail thread as your last note" : null} />
      <div className="mn-field">
        <label className="mn-k" htmlFor="fu-subject">
          Subject
        </label>
        <SubjectBox id="fu-subject" className="mn-subject" value={send.on ? subjectOut : subject} onChange={setSubject} />
      </div>
    </>
  );
  const approveBtn = (lead: boolean) => (
    <button type="button" className={`btn${lead ? " btn-pine" : ""} mn-go sd-approve`} disabled={approve.busy} aria-busy={approve.busy} onClick={approveIt}>
      <SendIcon /> {approve.busy ? "Sending" : "Approve and send"}
    </button>
  );
  const whenPick = <WhenPick value={when} onChange={setWhen} first={toFirst ?? "they"} can={wait} />;
  const inGmail = (lead: boolean) => (
    <a className={`btn${lead ? " btn-pine" : ""} mn-go`} href={gmail!} target="_blank" rel="noreferrer" onClick={() => used()}>
      <BrandLogo brand="gmail" size={16} named /> Open in Gmail
    </a>
  );
  const inMail = gmail ? (
    <a className="mn-other" href={mailtoLink(toAddr, send.on ? subjectOut : subject, body)} onClick={() => used()}>
      Another mail app
    </a>
  ) : null;
  // Where the note goes, then Copy note; its To, its subject and every other way to them wait behind Other ways.
  const pasteFoot = paste ? (
    <div className="mn-foot">
      <SendAsk />
      <p className="rp-paste" data-plan-paste>
        {plan!.paste}
      </p>
      <div className="mn-acts">
        <button type="button" className="btn btn-pine mn-go rp-copy" onClick={() => void copy()}>
          Copy note
        </button>
        <OtherWays tuck label={PLAN_WAYS} onOpen={setWaysOpen}>
          {waysOpen ? <div className="mn-fields rp-more">{address}</div> : null}
          {gmail ? null : noEmail("rest")}
          {send.on && gmail ? whenPick : null}
          {send.on && gmail ? approveBtn(false) : null}
          {gmail ? inGmail(false) : null}
          {inMail}
          {answers}
          {markSent}
          {promise}
        </OtherWays>
      </div>
    </div>
  ) : null;
  if (sentAsk.open)
    return (
      <Sheet title={sentHead(toFirst)} onClose={sentAsk.close} dialog className="mn-sheet" footer={<SentButtons onYes={sentAsk.yes} onNotYet={sentAsk.notYet} />}>
        <SentCard name={to0} sub={rec.name} body={body} said={sentAsk.said} />
      </Sheet>
    );
  if (draft.gate && !freePlan)
    return (
      <Sheet
        title={title}
        onClose={onClose}
        dialog
        className="mn-sheet"
        footer={
          <div className="mn-foot">
            <button type="button" className="btn mn-go" onClick={onClose}>
              Close
            </button>
          </div>
        }
      >
        <div className="mn">
          <GatePanel gate={draft.gate} companyId={rec.company} onDone={onClose} />
        </div>
      </Sheet>
    );
  return (
    <Sheet
      title={plan?.title ?? title}
      onClose={onClose}
      dialog
      className="mn-sheet"
      footer={
        pasteFoot ?? (
          <div className="mn-foot">
            <SendAsk />
            <div className="mn-acts">
              {send.on && (!plan || toAddr.trim()) ? approveBtn(true) : null}
              {!gmail && noEmail(plan ? "first" : undefined)}
              {planMail ? inGmail(true) : null}
              <OtherWays tuck={!!plan || tuck} label={plan ? PLAN_WAYS : undefined}>
              {plan && !gmail ? noEmail("rest") : null}
              {gmail && !planMail ? (
                <a className={`btn${send.on ? "" : " btn-pine"} mn-go`} href={gmail} target="_blank" rel="noreferrer" onClick={() => used()}>
                  <BrandLogo brand="gmail" size={16} named /> Open in Gmail
                </a>
              ) : null}
              {plan && !gmail ? null : (
                <button type="button" className="btn mn-go" onClick={() => void copy()}>
                  Copy note
                </button>
              )}
              {inMail}
              {plan ? answers : null}
              {(plan || tuck) && markSent}
              {plan ? promise : null}
              </OtherWays>
            </div>
            {plan ? null : (
              <div className="mn-last">
                {promise}
                {answers}
                {!tuck && markSent}
              </div>
            )}
          </div>
        )
      }
    >
      <div className="mn">
        <PlanNoteTop />
        {plan && !freePlan ? null : (
        <div className="mn-why">
          <p className="mn-now">
            <b>{company}.</b> {f ? f.line : rec.next ?? ""}
          </p>
          {freePlan ? (
            <p className="mn-now" data-followup-pro>
              {FOLLOW_UP_PRO}{" "}
              <button type="button" className="mv-link" onClick={() => openPlans("followup")}>
                See Pro
              </button>
            </p>
          ) : null}
        </div>
        )}
        <DontMention />
        <div className={`mn-fields${plan ? " rp-first" : ""}`}>
          {plan ? null : address}
          <label className="sr-only" htmlFor="fu-body">
            {rec.intro?.yes ? "Your note" : "Your follow-up"}
          </label>
          <textarea ref={box} id="fu-body" className="mn-body" value={body} rows={6} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
          {plan && !paste ? address : null}
        </div>
        {send.on && !paste && whenPick}
        {approve.err && (
          <p className="mn-warn" role="alert">
            {approve.err}
          </p>
        )}
      </div>
    </Sheet>
  );
}
