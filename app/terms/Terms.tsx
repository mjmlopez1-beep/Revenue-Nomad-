/**
 * Merlin's Terms of Service. The paid plans (Pro and Close) are drawn from lib/billing/compare.ts
 * PLANS and PLAN_ROWS, the rows the plans sheet and the landing page read, so the Terms say what
 * each plan really does. The numbers are read from the rules the server runs (lib/billing/rules.ts,
 * lib/tableFields.ts EARN_CAP, lib/proposals SIGN_DAYS and SENDER_DUTY), so the page can't drift from
 * what Merlin does. Cancellation and refunds say only what the billing code does: a paid plan runs to the end
 * of the period paid for, then Free, and Merlin makes no refunds of its own. The governing law is
 * Connecticut's, where Revenue Nomad is registered (GOVERNING_LAW), with disputes in the state and
 * federal courts located in Connecticut.
 */
import { CONFIRM_FIRST, CONFIRM_MONTHS, CONFIRM_WRONG_RULE } from "@/lib/confirmWords";
import { CLOSE_PROPOSALS, EXTEND_DAYS, FREE_SAVED_VIEWS, PACK_PROPOSALS, PAUSE_MONTHS, PRICES, TIER_NAME, TOPUP_CREDITS, TRIAL_LABEL, TRIAL_PROPOSALS } from "@/lib/billing/rules";
import { CLOSE_ADDS, PLAN_ROWS, PRO_LEAVES_OUT, plansShown, proLeavesOut, rowsShown, rowsSoon } from "@/lib/billing/compare";
import { planShow } from "@/lib/soon";
import { TERMS, TERMS_17, dayWords, policyStarted } from "@/lib/policy/core";
import { NAMED_117, SITES_UPDATED, sitesSaid } from "@/lib/policy/visitors";
import { EARN_CAP, OPEN_LINE, REFERRAL_BONUS, TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { FREE_EMAILS_SAY, firstReplyOn } from "@/lib/firstReplyWords";
import { said } from "@/lib/policy/uses";
import { openaiUnlock } from "@/lib/mcp/apps";
import { granolaOn } from "@/lib/granola/types";
import { SENDER_DUTY } from "@/lib/proposals/types";
import { ContactLine, LegalShell, TERMS_EFFECTIVE, TERMS_EFFECTIVE_WORDS, TERMS_VERSION, type Part } from "../legal/LegalShell";
import { EARN_WINDOW, COMPANY_SAY, CONTACT_CONFIRMED_SAY, CONTACT_EARN_SAY, CONTACT_SAY, OTHER_EARN_SAY } from "@/lib/priceWords";

/** Revenue Nomad is registered in Connecticut: its law governs these terms. */
export const GOVERNING_LAW = "the State of Connecticut";
/** Where disputes are heard. */
export const DISPUTE_COURTS = "the state and federal courts located in Connecticut";
/** "Sending for signature, your own templates, Merlin drafting and the pipeline moving to Won when they sign". */
const sayList = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** What Pro leaves out that Close has, in the Terms' words (lib/billing/compare.ts PRO_LEAVES_OUT). */
export const PRO_LEAVES_OUT_SAY = sayList(PRO_LEAVES_OUT.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)));

/** What Free gets in Slack (RN_FREE_SLACK), new in 1.7: said until 1.7 starts, as its notice, and from then only while the switch is on. */
export const FREE_SLACK_TERMS = "In Slack, one company a day with its name hidden, and the new open roles each week.";

/** Visitors+ (RN_LOOK_PLUS), new in 1.8, in the owner's own words (Dec 31, 2026). Said whether it is on or not: paid plans apply only while Merlin offers them. */
export const VISITORS_PLUS_TERMS = "Visitors+ shows you up to 500 company names a month in Visitors for $35 a month. Pro's 75 names are part of the 500. Visitors+ is a separate subscription. It renews each month until you cancel it in Plan and billing. It needs a paid Pro plan and ends when Pro ends.";
/** What 1.8 says that 1.7 didn't, a sentence each. */
export const TERMS_CHANGES_18 = [NAMED_117, "Visitors+ is a new subscription: up to 500 company names a month in Visitors for $35 a month."] as const;

