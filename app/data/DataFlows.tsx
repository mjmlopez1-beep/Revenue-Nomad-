/**
 * Where Merlin's data goes: a plain answer, from the code, to where data leaves Merlin's server,
 * whether any of it trains an AI model, what each outside service receives, and who can switch
 * each part off. Public, no account needed. The same content, with notes for the owner, is in
 * docs/data-flows.md: keep the two in step. Phone first. Its styles are imported by page.tsx.
 */
import { Fragment } from "react";
import { POD_BEFORE, POD_SEES } from "@/lib/pods/core";
import { DRIVE_OFF_116 } from "@/lib/policy/google116";
import { GRANOLA } from "@/lib/externalSteps";
import { visitorsInPolicy, visitorsServices } from "@/lib/policy/visitors";
import { ASSISTANT, COUNTED_118, HISTORY_118, FIRECRAWL_PEOPLE, PAGES_114, PAGES_GET, PASTED_116, PEOPLE, PULSE_MAIL, VISITS_116, VISITS_WHEN, brandLine, caseLink, evidenceMore, fathomGets, granolaGets, lookMore, said, comingRows, factsRead, POD_DOES, chatgptLess, MONEY_NOTES, MONEY_WHEN, CASES_WHEN, CASE_PAGE_WHEN, CLIENTS_ADDED, DRIVE, DRIVE_ALSO, DRIVE_WHEN, EVIDENCE, FIND_KEEPS, MONEY_SETUP } from "@/lib/policy/uses";
import { SELLS2_SAYS } from "@/lib/sells2/start";
import { Brand } from "../ui/shared";
import { DISCLOSURE_LONG, disclosureText, signedDisclosureText } from "@/lib/close/types";

type Service = { who: string; gets: string; why: string; when?: string };

/** Every outside service Merlin's server talks to. */
const SERVICES: Service[] = [
  {
    who: "Company websites",
    gets: "A request from Merlin's server for public pages: a company's homepage, its pricing and industries or customers pages, its team or leadership pages, its careers page, its icon, and a website a member pastes into the Add form. No member data goes with it.",
    why: `About texts, how a company sells (who it sells to, its customer size, business model and sales motion, as its own pages say it), who leads each function and the company (their name and title as the company prints them, kept only for companies with a US headquarters, and never for a person in California), open roles, a company's icon, and finding a company's website. Merlin also reads the email addresses that fractionals publish on their own business websites, US only and never for a person in California, to invite them to join Merlin or claim their seats, and to show members, who open one with credits. What a member's own email finder finds shows to that member only. Anyone can remove their name and email at /remove. Page reads check robots.txt first. ${HISTORY_118}`,
  },
  {
    who: "Job boards and applicant tracking systems",
    gets: "Requests for public job listings: fractionaljobs.io, findfractionaljobs.com, Remotive, Remote OK, We Work Remotely, and the public job feeds of Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio, Breezy HR and Teamtailor. For a company on Merlin, the board name Merlin tries for it, made from its website or name. freehire.me's job API only when its key is set. When the wider job search is on: the feeds of JazzHR, Pinpoint, BambooHR and Rippling, and, through Firecrawl, which carries the request, searches of Hirebase and Indeed by job title in the United States, and a public job page that turns Merlin's own reader away. No member data.",
    why: "The weekly scan of open fractional roles, and checking whether a role is still open.",
  },
  {
    who: "SEC EDGAR (sec.gov)",
    gets: "Requests for the day's Form D filings, with a User-Agent that names Merlin and a contact address. No member data.",
    why: "For funding events and to find new companies to add to Merlin.",
  },
  {
    who: "Google",
    gets: "Only for a member who connects Google: their sign-in and Merlin's read requests, sent with that member's own token. Merlin asks for calendar events without their title, description, location or attachments, for contacts' names, email addresses, companies and titles, and, if the member adds Gmail, only the From, To, Cc and Date headers. Never a subject, a snippet or an email's text. Once Google Drive is on Merlin, also Merlin's requests for the files a member picks there.",
    why: "To show that member their own network inside Merlin, and to find their clients in the files they pick.",
    when: "Only for members who connect Google.",
  },
  {
    who: "Granola",
    // Filled as it is shown, by the switches (listed).
    gets: "",
    why: "Starting a proposal from a call the member recorded in Granola, and the member's call workflows.",
    when: "Only for members who connect Granola.",
  },
  {
    who: "Clay",
    gets: "Only for a member who connects their own Clay account on Integrations (Clay's sign-in, OAuth with PKCE, to Clay's MCP server at api.clay.com), and only when that member taps Enrich with Clay on one person's missing email, or a workflow they made live finds their email with My Clay: that person's full name and their company's website domain, one person per request, with the member's own access. Clay looks the person up and answers with the email it found, paid with the member's Clay credits; when Clay finds more than one person by that name, Merlin says so and looks no further. Never sent: a person in California, outside the United States, or who asked to be removed. Merlin keeps the member's tokens encrypted, and what their Clay found as that member's private contact data until they add it: shown only to them and used in their own drafts, workflows and invites. Only when the member taps Add to Merlin does it go into the exchange, as a fact they added that earns a credit like any other. Members can't export it.",
    why: "Finding a missing work email for one person with the member's own Clay, without leaving Merlin.",
    when: "Only for members who connect their own Clay, and only at the member's tap or in their live workflow.",
  },
  {
    who: "Fathom",
    gets: "",
    why: "Building what the member agreed on a call, as drafts for them.",
    when: "Only for members who connect Fathom.",
  },
  {
    who: "Anthropic",
    gets: "Only after a member says yes to that use: the words that one request needs. Each use is listed at the top of this page.",
    why: "Writing a draft, or reading a text, that the member asked for.",
    when: "Only for members who said yes. They can take it back in Settings, under Privacy.",
  },
  { ...FIRECRAWL_PEOPLE, when: "Never with anything from a member's account." },
  {
    who: "Resend (email)",
    gets: "Each email Merlin sends: the address, the subject and the text. Sign-in links and codes, a note that a member wrote to you with the first 200 characters of their message, a lead or a team-up a fellow fractional sent you through Peers with their note, the weekly email, Crystal Ball emails, plan notices, proposals and their reminders to the person who signs, and proposal alerts to the member who sent it. For a member who joined with version 1.9 of the Privacy Policy or a later one, that includes names from the connections file they upload and, with their yes, from their Google contacts, in emails sent only to them.",
    why: "Sending Merlin's email.",
  },
  {
    who: "Stripe (payments)",
    gets: "At checkout: the member's email address, an opaque reference that is not their name or id, and the plan. Card details go to Stripe directly. Merlin never sees them.",
    why: "Taking payment for Pro, Ultra and credit top-ups.",
  },
  {
    who: "Slack, and webhooks a member adds",
    gets: "The alerts that member turned on: new roles, messages, seats, Crystal Ball and their proposal alerts (opened, a new reader, time to follow up, signed, renewal), with the companies that member can see and links back to Merlin. Company icons in Slack come from Merlin's own address.",
    why: "Alerts where the member asked for them.",
    when: "Only for members who connect Slack or add a webhook.",
  },
  {
    who: "Backup storage",
    gets: "Copies of Merlin's data file and of the files members upload, such as signed proposals, in a private storage bucket Revenue Nomad controls. Copies are deleted after 30 days, and a deleted account's files at once.",
    why: "Restoring Merlin if its server's disk is lost.",
  },
  {
    who: "Railway (hosting)",
    gets: "Merlin's server and its data run on Railway.",
    why: "Hosting.",
  },
  {
    who: "Claude, ChatGPT or another app a member connects",
    gets: "Merlin's answers to that member's own app, only what Merlin's tools return to that member. When an app first connects, Merlin reads the app's own public sign-in details from its address.",
    why: "Using Merlin from Claude or ChatGPT.",
    when: "Only for members who add the connector.",
  },
];

