/**
 * Merlin's Privacy Policy, written from what the code does (lib/google, lib/paths, lib/pipeline*,
 * lib/proposals, lib/billing, lib/email.ts, lib/notify, lib/backup.ts, lib/mcp, lib/leaders,
 * app/remove) and kept in step with the data page (app/data, docs/data-flows.md). The "Google user
 * data" part (#google) carries Google's Limited Use disclosure, word for word as the verification
 * kit (docs/google-verification.md) quotes it. Plain words, short sentences.
 */
import { Fragment } from "react";
import { POD_SEES } from "@/lib/pods/core";
import { CLAY_TRANSFER_116, DRIVE_OFF_116, GMAIL_116, GOOGLE_CHANGES_116, MERGER_116 } from "@/lib/policy/google116";
import { FITTED_116, NAMED_117, OWN_117, SITES_UPDATED, sitesSaid, visitorsChange, visitorsInPolicy, visitorsPart, visitorsServices, visitorsWhen } from "@/lib/policy/visitors";
import { OPENED_KEEP_DAYS } from "@/lib/pipeline";
import { BACKUPS_GONE_DAYS, POLICY, policyStarted, POLICY_110, POLICY_111, POLICY_112, POLICY_113, POLICY_114, POLICY_115, POLICY_116, POLICY_117, POLICY_19, dayWords } from "@/lib/policy/core";
import {
  ASSISTANT, COUNTED_118, HISTORY_118, CALENDAR_READ, CASES_WHEN, CASE_PAGE_WHEN, CLAY_GETS, CLIENTS_ADDED, CLOSING, EVIDENCE, FIND_KEEPS, FIRECRAWL_PEOPLE, KEEP, MONEY_NOTES, MONEY_SETUP, NEVER_READ, NEVER_SELL, OWN_EMAIL, PAGES_114, PASTED_116, PAGES_GET, PEOPLE, PULSE_MAIL, RN_CARD_SAYS, RN_LOOKUP, SIGNED_BEFORE, SIGNED_HIDDEN, STEPS_ALL, VISITS_116, VISITS_WHEN,
  anthropicGets, brandLine, callGiven, caseLink, changes112, changes113, changes114, chatgptLess, comingRows, DRIVE, DRIVE_ALSO, DRIVE_TITLE, DRIVE_WHEN, evidenceMore, factsRead, fathomGets, FORM_115, granolaGets, DEAL_WHEN, lookMore, MONEY_WHEN, POD_DOES, said, type Said,
} from "@/lib/policy/uses";
import { CASE_LINK_111, CLOSING_111, EVIDENCE_111, KEEP_EVIDENCE_111, RN_LOOKUP_111, brandLine111, changes111, reads111, said111 } from "@/lib/policy/uses111";
import { CLOSING_113, EVIDENCE_113 } from "@/lib/policy/uses113";
import { SELLS2_SAYS } from "@/lib/sells2/start";
import { IP_WORDS, IP_WORDS_17, STEPS_SWITCH } from "@/lib/policy/words";
import { moneyOn } from "@/lib/pipeline";
import { ContactLine, LegalShell, PRIVACY_BEFORE, PRIVACY_UPDATED, PRIVACY_UPDATED_WORDS, PRIVACY_VERSION, type Part } from "../legal/LegalShell";
import { NAME_HIDDEN, seatNameWho } from "@/lib/tableFields";

/** Google's required sentence. Checked word for word by scripts/test-legal.mts. */
const LU_BEFORE = "Merlin's use and transfer to any other app of information received from Google APIs will adhere to the ";
const LU_LINK = "Google API Services User Data Policy";
const LU_AFTER = ", including the Limited Use requirements.";
export const LIMITED_USE = LU_BEFORE + LU_LINK + LU_AFTER;
export const GOOGLE_POLICY_URL = "https://developers.google.com/terms/api-services-user-data-policy";

/** What lib/table.ts keepZone saves (State.zones), and what for. Checked against it by scripts/test-legal.mts. */
export const ZONE_LINE = "Your time zone: the last one your browser reported, kept so your days in Merlin and in its emails follow your own day";

const PROCESSORS: { who: string; gets: string; /** How it ends from version 1.9 on. */ next?: string }[] = [
  { who: "Railway (hosting)", gets: "Runs Merlin's server and stores its data." },
  { who: "Backup storage", gets: "Copies of Merlin's data and of the files members upload, such as signed proposals, kept in a storage bucket Revenue Nomad controls, so Merlin can be restored if its server's disk is lost." },
  {
    who: "Resend (email)",
    gets: "Each email Merlin sends: the address, the subject and the text. That covers sign-in links and codes, message notices, the weekly email, Crystal Ball emails, plan notices, proposal emails with the signed PDF attached, the reminders Merlin sends to the person who signs, and the alerts it sends the member who sent it.",
    next: ", including names from the connections file you upload and, with your yes, from your Google contacts, in emails sent only to you.",
  },
  {
    who: "Stripe (payments)",
    gets: "At checkout, your email address, a reference code that is not your name, and the plan you chose. You type card details into Stripe directly. Merlin never sees them.",
  },
  { who: "Slack, and webhooks you add", gets: "Only the alerts you turned on, with the companies you can see and links back to Merlin. Only if you connect Slack or add a webhook." },
  {
    who: "Google",
    gets: "Only if you connect Google: your sign-in and Merlin's read-only requests, sent with your own access. Nothing about other members goes to Google.",
  },
  {
    who: "Anthropic (the AI service that writes Merlin's drafts)",
    gets: "Only when Merlin drafts or changes a proposal for you, and only for that request: the call's transcript or notes you give it and the draft's inputs (the template, the company's facts you can see, the rate range, your name, title and writing voice), or the proposal and the change you ask for. It is sent to Anthropic's API to write the text. Anthropic's API terms don't let it train its models on this. Merlin keeps the draft, not the transcript.",
  },
  {
    who: "Granola",
    gets: "Only if you connect Granola with your own Granola API key, and only once Granola is switched on for Merlin: Merlin's requests to Granola's API, sent with your key. Merlin asks Granola for your recent calls with a company or a person, and reads a call's transcript only when you pick that call to draft a proposal from. Nothing about other members goes to Granola.",
  },
  {
    who: "Clay",
    gets: "Only if you connect your own Clay account on Integrations, and only when you tap Enrich with Clay on one person's missing email, or in a workflow you made live: that person's full name and their company's website, one person at a time, sent with your own Clay access and paid with your Clay credits. Never their title, email, phone or anything else. Never a person in California, outside the United States, or who asked to be removed. Nothing about other members goes to Clay.",
  },
  {
    who: "Your own AI assistant",
    gets: "Only if you add Merlin's connector to it: the answers Merlin's tools give you. See \"Your own AI assistant\" below.",
  },
];

/** What Merlin takes from a member's Revenue Nomad profile (lib/rnlink): the lookup by itself, then what their own tap adds. */
const RN_LOOKUP_19 =
  "Your Revenue Nomad profile. During set-up, and when you visit later, Merlin looks for your Revenue Nomad profile with the email you sign in with. The lookup happens before you tap anything, and sends only that email address, to Revenue Nomad's own service. The address of a Google account you connect is never sent to Revenue Nomad. When there is a profile, Merlin keeps a copy of what it uses from the answer, even before you use it: your past clients with your role and dates there, your function, your one line, your industries, your hourly rate, your badge and score, and the link to your profile page. Once Revenue Nomad turns on Use my profile, the copy also holds your results at each client and your ideal client. When there is none, Merlin keeps that answer. It asks again when you visit, at most about once a week unless you ask sooner. When it finds your profile again, the new copy replaces the old one. Merlin does not take your name, location, photo, availability or reviews from the profile. If you add nothing from it, Merlin deletes the copy 30 days after the last lookup. If you do, the copy stays until you delete your account.";
const RN_USE =
  "Nothing from your Revenue Nomad profile goes on your Merlin profile until you tap to add it. Then your past clients, function, one line and ideal client can go on it, and other members can see your past clients and one line. Once Revenue Nomad turns on Use my profile, one tap adds them, your results become drafts in your Evidence Bank, and your badge and score show on your card until you turn that off in Settings. Your hourly rate, your drafts and your profile link show only to you.";

/** The same list from version 1.11 on: every use of Anthropic, how Granola is connected, and the services 1.10 left out. */
const processors111 = (S: Said, sow: boolean, rn: boolean, resume: boolean, pages: boolean): typeof PROCESSORS => [
  ...PROCESSORS.filter((p) => !/^(Anthropic|Granola|Clay|Your own)/.test(p.who)).map((p) => (pages && /^Slack/.test(p.who) ? { ...p, gets: p.gets + PAGES_GET.slack } : p)),
  ...(pages ? PAGES_GET.rows.map(({ who, gets }) => ({ who, gets })) : []),
  { who: "Anthropic, which writes and reads for Merlin", gets: anthropicGets(S, sow, resume) },
  ...(rn ? [{ who: "Revenue Nomad's profile service", gets: "The email address you sign in with, to find your Revenue Nomad profile. Nothing else." }] : []),
  ...comingRows(S),
  { who: "Granola", gets: granolaGets(S) + " Nothing about other members goes to Granola." },
  ...(S.fathom ? [{ who: "Fathom", gets: fathomGets(S) }] : []),
  { who: FIRECRAWL_PEOPLE.who, gets: FIRECRAWL_PEOPLE.gets },
  { who: "Clay", gets: CLAY_GETS + " Nothing about other members goes to Clay." },
  { who: ASSISTANT.who, gets: "Only if you connect it to Merlin: the answers Merlin's tools give you. See \"" + ASSISTANT.title + "\" above." },
];

/** Money (lib/moneyStore.ts, RN_MONEY): what a member keeps there. In the policy since 1.11, with when it starts (MONEY_WHEN). */
const MONEY_KEEPS =
  "your clients, what each one pays, the dates and the notice, any month off, your goal, and what you answered when Merlin asked about them. You type it, or it comes from a deal you won or a seat you added. Only you see it: no other member, no admin and no email.";