/** A paid plan in the Terms: its price and line from PLANS, and its column of PLAN_ROWS. */
function PaidPlan({ k }: { k: "pro" | "close" }) {
  // As shown now (lib/soon.ts planShow): while Close is hidden there is no Close here, and Pro has what Close had that is live.
  const plans = plansShown();
  const p = plans.find((x) => x.key === k);
  if (!p) return null;
  const col = plans.indexOf(p) + 1;
  const leaves = proLeavesOut();
  const closeAdds = rowsSoon(PLAN_ROWS).filter((r) => r[2] !== r[3] && r[3] !== "Coming soon");
  return (
    <li data-terms-plan={k}>
      <h3 className="df-h3">{p.name}</h3>
      <p>
        ${p.month} a month or ${p.year} a year. {p.line}
      </p>
      <ul className="df-bullets">
        {rowsShown(PLAN_ROWS).map((r) => (
          <li key={r[0]}>
            {r[0]}: {r[col]}.
          </li>
        ))}
      </ul>
      {k === "pro" ? (
        leaves.length ? (
          <p>
            {!planShow().soon.length ? PRO_LEAVES_OUT_SAY : sayList(leaves.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)))} are not on {TIER_NAME.pro}. They are on {TIER_NAME.close}.
          </p>
        ) : null
      ) : (
        <p>
          What {TIER_NAME.close} adds to {TIER_NAME.pro}: {(planShow().soon.length ? closeAdds : CLOSE_ADDS).map(([what]) => what.toLowerCase()).join("; ")}.
        </p>
      )}
    </li>
  );
}

/** How long a signing link works (lib/proposals/store.ts SIGN_DAYS; that module reads the server's state, so the number is repeated here and checked by scripts/test-legal.mts). */
export const SIGN_LINK_DAYS = 30;