/** Approve and send (lib/send, RN_SEND): what Google gets and why, added to Google's row while it is on. */
const SEND_GETS =
  " With Approve and send on, only after a member taps Approve and send the first time, beside a line that says what it does, and says yes at Google: permission to send email from their Gmail (gmail.send). Merlin then sends each note the member approved, as they read it, from their own Gmail. For a member who also let Merlin read Gmail headers, it asks for the Message-ID of the note it sent and the From line and time of later messages in that thread, to hold a follow-up back when someone replied. Never a message's subject, snippet or text.";
const SEND_WHY = " And to send the notes that member approves, from their own Gmail. Merlin sends only what the member approves.";
/** The Revenue Nomad link (lib/rnlink, RN_PLATFORM): listed while it is on. */
const RN_SERVICE: Service = {
  who: "Revenue Nomad's profile service",
  gets: "The email address the member signs in with, and nothing else. Merlin keeps a copy of what it uses from the answer: past clients with role and dates, function, one line, industries, hourly rate, availability, badge and score, and the link to the profile page. The copy is replaced at the next lookup, and deleted 30 days after the last one if the member adds nothing from it, or else with the account.",
  why: "To find the member's own Revenue Nomad profile, so they can add it to Merlin.",
  when: "During set-up and on later visits, before the member taps anything, at most about once a week unless they ask sooner. For a member who joined before version 1.9 of the Privacy Policy: only when they tap Find my profile.",
};
/** Since Privacy 1.16 (lib/policy/uses.ts PASTED_116), said before RN_PROFILE_LINK is on. */
const RN_PAGE: Service = {
  who: "revenuenomad.com, your profile page",
  gets: PASTED_116.join(" "),
  why: "To list your past clients in set-up, for you to check.",
  when: "Only when you paste the link in set-up.",
};
const servicesFor = (send: boolean, rn: boolean) => [...googleSend(send), ...(rn ? [RN_SERVICE] : []), RN_PAGE];
/** Fathom only while members can connect it (RN_FATHOM). */
const listed = () => {
  const S = said();
  const calls: Record<string, string> = { Granola: `${granolaGets(S)} With Connect Granola you sign in at Granola and say yes there; or you paste your own Granola API key. Merlin keeps the access and refresh tokens, or the key, encrypted.`, Fathom: fathomGets(S) };
  return [...SERVICES.map((x) => (/^Resend/.test(x.who) ? { ...x, gets: x.gets + PAGES_GET.resend } : /^Slack/.test(x.who) ? { ...x, gets: x.gets + PAGES_GET.slack } : x)), ...PAGES_GET.rows].filter((x) => x.who !== "Fathom" || S.fathom).map((x) => (calls[x.who] ? { ...x, gets: calls[x.who] } : x.who === "Company websites" && factsRead(S).length ? { ...x, why: x.why.replace(" open roles,", ` ${factsRead(S).join(", ")}, open roles,`) } : x));
};
const googleSend = (send: boolean): Service[] => [
  ...(send ? listed().map((x) => (x.who === "Google" ? { ...x, gets: x.gets + SEND_GETS, why: x.why + SEND_WHY } : x)) : listed()),
  // Since Privacy 1.10 (lib/policy/visitors.ts), once it is out.
  ...(visitorsInPolicy() ? visitorsServices(undefined, true) : []),
  ...comingRows(said()),
];