/** What Merlin keeps of a note opened from Home's "Your first reply" (lib/pipeline.ts OpenedNote), while that is on (RN_FIRST_REPLY). */
/** Said while Your first reply is on: whoever the latest email came from is kept, so an answer is never put down to someone else. */
export const LATEST_LINE = "who that latest email came from";
export const OPENED_LINE = `Notes you open from Your first reply: the company, who the note is to, how it goes out and when you opened it, so Merlin can ask if you sent it. Never what the note says. Deleted when you say it went out, and after ${OPENED_KEEP_DAYS} days if you don't`;

/** The day today's version starts for members who joined before it, and the day it was released, from which people joining agree to it. */
const STARTS = dayWords(POLICY.starts, true);
const RELEASED = dayWords(POLICY.released, true);
/** Version 1.17's two days. */
const STARTS_117 = dayWords(POLICY_117.starts, true);
const RELEASED_117 = dayWords(POLICY_117.released, true);
/** Version 1.16's two days. */
const STARTS_116 = dayWords(POLICY_116.starts, true);
const RELEASED_116 = dayWords(POLICY_116.released, true);
/** Version 1.15's two days. */
const STARTS_115 = dayWords(POLICY_115.starts, true);
const RELEASED_115 = dayWords(POLICY_115.released, true);
/** Version 1.14's two days. */
const STARTS_114 = dayWords(POLICY_114.starts, true);
const RELEASED_114 = dayWords(POLICY_114.released, true);
/** Version 1.13's two days. */
const STARTS_113 = dayWords(POLICY_113.starts, true);
const RELEASED_113 = dayWords(POLICY_113.released, true);
/** Version 1.12's two days. Its start is also the day the steps part starts for everyone (lib/policy/steps.ts STEPS_DAY). */
const STARTS_112 = dayWords(POLICY_112.starts, true);
const RELEASED_112 = dayWords(POLICY_112.released, true);
/** Version 1.11's own day. */
const STARTS_111 = dayWords(POLICY_111.starts, true);
/** Version 1.10's own day. */
const STARTS_110 = dayWords(POLICY_110.starts, true);
/** Version 1.9's own day. */
const STARTS_19 = dayWords(POLICY_19.starts, true);
const LOOKED = "Companies that look at fractionals";
/** When that part starts for a member, as versions 1.7 and 1.9 say it above their own words. */
const LOOKED_WHEN = visitorsWhen(false);
/** When the steps part was to start for someone who joined before 1.9, as versions 1.9 to 1.11 were published. Nothing works by it: 1.12 says the day (lib/policy/steps.ts). */
const STEPS_WHEN = "14 days after Merlin first shows you the card about it";
/** What version 1.9 changed, in short, under "Changes to this policy". */
const CHANGES = [
  `Pods. ${POD_SEES}`,
  "Emails. With your yes, Merlin's emails to you can name people in your Google contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Merlin asks once Google is connected. Until you say yes, its scheduled emails use nothing from your Google account, and its alert emails name nobody only that account knows. The emails go only to you and never include a contact's email address. You can change your answer in Settings at any time.",
  "Your connections file. Merlin can also use it to show you fractionals you could invite, in the app and in its emails to you.",
  "Your Revenue Nomad profile. Merlin looks it up with the email you sign in with, during set-up and when you visit later.",
  "Resend, which delivers Merlin's emails, receives those emails, so it receives those names.",
  "Scheduled emails reach you at the right hour where you are.",
];
/** The same for SOWs, while Merlin reads them. Its day and its version number come with the switch. */
const SOW_CHANGE = "Your SOWs. When you add one in Money and say yes, its text goes to Anthropic's API for that one reading. Merlin keeps the terms, not the file. Claude or ChatGPT can leave your clients in Money as drafts too, if you ask it to.";

/**
 * `next`: today's version, which people joining now agree to, or with `v117`, `v116`, `v115`, `v114`, `v113`, `v112`, `v111`, `v110` or `v19` 1.17, 1.16, 1.15, 1.14, 1.13, 1.12, 1.11, 1.10 or 1.9 as it was published, which covers those
 * who joined with it (lib/policy/agree.ts covered). What came after is said above it, never in it: no switch turned on since changes an
 * older version (RN_PIPE2, RN_MONEY, RN_MONEY_SOW and RN_FIRST_REPLY were all off on Dec 28, 2026, when 1.10 was the newest). Otherwise 1.7, which
 * covers everyone who joined before: its words stay as they were published (scripts/fixtures/privacy-1.7.txt), with what a
 * member may since turn on said above them, apart, and the steps part, which is for everyone (lib/policy/steps.ts).
 */