/** `v17`: version 1.7 as it was published, for members until 1.8 starts for them. */
export function TermsView({ support, starter, v17 = false }: { support: string | null; starter: number; v17?: boolean }) {
  const law = GOVERNING_LAW;
  const s = said();
  const parts: Part[] = [
    {
      id: "agree",
      title: "These terms",
      body: (
        <>
          <p className="cl-p">
            These terms are an agreement between you and Revenue Nomad, which runs Merlin at merlin.revenuenomad.com. By creating an account or using Merlin, you agree to
            them. If you use Merlin for a company, you agree for that company too.
          </p>
          <p className="cl-p">
            Merlin is for professionals, for business use. You must be at least 18. Our <a href="/privacy">Privacy Policy</a> says how we handle personal data and is part of
            these terms.
          </p>
        </>
      ),
    },
    {
      id: "service",
      title: "The service",
      body: (
        <p className="cl-p">
          Merlin is a data exchange for fractional operators. Members share what they know about fractional work, such as which companies hired fractionals, for which seat,
          who held it and what it paid, and earn credits for it. They spend credits to see what other members and Revenue Nomad added. Merlin also shows open fractional
          roles, company facts from public sources, and, for each member, their own network, pipeline and proposals. We may change, add or remove features over time.
        </p>
      ),
    },
    {
      id: "plans",
      title: "Plans and credits",
      body: (
        <>
          <ul className="df-list">
            <li>
              <h3 className="df-h3">Free</h3>
              <p>
                {starter} credits to start. You earn {CONTACT_EARN_SAY} for each missing email or phone number you add (and {CONTACT_CONFIRMED_SAY}, once, when another member confirms it), {OTHER_EARN_SAY} for any other missing fact, and 1 for confirming a fact another member added (the first {CONFIRM_FIRST} members for a new fact, then 1 member every {CONFIRM_MONTHS} months once it is verified), up to {EARN_CAP} {EARN_WINDOW}. {CONFIRM_WRONG_RULE} {FREE_SAVED_VIEWS} saved view with the weekly email, the
                median rates in the benchmarks.{planShow().freeSlack || !policyStarted(undefined, TERMS_17) ? ` ${FREE_SLACK_TERMS}` : ""} Agent access, connecting your own assistant to Merlin, is not included: it is on {planShow().closeHidden ? TIER_NAME.pro : `${TIER_NAME.pro} and ${TIER_NAME.close}`}.
              </p>
            </li>
            <li>
              <h3 className="df-h3">Trial</h3>
              <p>
                A {TRIAL_LABEL} when you finish onboarding, with no card: everything in {planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close} while it runs, with up to {TRIAL_OPENS_DAILY} companies a day opened in full. It may run {EXTEND_DAYS} days longer, once. When it
                ends you are on Free, and nothing is charged unless you chose {planShow().closeHidden ? TIER_NAME.pro : `${TIER_NAME.pro} or ${TIER_NAME.close}`}.
              </p>
            </li>
            <PaidPlan k="pro" />
            <PaidPlan k="close" />
            <li>
              <h3 className="df-h3">Top-up</h3>
              <p>
                ${PRICES.topup} for {TOPUP_CREDITS} credits, once, on any plan.
              </p>
            </li>
            {!v17 && (
              <li data-terms-visitors-plus>
                <h3 className="df-h3">Visitors+</h3>
                <p>{VISITORS_PLUS_TERMS}</p>
              </li>
            )}
            {!planShow().closeHidden && (
              <li>
                <h3 className="df-h3">Proposal pack</h3>
                <p>
                  {TIER_NAME.close} includes {CLOSE_PROPOSALS} new proposals drafted by Merlin each calendar month (UTC), and a trial includes {TRIAL_PROPOSALS}. Edits and changes don&apos;t count. A pack adds {PACK_PROPOSALS} more for ${PRICES.aiPack}, once, on {TIER_NAME.close} or a trial. Pack proposals don&apos;t expire and are used after the month&apos;s.
                </p>
              </li>
            )}
          </ul>
          <p className="cl-p">
            {OPEN_LINE} On every plan, a person&apos;s email or phone number costs {CONTACT_SAY}{`, once their company is open to you.${firstReplyOn() ? ` ${FREE_EMAILS_SAY}` : ""} On Free, opening a company costs `}{COMPANY_SAY} and shows everything on it but rates, emails and phone numbers. When a trial ends without a paid plan, or a paid plan
            ends, the companies it opened lock again, except ones you paid credits for, added to or held a seat at. On Free a company where you know someone on Merlin&apos;s record, or where a
            fractional you are connected with on Merlin worked, is open with no credit while that stays true. Merlin shows the cost before you spend. Credits are a way to use Merlin. They have no cash value,
            and can&apos;t be sold, transferred or exchanged for money. Credits you earned for a fact that turns out not to be true, or that you take back, can be taken back.
            Invite credits ({REFERRAL_BONUS} each) are paid as Merlin describes when you invite someone.
          </p>
          <p className="cl-p">
            Paid plans and trials apply only while we offer them. Prices may change. We will tell you before a new price applies to your plan.
          </p>
        </>
      ),
    },
    {
      id: "paid",
      title: "Paid plans and cancellation",
      body: (
        <ul className="df-bullets">
          <li>Stripe takes the payment. A paid plan ({TIER_NAME.pro} or {TIER_NAME.close}) renews by itself each month or each year, until you cancel.</li>
          <li>You can cancel at any time in Plan and billing. Your plan carries on to the end of the period you paid for, then you are on Free. Nothing more is charged.</li>
          <li>If you chose a paid plan during your trial, nothing is charged until the trial ends. Cancel before then and nothing is charged.</li>
          <li>You can pause your plan for {PAUSE_MONTHS} month: Free with no charge, then your plan comes back by itself.</li>
          <li>Invoices and your card are in Stripe&apos;s billing portal, from Plan and billing.</li>
          <li>Payments are not refunded, in full or in part, except where the law requires it.</li>
          <li>Credits you hold stay on your account when you move to Free. Top-up credits don&apos;t expire.</li>
        </ul>
      ),
    },
    {
      id: "contributions",
      title: "What you add",
      body: (
        <>
          <p className="cl-p">
            Merlin works because members give to get. When you add a fact, such as a company, a seat, a person, a rate or why a company hired, you keep any rights you have in
            it. You give Revenue Nomad a worldwide, non-exclusive, royalty-free, lasting licence to store, use, copy, correct, combine, show and share it as part of Merlin,
            including to other members for credits, and to keep using it after you leave.
          </p>
          <p className="cl-p">You confirm that what you add:</p>
          <ul className="df-bullets">
            <li>is true, to the best of your knowledge;</li>
            <li>is yours to share: not confidential, not covered by a non-disclosure agreement, and not something a client or employer asked you to keep private;</li>
            <li>breaks no law and no one else&apos;s rights, including privacy rights.</li>
          </ul>
          <p className="cl-p">
            We may check, correct, hide or remove anything added to Merlin, and take back the credits it earned, for example when it is wrong, duplicated, or someone asked to
            be removed.
          </p>
        </>
      ),
    },
    {
      id: "use",
      title: "Acceptable use",
      body: (
        <>
          <p className="cl-p">You agree not to:</p>
          <ul className="df-bullets">
            <li>scrape, crawl or bulk-copy Merlin, or collect its data by automated means, other than through the connector within its limits;</li>
            <li>resell, publish or give away Merlin&apos;s data, or use it to build a competing database or service;</li>
            <li>get around the locks, credits, limits or security, share your sign-in link, or open more than one account;</li>
            <li>harass, threaten or mislead anyone, or pretend to be someone else;</li>
            <li>send spam, or outreach that breaks anti-spam or privacy law, such as the CAN-SPAM Act. Honour every request to stop, and say who you are;</li>
            <li>use what you see on Merlin to decide on someone&apos;s employment, credit, insurance or housing;</li>
            {sitesSaid() ? <li>put Merlin&apos;s line for {v17 ? "Who's looking" : "Visitors"} on a website that isn&apos;t yours. Add only a website that is yours, and say on its privacy page what the line does;</li> : null}
            <li>add anything false, unlawful or that you aren&apos;t allowed to share.</li>
          </ul>
          <p className="cl-p">Outreach you send from what you find on Merlin is yours. You are responsible for following the law that applies to it.</p>
        </>
      ),
    },
    {
      id: "data",
      title: "The data is as is",
      body: (
        <>
          <p className="cl-p">
            Merlin&apos;s data comes from members, public company websites, public job listings and other public sources. It can be wrong, out of date or incomplete. We
            don&apos;t promise that any fact, rate, name or role is right.
          </p>
          <ul className="df-bullets">
            <li>A likely email is a guess from the pattern other emails at the company follow. It is never checked.</li>
            <li>Rates are what members reported or a posting gave. They are not offers.</li>
            <li>Crystal Ball&apos;s likelihood is an estimate, not a promise that a company will hire.</li>
          </ul>
          <p className="cl-p">Check what matters before you rely on it.</p>
        </>
      ),
    },
    {
      id: "connector",
      title: "The connector and your AI assistant",
      body: (
        <p className="cl-p">
          You can add Merlin to your own AI assistant with Merlin&apos;s connector. Your assistant then acts as you, with your plan, locks and credits. Merlin&apos;s tools say
          what a credit opens and ask before spending one.{openaiUnlock() ? "" : " ChatGPT can't spend them."} You are responsible for what you ask your assistant to do, and for your own terms with its provider. Merlin
          doesn&apos;t control the assistant or what its provider does with the answers. You can disconnect an assistant at any time in Your credits, under Connected apps.
        </p>
      ),
    },
    {
      id: "connections",
      title: "Google, your connections file and other connections",
      body: (
        <p className="cl-p">
          Connecting Google, uploading a connections file, or adding Slack or a webhook is optional. What Merlin reads, keeps and never does with them is in the{" "}
          <a href="/privacy">Privacy Policy</a>. Upload only your own export. You can disconnect or delete each one at any time.
        </p>
      ),
    },
    {
      id: "proposals",
      title: "Proposals and e-signature",
      body: (
        <>
          <p className="cl-p">
            Merlin helps you write a proposal and send it to your client to sign online. When your client signs, Merlin records their consent, their typed name, the email code
            they confirmed, the time, their IP address and device, and a fingerprint of the exact document, and keeps the signed copy and its audit trail for you both.
            Signing links work for {SIGN_LINK_DAYS} days unless you pick another length when you send (14, 60 or 90 days, or no end date). On {planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close} you
            can also sign a proposal yourself, as it goes out or after your client signs, with a signature you save once; only you can apply it. Your client can ask you a
            question from their page (it comes to you by email, and you reply by email) or pass the proposal to someone else at their company to sign.
          </p>
          <p className="cl-p">
            On {planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close} you can give your client up to three options, and add-ons, to pick from: the option and add-ons they pick are part of what they sign. Once
            it is signed, Merlin makes a PDF of it as signed with its audit trail, seals it (a SHA-256 fingerprint of the file, signed with Merlin&#39;s own key and printed
            on its last page) and emails it to you both. Anyone can check a copy at /check: Merlin reads the file there only to compare its fingerprint, and doesn&#39;t keep it.
            The seal shows whether a copy is the one signed; it is not a certificate-based signature inside the PDF.
          </p>
          <p className="cl-p">
            On {planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close}, Merlin shows you when your client opens a proposal or document you sent, how many people read it, how long they spend on each section
            and price, and which option they pick, and tells your client so on the page. Once it is signed only a download of the signed PDF is counted, and that page
            says so too. Merlin reminds the person who signs, by email on your behalf, 2 days after you send it if it isn&#39;t opened, 7 days after if it isn&#39;t
            signed, and 2 days before the link closes (never for a link with no end date). You can turn each reminder off as you send and afterwards, and they stop
            when it is signed, declined or withdrawn. Merlin also reminds you 30 days before a signed term ends.
          </p>
          <p className="cl-p">
            You can also upload a contract as a PDF and send it for signature: on {planShow().closeHidden ? TIER_NAME.pro : TIER_NAME.close}, Merlin reads it to find where everyone signs and places the fields
            for you to check. When you sign a document yourself, your saved signature can go on in one click. Check the fields, the signers and the order before you
            send; you are responsible for them.
          </p>
          <p className="cl-p">
            Merlin&#39;s own drafting and changes to a proposal are written by an AI service, Anthropic, through its API, from what you give Merlin for that request
            (see the <a href="/privacy">Privacy Policy</a>). A draft can be wrong: read it, and settle every blank, before you send it. If you connect
            Granola, Merlin reads a call&#39;s transcript from your Granola when you pick that call to draft from{s.proposals2 ? ", or ahead of that for your 3 newest calls" : ""}
            {s.calls ? ", and, if you turn on a call workflow, for each new call with someone from outside your company" : ""}. Merlin doesn&#39;t keep the transcript; you
            are responsible for having the right to use that recording.{granolaOn() ? "" : " Granola on Merlin is off until Revenue Nomad switches it on."}
          </p>
          <p className="cl-p">Before you send, you confirm what Merlin asks of every sender:</p>
          <p className="lg-key">{SENDER_DUTY}</p>
          <p className="cl-p">
            You are responsible for whether a document suits electronic signature, for its content, and for following the law where you and your client are. The templates are
            a starting point, not legal advice. Revenue Nomad is not a party to the agreement between you and your client.
          </p>
          <p className="cl-p">
            You are responsible for the case studies and pages you share or publish from Merlin: that what they say is true, and that you may show the client&apos;s name, logo and words.
          </p>
        </>
      ),
    },
    {
      id: "account",
      title: "Your account",
      body: (
        <ul className="df-bullets">
          <li>Your sign-in link is personal. Keep it to yourself. If you think someone else has it, sign out other devices in Your credits.</li>
          <li>You are responsible for what is done with your account.</li>
          <li>Messages to other members must be about fractional work and respectful. A member can block you or report a message.</li>
        </ul>
      ),
    },
    {
      id: "ending",
      title: "Ending",
      body: (
        <>
          <p className="cl-p">
            You can stop using Merlin at any time. Close my account, on Your credits, closes your account at once: you are signed out, you leave Peers and the
            Fractionals directory, and Merlin stops emailing you. For 30 days you can bring it back with the link Merlin emails you when it closes, or by writing to Revenue Nomad,
            and so can Revenue Nomad. After 30 days Merlin deletes your personal data, and the account can&apos;t come back. A paid plan stops renewing when the account closes.
            You can also ask Revenue Nomad to close it: <ContactLine support={support} subject="Close my Merlin account" />
          </p>
          <p className="cl-p">
            We may suspend or close an account that breaks these terms, puts members or Merlin at risk, or that the law requires us to. We may also stop offering Merlin, and
            will tell members first. When an account closes, its credits end with it. What you added to the exchange stays, under the licence above, with your name
            taken off once your personal data is deleted.
          </p>
        </>
      ),
    },
    {
      id: "ours",
      title: "What is ours",
      body: (
        <p className="cl-p">
          Merlin&apos;s software, design, name and the database as a whole belong to Revenue Nomad. These terms let you use Merlin. They don&apos;t give you any other right in
          it.
        </p>
      ),
    },
    {
      id: "disclaimers",
      title: "Disclaimers",
      body: (
        <p className="cl-p">
          Merlin is provided as is and as available. To the extent the law allows, we give no warranties of any kind, including that Merlin is accurate, fit for a purpose,
          uninterrupted or free of errors. Nothing on Merlin is legal, financial or tax advice.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Limitation of liability",
      body: (
        <>
          <p className="cl-p">
            To the extent the law allows, Revenue Nomad is not liable for any indirect, incidental, special or consequential loss, or for lost profits, revenue, clients or
            data, arising from Merlin or these terms.
          </p>
          <p className="cl-p">
            Our total liability for any claim about Merlin or these terms is limited to the greater of what you paid us for Merlin in the 12 months before the claim, or $100.
          </p>
          <p className="cl-p">
            You agree to cover Revenue Nomad for claims by others that come from what you added to Merlin, the outreach you sent, or your breaking these terms.
          </p>
        </>
      ),
    },
    {
      id: "law",
      title: "Governing law",
      body: (
        <p className="cl-p">
          These terms are governed by the laws of {law}, without regard to its conflict of law rules. Any dispute will be heard in {DISPUTE_COURTS}, unless the law
          where you live says otherwise.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: (
        <>
          <p className="cl-p">
            When these terms change, we update the effective date and version at the top. If a change matters, we post the new version here and in Settings, with the day it starts, before it takes effect.
            Using Merlin after that means you accept the new terms.
          </p>
          {!v17 && (
            <>
              <p className="cl-p">
                What version {TERMS.version} says that <a href={`/terms?v=${TERMS_17.version}`}>{TERMS_17.version}</a> didn&apos;t:
              </p>
              <ul className="df-bullets">
                {TERMS_CHANGES_18.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
        </>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p className="cl-p">
          Revenue Nomad runs Merlin. For anything about these terms, <ContactLine support={support} subject="Merlin's terms" />
        </p>
      ),
    },
  ];
  return (
    <LegalShell
      title="Terms of Service"
      version={v17 ? TERMS_17.version : TERMS_VERSION}
      effective={v17 ? { day: TERMS_17.starts, words: dayWords(TERMS_17.starts, true), soon: !policyStarted(undefined, TERMS_17) } : { day: TERMS_EFFECTIVE, words: TERMS_EFFECTIVE_WORDS, soon: !policyStarted(undefined, TERMS) }}
      note={
        v17 ? (
          <>
            This version {policyStarted(undefined, TERMS) ? "covered" : "covers"} members who joined before version {TERMS.version}, until that one {policyStarted(undefined, TERMS) ? "started" : "starts"} for them on {TERMS_EFFECTIVE_WORDS}. <a href="/terms">Version {TERMS.version}</a> says what is new under &quot;Changes to these terms&quot;.
          </>
        ) : policyStarted(undefined, TERMS) ? undefined : (
          <>
            People who join Merlin from {dayWords(TERMS.released, true)} agree to this version as they join. If you joined before that, it starts for you on {TERMS_EFFECTIVE_WORDS}, and <a href={`/terms?v=${TERMS_17.version}`}>version {TERMS_17.version}</a> covers you until then.
          </>
        )
      }
      updated={sitesSaid() && SITES_UPDATED > (v17 ? TERMS_17 : TERMS).released ? { day: SITES_UPDATED, words: dayWords(SITES_UPDATED, true) } : undefined}
      intro={
        <p className="cl-p">
          The short version: add only what you are allowed to share, use the data fairly and lawfully, check what matters before you rely on it, and cancel a paid plan whenever you
          like.
        </p>
      }
      parts={parts}
      other={{ href: "/privacy", label: "Privacy Policy" }}
    />
  );
}