export function DataFlows({ send = false, pods = false, rn = false, warm2 = false, sow = false }: { /** Merlin reads SOWs (lib/moneySow, RN_MONEY_SOW). */ sow?: boolean; /** Go deeper on Warm paths is on (RN_WARM2). */ warm2?: boolean; /** Approve and send is on (lib/send sendOn). */ send?: boolean; /** Pods are on (lib/pods/core.ts). */ pods?: boolean; /** The Revenue Nomad link is on (lib/rnlink). */ rn?: boolean } = {}) {
  /** The one way another member sees anything of who a member knows. */
  const inPod = pods ? ` The one exception is pods. ${POD_SEES} ${POD_BEFORE}` : "";
  const S = said();
  return (
    <div className="cl">
      <header className="cl-top">
        <a className="cl-brand" href="/" aria-label="Merlin, by Revenue Nomad">
          <Brand dark size={36} />
        </a>
      </header>
      <main className="cl-main df-main">
        <article className="cl-card df-card">
          <h1 className="cl-h">Where your data goes</h1>
          <p className="cl-p">
            Merlin is run by Revenue Nomad. This page says what leaves Merlin&apos;s server, where it goes and why, and who can switch each part off. It describes exactly what
            Merlin does today.
          </p>

          <section className="df-sec" aria-labelledby="df-ai">
            <h2 className="df-h" id="df-ai">
              What Anthropic writes and reads for Merlin
            </h2>
            <p className="cl-p">
              {S.sells2 ? "For members, Merlin sends words to Anthropic only when one of them asks it to draft" : "Merlin sends words to Anthropic only when a member asks it to draft"} or read something for them, and each use is off until the member says yes: drafting or changing a
              proposal, {S.proposals2 ? "learning a template from a past proposal, " : ""}reading a call for a proposal or a call workflow, drafting a message reply, writing an Evidence Bank case{sow ? ", reading an SOW the member adds in Money" : ""}, and a workflow step the member adds that writes or sorts. The text for that one request goes to Anthropic&apos;s API. Merlin keeps what it drafted,
              never the transcript, file or conversation it was given, and Anthropic does not use it for training. A member can take each yes back in Settings, under Privacy.
            </p>
            <p className="cl-p">
              For a proposal, that request holds the call&apos;s transcript or notes (pasted or picked from Granola), the template, the company&apos;s facts the member can see, the
              rate range, their name, title and writing voice, who signs, and the case studies on it.{S.proposals2 ? " To learn a template, it holds the words of the past proposal and its agreement, or the PDF itself." : ""} For a message reply, it holds that one conversation&apos;s messages, what it is about as the member sees it (a
              company still locked for them is never named) and their writing voice; the draft comes back to their message box. Otherwise &quot;Draft with Merlin&quot; fills the box
              from a template in the member&apos;s voice, and nothing goes to Anthropic. An unsent draft stays in the member&apos;s own browser.
            </p>
            {S.sells2 && <p className="cl-p">{SELLS2_SAYS.data}</p>}
            {sow && (
              <p className="cl-p">
                For an SOW, that request holds the words of the file and nothing else: not the file, not its name, and nothing from the member&apos;s account. Merlin takes the words out of the PDF or Word file on its own
                server first. Every price, date and notice that comes back is looked up in the file, and what isn&apos;t written there is asked, never filled in. A member who says no can still
                add an SOW: Merlin reads it by its own rules on its own server, and asks about more of it.
              </p>
            )}
            <p className="cl-p">
              For Google Drive: {DRIVE.sends} {DRIVE_ALSO.yes} {DRIVE_WHEN}
            </p>
            <p className="cl-p">
              To count each member&apos;s new proposals and keep drafting within fair limits, Merlin keeps for each draft only numbers: which proposal it was for and how much it
              used, never a word of the call or the draft. You see how many new proposals you have left this month in Plan and billing.
            </p>
            <p className="cl-p">
              A member can also connect Merlin to Claude, ChatGPT or another app of their own. It then asks Merlin&apos;s tools as that member, and gets only what those tools return to that member:
              what they would see in Merlin, with the same locks and credits. That happens under the member&apos;s own account there.
            </p>
            <ul className="df-bullets">
              <li>{ASSISTANT.reads(sow)}</li>
              <li>{ASSISTANT.writes(sow)}</li>
              <li>{ASSISTANT.asks}</li>
              <li>{chatgptLess()}</li>
              <li>{ASSISTANT.log}</li>
            </ul>
          </section>

          <section className="df-sec" aria-labelledby="df-train">
            <h2 className="df-h" id="df-train">
              Does any of it train someone&apos;s model?
            </h2>
            <p className="cl-p">No. Text Merlin sends to Anthropic&apos;s API for a draft{sow || S.sells2 ? " or a reading" : ""} is not used to train its models, and Merlin sends nothing to any other company like it.</p>
            <p className="cl-p">
              Google user data is used under the Google API Services User Data Policy, including its Limited Use requirements. It is never sold, never used for ads and
              never used to train AI models. Apart from the files a member picks in Google Drive, it is used only to show a member their own network, on Merlin and in Merlin&apos;s emails to that member alone, and is
              never shown to another member or an admin.{inPod} Merlin never reads
              an email&apos;s text or subject, or a meeting&apos;s title.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-who">
            <h2 className="df-h" id="df-who">
              Who receives what
            </h2>
            <p className="cl-p">
              Your browser only talks to Merlin. The app loads no outside scripts, fonts, trackers or icons. {DRIVE_ALSO.page} {DRIVE_WHEN} Company icons are read by Merlin&apos;s server from each
              company&apos;s own website and sent from Merlin&apos;s own address.
            </p>
            <ul className="df-list">
              {servicesFor(send, rn).map((s) => (
                <li key={s.who}>
                  <h3 className="df-h3">{s.who}</h3>
                  <p>
                    <strong>Gets:</strong> {s.gets}
                  </p>
                  <p>
                    <strong>Why:</strong> {s.why}
                  </p>
                  {s.when && <p className="df-when">{s.when}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section className="df-sec" aria-labelledby="df-people">
            <h2 className="df-h" id="df-people">
              {PEOPLE.title}
            </h2>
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
          </section>

          {S.visitors && (
            <section className="df-sec" aria-labelledby="df-looked">
              <h2 className="df-h" id="df-looked">
                Inside Merlin: your visitors
              </h2>
              <p className="cl-p">
                Merlin tells a fractional which company looked at them, never which person. <a href="/privacy#visitors">What it keeps, who sees it and how to turn it off</a>.
              </p>
              <ul className="df-bullets">
                {lookMore(S).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <p className="cl-p">{VISITS_WHEN}</p>
              <ul className="df-bullets">
                {VISITS_116.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="df-sec" aria-labelledby="df-peers">
            <h2 className="df-h" id="df-peers">
              Inside Merlin: Fractionals and Peers
            </h2>
            <p className="cl-p">
              When you refer a company to another fractional, team up with one on a company, or post in a circle, Merlin keeps who, which company and what you wrote. Only
              the members in it see it: the two of you for a lead or a team-up, a circle&apos;s members for its posts. None of it goes to an outside service, except the
              email that tells the other member, and Revenue Nomad&apos;s copy for admins leaves out what members wrote.
            </p>
            {pods && <p className="cl-p">{POD_DOES}</p>}
            <p className="cl-p">
              Your card in Fractionals can carry one line about you and where you are based, both written by you and optional, and whether you are open to
              leads. Members see the line and the place only while you are in the directory; leave them empty and nothing shows. Emails, links and phone
              numbers are refused there, because members write to you in Messages. Turn Open to leads off and nobody can refer you a company. A fractional who
              stays out of the directory, or hides their name on their seats, is not listed to other members at all. All of it is deleted with your profile when you close your account.
            </p>
            <p className="cl-p">
              When you ask another member to connect, Merlin keeps who asked, who was asked and when. Only that member sees the request, on Home and in the
              bell. Their yes connects you both; until then nothing opens to either of you. If they choose Not now, Merlin doesn&apos;t tell you. No email or
              Slack message goes out. Requests and connections are deleted with your personal data when you close your account.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-known">
            <h2 className="df-h" id="df-known">
              Inside Merlin: who you know
            </h2>
            <p className="cl-p">
              You can bring in who you know from three places, each on its own: your Google contacts and calendar, your connections file, and any contacts
              CSV. The two files need no Google. Merlin matches the people in them to the companies it holds, so you see who you know there and your ways in. A
              connections file with names and profile links only is matched by the profile link alone, to a person on file with that same profile, never by a name.
            </p>
            <p className="cl-p">{FIND_KEEPS}</p>
            <p className="cl-p">
              A contacts CSV is read in your browser first. Merlin guesses which columns are the name, company, title and email, shows you a preview, and you can
              change its guess. Only those four columns are sent to Merlin: every other column of your file stays on your computer. Merlin keeps the name, company,
              title and email of each person, and when you added the file. Never the file itself.
            </p>
            <p className="cl-p">
              {pods ? "The people you bring in" : "Only you see the people you bring in. They"} are never shown to another member or an admin, never in Revenue Nomad&apos;s copy for admins, and never named
              to an assistant you connect.{inPod} When you mark someone Not a relationship, Merlin keeps only that you did. You can delete your connections file or your
              contacts file at any time, and every way in found from it goes with it.
            </p>
            <p className="cl-p">
              Suggested additions (when Revenue Nomad turns it on): after you bring in your connections file or a contacts CSV, Merlin can list the people in
              it who look like a leader at a company on Merlin with nobody like that on file. Nothing is added unless you tick it. For each person you tick, only
              their name, title and that they decide go on the company&apos;s record, never an email, a phone or anything else from your file, and you earn 1 credit
              within the daily limit. Your Google contacts are never used for this. Nobody at a company based in California or outside the United States is
              suggested, and anyone can take their name off at Remove my name.
            </p>
            <p className="cl-p">
              Your connections export, the whole archive: it is read in your browser, never uploaded. Merlin opens only the files it uses (connections,
              invitations, your positions, messages, recommendations, endorsements, companies you follow, your posts and comments, and skills) and never
              opens the rest: logins, security, receipts, phone numbers, email addresses, ads data, what the service infers about you, searches, job
              applications, learning, events, reactions, your profile summary, education and notes. You see that list and tick what Merlin may use.
            </p>
            <p className="cl-p">
              From the messages file, your browser counts only how many messages you and each person sent each other and the first and last day; the words,
              subjects and attachments never leave your device. Pending invitations are kept as weaker ties by profile link. Recommendations and endorsements
              mark the people who vouched for you, matched by name and company together, never a name alone. Your positions become seats you can confirm one by one,
              and the companies you follow there become companies you can follow here: nothing is added until you tick it. If you tick them, your posts set
              your writing voice (only the style is kept, never a post), and the recommendations you received are kept as proof in your Evidence Bank by first
              name and company. Only you see any of it{pods ? ", apart from what your pods see" : ""}, and Remove in Settings deletes all of it.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-ways">
            <h2 className="df-h" id="df-ways">
              Inside Merlin: Your way in
            </h2>
            <p className="cl-p">
              When you go with a route into a company, Merlin keeps your plan: which route, when you chose it, the step you are on, your plan B, and what happened at
              each step. It keeps who the route goes through as codes, never as names, and works the names out each time it shows you the plan. Only you see your plan.
            </p>
            <p className="cl-p">
              What happened at each step is also counted without anyone in it (how many people were in between, how warm each link was, whether the last person decides),
              so the estimate gets better as members record what worked. No member, company or person is in those counts. Deleting your Google network, your connections file
              or your contacts file deletes the plans that went through them. When you close your account they stay for the 30 days you can bring it back, then all of them are deleted with your personal data.
            </p>
            {warm2 && (
              <p className="cl-p">
                When you ask your own Claude or ChatGPT to look further back from Warm Paths, Merlin copies the request and keeps when you asked. What it saves in the next 24
                hours waits for you: names, companies, titles, counts, dates and how you know each person, never what a message says. Merlin also keeps which
                app found them, deleted with them. Only you see it, and nobody in it
                counts until you tick them under See who they can intro you to. The rest are deleted right then, or 30 days on if you never answer.
              </p>
            )}
          </section>

          <section className="df-sec" aria-labelledby="df-money">
            <h2 className="df-h" id="df-money">
              Inside Merlin: your Money
            </h2>
            <p className="cl-p">
              {MONEY_WHEN} In Money, on Your pipeline, you keep your clients: what each one pays, the dates and the notice, any month off, and your goal. Merlin adds it up month by month, with what your open
              proposals and deals would bring. A deal you won counts as a client once it says the price, the first month and how long. Any other client is on your list only when you add it. Only you
              see your clients and what they pay. What you type there is not in anyone else&apos;s view, in what your assistant can read, in an email or in Revenue Nomad&apos;s copy for admins,
              and none of it goes to an outside service. It is never shared as a rate on Merlin. {MONEY_NOTES} {MONEY_SETUP}
            </p>
            <p className="cl-p">{CLIENTS_ADDED}</p>
            <p className="cl-p">
              When you tap They signed in Money, the deal is marked won on Your pipeline too. Whoever introduced you there, or referred the lead to you, sees that you won it, as with any deal. They
              never see what it pays.
            </p>
            <p className="cl-p">
              Remove a client in Money at any time. It is deleted within a day, and from Merlin&apos;s backups within 30 days. When you close your account they stay for the 30 days you can bring
              it back, then they are deleted with your personal data.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-notes">
            <h2 className="df-h" id="df-notes">
              Inside Merlin: your notes on a company
            </h2>
            <p className="cl-p">
              On a company&apos;s page you can keep private notes: what you learned, who said what, when to come back. Merlin keeps the text you typed and when you
              wrote or changed it. Only you see your notes. They are not in anyone else&apos;s view, in what your assistant can read, in an email or in Revenue
              Nomad&apos;s copy for admins, and none of it goes to an outside service. Remove a note from the page at any time. When you close your account they stay
              for the 30 days you can bring it back, then they are deleted with your personal data.
            </p>
          </section>

          {sow && (
            <section className="df-sec" aria-labelledby="df-sow">
              <h2 className="df-h" id="df-sow">
                Inside Merlin: your SOWs
              </h2>
              <p className="cl-p">
                In Money you can add a client from their SOW. Merlin reads the file, then drops it: neither the file nor its text is stored. What waits for you is a draft with the client, what they
                pay, the dates and the notice, and beside each one the short sentence and the page it came from. It goes on your list only when you tap Looks right. Then Merlin keeps the client and
                the terms, without the sentences. A draft you don&apos;t check is deleted after 14 days, and you can throw one out at any time.
              </p>
              <p className="cl-p">
                You can also ask your own Claude or ChatGPT to find your signed SOWs. It reads them where they are, and sends Merlin each client&apos;s name, website and terms with the sentences they
                stand in, never the file. They wait as the same kind of draft. It can&apos;t put a client on your list, and it is told nothing about the clients you have, except when one it sends is
                there already.
              </p>
              <p className="cl-p">
                Merlin counts how many files it read for you each month, to keep reading within fair limits, and what each reading took: its length, its cost and how many values it found, never a word of the file.
                Only you see your drafts and your clients. They are not in anyone else&apos;s
                view, in an email or in Revenue Nomad&apos;s copy for admins. When you close your account they stay for the 30 days you can bring it back, then they are deleted with your personal data.
              </p>
            </section>
          )}

          <section className="df-sec" aria-labelledby="df-drive">
            <h2 className="df-h" id="df-drive">
              Inside Merlin: files you pick from Google Drive
            </h2>
            <p className="cl-p">
              {DRIVE_WHEN} {DRIVE.sees} {DRIVE.changes} {DRIVE.once} {DRIVE_ALSO.again}
            </p>
            <p className="cl-p">
              {DRIVE.keeps} {DRIVE_ALSO.beside} {DRIVE_ALSO.use}
            </p>
            <p className="cl-p">
              {DRIVE.key} {DRIVE.leaves} {DRIVE_ALSO.after}
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-evidence">
            <h2 className="df-h" id="df-evidence">
              Inside Merlin: your Evidence Bank
            </h2>
            <p className="cl-p">
              You can keep up to 50 case studies of your work, by plan: the client, the problem, what you did, the numbers before and after as you typed them, and
              the type of work. When a client is hidden, in a proposal, on your card or on a page you share, it reads as a short description, like a health care company of its size, and
              its name is taken out of the words wherever a case is used. Only you see your cases until you share or publish one. They are not in anyone else&apos;s view or in Revenue
              Nomad&apos;s copy for admins. When you start a proposal, Merlin puts your one or two closest ready cases in its Proof part, read as above, and you can
              swap them or take them out before it goes; the proposal keeps which of your cases it holds, so the case can show where it was used. A case goes onto
              your Fractionals card only when you put it there.
            </p>
            <p className="cl-p">
              On Pro you can send someone a link to a case. {EVIDENCE.client}
            </p>
            <ul className="df-bullets">
              {[...caseLink, CASE_PAGE_WHEN, ...evidenceMore(S), CASES_WHEN, ...(S.pulse ? [`For the person who gets a weekly update: ${PULSE_MAIL}`] : [])].map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            {PAGES_114.map((p) => (
              <Fragment key={p.id}>
                <h3 className="df-h3">{p.title}</h3>
                <p className="cl-p">{p.when}</p>
                <ul className="df-bullets">
                  {p.lines.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </Fragment>
            ))}
            <p className="cl-p">
              Merlin writes a case by joining your answers. Only if you switch on writing with Merlin and agree, your answers and anything you paste go to Anthropic&apos;s
              API for that one request; what you paste is never kept, and no number goes into a case unless you gave it. Remove a case at any time. When
              you close your account they stay for the 30 days you can bring it back, then they are deleted with your personal data.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-alerts">
            <h2 className="df-h" id="df-alerts">
              Inside Merlin: your alerts and the bell
            </h2>
            <p className="cl-p">
              An alert watches one of your lists, or the companies you follow, or the people you know. When something changes, a new role, a seat that ended, a
              new leader on a company&apos;s website, a fact, or a raise as its SEC filing says it, Merlin tells you by email, in Slack or in the bell, as you
              set it. The bell keeps your newest 200 lines: what happened, when, and where it opens. A company you haven&apos;t opened is described, never
              named. Someone you know changed jobs reads only your own contacts and matches a whole name and a new company, never a guess.
              Someone only your Google account knows is told in the bell and in Merlin, never in Slack, and by email only with your yes.
            </p>
            <p className="cl-p">
              Merlin also counts the alerts it sends, by channel and number, for 90 days, so the page can say how many went since your last visit. The count
              never holds what an alert said. Only you see your bell and your alerts, and none of it is in Revenue Nomad&apos;s copy for admins beyond those
              counts. Every alert email has a link that turns that alert off in one click. When you close your account they are deleted with your personal data.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-workflows">
            <h2 className="df-h" id="df-workflows">
              Inside Merlin: your workflows (Beta)
            </h2>
            <p className="cl-p">
              A workflow is an alert that also does the next step: add the company to your pipeline, find your way in, remind you, open the company or who
              decides there, or draft a note. It runs on what your alerts already watch, as you, through the same actions and at the same prices as the app.
              Each run is quoted before it spends and spends exactly that. You can set a monthly limit: past it the run waits in the bell until you say yes.
              Every credit a workflow spends shows in your credit history with the workflow&apos;s name.
            </p>
            <p className="cl-p">
              Nothing is ever sent to a client or a contact: a note is a draft in Messages, for you to copy. A run&apos;s line describes a company you
              haven&apos;t opened, never names it, and never names someone in California. In a workflow, a name from your Google account stays on your own screens. Only you
              see your workflows and their runs; Revenue Nomad&apos;s copy for admins keeps the workflows themselves and none of their runs or drafts. They are
              deleted with your personal data when you close your account.
            </p>
            <p className="cl-p">
              A call workflow runs when a call ends in your call recorder (Granola or Fathom). Merlin matches the company by the email of who was on the
              call, reads the transcript of each new call that had someone from outside your company on it, never keeps it, and builds what you agreed to send as drafts for you: a proposal or an SOW in
              Proposals, a follow-up email or a deck outline in Messages, or a summary and a prompt for your own Claude. Nothing goes to your client. If
              you said yes to it, the whole transcript goes to Anthropic&apos;s API for that request alone, as with a proposal draft, and a new proposal it drafts counts
              as one of your proposals. For Claude, Merlin keeps the call&apos;s summary and what was agreed for 30 days, and the transcript only reaches your Claude if you
              tick it, read from your recorder at that moment.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-agent">
            <h2 className="df-h" id="df-agent">
              Inside Merlin: your agents
            </h2>
            <p className="cl-p">
              On Agent access you can switch off any of the tools your assistant uses, a whole group or one at a time, and set how many credits all your
              assistants together may spend in a day. Spending credits and sending for signature always ask you first, whatever you switch. A tool you switched
              off tells your assistant so, and does nothing.
            </p>
            <p className="cl-p">
              Merlin keeps a log of what your assistants did for 90 days: which tool, when, which assistant, the credits it spent and what came of it. Never what
              it asked for or what came back: no search, no company, no name. Only you see it. It is not in Revenue Nomad&apos;s copy for admins, and none of it goes
              to an outside service. When you close your account it stays for the 30 days you can bring it back, then it is deleted with your personal data.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-crystal">
            <h2 className="df-h" id="df-crystal">
              Inside Merlin: tuning your Crystal Ball
            </h2>
            <p className="cl-p">
              In Crystal Ball you can say which kinds of signal count more or less for you, and take a company out of your ball with a reason. Merlin keeps the weights
              you changed, and each company you took out with your reason and when. They change only your own Crystal Ball and its email. None of it goes to an outside
              service or to another member. Reset your weights or bring a company back at any time. When you close your account they are deleted with your personal
              data after the 30 days you can bring it back.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-readers">
            <h2 className="df-h" id="df-readers">
              Inside Merlin: proposal readers
            </h2>
            <p className="cl-p">{DISCLOSURE_LONG}</p>
            <p className="cl-p">{brandLine(S)}</p>
            <p className="cl-p">
              What is collected: that the proposal or document was opened, which section or page and which price option was on screen while the reader was active, in
              seconds, an option picked, an add-on chosen, and a download. A random id in a cookie, sent only to Merlin&apos;s own address for this, tells one
              reader&apos;s browser from another, so a forward opened somewhere else counts as a new reader. Merlin keeps only a scrambled form of that id, never the IP
              address and never a fingerprint of the device. Nothing is read once it is signed, declined, withdrawn or expired: after a signature only a download of
              the signed PDF from its page is counted, and that page says so.
            </p>
            <p className="cl-p">
              Why: so the member who sent it knows when it was opened and what was read, and when to follow up. Only that member sees it. It is kept with the proposal,
              capped, and deleted with it. The page tells the client, near its foot: &ldquo;{disclosureText()}&rdquo; Once signed it reads: &ldquo;{signedDisclosureText()}&rdquo;
            </p>
            <p className="cl-p">
              Reminders: until it is signed or declined, Merlin emails the person who signs for the member, 2 days after it was sent if it isn&apos;t opened, 7 days
              after if it isn&apos;t signed, and 2 days before the link closes. The member can switch each one off as they send and afterwards. A link works for 30
              days unless the member picks 14, 60 or 90 days or no end date; a link with no end date gets no warning before it closes.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-check">
            <h2 className="df-h" id="df-check">
              Inside Merlin: signed copies and Check a copy
            </h2>
            <p className="cl-p">
              When a proposal or document is signed, Merlin keeps the final PDF on its own storage, private to the two sides, and seals it: a fingerprint of the file
              (SHA-256), signed with Merlin&apos;s own key. Anyone can check a copy at /check, with no account. The PDF dropped there is read in memory to work out its
              fingerprint, compared with the sealed records, and never stored, logged or sent anywhere. The answer says only whether it matches, and if so who signed and when.
            </p>
            <p className="cl-p">
              A member&apos;s saved signature (the words they typed, or a drawing) is kept privately on Merlin&apos;s own storage, for that member alone. Each time it is
              applied, to a proposal as it goes out, as a countersignature, or to a document they sign themselves, a copy goes with that signed record and the audit
              trail says when and how. The member can replace or delete it at any time, and it is deleted with their account&apos;s personal data. A client who
              draws their signature on a proposal has the drawing kept with that signed proposal and stamped into its sealed PDF. A contract a member saves to
              reuse keeps its PDF and where its fields go, never the other side&apos;s names or emails.
            </p>
            <p className="cl-p">
              On the client&apos;s page, a question is emailed to the member (its first 300 characters go on the audit trail), and a client can pass the proposal to
              someone else to sign: the name, title and email they give are kept with the proposal, that person gets their own link, and the member is told.
            </p>
          </section>

          <section className="df-sec" aria-labelledby="df-off">
            <h2 className="df-h" id="df-off">
              Who can switch it off
            </h2>
            <h3 className="df-h3">You</h3>
            <ul className="df-bullets">
              <li>Your connections file and your contacts file: People, Connect your network, or Your network. Each has its own Delete, and every way in found from it goes with it.</li>
              <li>Your connections export: Settings, Connections, Remove. Everything it brought in is deleted, with the ways in found from it.</li>
              <li>Google: turn it off in Settings, under Connections. Merlin revokes its access at Google and deletes what it kept about your network, and what came from Google on Your pipeline. If you remove Merlin in your Google Account instead, Merlin deletes the same 30 days later unless you reconnect.</li>
              <li>Google Drive, once it is on Merlin: it has its own Disconnect. {DRIVE_OFF_116}</li>
              <li>What you let Merlin send to Anthropic: Settings, Privacy, Take it back. Merlin asks again before its next request.</li>
              <li>Claude, ChatGPT and other apps: Your credits, Connected apps, or Integrations. Disconnect any app you added. On Agent access: Revoke one, switch off its tools, or set a daily spend limit for all of them.</li>
              {S.fathom && <li>Fathom: Settings, Connections, Remove. Merlin deletes your key at once, and closing your account does the same. You can revoke the key in Fathom too.</li>}
              <li>Granola: Integrations, Disconnect (or Settings, Connections). Merlin asks Granola to end its access and deletes it at once, and closing your account does the same. If you connected a key, revoke it in Granola as well, under {GRANOLA.where}.</li>
              <li>Clay: Integrations, Disconnect. Merlin asks Clay to end its access and deletes it at once. What your Clay found stays private to you, unless you add it to Merlin, until you close your account, which deletes it with the access.</li>
              <li>Your way in: drop a plan from its page. Your deal stays in your pipeline.</li>
              <li>Your Money: remove any client, agreement or goal in Money, on Your pipeline. Closing your account deletes all of it.</li>
              <li>Your notes on a company: remove any note from the company&apos;s Notes and activity tab.</li>
              <li>Your Evidence Bank: remove any case, hide its client, or take it off your card, on the Evidence Bank page. A public one also has Unpublish, once you can publish.</li>
              <li>Your website builder, once you can connect it: Disconnect.</li>
              <li>
                Your leads, once your pages have a Talk form: delete any of them in Evidence Bank. You can undo Delete likely spam until Merlin deletes those messages for good, within 24
                hours.
              </li>
              {sow && <li>Your SOWs: nothing is read until you add a file, and none goes to Anthropic&apos;s API until you say yes. Throw out a draft, or remove a client, in Money.</li>}
              <li>Crystal Ball: Reset in Tune puts every weight back, and Bring it back in Not in your ball returns a company you took out.</li>
              <li>Email: the weekly email and message emails each have a switch in Your credits. Crystal Ball emails have an unsubscribe link. Peers emails have a switch in Notifications.</li>
              <li>Peers: leave a circle, or block a member in Messages.</li>
              <li>Slack and webhooks: remove them in Integrations.</li>
              <li>Proposal alerts: each one on or off for Slack, email and Merlin in Notifications. Reminders to the person who signs: off for each proposal on its activity page.</li>
              <li>Your name on a seat, and an email read from your own website: take them off at Remove my name, no account needed.</li>
              <li>A fact you just added: Undo takes it back, with its credit, until someone unlocks or confirms it.</li>
              <li>Your account: Close my account, on Your credits. It closes at once (signed out, out of Peers and the directory, no more email) and can be brought back for 30 days. After 30 days Merlin deletes your personal data: your profile, your Google connection, the connections file, connections export and contacts file you brought in, your network, your pipeline and plans for a way in, your notes on companies, your Evidence Bank, your alerts and the bell, the messages you wrote, proposals and documents, drafting log and saved views. Facts you added to companies stay, with your name taken off.</li>
            </ul>
            <h3 className="df-h3">Revenue Nomad</h3>
            <p className="cl-p">Each part that talks to an outside service has its own server switch, and stays off until it is turned on, except where noted:</p>
            <ul className="df-bullets">
              <li>Google network: off unless turned on.</li>
              <li>Files picked from Google Drive: off unless turned on.</li>
              <li>Public case study pages, a web address of your own, who reads them, their Talk form, and connecting a website builder: each off unless turned on.</li>
              <li>Granola: off unless turned on.</li>
              <li>Clay: off unless turned on.</li>
              <li>Fathom: off unless turned on.</li>
              <li>Call workflows (a call ends): off unless turned on.</li>
              {sow && <li>Reading SOWs: off unless turned on.</li>}
              <li>Leadership pages from company websites: off unless turned on.</li>
              <li>Finding company websites: off unless turned on.</li>
              <li>About texts from company websites: off unless turned on.</li>
              <li>Funding from SEC filings: off unless turned on.</li>
              <li>The weekly scan of job boards: off unless turned on.</li>
              <li>The weekly email: on while email is set up, with its own off switch.</li>
              <li>Crystal Ball: on, with its own off switch.</li>
              <li>Company icons: on, with its own off switch.</li>
              <li>Payments: off unless turned on.</li>
            </ul>
            <p className="cl-p">An admin can also set each automatic job to off in Pilot metrics.</p>
            <p className="cl-p">
              The record of the steps you take in Merlin has its own switch too: Let Merlin record what I do, in Settings under Privacy. It stays on Merlin&apos;s own server and goes to no
              outside service. {COUNTED_118} <a href="/privacy#steps">What it holds, who sees it and when it starts</a>.
            </p>
          </section>

          <p className="cl-help">
            Questions? Write to us from <a href="https://revenuenomad.com">revenuenomad.com</a>. See also the <a href="/privacy">Privacy Policy</a> and the{" "}
            <a href="/terms">Terms of Service</a>.
          </p>
          <a className="cl-link" href="/">
            Open Merlin
          </a>
        </article>
      </main>
    </div>
  );
}