export function PrivacyView({ support, send = false, next = true, v19 = false, v110 = false, v111 = false, v112 = false, v113 = false, v114 = false, v115 = false, v116 = false, v117 = false, rn = false, visitors = visitorsInPolicy() && next && !v19, sow = false, firstReply = false }: { /** Version 1.17. */ v117?: boolean; /** Version 1.16. */ v116?: boolean; /** Version 1.15. */ v115?: boolean; /** Version 1.14. */ v114?: boolean; /** Version 1.13. */ v113?: boolean; /** Version 1.12. */ v112?: boolean; /** Version 1.11. */ v111?: boolean; /** Version 1.10. */ v110?: boolean; /** Version 1.9. */ v19?: boolean; support: string | null; /** Approve and send is on (lib/send sendOn): the extra Google permission is listed. In 1.7 only among what a member may turn on. */ send?: boolean; next?: boolean; /** The Revenue Nomad link is on (lib/rnlink). */ rn?: boolean; /** Version 1.10's part is out (lib/policy/visitors.ts). */ visitors?: boolean; /** Merlin reads SOWs (lib/moneySow, RN_MONEY_SOW). In 1.7 only among what a member may turn on. */ sow?: boolean; /** "Your first reply" is on (lib/firstReplyWords.ts firstReplyOn). */ firstReply?: boolean }) {
  // 1.9 and 1.10 are what people agreed to on their day: no switch turned on since adds a word to either. 1.10 is as it last stood, with
  // the words on a member's own website it got on its first day (SITES_UPDATED), and says so beside its date.
  if (v19 || v110 || v111 || v112 || v113 || v114 || v115 || v116 || v117) send = sow = firstReply = false;
  const sendOn = send;
  send = send && next;
  const own = !next ? PRIVACY_BEFORE : v19 ? POLICY_19.version : v110 ? POLICY_110.version : v111 ? POLICY_111.version : v112 ? POLICY_112.version : v113 ? POLICY_113.version : v114 ? POLICY_114.version : v115 ? POLICY_115.version : v116 ? POLICY_116.version : v117 ? POLICY_117.version : PRIVACY_VERSION;
  /** 1.11 and since: every use in full. The older ones keep the words, and the switches, of their own day. */
  const full = next && !v19 && !v110;
  /** 1.12 and since. */
  const now = full && !v111;
  /** 1.13 and since: 1.12, with the files picked from Google Drive. */
  const drive = now && !v112;
  /** 1.14 and since: 1.13, with a member's public pages. */
  const pages = drive && !v113;
  /** 1.15 and since: 1.14, with the sentence on what you type in a form. */
  const form = pages && !v114;
  /** 1.16 and since: 1.15, with the two on the Revenue Nomad profile link pasted in set-up and the three on visits to a website you add. */
  const pasted = form && !v115;
  /** 1.17 and since: 1.16, with the page called Visitors. */
  const named = pasted && !v116;
  /** Today's version: 1.17, with the history of companies and the count of suggestions. */
  const counted = named && !v117;
  const EV = pages ? EVIDENCE : EVIDENCE_113;
  const S = v111 || v112 || v113 || v114 || v115 || v116 || v117 ? said111() : said();
  /** Today's version has started for members who joined before it, and so has 1.12. In 1.12's to 1.17's own words the day is still to come, as published. */
  const started = policyStarted();
  const started112 = policyStarted(undefined, POLICY_112);
  const stepsOn = started112 && !v112 && !v113 && !v114 && !v115 && !v116 && !v117;
  const startsForYou = started ? `started for you on ${STARTS}` : `starts for you on ${STARTS}`;
  /** What came after 1.17, after 1.16, after 1.15, after 1.14, after 1.13 and after 1.12, and when. */
  const SINCE_117 = (
    <>
      <a href="/privacy">Version {PRIVACY_VERSION}</a> adds two sentences, on the history Merlin keeps of companies and on the suggestions you act on, and {startsForYou}. You have nothing to agree to.
    </>
  );
  const SINCE_116 = (
    <>
      <a href={`/privacy?v=${POLICY_117.version}`}>Version {POLICY_117.version}</a> calls the page that shows which companies looked at you Visitors, and {policyStarted(undefined, POLICY_117) ? "started" : "starts"} for you on {STARTS_117}. {SINCE_117}
    </>
  );
  const SINCE_115 = (
    <>
      <a href={`/privacy?v=${POLICY_116.version}`}>Version {POLICY_116.version}</a> adds the Revenue Nomad profile link you paste in set-up and the visits to a website you add, and {policyStarted(undefined, POLICY_116) ? "started" : "starts"} for you on {STARTS_116}. {SINCE_116}
    </>
  );
  const SINCE_114 = (
    <>
      <a href={`/privacy?v=${POLICY_115.version}`}>Version {POLICY_115.version}</a> adds one sentence, on what you type in a form, and {policyStarted(undefined, POLICY_115) ? "started" : "starts"} for you on {STARTS_115}. {SINCE_115}
    </>
  );
  const SINCE = (
    <>
      <a href={`/privacy?v=${POLICY_114.version}`}>Version {POLICY_114.version}</a> adds the case studies you publish, who reads them and who writes to you from them, and {policyStarted(undefined, POLICY_114) ? "started" : "starts"} for you on {STARTS_114}. {SINCE_114}
    </>
  );
  const SINCE_112 = (
    <>
      <a href={`/privacy?v=${POLICY_113.version}`}>Version {POLICY_113.version}</a> adds the files you pick from Google Drive. {SINCE}
    </>
  );
  /** What comes for someone on an older version, and when. */
  const COMES = (
    <>
      <a href={`/privacy?v=${POLICY_112.version}`}>Version {POLICY_112.version}</a> says in full what Merlin does, and {started112 ? "started" : "starts"} for you on {STARTS_112}.{" "}
      {SINCE_112}
    </>
  );
  const PART = full ? visitorsPart(undefined, undefined, pages, pasted, named) : visitorsPart(false, v110);
  /** Since 1.11 whatever is switched on (MONEY_WHEN); in 1.7 only among what a member may turn on, once it is. */
  const money = full || (moneyOn() && !next);
  sow = sow && (full || !next);
  firstReply = firstReply && full;
  const parts: Part[] = [
    ...(next
      ? []
      : [
          {
            id: "steps",
            title: "What changes for you",
            body: (
              <>
                <p className="cl-p">
                  {STEPS_ALL(STARTS_112)} The switch is &quot;{STEPS_SWITCH.label}&quot;, under Privacy, and you can turn it off now. <a href="/privacy#steps">What it records, who sees it and how long it is
                  kept</a> is in version {PRIVACY_VERSION}.{started112 ? "" : " Until then, Merlin counts how it is used as totals only."}
                </p>
                <p className="cl-p">
                  Merlin also tells you which companies looked at your Revenue Nomad profile, {LOOKED_WHEN}. If you linked it before {STARTS_110}, that starts for you without another step. You can turn
                  it off in Crystal Ball, under Visitors. <a href="/privacy#visitors">What it keeps and who sees it</a> is in version {PRIVACY_VERSION}.
                </p>
                <p className="cl-p">
                  {COMES} Names in your pods, and names of people you know in Merlin&apos;s
                  emails to you, are the exception: for you they are off until you turn them on.
                </p>
              </>
            ),
          },
        ]),
    ...(next
      ? []
      : [
          {
            id: "turn-on",
            title: "What you can turn on yourself",
            body: (
              <>
                <p className="cl-p">Merlin has added these since this version. They are yours to turn on, and none is on until you do.</p>
                <ul className="df-bullets">
                  <li>
                    Names in my pods, in Settings and in your pod. It is off unless you turn it on. Then it works like this. {POD_SEES} While it is off, a pod you said yes to sees how many people you know at each company, and where you know a fractional who worked there, never who.
                  </li>
                  {sendOn ? (
                    <li>
                      Approve and send, on a note. It is off until you tap it for the first time and say yes on Google&apos;s page. Merlin says what it turns on before Google asks.
                      Version {PRIVACY_BEFORE} below says Merlin asks Google for read-only access and never sends anything in your Google account. With your yes, that changes in one way: Merlin
                      may send email from your Gmail (gmail.send), and sends only a note you approved, to one person, with 30 seconds to undo, at most 50 a day. A follow-up you
                      set for later never goes by itself unless you also let Merlin read your Gmail headers. Then Merlin checks the thread for a reply first: only the From line and the time of
                      later messages. Without that, Merlin asks you on the day, and nothing goes until you approve it. Merlin still never changes or deletes anything in your Google
                      account, and never reads the text of your email. The note&apos;s text is deleted once it is sent or undone. Merlin keeps who each note went to, when, the company it
                      was about, its subject, Gmail&apos;s message id and thread id, and the note&apos;s Message-ID for 90 days. Stop sending from my Gmail, in Messages, or disconnecting Google takes your yes back, and
                      nothing still waiting goes.
                    </li>
                  ) : null}
                  {rn ? (
                    <li>
                      Find my profile, in Settings. Merlin looks for your Revenue Nomad profile only when you tap Find my profile in Settings or Build from my profile in Evidence Bank, and sends only the
                      email you sign in with, to Revenue Nomad&apos;s own service. It keeps a copy of what it uses from the answer, and shows it to you first. If you add nothing from it, or Merlin looked on an
                      earlier visit, the copy is deleted 30 days after the last lookup. <a href="/privacy#collect">What it keeps</a> is listed in version {PRIVACY_VERSION}.
                    </li>
                  ) : null}
                  {sow ? (
                    <li>
                      Read my SOWs, in Money. It is off until you say yes to it. Version {PRIVACY_BEFORE} below says Merlin sends nothing to a model provider except when it drafts or changes a
                      proposal for you. With your yes, that changes in one way: the text of each SOW you add goes to Anthropic&apos;s API, for that one reading, to find the client, what they pay,
                      the dates and the notice. Merlin sends the words of the file and nothing from your account. Anthropic&apos;s API terms don&apos;t let it train its models on
                      this. Merlin keeps the terms, not the file. They wait in Money, for you alone, until you check them, and are deleted after 14 days if you don&apos;t. Without your yes you can
                      still add an SOW: Merlin reads it on its own server and sends it to no one. If you added Merlin to Claude or ChatGPT, you can also ask it to leave your clients in Money, as
                      the same kind of draft.
                    </li>
                  ) : null}
                  {money ? (
                    <li>
                      Money, on Your pipeline. Nothing is kept there until you add a client. Then Merlin keeps {MONEY_KEEPS} You can remove a client at any time, and closing your account deletes
                      all of it.
                    </li>
                  ) : null}
                </ul>
                <p className="cl-p">Everything below is version {PRIVACY_BEFORE} as it was published.</p>
              </>
            ),
          },
        ]),
    {
      id: "who",
      title: "Who we are",
      body: (
        <>
          <p className="cl-p">
            Merlin is a data exchange for fractional operators, at merlin.revenuenomad.com. It is run by Revenue Nomad, a firm of fractional executives. In this policy,
            &quot;we&quot; and &quot;us&quot; mean Revenue Nomad, and &quot;members&quot; means people with a Merlin account.
          </p>
          <p className="cl-p">
            This policy says what Merlin collects, where it comes from, how it is used, who receives it, how long it is kept and how to remove it. It is written from
            Merlin&apos;s code. Questions? <ContactLine support={support} subject="Privacy question" />
          </p>
        </>
      ),
    },
    {
      id: "collect",
      title: "What we collect and where it comes from",
      body: (
        <>
          <h3 className="df-h3">From you, when you are a member</h3>
          <ul className="df-bullets">
            <li>Your account: your email address, your name, {next ? "the sign-in links and codes Merlin emails you, and the date you agreed to this policy and its version" : "and the sign-in links and codes Merlin emails you"}.</li>
            <li>Your profile: your title, your function, your goal, the clients you serve and the kind of client you look for, {now ? "your choices on emails and alerts, and, once Evidence Bank asks for them and you give them, the link to your booking page and the email your case studies show" : "and your choices on emails and alerts"}.</li>
            <li>{next ? `${ZONE_LINE}, and scheduled emails reach you at the right hour` : ZONE_LINE}.</li>
            {full ? <li>{OWN_EMAIL}</li> : null}
            {next ? (
              <>
                <li>{now ? RN_LOOKUP : full ? RN_LOOKUP_111 : RN_LOOKUP_19}</li>
                {pasted ? <li>{PASTED_116.join(" ")}</li> : null}
                <li>{RN_USE}</li>
                {full && S.card ? RN_CARD_SAYS.map((x) => <li key={x}>{x}</li>) : null}
              </>
            ) : null}
            <li>What you add to the exchange: facts about companies, seats, people and rates. These are your contributions. See &quot;What other members see&quot; below.</li>
            <li>Your messages to other members, and the reports you make about a message.</li>
            <li>Your pipeline: the companies you reached out to, its stages, your notes and follow-ups{full ? ", the names and job titles of the people you add to a deal, your notes about calls, your reminders and the prices you type" : ""}.{full ? ` ${DEAL_WHEN}` : ""}</li>
            {money && next ? <li>What you keep in Money: {MONEY_KEEPS} {MONEY_WHEN}{drive ? ` ${MONEY_NOTES}` : ""}{now ? ` ${MONEY_SETUP}` : ""}</li> : null}
            {now ? <li>{CLIENTS_ADDED}</li> : null}
            {next && firstReply ? <li>{OPENED_LINE}.</li> : null}
            {full ? (
              <li>
                Your proposals: drafts, the lines you accept from a call, and what you send for signature. {callGiven(S)}
                {now ? ` ${brandLine(S)}` : brandLine111(S) ? ` ${brandLine111(S)}` : ""}
              </li>
            ) : (
              <li>
                Your proposals: drafts, the lines you accept from a call, and what you send for signature. A call&apos;s transcript is read in your browser and not sent to
                Merlin, and only the lines you use are saved. If Merlin drafts it for you, the transcript and the draft&apos;s inputs are sent to Anthropic&apos;s API, the AI
                service Merlin uses, to write that draft, and are not kept by Merlin. Only the draft is saved.
              </li>
            )}
            <li>
              Earlier versions of a proposal: when you accept a change Merlin made, or bring a version back, the version before is kept with the proposal (up to 20) so
              you can compare it or restore it. Only you see them.
            </li>
            <li>Your own templates, if you upload a past proposal: the headings and text read from it. The file itself is not kept.</li>
            {sow && next ? (
              <li>
                Your SOWs, if you add them in Money: the terms read from each one, such as the client, what they pay, the dates and the notice, with the file&apos;s name and the short sentence
                and page each term came from. They wait for you to check them. Once you do, Merlin keeps the client and the terms, without the sentences. The file and the rest of its words are not
                kept. If you said yes to it, the file&apos;s text goes to Anthropic&apos;s API for that one reading. If you didn&apos;t, Merlin reads it on its own server and sends it to no one.
              </li>
            ) : null}
            <li>
              Your saved signature, if you set one: the words you typed, or the drawing, kept privately on Merlin&apos;s server. Only you can apply it. Each time you
              sign a proposal or a document with it, a copy goes with that signed record, with the time and how it was applied. You can replace or delete it at any time.
            </li>
            {full ? (
              <>
                <li>Granola. {granolaGets(S)} If you connected it with a key, Merlin shows you its last four characters.</li>
                {S.fathom ? <li>Fathom. {fathomGets(S)}</li> : null}
                <li>{now ? `${EV.keeps} ${CASES_WHEN}` : EVIDENCE_111.keeps}</li>
                {(now ? evidenceMore(S) : []).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </>
            ) : (
              <li>
                Your Granola key, if you connect Granola: kept encrypted, with its last four characters to show you, and when it was connected and last worked. Merlin
                keeps nothing else from Granola: no note, title, summary or transcript. The list of your recent calls is built when you open the picker and dropped. A
                transcript is read from Granola only when you pick a call, used to draft that one proposal, and not kept. Granola on Merlin stays off until Revenue
                Nomad switches it on.
              </li>
            )}
            <li>
              What your Clay finds, if you connect Clay: the work email your own Clay account found for a person, kept encrypted as your private contact data,
              with when. It is private to you until you add it: Merlin uses it for your own drafts, workflows and invites, and only when you tap Add to Merlin does it
              go into the exchange, as a fact you added that earns credits like any other. Nothing is added without your tap, and members can&apos;t export it. Your Clay access tokens are kept encrypted too, with the
              masked name of your Clay workspace. {full ? "" : "Clay on Merlin stays off until Revenue Nomad switches it on."}
            </li>
            <li>
              Documents you upload to be signed: the PDF, the fields you place and the people who sign. The file is stored privately on Merlin&apos;s server, for you and
              the people you send it to, and is never shown to other members.
            </li>
            <li>Your writing voice, if you set it: a few style choices, such as how you open and close a note.</li>
            <li>Your plan and payments: your plan, its dates and the amounts paid. Stripe holds the card.</li>
          </ul>
          <h3 className="df-h3">From public sources, about companies</h3>
          <ul className="df-bullets">
            <li>Company websites: about texts, how the company sells{full && factsRead(S).length ? `, ${factsRead(S).join(", ")}` : ""}, careers pages, a company&apos;s icon, and who leads each function. Merlin reads robots.txt first for these pages.</li>
            <li>
              The names and titles of company leaders, as a company prints them on its own website. Merlin keeps these names only for companies with their headquarters in
              the United States, only for a function&apos;s leader and the company&apos;s top leader, and never for someone who asked us to remove them.
            </li>
            <li>Public job boards and the public job feeds of applicant tracking systems, for open fractional roles.</li>
            <li>SEC EDGAR&apos;s public Form D filings, for funding events {named ? "and to find new companies to add to Merlin" : "at companies already on Merlin"}.</li>
            {counted ? <li>{HISTORY_118}</li> : null}
          </ul>
          <h3 className="df-h3">Names on seats</h3>
          <p className="cl-p">
            A seat is a fractional role at a company. The name of the person who held it comes from members, or from Revenue Nomad&apos;s research of public professional
            profiles for people based in the United States. A name from research is marked as not yet confirmed until the person claims the seat, two members confirm it,
            or we check it. We may write to someone named on a seat so they can claim it or take their name off. Anyone can take their name off a seat at{" "}
            <a href="/remove">Remove my name</a>, with no account.
          </p>
          {full ? (
            <p className="cl-p">
              Merlin also keeps work emails and phones of people who are not members. See <a href="#people">{PEOPLE.title}</a>.
            </p>
          ) : (
            <p className="cl-p">
              Merlin also reads the email addresses that fractionals publish on their own business websites, for people in the United States only, to invite them to join Merlin or claim their seats and to show members. Anyone can remove their name and email at{" "}
              <a href="/remove">Remove my name</a>.
            </p>
          )}
          <h3 className="df-h3">From Google, only if you connect it</h3>
          <p className="cl-p">
            Read-only access to your calendar and contacts{drive ? ", and, once Google Drive is on Merlin, the files you pick there" : ""}. Exactly what Merlin reads, and what it never reads, is in <a href="#google">Google user data</a>.
          </p>
          <h3 className="df-h3">From a connections file you upload, only if you upload it</h3>
          <p className="cl-p">
            You can upload a connections file you exported from your own account. Merlin keeps each connection&apos;s first and last name, company, position, the day you
            connected, their profile address, and their email when the file includes it. When a file has no company, position or email, Merlin places a
            connection only by their profile address, when it is the same as a person on file, never by their name. It is used only to show you your own ways into
            companies{next ? ", and fractionals you could invite to Merlin, in the app and in Merlin's emails to you" : ""}. Only you see it{next ? ", apart from what your pods see" : ""}, and you can delete it at any time.
          </p>
          <h3 className="df-h3">From people who sign a proposal</h3>
          <p className="cl-p">
            When a member sends a proposal or a document for signature, Merlin keeps the signer&apos;s name, email and title as the member entered them. When the signer
            opens, confirms and signs it, Merlin records the time, their IP address and device (browser), the email code they confirmed, their typed name or drawn
            signature, what they filled in, the option and add-ons they picked when the proposal offered a choice, the consent they agreed to, and a fingerprint
            (SHA-256) of the exact document. This audit trail is kept with the signed copy and shared with everyone who signed it.{full ? ` ${SIGNED_BEFORE}` : ""}
          </p>
          <p className="cl-p">
            A question a signer asks from the proposal&apos;s page is emailed to the member who sent it, and its first 300 characters go on the audit trail. If a signer
            passes the proposal to someone else to sign, Merlin keeps the name, title and email they give for that person, emails that person their own link, and tells
            the member.
          </p>
          <p className="cl-p">
            A signing link works for 30 days unless the sender picked another length (14, 60 or 90 days) or no end date. Until it is signed or declined, Merlin can
            email the signer a reminder for the sender: 2 days after it was sent if it hasn&apos;t been opened, 7 days after if it hasn&apos;t been signed, and 2 days
            before the link closes. The sender can switch each one off, and they stop the moment it is signed, declined or withdrawn.
          </p>
          <p className="cl-p">
            Once it is signed, Merlin makes a PDF of it as signed, with the audit trail, keeps it privately on its own server and emails it to both sides. The PDF is
            sealed: a fingerprint of the file (SHA-256), signed with Merlin&apos;s own key. Anyone holding a copy can check it at <a href="/check">Check a copy</a>,
            with no account: the file dropped there is read in memory to work out its fingerprint, and is never stored, logged or sent anywhere. The answer says only
            whether it matches and, if so, who signed and when.
          </p>
          <p className="cl-p">
            While the link is open, the sender also sees when it was opened, how many people opened it, roughly how long each section and price option was read,
            and which option and add-ons were picked, so they know when to follow up. The page says so near its foot. Once it is signed, reading is no longer
            counted: only a download of the signed PDF from its page is, and that page says so too. Merlin tells one reader&apos;s browser from another with a
            random id in a cookie on the signing page, keeps only a scrambled form of it, and never uses the IP address or a fingerprint of the device for this.
            Only the sender sees it.
          </p>
          <h3 className="df-h3">When a member shares a case study</h3>
          {full ? (
            <>
              <p className="cl-p">A member on Pro can send a prospect a link to one of their case studies. This is how it works for the member.</p>
              <ul className="df-bullets">
                {(now ? [EV.client, ...caseLink, CASE_PAGE_WHEN] : [EVIDENCE_111.client, ...CASE_LINK_111]).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <p className="cl-p">
                If someone sent you such a link: only the member who sent it sees when it is opened, and the page says so near its foot. Merlin tells one reader from another with a random id in a
                cookie on that page, keeps only a scrambled form of that id, and never uses your IP address or a fingerprint of your device for this. The member can turn the link off at any time, and
                the page then reads &quot;This page is no longer shared.&quot;
              </p>
              {(pages ? PAGES_114 : []).map((p) => (
                <Fragment key={p.id}>
                  <h3 className="df-h3" id={p.id}>
                    {p.title}
                  </h3>
                  <p className="cl-p">{p.when}</p>
                  <ul className="df-bullets">
                    {p.lines.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </Fragment>
              ))}
              {S.pulse ? (
                <>
                  <h3 className="df-h3">When a member emails you a weekly update</h3>
                  <p className="cl-p">{PULSE_MAIL}</p>
                </>
              ) : null}
            </>
          ) : (
            <p className="cl-p">
              A member on Pro can send a prospect a link to one of their case studies. While the link is on, Merlin records when the page was opened, about how long it
              was on screen and which sections were reached. It shows this only to the member who sent it, so they know when to follow up. Merlin tells one reader from
              another with a random id in a cookie on that page, keeps only a scrambled form of that id, and never uses the reader&apos;s IP address or a fingerprint of their
              device for this. The page says near its foot that the sender sees when it is opened. The member can turn the link off at any time, and the page then reads
              &quot;This page is no longer shared.&quot;
            </p>
          )}
          <h3 className="df-h3">When you use the site</h3>
          <p className="cl-p">
            Merlin sets a sign-in cookie for members, short-lived cookies while you connect Google or Slack, and on a signing page the reader cookie above. It saves a few preferences in your browser&apos;s own
            storage. {form ? `${FORM_115} ` : ""}{next ? IP_WORDS : IP_WORDS_17} Merlin loads no outside scripts, fonts, analytics, trackers or ad tags.{drive ? ` ${DRIVE_ALSO.page} ${DRIVE_WHEN}` : ""}{next ? " Merlin keeps its own record of how members use it, on its own server." : ""}
          </p>
          {next ? null : (
            <p className="cl-p" data-corrected>
              Corrected {STARTS_19}: {IP_WORDS}
            </p>
          )}
        </>
      ),
    },
    ...(next
      ? [
          {
            id: "steps",
            title: "The steps you take in Merlin",
            body: (
              <>
                <p className="cl-p">Merlin records how you use it, so Revenue Nomad can fix what gets in your way and offer you help.</p>
                <ul className="df-bullets">
                  <li>What it records: the pages you open, the steps you take, such as &quot;Saved a company&quot; or &quot;Added a company to the pipeline&quot;, when, about how long you spend in Merlin, whether you were on a phone or a computer, and any error you see.</li>
                  {counted ? <li>{COUNTED_118}</li> : null}
                  <li>What it never records: anything you type, your contacts, your notes, your messages, what you search for, or which companies are in your pipeline.</li>
                  <li>Who sees it: Revenue Nomad&apos;s admins, beside your name. Never another member, and never an analytics or ad company.</li>
                  <li>Beside that, admins see which apps you connected, such as Google or Slack, and never what is in them. Admins also see which members you connected with on Merlin.</li>
                  {now ? (
                    <li>
                      When it starts: {STEPS_ALL(STARTS_112)} If you joined with version {POLICY_19.version} or later, it started as you joined. Nothing from before your start is recorded.{stepsOn ? "" : ` Until ${STARTS_112}, for everyone else, Merlin counts how it is used as totals only.`}
                    </li>
                  ) : (
                    <li>When it starts: as you join, if you joined with {v19 ? "this version" : `version ${POLICY_19.version} or later`}. If you joined before {v19 ? "this version" : "that"}, {STEPS_WHEN}. Until then Merlin counts how it is used as totals only.</li>
                  )}
                  <li>How long Merlin keeps it: 180 days step by step, then weekly totals for up to 25 months.</li>
                  <li>
                    How to turn it off: &quot;{STEPS_SWITCH.label}&quot;, in <a href="/?p=settings&sec=priv">Settings, under Privacy</a>. From that moment nothing is recorded, and what was recorded is deleted at once. Copies in Merlin&apos;s backups are gone within {BACKUPS_GONE_DAYS} days. Admins no longer see your apps or the members you connected with.
                  </li>
                </ul>
                <p className="cl-p">
                  What runs your account is not part of that switch. Revenue Nomad&apos;s admins see your name, email address and plan, your credits and what earned or spent them, the facts you added, when
                  you first opened a company and how many you opened, the seats you claimed, how you joined, whom you invited and who of them joined, and when you last visited.
                </p>
              </>
            ),
          },
        ]
      : []),
    {
      id: "use",
      title: "How we use it",
      body: (
        <ul className="df-bullets">
          <li>To run the exchange: show members what is known about companies, seats and open roles, and keep the credits fair.</li>
          <li>To show you your own warm paths, your network, your pipeline and Crystal Ball, ranked for you.</li>
          {money && next ? <li>To add up what your clients pay you, month by month, for you alone.</li> : null}
          <li>To send the emails and alerts you asked for, and the ones the service needs, such as sign-in links and plan notices.</li>
          {full ? <li>To find work emails of people at companies on Merlin, for members. See <a href="#people">{PEOPLE.title}</a>.</li> : null}
          <li>To take payment for Pro and top-ups.</li>
          <li>To send proposals and documents for signature, remind the person who signs, tell the sender when it is opened and signed, and keep the signed record.</li>
          <li>To keep Merlin safe: limit abuse, review a reported message, and fix problems.</li>
          {next ? (
            <li>
              To see how members use Merlin, fix what gets in their way and offer help. See <a href="#steps">The steps you take in Merlin</a>. Admins never see who is in the contacts a member
              brings in, except the people they invite. They never see which companies are in a member&apos;s pipeline, or their notes.
            </li>
          ) : (
            <li>To count how Merlin is used, as totals only. Admins see counts for private features, never a member&apos;s network, pipeline or notes.</li>
          )}
        </ul>
      ),
    },
    ...(visitors
      ? [
          {
            id: "visitors",
            title: PART.title,
            body: (
              <>
                <p className="cl-p">{PART.intro}</p>
                <ul className="df-bullets">
                  {[...PART.lines, ...(full ? lookMore(S) : [])].map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p className="cl-p">{PART.cookies}</p>
                {pasted ? (
                  <>
                    <p className="cl-p">{VISITS_WHEN}</p>
                    <ul className="df-bullets">
                      {VISITS_116.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </>
            ),
          },
        ]
      : []),
    ...(full
      ? [
          {
            id: "people",
            title: PEOPLE.title,
            body: (
              <>
                <ul className="df-bullets">
                  {[PEOPLE.what, PEOPLE.lookup, PEOPLE.own, PEOPLE.sees, PEOPLE.never, PEOPLE.off, PEOPLE.ask].map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p className="cl-p">
                  <a className="cl-line" href="/remove">
                    Remove my name
                  </a>
                </p>
              </>
            ),
          },
        ]
      : []),
    {
      id: "never",
      title: "What we never do",
      body: (
        <ul className="df-bullets">
          {full ? NEVER_SELL.map((x) => <li key={x}>{x}</li>) : <li>We never sell personal data.</li>}
          <li>We never use Google data for advertising, and we show no ads.</li>
          {full ? (
            <li>
              We never use your data to train anyone&apos;s models. Merlin sends words of yours to Anthropic only after you say yes to that use. <a href="#share">Each use is listed below</a>.{S.sells2 ? ` ${SELLS2_SAYS.also}` : ""}
            </li>
          ) : (
            <li>
              We never use any data to train AI models. Merlin&apos;s server calls no AI model and sends nothing to a model provider, except when Merlin drafts or changes
              a proposal for you: then that request&apos;s inputs go to Anthropic&apos;s API, and the transcript is not kept.
            </li>
          )}
          {next ? (
            <li>
              We never show another member who you know, your pipeline or your writing voice. The one exception is your pods: their
              members see names of people you know, unless you turn that off. See &quot;What other members see&quot; below.
            </li>
          ) : (
            <li>We never show your Google data, your connections file, your pipeline or your writing voice to another member.</li>
          )}
          <li>{full ? NEVER_READ : "We never read the text or subject of an email, or a meeting's title, description or location."}</li>
        </ul>
      ),
    },
    {
      id: "google",
      title: "Google user data",
      body: (
        <>
          <p className="lg-key">
            {LU_BEFORE}
            <a href={GOOGLE_POLICY_URL}>{LU_LINK}</a>
            {LU_AFTER}
          </p>
          {send ? (
            <p className="cl-p">
              Connecting Google is optional. Merlin asks for read-only access, and one more permission only if you use Approve and send. It never changes or deletes anything in
              your Google account, and it sends an email from your Gmail only when you tap Approve and send on that note in Merlin.
            </p>
          ) : (
            <p className="cl-p">Connecting Google is optional. Merlin asks for read-only access. It never changes, sends or deletes anything in your Google account.</p>
          )}
          {drive ? (
            <p className="cl-p">
              Google Drive is a connection of its own. Merlin asks for it by itself, only when you tap to pick files, and you can say no. See <a href="#drive">{DRIVE_TITLE}</a>.
            </p>
          ) : null}
          <h3 className="df-h3">What Merlin reads</h3>
          <ul className="df-bullets">
            <li>Your Google account&apos;s email address, so we know which account you connected.</li>
            <li>
              Calendar events (read-only): when each event starts, whether it was cancelled, and its guests: their email address, name, whether they accepted, and who sent the
              invite. Never an event&apos;s title, description, location or attachments. Merlin asks Google to leave those out, so they never reach Merlin.
            </li>
            <li>Your list of calendars (read-only): to find the other calendars you own besides your main one. Merlin reads at most 10 calendars in all.</li>
            <li>Your contacts (read-only): each saved contact&apos;s name, email addresses, company and job title.</li>
            <li>Your other contacts (read-only): the names and email addresses of people Google keeps as other contacts, such as people you emailed who aren&apos;t saved.</li>
            <li>
              Gmail, only if you add it (read-only): the From, To, Cc and Date lines of your messages, and the lines and Gmail labels that mark bulk mail, for the past 24
              months. Never a subject, a snippet, the text of an email or an attachment.{pasted ? ` ${GMAIL_116}` : ""}
            </li>
          </ul>
          {send && (
            <>
              <h3 className="df-h3" id="send">
                Sending from your Gmail (Approve and send)
              </h3>
              <p className="cl-p">
                Merlin sends only what you approve, from your own Gmail. The first time you tap Approve and send, Google asks you to let Merlin send email as you
                (gmail.send). Merlin asks for nothing more at that moment, and you can say no. After that:
              </p>
              <ul className="df-bullets">
                <li>Each note goes only after you tap Approve and send on it in Merlin, signed in, with 30 seconds to undo. An assistant connected to Merlin can put a note in front of you, never send it.</li>
                <li>Merlin sends the note as you read it, from your Gmail, so it is in your Sent folder. It sends at most 50 a day for you, and only to an address you can see on Merlin, typed yourself, or have in your own contacts.</li>
                <li>
                  This permission can&apos;t read your email, so Merlin can&apos;t see a reply with it. A follow-up you set for later waits, and Merlin asks you on the day. Nothing goes
                  until you approve it.
                </li>
                <li>
                  If you also let Merlin read your Gmail headers, a follow-up can go by itself on its day. Merlin checks the thread first: only the From line and the time of later
                  messages, to hold it back if someone replied. Never a subject, a snippet or the text of any email.
                </li>
                <li>
                  Merlin keeps who each note went to, when, the company it was about, its subject (so a follow-up can go in the same thread), Gmail&apos;s message id and
                  thread id, and the note&apos;s Message-ID, for 90 days, then deletes them. The note&apos;s text is deleted once it is sent or undone.
                </li>
                <li>Stop sending from my Gmail, in Messages, deletes Merlin&apos;s key for sending, and nothing goes without a new yes from you. Your Calendar and Contacts stay connected, so Google may still list the permission. Disconnecting Google removes it there too.</li>
              </ul>
            </>
          )}
          <p className="cl-p">{now ? CALENDAR_READ : "Merlin reads the past 24 months and the next 30 days of your calendar, and reads again about once a day while you stay connected."}</p>
          {drive ? (
            <>
              <h3 className="df-h3" id="drive">
                {DRIVE_TITLE}
              </h3>
              <p className="cl-p">{DRIVE_WHEN}</p>
              <ul className="df-bullets">
                <li>{DRIVE.sees}</li>
                <li>{DRIVE.changes}</li>
                <li>
                  {DRIVE.once} {DRIVE_ALSO.again}
                </li>
                <li>
                  {DRIVE.keeps} {DRIVE_ALSO.beside}
                </li>
                <li>
                  {DRIVE.sends} {DRIVE_ALSO.yes}
                </li>
                <li>{DRIVE_ALSO.use}</li>
                <li>
                  {DRIVE.leaves} {DRIVE_ALSO.after}
                </li>
              </ul>
            </>
          ) : null}
          <h3 className="df-h3">How Merlin uses it</h3>
          <p className="cl-p">
            {drive ? "Apart from the files you pick in Drive, " : ""}Google data is used only to show you your own warm paths, meetings and pipeline: who you know at companies on Merlin, how recently you were in touch, meetings that
            move your own pipeline, seats your calendar suggests you held (nothing is added unless you confirm it), and Crystal Ball ranked by the people you really know.{next ? " Merlin also tells you when someone you know has a new job. With your yes, Merlin's emails to you can name people in your own contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Merlin asks first, and until you say yes its scheduled emails use nothing from your Google account and its alert emails name nobody only that account knows." : ""}
          </p>
          {next ? <p className="cl-p">{POD_SEES}</p> : null}
          <p className="cl-p">
            If you add Gmail, Merlin uses who each email was between and when for two things. Your pipeline: an email out to someone at a company moves that deal to Sent, a
            reply from them moves it to Replied, and a first email to a company in your Crystal Ball opens a pipeline card for it. Your network: the companies you email and how
            recently.
          </p>
          <h3 className="df-h3" id="invite-known">
            Inviting the fractionals you know
          </h3>
          <p className="cl-p">
            Merlin emails only the people you pick, once, with one reminder. After you connect Google or upload a file of your connections, Merlin can show you the people in your
            own contacts whose title says they work as a fractional or interim leader, and who aren&apos;t on Merlin yet. Nothing is picked for you. Merlin emails your invite
            only to the people you tick, or to everyone listed when you tap Invite all, and never to anyone else in your contacts.
          </p>
          <ul className="df-bullets">
            <li>Each person gets your invite once, and one reminder 5 days later if they haven&apos;t joined. The invite closes after 7 days. Merlin never invites them again for you.</li>
            <li>Merlin sends up to 50 a day for you. Nobody who was invited in the last 90 days, who is a member already, or who asked Merlin not to email them is listed.</li>
            <li>Every invite has a Don&apos;t email me again link. Merlin keeps only a one-way code of that address, so no member can invite it by email again.</li>
            <li>Merlin keeps who you invited, when, and whether they joined, so you both get your credits. The address is deleted once the invite closes.</li>
          </ul>
          <h3 className="df-h3">What Merlin keeps</h3>
          <p className="cl-p">
            Conclusions, not your calendar or address book. For each company on Merlin: counts and dates of meetings and contacts, and up to 8 people there with their name,
            email and title. A limited list of people you know well at companies not on Merlin. What you said about a company or a person, such as &quot;Not a
            relationship&quot;. And the Google access token, encrypted.
          </p>
          {now ? <p className="cl-p">{FIND_KEEPS}</p> : null}
          <p className="cl-p">
            From Gmail: for each company, when you last emailed someone there and when they last wrote to you, {firstReply && next ? `${LATEST_LINE}, ` : ""}with counts, and up to 8 people there with the name and address
            on the email. Merlin keeps no message, subject or header it reads beyond these.
          </p>
          <h3 className="df-h3">What Merlin never does with it</h3>
          <ul className="df-bullets">
            <li>
              {next ? "Show other members who you know, except in your pods: names, titles and companies. Never an email address or phone number, and never anyone outside those pods." : "Show it to other members."} {next ? "Admins see whether your Google connection worked and how many members connected Google, never what is in it." : "Admins see counts only, such as how many members connected Google."}
            </li>
            <li>Sell it.</li>
            <li>Use it for advertising.</li>
            <li>Use it to train AI models, ours or anyone else&apos;s.</li>
            <li>Add it to shared counts, other members&apos; results or Crystal Ball&apos;s shared model{next ? ", apart from what your pods see" : ""}.</li>
            <li>Email anyone in your contacts you didn&apos;t pick.</li>
            <li>
              Let people read it. Humans at Revenue Nomad don&apos;t read your Google data, except with your permission, for security (such as looking into abuse), or as the
              law requires.
            </li>
          </ul>
          <h3 className="df-h3">Transfers</h3>
          <p className="cl-p">
            Merlin transfers Google data to no one, with {pasted ? "seven" : drive ? "six" : next ? "five" : "two"} exceptions you control. The people you pick on Invite the fractionals you know get your invite by email
            (see above). And if you add Merlin&apos;s connector to {full ? "Claude, ChatGPT or another app" : "your own AI assistant"} and ask it about your
            network, {next ? "Merlin answers with the companies you know people at, how many people and how many of them decide, how warm each is, how often you met, when you were last in touch and when you next meet, and past clients your calendar suggests." : "Merlin answers with the companies you know people at, how warm each is and when you were last in touch."} It never sends your contacts&apos; names or email
            addresses that way. See <a href="#assistant">{full ? ASSISTANT.title : "Your own AI assistant"}</a>.
            {next
              ? " And with your yes, Merlin's emails to you can name people in your own contacts, such as fractionals you could invite or someone who changed jobs, and say where you know someone. Those emails go only to you, through Resend, Merlin's email provider. They never include a contact's email address. You can take your yes back in Settings, and disconnecting Google ends it. And the people in your pods see the names, titles and companies of people in your Google data, and how well you know them, never an email address or phone number. Merlin says so when you join and beside Connect Google. A Google account you connected without that line stays out until you turn it on in What you share. You can turn names off at any time in Settings. And a number alone, such as how many ways in you have at a company, can be in the alerts and workflows you send to your own email or Slack."
              : ""}
            {pasted ? ` ${CLAY_TRANSFER_116}` : ""}
            {drive ? ` One more starts once Google Drive is on Merlin. ${DRIVE.sends}` : ""}
          </p>
          <h3 className="df-h3">Disconnecting</h3>
          <p className="cl-p">
            {pasted ? "In Settings, under Connections, turning Google off revokes" : "On Your network, Disconnect and delete everything revokes"} Merlin&apos;s access at Google and deletes everything Merlin kept from your Google account. That
            includes what came from Google on Your pipeline. An entry Merlin opened from your Gmail alone is deleted. An entry you acted on in Merlin, such as a note you
            sent, a message, a proposal or your seat, stays with its stages and dates, but without the contact&apos;s name, title or email from Google and without the
            Gmail and calendar details that moved it.
          </p>
          {drive ? <p className="cl-p">Google Drive has its own Disconnect. {pasted ? DRIVE_OFF_116 : DRIVE_ALSO.all}</p> : null}
          <p className="cl-p">
            You can also remove Merlin in your Google Account&apos;s security settings. That stops Merlin&apos;s access. Merlin finds out at its next read, and {pasted ? "Settings" : "Your network"}{" "}
            shows the date. If you don&apos;t reconnect within 30 days of that date, Merlin deletes what it read from Google, in the same way as {pasted ? "turning Google off" : "Disconnect and delete everything"}. What {full ? "Claude or ChatGPT" : "your own AI assistant"} saved stays until you delete it.
          </p>
        </>
      ),
    },
    {
      id: "assistant",
      title: full ? ASSISTANT.title : "Your own AI assistant",
      body: full ? (
        <>
          <p className="cl-p">You can connect Merlin to Claude, ChatGPT or another app you use. It then asks Merlin as you, after you say yes, and gets what you would see in Merlin, with the same locks and credits.</p>
          <ul className="df-bullets">
            <li>{now ? ASSISTANT.reads(sow) : reads111(sow)} It can also read whether you added your Revenue Nomad profile, and your badge level if you did.</li>
            <li>{ASSISTANT.writes(sow)}</li>
            <li>{ASSISTANT.asks}</li>
            <li>{chatgptLess()}</li>
            <li>{ASSISTANT.log}</li>
          </ul>
          {sow ? (
            <p className="cl-p">
              A client it leaves in Money: the client&apos;s name, website and terms, with the sentences of your SOW they stand in, read by that app from your own files. They are drafts. Nothing joins
              your clients until you check it, and a draft you don&apos;t check is deleted after 14 days.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="cl-p">
            You can add Merlin to your own AI assistant, such as Claude or ChatGPT, with Merlin&apos;s connector. Your assistant then asks Merlin&apos;s tools as you, after you
            say yes, and gets only what those tools return to you: what you would see in the app, with the same locks and credits.
            {next ? " That includes whether you added your Revenue Nomad profile, and your badge level if you did." : ""}
          </p>
          <p className="cl-p">
            What your assistant&apos;s provider does with those answers is set by your own account with that provider. Merlin itself calls no AI model, except the proposal drafting you can turn on. You can see and
            disconnect every assistant you added in Your credits, under Connected apps.
          </p>
          <p className="cl-p">
            Your assistant can also save things to Merlin for you, if you ask it to: conclusions about your network from your own inbox, or your writing voice. Merlin
            refuses email text. Only you see what it saved, and you can delete it on Your network.
          </p>
        </>
      ),
    },
    {
      id: "share",
      title: "Who we share it with",
      body: (
        <>
          <p className="cl-p">{full ? "We share personal data only with these. Each gets what its own job needs:" : "We share personal data only with the services that run Merlin for us, each for its own job:"}</p>
          <ul className="df-list">
            {[...(full ? processors111(S, sow, rn, !drive, pages) : PROCESSORS), ...(visitors ? visitorsServices(full ? undefined : v110, pages).map(({ who, gets }) => ({ who, gets, next: undefined })) : [])].map((p) => (
              <li key={p.who}>
                <h3 className="df-h3">{p.who}</h3>
                <p>
                  {next && p.next ? p.gets.replace(/\.$/, "") + p.next : p.gets}
                  {drive && /^Anthropic/.test(p.who) ? ` ${DRIVE.sends} ${DRIVE_WHEN}` : ""}
                  {pages && /^Resend/.test(p.who) ? PAGES_GET.resend : ""}
                </p>
              </li>
            ))}
          </ul>
          <p className="cl-p">
            Company websites, job boards and SEC EDGAR receive Merlin&apos;s requests for public pages. No member data goes with them. The full list, with what each service
            receives, is on <a href="/data">Where your data goes</a>.
          </p>
          <p className="cl-p">
            We may also share information when the law requires it, or to protect members, the public or Revenue Nomad from harm or fraud. If Revenue Nomad is part of a
            merger or sale, member data may move with Merlin, still under this policy, and we will tell members first.{pasted ? ` ${MERGER_116}` : ""}
          </p>
        </>
      ),
    },
    {
      id: "members",
      title: "What other members see",
      body: (
        <ul className="df-bullets">
          <li>Facts you add to a company, a seat or a person become part of the exchange. Other members see them free or for {next ? "credits" : "a credit"}, depending on the fact.</li>
          <li>
            The seats you hold, with your name. {seatNameWho()} {seatNameWho(false)} In Your profile or on Your seats, Hide my name on my seats shows them as &ldquo;{NAME_HIDDEN}&rdquo;
            to every other member and to Claude, and takes you out of the Fractionals directory. Your seats and roles still count.
          </li>
          <li>
            In the Fractionals directory, your first name and last initial until you choose. Members you&apos;re connected with see your full name, unless you hide it, leave the
            directory or block them. You can show your full name, seats and clients to everyone, or leave the directory, in Your profile. You can also turn off Show me in Referral partners.
          </li>
          {next ? <li>In a pod, who you know. {POD_SEES}</li> : null}
          {full ? <li>{POD_DOES}</li> : null}
          <li>Your messages, to the member you write to. A message you report goes to the admins on its own. They never read the rest of the conversation.</li>
          <li>Messaging on Merlin never shows your email address or phone number to the other member.</li>
        </ul>
      ),
    },
    {
      id: "keep",
      title: "How long we keep it, and how to delete it",
      body: (
        <ul className="df-bullets">
          <li>Your account and what you add: while your account is open.</li>
          {next ? <li>The steps you take in Merlin: 180 days step by step, then weekly totals for up to 25 months. Turning it off deletes both at once.</li> : null}
          <li>
            Google: until you disconnect. {pasted ? "Turning Google off, in Settings under Connections," : "Disconnect and delete everything, on Your network,"} deletes all of it at once, what came from Google on Your pipeline included,
            and revokes Merlin&apos;s access at Google. If you remove Merlin&apos;s access in your Google Account, Merlin deletes it 30 days after it finds the access
            removed, unless you reconnect.
          </li>
          {drive ? <li>Google Drive, once it is on Merlin: until you disconnect Google Drive or close your account. A client you have not checked goes after 14 days.</li> : null}
          <li>
            Gmail: Drop Gmail deletes what Merlin found in your Gmail, on Your pipeline too. If Gmail&apos;s access ends and you don&apos;t reconnect it within 30 days, Merlin
            deletes what it found.
          </li>
          <li>What {full ? "Claude or ChatGPT" : "your assistant"} saved{full ? " about your network" : ""}: Delete on Your network removes it.</li>
          {full ? [KEEP.invites, ...(send ? [KEEP.sent] : []), ...(money ? [KEEP.money] : []), now ? KEEP.evidence : KEEP_EVIDENCE_111, KEEP.yes, KEEP.codes].map((x) => <li key={x}>{x}</li>) : null}
          <li>Your connections file: Delete removes the file and everything worked out from it. Uploading a new file replaces the old one.</li>
          <li>Your name on a seat, or as a company&apos;s leader, and an email read from your own website: <a href="/remove">Remove my name</a> takes them off at once, and they stay off.</li>
          <li>A fact you just added: Undo takes it back, with {next ? "what it earned" : "its credit"}, until someone unlocks or confirms it.</li>
          <li>A signed proposal and its audit trail: kept with the signed copy and its sealed PDF for both parties.{now ? ` ${SIGNED_HIDDEN}` : ""}</li>
          <li>What a proposal&apos;s readers did (opens, time on each section and option, picks, a download of the signed PDF): kept with the proposal or document, capped, and deleted with it.</li>
          <li>Your saved signature: until you replace or delete it. Signed records keep the copy that was applied to them.</li>
          <li>{full ? "Your Granola connection" : "Your Granola key"}: until you disconnect Granola in Integrations, which deletes it.</li>
          <li>Your Clay access: until you disconnect Clay on Integrations, which ends it at Clay and deletes it. What your Clay found stays your private contact data, unless you add it to Merlin, until you close your account.</li>
          <li>A document you uploaded: a draft until you delete it, with its file. A signed one is kept with its final PDF and audit trail for everyone who signed it.</li>
          <li>A transcript Merlin drafts from: not kept. Only the draft is.</li>
          {sow && next ? <li>An SOW you add in Money: the file is not kept. What Merlin, Claude or ChatGPT read in it waits for you to check for 14 days, then it is deleted. Closing your account deletes it too.</li> : null}
          <li>
            Closing your account: Close my account, on Your credits, closes it at once. You are signed out, you leave Peers and the Fractionals directory, and Merlin
            stops emailing you. For 30 days you, with the link Merlin emails you, or Revenue Nomad can bring it back. After 30 days Merlin deletes your personal data: your profile,
            your Google connection, your connections file and your network, your Granola {full ? "connection" : "key"}, your Clay access and what your Clay found, the messages you wrote, your proposals and documents with their earlier versions, signed
            PDFs and what their readers did, your saved signature, your proposal notifications, your drafting log{next ? `${money ? ", all you keep in Money" : ""}, your saved views${full ? "," : " and"} the record of the steps you took` : " and your saved views"}{full ? `, ${pages ? CLOSING : now ? CLOSING_113 : CLOSING_111}` : ""}. Facts
            you added to companies stay, with your name taken off. Payment records Stripe and Revenue Nomad must keep for the law stay. You can also ask Revenue Nomad:{" "}
            <ContactLine support={support} subject="Close my Merlin account" />
          </li>
          <li>
            Backups: Merlin keeps daily copies on its own server for 14 days and off-site copies for 30 days, then deletes them. Data you deleted, including what came from
            Google, is gone from every copy within {BACKUPS_GONE_DAYS} days.
          </li>
        </ul>
      ),
    },
    {
      id: "rights",
      title: "Your choices",
      body: (
        <p className="cl-p">
          You can see and change most of your data in Merlin, and switch each email and alert on or off in Notifications. To ask for a copy of your data, a correction or a
          deletion, <ContactLine support={support} subject="My data on Merlin" /> Depending on where you live, the law may give you more rights, and we will honour them.
        </p>
      ),
    },
    {
      id: "security",
      title: "Security",
      body: (
        <ul className="df-bullets">
          <li>Merlin is served over HTTPS.</li>
          <li>Google access tokens are encrypted at rest (AES-256-GCM), opened only on the server when Merlin talks to Google, and never logged{drive ? `. ${DRIVE.key}` : " or sent to a browser."}</li>
          <li>Tokens for connected {full ? "apps" : "assistants"} are stored only as one-way hashes. Access tokens last an hour.</li>
          <li>Card details go to Stripe directly and never reach Merlin.</li>
          <li>Private data, such as your network and pipeline, is checked by automated tests never to show in another member&apos;s view, the shared table or the export{next ? ", apart from what your pods see" : ""}.</li>
          <li>No method is perfect. If we learn of a breach that affects your data, we will tell you as the law requires.</li>
        </ul>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: <p className="cl-p">Merlin is for professionals. It is not for anyone under 18, and we do not knowingly collect data from anyone under 18.</p>,
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: (
        <>
          <p className="cl-p">
            When this policy changes, we update the effective date and version at the top. If a change matters to how your data is used, {now ? "we post the new version here and in Settings, with the day it starts, before it takes effect." : "we tell members by email or in Merlin before it takes effect."} We will never use Google data in a new way without asking you first.
          </p>
          {next ? (
            <>
              <p className="cl-p">
                You agree to version {own} when you join, and the line beside the button says what it turns on.{full ? "" : " It doesn't cover anyone who joined before."}{" "}
                {v19 ? (
                  <>
                    For them only the steps part is new, and <a href={`/privacy?v=${PRIVACY_BEFORE}`}>version {PRIVACY_BEFORE}</a> still says how Merlin handles the rest of their data.
                  </>
                ) : full ? (
                  <>
                    For members who joined before {v111 ? STARTS_111 : v112 ? RELEASED_112 : v113 ? RELEASED_113 : v114 ? RELEASED_114 : v115 ? RELEASED_115 : v116 ? RELEASED_116 : v117 ? RELEASED_117 : RELEASED}, it {started && counted ? "started" : "starts"} on {counted ? STARTS : named ? STARTS_117 : pasted ? STARTS_116 : form ? STARTS_115 : pages ? STARTS_114 : drive ? STARTS_113 : STARTS_112}, and they have nothing to agree to. Names in pods, and names of people you know in Merlin&apos;s emails, are for people who joined with version{" "}
                    {POLICY_19.version} or later, and for anyone else only once they turn them on. <a href="#visitors">{LOOKED}</a> is for everyone, {visitorsWhen()}. You can still read versions{" "}
                    {counted ? <><a href={`/privacy?v=${POLICY_117.version}`}>{POLICY_117.version}</a>, </> : null}{named ? <><a href={`/privacy?v=${POLICY_116.version}`}>{POLICY_116.version}</a>, </> : null}{pasted ? <><a href={`/privacy?v=${POLICY_115.version}`}>{POLICY_115.version}</a>, </> : null}{form ? <><a href={`/privacy?v=${POLICY_114.version}`}>{POLICY_114.version}</a>, </> : null}{pages ? <><a href={`/privacy?v=${POLICY_113.version}`}>{POLICY_113.version}</a>, </> : null}{drive ? <><a href={`/privacy?v=${POLICY_112.version}`}>{POLICY_112.version}</a>, </> : null}{now ? <><a href={`/privacy?v=${POLICY_111.version}`}>{POLICY_111.version}</a>, </> : null}<a href={`/privacy?v=${POLICY_110.version}`}>{POLICY_110.version}</a>, <a href={`/privacy?v=${POLICY_19.version}`}>{POLICY_19.version}</a> and{" "}
                    <a href={`/privacy?v=${PRIVACY_BEFORE}`}>{PRIVACY_BEFORE}</a>.
                  </>
                ) : (
                  <>
                    <a href="#visitors">{LOOKED}</a> is new for them too, {visitorsWhen(v110)}. For someone who joined with version {POLICY_19.version} nothing else is new, and for someone who joined before that
                    only the steps part is. <a href={`/privacy?v=${POLICY_19.version}`}>Version {POLICY_19.version}</a> or <a href={`/privacy?v=${PRIVACY_BEFORE}`}>version {PRIVACY_BEFORE}</a> still says
                    how Merlin handles the rest of their data.
                  </>
                )}{" "}
                {full ? <>What version {own} says that {counted ? POLICY_117.version : named ? POLICY_116.version : pasted ? POLICY_115.version : form ? POLICY_114.version : pages ? POLICY_113.version : drive ? POLICY_112.version : now ? POLICY_111.version : POLICY_110.version} didn&apos;t:</> : <>What version {own} says that {PRIVACY_BEFORE} didn&apos;t:</>}
              </p>
              {full ? (
                <>
                  {counted ? (
                    <>
                      <ul className="df-bullets">
                        <li>{HISTORY_118}</li>
                        <li>{COUNTED_118}</li>
                      </ul>
                      <p className="cl-p">What version {POLICY_117.version} said that {POLICY_116.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {named ? (
                    <>
                      <ul className="df-bullets">
                        <li>Merlin reads SEC EDGAR&apos;s public Form D filings for funding events and to find new companies to add to Merlin.</li>
                        <li>{NAMED_117}</li>
                        <li>{OWN_117}</li>
                      </ul>
                      <p className="cl-p">What version {POLICY_116.version} said that {POLICY_115.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {pasted ? (
                    <>
                      <ul className="df-bullets">
                        {[...PASTED_116, ...VISITS_116, ...FITTED_116, ...GOOGLE_CHANGES_116].map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <p className="cl-p">What version {POLICY_115.version} said that {POLICY_114.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {form ? (
                    <>
                      <ul className="df-bullets">
                        <li>{FORM_115}</li>
                      </ul>
                      <p className="cl-p">What version {POLICY_114.version} said that {POLICY_113.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {pages ? (
                    <>
                      <ul className="df-bullets">
                        {changes114.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <p className="cl-p">What version {POLICY_113.version} said that {POLICY_112.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {drive ? (
                    <>
                      <ul className="df-bullets">
                        {changes113.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <p className="cl-p">What version {POLICY_112.version} said that {POLICY_111.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  {now ? (
                    <>
                      <ul className="df-bullets">
                        {changes112(STARTS_112).map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <p className="cl-p">What version {POLICY_111.version} said that {POLICY_110.version} didn&apos;t:</p>
                    </>
                  ) : null}
                  <ul className="df-bullets">
                    {changes111(S, rn).map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  <p className="cl-p">What versions {POLICY_19.version} and {POLICY_110.version} said that {PRIVACY_BEFORE} didn&apos;t:</p>
                </>
              ) : null}
              <ul className="df-bullets">
                {[...CHANGES, ...(visitors ? [visitorsChange(full ? undefined : v110)] : []), ...(sow ? [SOW_CHANGE] : [])].map((x) => (
                  <li key={x}>{x}</li>
                ))}
                <li>The steps you take in Merlin, and who sees them. {v19 ? "It is the one part that is also for members who joined before." : "This part is also for members who joined before."}</li>
              </ul>
            </>
          ) : null}
        </>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p className="cl-p">
          Revenue Nomad runs Merlin. For anything about this policy or your data, <ContactLine support={support} subject="Privacy question" />
        </p>
      ),
    },
  ];
  return (
    <LegalShell
      title="Privacy Policy"
      version={own}
      effective={next ? (v19 ? { day: POLICY_19.starts, words: STARTS_19 } : v110 ? { day: POLICY_110.starts, words: STARTS_110 } : v111 ? { day: POLICY_111.starts, words: STARTS_111 } : v112 ? { day: POLICY_112.starts, words: STARTS_112, soon: !started112 } : v113 ? { day: POLICY_113.starts, words: STARTS_113, soon: !policyStarted(undefined, POLICY_113) } : v114 ? { day: POLICY_114.starts, words: STARTS_114, soon: !policyStarted(undefined, POLICY_114) } : v115 ? { day: POLICY_115.starts, words: STARTS_115, soon: !policyStarted(undefined, POLICY_115) } : v116 ? { day: POLICY_116.starts, words: STARTS_116, soon: !policyStarted(undefined, POLICY_116) } : v117 ? { day: POLICY_117.starts, words: STARTS_117, soon: !policyStarted(undefined, POLICY_117) } : { day: POLICY.starts, words: STARTS, soon: !started }) : { day: POLICY.before.effective, words: dayWords(POLICY.before.effective, true) }}
      updated={next ? (v110 || (now && visitors && sitesSaid() && SITES_UPDATED > (v112 ? POLICY_112 : v113 ? POLICY_113 : v114 ? POLICY_114 : v115 ? POLICY_115 : v116 ? POLICY_116 : v117 ? POLICY_117 : POLICY).released) ? { day: SITES_UPDATED, words: dayWords(SITES_UPDATED, true) } : undefined) : { day: PRIVACY_UPDATED, words: PRIVACY_UPDATED_WORDS }}
      note={
        next && v19 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {STARTS_19}, before version {POLICY_110.version} was released on {STARTS_110}. One part came with that version for you
            too, {LOOKED_WHEN}: <a className="cl-line" href="/privacy#visitors">{LOOKED}</a>. {COMES}
          </>
        ) : next && v110 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {STARTS_110}, before version {POLICY_111.version} was released on {STARTS_111}. {COMES}
          </>
        ) : next && v111 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {STARTS_111}, before version {POLICY_112.version} was released on {RELEASED_112}. {COMES}
          </>
        ) : next && v112 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_112}, before version {POLICY_113.version} was released on {RELEASED_113}. If you joined before that, it{" "}
            {started112 ? "started" : "starts"} for you on {STARTS_112}. {SINCE_112}
          </>
        ) : next && v113 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_113}, before version {POLICY_114.version} was released on {RELEASED_114}. If you joined before that, it{" "}
            {policyStarted(undefined, POLICY_113) ? "started" : "starts"} for you on {STARTS_113}. {SINCE}
          </>
        ) : next && v114 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_114}, before version {POLICY_115.version} was released on {RELEASED_115}. If you joined before that, it{" "}
            {policyStarted(undefined, POLICY_114) ? "started" : "starts"} for you on {STARTS_114}. {SINCE_114}
          </>
        ) : next && v115 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_115}, before version {POLICY_116.version} was released on {RELEASED_116}. If you joined before that, it{" "}
            {policyStarted(undefined, POLICY_115) ? "started" : "starts"} for you on {STARTS_115}. {SINCE_115}
          </>
        ) : next && v116 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_116}, before version {POLICY_117.version} was released on {RELEASED_117}. If you joined before that, it{" "}
            {policyStarted(undefined, POLICY_116) ? "started" : "starts"} for you on {STARTS_116}. {SINCE_116}
          </>
        ) : next && v117 ? (
          <>
            This version covers people who agreed to it when they joined Merlin, from {RELEASED_117}, before version {PRIVACY_VERSION} was released on {RELEASED}. If you joined before that, it{" "}
            {policyStarted(undefined, POLICY_117) ? "started" : "starts"} for you on {STARTS_117}. {SINCE_117}
          </>
        ) : next ? (
          <>
            People who join Merlin from {RELEASED} agree to this version as they join. If you joined before that, it {startsForYou}, and you have nothing to agree to. {started ? "Before then" : "Until then"} the version
            you joined with {started ? "covered" : "covers"} you: <a href={`/privacy?v=${POLICY_117.version}`}>version {POLICY_117.version}</a> for people who joined from {RELEASED_117}, <a href={`/privacy?v=${POLICY_116.version}`}>version {POLICY_116.version}</a> for people who joined from {RELEASED_116}, <a href={`/privacy?v=${POLICY_115.version}`}>version {POLICY_115.version}</a> for people who joined that day before version {POLICY_116.version} was out, <a href={`/privacy?v=${POLICY_114.version}`}>version {POLICY_114.version}</a> for people who joined that day before version {POLICY_115.version} was out, <a href={`/privacy?v=${POLICY_113.version}`}>version {POLICY_113.version}</a> for people who joined from {RELEASED_113}, <a href={`/privacy?v=${POLICY_112.version}`}>version {POLICY_112.version}</a> for people who joined that day before version {POLICY_113.version} was out, <a href={`/privacy?v=${POLICY_111.version}`}>version {POLICY_111.version}</a> for people who joined that day before version {POLICY_112.version} was out, <a href={`/privacy?v=${POLICY_110.version}`}>version {POLICY_110.version}</a> for people who joined from {STARTS_110}, <a href={`/privacy?v=${POLICY_19.version}`}>version {POLICY_19.version}</a> for people who joined from {STARTS_19}, and{" "}
            <a href={`/privacy?v=${PRIVACY_BEFORE}`}>version {PRIVACY_BEFORE}</a> for people who joined before that. Version {POLICY_112.version} {started112 ? "started" : "starts"} on {STARTS_112} for everyone who joined before it. <a className="cl-line" href="#steps">The steps you take in Merlin</a>: {STEPS_ALL(STARTS_112)} For people who joined before version {POLICY_19.version}, names in pods and in Merlin&apos;s emails stay off until they turn them on.
          </>
        ) : (
          <>
            This version covers members who joined Merlin before version {POLICY_19.version}, released on {STARTS_19}. <a href="/privacy">Version {PRIVACY_VERSION}</a> {startsForYou}. People
            joining now agree to it.
          </>
        )
      }
      intro={
        <p className="cl-p">
          The short version: {full ? "Merlin never sells what is private to you or a list of people, never lets your data train anyone's models, and never shows" : "Merlin never sells personal data, never uses data to train AI models, and never shows"}{" "}
          {next ? "who you know or your pipeline to anyone else, except that your pods see names of people you know, unless you turn that off." : "your Google data, your network or your pipeline to anyone else."}
        </p>
      }
      parts={parts}
      other={{ href: "/terms", label: "Terms of Service" }}
    />
  );
}
