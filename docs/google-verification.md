# Google OAuth verification: the submission kit

Everything needed to submit Merlin's Google sign-in for verification in Google Cloud Console, except the clicks only the owner can make. Written from the code (`lib/google`), the Privacy Policy (`/privacy`, `app/privacy/Privacy.tsx`) and the Terms of Service (`/terms`, `app/terms/Terms.tsx`). This file is in a public repository: it holds no secrets, no client ids and no member data. Keep it that way.

## Why Merlin exists (paste into the app description)

> Merlin helps fractional executives find work through people they already know, instead of cold email. With permission, Merlin reads a member's calendar and contacts (read-only), shows which companies they know someone at and how recently they were in touch, and says when someone they know has a new job. A member can send a note from their own Gmail, one at a time, by approving it in Merlin. Members can invite contacts they pick. With a yes, Merlin's emails to that member can name their saved contacts. By joining, a member agrees that people in their pods (small groups they joined) see names, titles, companies and how well the member knows them, Google contacts included, never an email or phone. One switch turns it off. Members from before that policy share no names unless they turn them on. A member's own Claude or ChatGPT, if connected, can ask which companies they know people at and how warm each is, never names. Google data is never sold, used for ads, or used to train AI models.

Merlin was built as an alternative to cold, high-volume outreach, which Revenue Nomad does not agree with. Every Google permission serves that purpose: knowing who you already know, so the conversations you start are with people who want them.

**Support email on the consent screen:** hello@revenuenomad.com (also `RN_SUPPORT_EMAIL` in production). It must be a Google Workspace user or a Google Group the submitting account manages.

### drive.file (client agreements from Google Drive, `RN_GDRIVE=1`)

`https://www.googleapis.com/auth/drive.file` is a non-sensitive scope: Merlin can see only the files a member picks in Google's own file picker. It is asked for alone, on a tap to pick files, never at Connect Google. A member with no calendar connected can use it.

> Merlin uses drive.file so a member can pick their own client agreements in Google's file picker instead of downloading and uploading them. Merlin reads each picked file once to find the client, the pay and the dates, shows them to that member to check, and does not keep the file. Merlin cannot see any other file in the member's Drive, and never creates, changes, shares or deletes a file there. After the member says yes, the text of a picked file is sent to Anthropic, which reads it for Merlin. Nothing is shared with other members, sold, used for ads or used to train AI models.

What it needs in the main Google Cloud project (the one whose client is `GOOGLE_CLIENT_ID`):

1. APIs and Services, Library: turn on **Google Drive API** and **Google Picker API**.
2. Credentials, Create credentials, API key. Limit it to the Google Picker API, and to the websites `https://merlin.revenuenomad.com/*` and `https://docs.google.com/*` (the picker is a page of Google's own). It goes on the server as `GOOGLE_PICKER_KEY`. The picker's page shows this key to the member's browser, so the limits matter.
3. Data Access: add `https://www.googleapis.com/auth/drive.file`. The redirect address does not change.

The picker needs the project's number, which is the start of the client id. The browser holds a Google key for picked files only, for an hour at most, on the picker's page alone (`app/api/integrations/google/drive/page`).

For the demo video: pick files from Money or onboarding, Google's page asking for the one permission, the picker, one agreement read, the client to check, then Disconnect in Settings.

## The recommendation

**Submit Calendar, Contacts and sending from Gmail together, once Privacy 1.9 is live. Leave reading Gmail for later.** Nothing has been sent to Google yet (December 23, 2026).

- Calendar and Contacts use four **sensitive** scopes, and Approve and send uses a fifth, `gmail.send`, also sensitive. Asking for it now means one review, not two. Verification is a review of the consent screen, the policy and a demo video, usually a few weeks, with no fee and no outside audit.
- Reading Gmail (`gmail.metadata`) is a **restricted** scope. Besides the same review it needs a CASA security assessment by an authorized assessor, paid for by the developer and repeated every 12 months. It is offered today only to listed testers (`RN_GOOGLE_GMAIL=1` with `RN_GOOGLE_GMAIL_TESTERS`), and members can already save Gmail conclusions through their own Claude (`save_my_network`) without Merlin reading Gmail at all.
- Keep reading Gmail on its own OAuth client in a separate Google Cloud project that stays in Testing (`GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET`, see `lib/google/config.ts`). Then the main project's consent screen lists only Calendar, Contacts and sending, and can be verified and published without `gmail.metadata` holding it back.
- Publishing also ends Testing's 7-day refresh tokens, so members stop being asked to reconnect every week.

## (a) The OAuth consent screen

In Google Cloud Console, the main project (the one whose client is `GOOGLE_CLIENT_ID`): Google Auth Platform, Branding, Audience and Data Access (older consoles: APIs and Services, OAuth consent screen).

| Field | Value |
|---|---|
| App name | `Merlin by Revenue Nomad` |
| User support email | **Owner:** a Google group or address on revenuenomad.com that someone reads, such as the address in `RN_SUPPORT_EMAIL`. It shows on the consent screen. |
| App logo | `public/brand/merlin-icon-120.png`: 120 x 120 PNG, square, under 1 MB, made from `public/brand/merlin-icon-512.png` (the app's own icon, as `app/icon.png` and `app/apple-icon.png`). Uploading a logo means the brand is reviewed too: keep it. |
| Application home page | `https://merlin.revenuenomad.com` |
| Application privacy policy link | `https://merlin.revenuenomad.com/privacy` |
| Application terms of service link | `https://merlin.revenuenomad.com/terms` |
| Authorized domains | `revenuenomad.com` |
| Developer contact information | **Owner:** one or more addresses Google can reach about the review (an alias on revenuenomad.com is best, so it doesn't depend on one person). |
| User type / audience | External. Publishing status: In production once submitted. |

**Scopes (Data Access) on the main project: exactly these, nothing else.**

| Scope | Type | Used for |
|---|---|---|
| `openid`, `email` | non-sensitive | Which Google account was connected (shown to the member only). |
| `https://www.googleapis.com/auth/calendar.events.readonly` | sensitive | Meetings with people at companies on Merlin. |
| `https://www.googleapis.com/auth/calendar.calendarlist.readonly` | sensitive | Finding the member's other calendars that they own. |
| `https://www.googleapis.com/auth/contacts.readonly` | sensitive | Saved contacts' names, emails, company and title. |
| `https://www.googleapis.com/auth/contacts.other.readonly` | sensitive | Other contacts' names and emails. |
| `https://www.googleapis.com/auth/gmail.send` | sensitive | Sending a note the member approved, from their own Gmail (Approve and send). |
| `https://www.googleapis.com/auth/drive.file` | non-sensitive | Client agreements the member picks in Google's file picker (add it when `RN_GDRIVE` is part of the submission). |

Do **not** add `https://www.googleapis.com/auth/calendar.readonly` (the code accepts it from older grants, `SCOPE_CALENDAR_WIDE`, but never asks for it) or `https://www.googleapis.com/auth/gmail.metadata` to this project.

**The OAuth client** (Clients, the Web application whose id is `GOOGLE_CLIENT_ID`):

- Authorized redirect URI: `https://merlin.revenuenomad.com/api/integrations/google/callback` (`lib/google/config.ts` `CALLBACK_PATH`, built from `RN_PUBLIC_URL`). Remove any test or Railway address from the production client once the domain is live.
- `RN_PUBLIC_URL` on the server must be `https://merlin.revenuenomad.com`, so the redirect Merlin sends matches.

## (a1b) Approve and send (`gmail.send`), part of this submission

Approve and send (`lib/send`, `RN_SEND=1`) asks for one more scope, `https://www.googleapis.com/auth/gmail.send` (sensitive), on the main client and only the first time a member taps Approve and send: an incremental request (`include_granted_scopes=true`, `openid email gmail.send`), so the grant they already gave stays as it is and Connect Google never asks for it. Merlin uses it only to send the notes the member approved, one tap each, from their own Gmail (`users.messages.send`), at most 50 a day per member. It never reads a message's text. With `gmail.send` alone Merlin can't see a reply, so a follow-up set for later is never sent by itself: on its day it is put in front of the member to approve. Stop sending from my Gmail, in Messages, deletes Merlin's token for sending and keeps when they stopped. It is not revoked at Google while Calendar and Contacts are connected with it, because Google revokes a grant whole. Disconnect Google revokes it all.

It is on for members who joined with Privacy 1.9 and, for a member from before, only once they turn it on (`lib/send/index.ts` `sendFor`). 1.7 says Merlin never sends anything in a member's Google account, so for them it is off until their first tap on Approve and send, with "Merlin sends this note from your Gmail when you approve it. Google asks you once." above the button, and a yes on Google's page. Merlin keeps that yes with its date, and Stop sending from my Gmail or disconnecting Google removes it. Nothing else asks them, and `/privacy?v=1.7` says so under What you can turn on yourself. The section about sending is on `/privacy` only while `RN_SEND` is on, so switch it on before submitting and keep it on: the reviewer reads the page and opens the video. Until Google has verified the scope, a member who taps Approve and send sees Google's unverified app screen.

## (a2) Gmail in its own Google Cloud project

Merlin supports Gmail on a second OAuth client in a separate Google Cloud project, so the main project (sign-in, Calendar, Contacts, sending) can be verified and published without the restricted Gmail scope. When `GOOGLE_GMAIL_CLIENT_ID` and `GOOGLE_GMAIL_CLIENT_SECRET` are both set, Add Gmail runs its own OAuth flow on that client, asking only for `openid`, `email` and `gmail.metadata`; members see a second, separate consent screen. Its refresh token is stored apart from the main one (sealed, marked as the Gmail client's), is refreshed on the client it was made with, and is revoked at Google on Drop Gmail and on Disconnect and delete everything. When either variable is unset, Gmail is added to the main grant on the main client, as before, so nothing breaks. Merlin still never reads a message's text or subject: headers only (From, To, Cc, Date).

Steps for the owner:

1. In Google Cloud, create a second project (for example "Merlin Gmail"). Enable the Gmail API there. Calendar and People APIs stay on the main project only.
2. OAuth consent screen of the Gmail project: External, the same app name, logo, support email, home page, privacy policy and terms as the main project. Scopes: `openid`, `.../auth/userinfo.email` and `https://www.googleapis.com/auth/gmail.metadata` only. Leave it in Testing and add each Gmail tester as a test user (the same emails as `RN_GOOGLE_GMAIL_TESTERS`).
3. Clients in the Gmail project: create a Web application client. Authorized redirect URI: the same one as the main client, `https://merlin.revenuenomad.com/api/integrations/google/callback` (one callback serves both; Merlin tells the flows apart by their state). Add a test origin's callback only while testing there.
4. Main project: remove `gmail.metadata` from its consent screen's scopes. It keeps `openid`, `email`, `calendar.events.readonly`, `calendar.calendarlist.readonly`, `contacts.readonly`, `contacts.other.readonly` and `gmail.send`.
5. In Railway, set `GOOGLE_GMAIL_CLIENT_ID` and `GOOGLE_GMAIL_CLIENT_SECRET` to the Gmail client's values (never in the repo or a message). `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` stay the main client's. `RN_GOOGLE_GMAIL=1` and `RN_GOOGLE_GMAIL_TESTERS` still decide who is offered Gmail.
6. Members who added Gmail before the switch keep working on the main client (their link isn't marked as the Gmail client's). To move one to the new project, they drop Gmail and add it again.

## (b) Verify revenuenomad.com in Search Console

Google checks that the people submitting own the domains on the consent screen. A Domain property covers `merlin.revenuenomad.com` too.

1. Sign in to https://search.google.com/search-console with a Google account that is an Owner or Editor of the Google Cloud project.
2. Add property, choose **Domain**, type `revenuenomad.com`, Continue.
3. Copy the TXT record Google shows (`google-site-verification=...`).
4. At the DNS host for revenuenomad.com, add a TXT record on the root (`@`) with that value. Leave any existing TXT records (SPF, Resend's) as they are.
5. Back in Search Console, Verify. DNS can take from minutes to a day. If it fails, wait and try again; nothing else needs changing.
6. If someone else verified the domain, add the Cloud project's Owner as an Owner in Search Console (Settings, Users and permissions). The account that submits verification must be a verified owner.
7. In Cloud Console, Branding, check that `revenuenomad.com` shows as an authorized domain with no warning.

## (c) Scope justifications, ready to paste

Google asks how each sensitive scope is used and why a narrower one won't do. If it shows one box for all of them, paste the first. If it shows a box each, paste the five after it. Each fits 1,000 characters (`scripts/test-legal.mts` checks). They say what Privacy 1.9 says, so submit once it is live at `/privacy`.

### All five permissions

> Merlin shows fractional executives which companies they already know someone at. Calendar and contacts are read-only.
> calendar.events.readonly: who they met and when, never titles, descriptions or locations. Free/busy scopes omit guests.
> calendar.calendarlist.readonly: finds other calendars they own.
> contacts.readonly: names, emails, company, title, to show who they know, job changes and who to invite.
> contacts.other.readonly: names and emails of people emailed but not saved.
> gmail.send: sends a note from their Gmail only after they tap Approve and send on it.
> With a yes, Merlin's emails to them name saved contacts. People who join agree that their pods (small groups they joined) see names, titles, companies and how well they know them, never an email or phone. One switch turns it off. An earlier member shares only a count unless they turn names on. Their own AI assistant gets companies and warmth, never names. Never sold, used for ads or AI training. Disconnect deletes it.

### calendar.events.readonly

> This scope is used to (1) show a member who they have met at a company and when, (2) move a deal to Meeting in their own pipeline, (3) suggest past clients from months of regular meetings, added only if they confirm, and (4) rank companies and say when someone they met has a new job. Merlin reads each event's start time, status, type and guests (email, name, response, organizer) for the past 24 months and next 30 days, never its title, description, location or attachments. Nothing is written. Free/busy scopes don't return guests, and Merlin needs to know who a meeting was with. Email addresses are never shown to another member. People who join agree that their pods (small groups they joined) see names, titles, companies and how well they know them. Merlin says so beside the join button and Connect Google, and one switch turns it off. A member from before that shares only a count unless they turn names on. Never sold, used for ads or AI training. Disconnect deletes it.

### calendar.calendarlist.readonly

> Many members keep client meetings on a second calendar they own. Merlin uses this scope only to list the member's calendars and find the ones they own, up to 10 including the main one, so the meeting features described for calendar.events.readonly cover their whole work week. It reads each calendar's id, whether it is the main one, the member's access role and whether it was deleted. It never requests calendar names, descriptions or sharing settings. Nothing is written. Without this scope Merlin can read only the main calendar.

### contacts.readonly

> Merlin shows a member which companies they know someone at, and who. It reads each saved contact's name, email addresses, company and job title, and matches them to companies on Merlin. Merlin also tells the member when someone they know has a new job, and lists fractional executives they know so they can invite them. Only people the member picks are emailed. If the member says yes, Merlin's emails to that member can name their saved contacts. Merlin never reads phone numbers, addresses, birthdays, notes or photos, and writes nothing. No narrower read-only scope covers saved contacts. Email addresses are never shown to another member. People who join agree that their pods (small groups they joined) see names, titles, companies and how well they know them. Merlin says so beside the join button and Connect Google, and one switch turns it off. A member from before that shares only a count unless they turn names on. Never sold, used for ads or AI training. Disconnect deletes it.

### contacts.other.readonly

> Many people a member works with are never saved as contacts. Google keeps them as "Other contacts" after an email exchange. Merlin reads only their names and email addresses, for the same features described for contacts.readonly, except that Merlin's emails never name them. contacts.readonly doesn't include these people, and no narrower scope reads them. Nothing is written. Email addresses are never shown to another member. People who join agree that their pods (small groups they joined) see names, titles, companies and how well they know them. Merlin says so beside the join button and Connect Google, and one switch turns it off. A member from before that shares only a count unless they turn names on. Never sold, used for ads or AI training. Disconnect deletes it.

### gmail.send

> Merlin uses gmail.send for one thing: Approve and send. The member writes a note, or edits a draft, to someone they know or chose to contact, reads it in Merlin and taps Approve and send. It goes from their own Gmail, so it is in their Sent folder, with 30 seconds to undo. One tap approves one message to one person, at most 50 a day. No bulk sending, no mailing lists. This scope can't read mail or see a reply, so Merlin never sends a follow-up by itself: the member approves it on the day. An AI assistant connected to Merlin can put a draft in front of the member, never send it. Merlin asks for this permission the first time the member taps Approve and send, not when they connect Google. gmail.compose would allow more than Merlin needs. The note's text is deleted once it is sent. Merlin keeps who it went to, the subject, the time and Gmail's ids for 90 days. Stop sending from my Gmail deletes our token for it. Disconnecting Google revokes it. Never sold, used for ads or AI training.

### Later: gmail.metadata (restricted, needs CASA)

Submit only when Gmail goes beyond testers. Before submitting: a CASA assessment (Tier 2 is typical for this size; the assessor confirms the tier) with an authorized lab, paid by Revenue Nomad, renewed every 12 months, and the Privacy Policy's Gmail line moved out of "only for members we invite to test it".

> Merlin uses gmail.metadata only to see who the member emails and when, to show them their own warm paths and to move their own pipeline: an email out to a company they are pursuing marks it Sent, and a reply from someone there marks it Replied. Merlin requests messages with format=metadata and only the From, To, Cc, Date and bulk-mail headers (List-Unsubscribe, List-Id, Precedence, Auto-Submitted), and the fields internalDate, labelIds and payload.headers. It never reads a subject, a snippet, a body or an attachment, and the scope itself cannot return them. It keeps per company the times of the latest email out and in and counts, never message ids or headers. gmail.readonly would expose message bodies Merlin never needs, so the narrower metadata scope is used. Calendar and Contacts can't show replies. Email addresses are never shown to another member. People who join agree that their pods see names, titles, companies and how well they know them, counting who they email. A member from before that shares only a count unless they turn names on. Never sold, never used for ads or to train AI models, and deleted when the member drops Gmail or disconnects.

## (d) Demo video script (about 4 minutes)

Google wants one unlisted YouTube video, in English, on the production domain, showing the whole OAuth flow and each sensitive scope in use. Record with a test member who has a few real-looking meetings and contacts at companies on Merlin (a test Google account with made-up events, never a real member's data). The test member must join with Privacy 1.9 live, with `RN_POD_REACH` and `RN_SEND` on: a member from before it has names in pods off, and another line above Approve and send. For shot 11, `RN_EMAIL_CADENCE` or `RN_INVITE_MONTHLY` is on too. The note in shot 10 goes to a second test address you own. Browser window at full size, address bar always visible. Narrate or caption each step.

| # | Time | Shot | Say or caption |
|---|---|---|---|
| 1 | 0:00 to 0:15 | `https://merlin.revenuenomad.com`, signed out. Scroll to the footer. Hover Privacy and Terms. | "Merlin by Revenue Nomad, a data exchange for fractional executives. The Privacy Policy and Terms are linked from the homepage." |
| 2 | 0:15 to 0:30 | Click Privacy. Jump to Google user data (`/privacy#google`). Pause on the Limited Use sentence. | "Our Privacy Policy has a Google user data section with the Limited Use disclosure." |
| 3 | 0:30 to 0:45 | Back on the homepage, Sign in with the test member (email link or code). | "A member signs in." |
| 4 | 0:45 to 1:00 | Open Your network. Show What Merlin reads and What it never does, and the How Merlin uses your Google data link. Click Connect Google. | "Connecting Google is optional, and connecting it is read-only." |
| 5 | 1:00 to 1:30 | Google's consent screen. Zoom on the address bar until the `client_id=` value is readable. Show the app name Merlin by Revenue Nomad and each requested permission: calendar events, calendar list, contacts, other contacts. Expand each. Click Continue. | "This is the OAuth client under review. Merlin asks for read-only Calendar events, the calendar list, Contacts and Other contacts." |
| 6 | 1:30 to 1:45 | Back in Merlin: the connect moment while it maps, then the result: "you know someone at N companies on Merlin". | "Merlin reads in the background and keeps conclusions only." |
| 7 | 1:45 to 2:05 | **contacts.readonly and contacts.other.readonly.** Open a company in Your network or its record: Your way in, the person the member knows there with their title, from Contacts. Point at a person who came from Other contacts. | "From Contacts and Other contacts: who the member already knows at this company. Only this member sees who." |
| 8 | 2:05 to 2:25 | **calendar.events.readonly.** Your pipeline: a deal at Meeting, "From your calendar on ...". Then Your seats: "We think you held these seats", from months of meetings, with Confirm. | "From calendar events: meetings move the member's own pipeline, and months of meetings suggest past client seats. Merlin never reads event titles, descriptions or locations." |
| 9 | 2:25 to 2:40 | **calendar.calendarlist.readonly.** Show a meeting that lives on a second calendar the test account owns (show it in Google Calendar first, then the same company's meeting in Merlin). | "The calendar list lets Merlin include other calendars the member owns, not only the primary." |
| 10 | 2:40 to 3:10 | **gmail.send.** Open a contact, open the drafted note, change a word, tap Approve and send. Google's consent screen: zoom until `client_id=` is readable, show the one permission, send email on your behalf, and Continue. Back in Merlin: the 30 seconds with Undo. Then the test account's Gmail, Sent: the same note. Last, Messages, Stop sending from my Gmail. | "Merlin sends a note only after the member reads it and taps Approve and send. It asks for this permission at that moment. It goes from their own Gmail, one note to one person, with 30 seconds to undo. They can stop it here at any time." |
| 11 | 3:10 to 3:20 | **Emails.** Settings, "Can Merlin's emails name people you know?", tap the yes. | "Merlin's emails name a member's saved contacts only to that member, and only after they say yes." |
| 12 | 3:20 to 3:40 | **Sharing with a pod.** Signed out, the join form: the line beside the button, "Your pod sees names of people you know, and Merlin records the steps you take. Turn either off any time." Then, as a pod-mate, open a company: names, titles, no email or phone. Last, Settings, Names in my pods, turn it off. | "People agree to this as they join. People in their pods see a name, title and company, Google contacts included. Never an email or phone. One switch turns it off." |
| 13 | 3:40 to 3:55 | Your network, Disconnect and delete everything. Confirm. Show the empty state. Optionally show Merlin gone from the Google Account's third-party access page. | "Disconnect revokes access at Google and deletes what Merlin kept." |
| 14 | 3:55 to 4:00 | End card: merlin.revenuenomad.com/privacy | |

Upload as Unlisted. Paste the link in the verification form.

## (e) Checklist

### Owner, before submitting

- [x] The Terms' governing law is set: the State of Connecticut, disputes in the state and federal courts located in Connecticut (`GOVERNING_LAW`, `DISPUTE_COURTS` in `app/terms/Terms.tsx`).
- [ ] Have a lawyer read `/privacy` and `/terms` (the list under "To confirm" below).
- [ ] Set `RN_SUPPORT_EMAIL` on the production server, so `/privacy` and `/terms` show the address (without it they say "Write to us from revenuenomad.com").
- [ ] Production runs at `https://merlin.revenuenomad.com` with `RN_PUBLIC_URL` set to it; `/privacy` and `/terms` open signed out.
- [ ] Verify revenuenomad.com in Search Console (b).
- [ ] Move Gmail to its own OAuth client in a separate project that stays in Testing (`GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET`), and remove `gmail.metadata` from the main project's scopes.
- [ ] Fill in the consent screen (a), upload `public/brand/merlin-icon-120.png`, add only the five sensitive scopes.
- [ ] Turn on `RN_SEND` on production, so `/privacy` lists sending from Gmail and the video can show it (a1b).
- [ ] Record and upload the demo video (d).
- [ ] Branding: tap Verify Branding, then, once it says Ready to publish, Publish branding.
- [ ] Audience: Publish app, if it still says Testing.
- [ ] With Privacy 1.9 live at `/privacy`: open the Verification Center, paste the justifications (c) and the video link, and submit.

### While Google reviews

- Watch the developer contact inbox and the Cloud Console notifications every day. Google writes from the Trust and Safety team and expects an answer within days.
- Don't change the consent screen, scopes, logo or domains while the review runs: a change can restart it.
- Members can keep connecting meanwhile. An unverified app shows a warning screen and is limited to 100 users.

### If Google asks

| Google asks | Answer |
|---|---|
| The privacy policy doesn't disclose how Google data is used. | Point to `https://merlin.revenuenomad.com/privacy#google`: what is read, how it is used, what is kept, transfers, deletion, and the Limited Use sentence with its link. |
| The homepage doesn't explain the app or link the policy. | The homepage describes Merlin above the fold, and its footer links Privacy and Terms. Send a screenshot. |
| Why calendar.events.readonly and not calendar.readonly? | Merlin already uses the narrower one, and never asks for calendar.readonly. |
| Why not a narrower calendar scope, such as one for events on calendars you own (calendar.events.owned.readonly)? | Check first whether Google offers it for this project. Merlin reads only the primary calendar and calendars the member owns, so if it is offered, switching to it (and dropping calendar.calendarlist.readonly if that scope then covers what Merlin needs) is the easy answer. Changing scopes means a code change in `lib/google/config.ts` and its checks (`scripts/test-google.mts`) and a new demo shot. |
| Why do you need other contacts? | People members work with are often never saved; Merlin reads only names and emails. |
| The demo video doesn't show the client id / the consent screen / a scope in use. | Re-record that shot (d, shots 5 and 7 to 10) and reply with the new link. |
| Why do you need gmail.send, and does Merlin send on its own? | A member can answer someone they know without leaving Merlin. Every note is read and approved by the member with its own tap, signed in, with 30 seconds to undo, and goes from their own Gmail to one person, at most 50 a day. A follow-up set for later comes back to the member to approve on the day: gmail.send can't see a reply, so Merlin never sends one by itself. No bulk sending, no lists, nothing sent by an assistant or by Merlin itself (`lib/send`, `app/api/send` refuses anything but a signed-in tap). |
| Why not gmail.compose, or a mail link? | gmail.compose also lets an app read, change and delete drafts, which Merlin doesn't need. A mail link opens another app, and the member loses track of who they wrote to. |
| Your app sends Google data to an AI assistant. | Only the member's own assistant, only when the member adds Merlin's connector and asks, only company-level conclusions (companies, how many people and how many decide, warmth, how often they met, last contact, next meeting, and past clients the calendar suggests), never contacts' names or emails (`lib/google/index.ts` `myNetworkForClaude`, `lib/mcp/ways.ts`). Merlin's server calls no AI model and nothing is used for training. If Google objects, the connector's `my_network` tool can be limited to companies only. |
| Is Google data shown to other users? | Yes, inside a pod (a group of up to 8 the member joined), for a member who agreed to that as they joined. Merlin says it in plain words beside the join button and beside Connect Google. A member who joined before Privacy 1.9 is never asked and shares no names, unless they turn on Names in my pods themselves, with the same words beside the switch. Pod-mates see each person's name, title and company, Google contacts included, and how well the member knows them. Never an email address or phone number. The name stays hidden for someone at a company in California or outside the US. A pod they said yes to before sees only a count. The member can hide anyone. It stops at once when they turn it off, leave or disconnect (`lib/pods`, `lib/policy/agree.ts`, `POD_SEES`). Nobody outside the pod sees any of it. |
| Domain ownership not verified. | Finish (b) with the account that submits, then reply. |
| Do you need restricted scopes? | No, not in this submission. gmail.send is a sensitive scope and can't read mail. Reading Gmail headers (gmail.metadata) is on a separate project in Testing. |
| How does a user delete their Google data? | Your network, Disconnect and delete everything: Merlin revokes its token at Google and deletes the member's whole network, and what came from Google on their pipeline (`lib/google/index.ts` `disconnectAll`, `forgetIn`; `lib/pipeline.ts` `forgetGoogle`). A pipeline entry Gmail opened that the member never touched is deleted; the rest keep their stages and dates without the name, title and Gmail and calendar details that came from Google. Nothing Google-derived is kept elsewhere: smart ways in, Your way in, moves and Crystal Ball's "You know someone" are worked out from the network when shown. |
| What if the user removes access in their Google Account? | The next read gets `invalid_grant`. Merlin marks the connection Needs reconnecting and records the day (`GoogleLink.goneAt`). Your network says "Google access was removed on (day). Reconnect within 30 days or Merlin deletes what it read from Google on (day)." 30 days later, unless the member connected again, Merlin deletes it the same way (`expireRevoked`, run by the automatic jobs' timer, before the daily reads and before the member's own view). What the member's own assistant saved stays until they delete it. |

## To confirm (owner and lawyer)

These are not on the public pages, or are phrased there conservatively, until someone confirms them.

- **Governing law:** set to the State of Connecticut, where Revenue Nomad is registered, with disputes in the state and federal courts located in Connecticut.
- **Support address:** `RN_SUPPORT_EMAIL` must be set in production; the pages read it at run time.
- **Closing an account:** there is no in-app button. The policy says to write to us and that we will say what we keep (such as payment records). The process, how long it takes, and what stays (ledger rows, facts other members unlocked, signed proposals) need deciding.
- **Backups:** daily snapshots on the server are kept 14 days, off-site copies (which hold Google network data) and safety copies 30 days, then Merlin deletes them itself (`lib/backup.ts` `pruneBackups`, checked in `scripts/test-restore-drill.mts`). A file deleted on the volume leaves the bucket 30 days later. The Privacy Policy says so (1.7). Whether the off-site copy needs its own encryption is for the owner.
- **Hosting region and transfers:** where Railway runs the server and volume, and whether members outside the US need a transfer notice (GDPR, UK GDPR).
- **Privacy law rights:** the policy says members can ask for a copy, a correction or a deletion, and that local law may give more. A lawyer should say whether CCPA/CPRA or GDPR wording, a data controller statement or a representative is needed.
- **Processors' terms:** a data processing agreement, or the provider's standard terms, with Railway, the backup provider, Resend, Stripe and Slack.
- **Seat names from research and outreach:** the policy says names on seats come from members or from research of public professional profiles (US only, unverified until confirmed), and that we may write to a named person so they can claim the seat or take their name off. Confirm that matches what the owner does, and the legal basis.
- **Leaders' names:** company leaders' names and titles from company websites (US headquarters only). The data page used to say titles only; it now says names too, matching `lib/leaders`.
- **Mergers:** the policy says member data may move with Merlin in a merger or sale, under the policy, with notice first.
- **Changes notice:** both pages promise to tell members before a change that matters takes effect.
- **Terms:** the contributions licence (worldwide, non-exclusive, royalty-free, lasting, survives leaving), credits having no cash value and ending with the account, no refunds except where law requires, the liability cap (12 months' fees or $100), the indemnity, and the "not for employment, credit, insurance or housing decisions" line (FCRA). Also whether taxes need a line.
- **E-signature consent:** the signer's consent text (`lib/proposals/types.ts` `consentText`, version `CONSENT_VERSION`) needs its own review before launch, as its comment says.
- **The connector and Google data:** `my_network` sends company-level conclusions from Google to the member's own assistant on request. Confirm the owner is content to describe this to Google as a user-directed transfer (see "If Google asks").
- **Names in emails:** a member who connected Google and answered "Yes, name them" to "Can Merlin's emails name people you know?" can be named people from their own saved contacts in Merlin's emails to that member alone (Privacy 1.9, `lib/policy/names.ts`, `lib/inviteMonthly.ts`, `lib/notify/events.ts`), sent through Resend: fractionals to invite, who they know at a company, and someone they know who changed jobs. Never a contact's address or phone, nothing from Gmail headers or meetings, nobody Google kept by itself as an Other contact.
- **Pods and Limited Use:** agreeing to the Privacy Policy at sign-up shows people in the member's pods the names, titles and companies from their Google contacts, calendar and Gmail headers, never an email or phone. There is no separate question about names. Google's Limited Use rules allow a transfer only to provide a prominent feature, with the member's consent, and Google may ask for a consent of its own rather than one given with a policy. The people named did not consent themselves. Confirm the owner and lawyer are content with that before submitting. This is the part of the application Google is most likely to question.
- **A narrower calendar scope:** check whether `calendar.events.owned.readonly` is available to the project (see "If Google asks").

## Where things are

- Pages: `app/privacy/Privacy.tsx`, `app/terms/Terms.tsx`, shared look `app/legal/LegalShell.tsx`. Effective date and versions: `LEGAL_EFFECTIVE`, `PRIVACY_VERSION`, `TERMS_VERSION`. Bump a version and the date with every change. Privacy 1.9 covers people who join from its release day (`lib/policy/core.ts` `POLICY.starts`); members from before stay on 1.7, which stays readable at `/privacy?v=1.7`, word for word as published (`scripts/fixtures/privacy-1.7.txt`).
- Links: the landing footer (`app/landing/skin/SkinLanding.tsx`), Your credits (`app/post/Settings.tsx` `DataLink`), each Connect Google (`app/post/network/Network.tsx` `GooglePolicyLink`), the signing page and signed copy (`app/sign/Sign.tsx` `SignLegal`), the data page.
- Checks: `scripts/test-legal.mts` (in `scripts/test-all.sh` as `legal`).
- The Limited Use sentence, as on the page:

> Merlin's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.

Linked to https://developers.google.com/terms/api-services-user-data-policy
