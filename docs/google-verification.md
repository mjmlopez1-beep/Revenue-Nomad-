# Google OAuth verification: the submission kit

Merlin asks Google to check the smallest thing it uses today: reading the calendar and contacts of a member who connects Google. Nothing has been sent to Google yet (December 30, 2026). Every sentence below is true of the live app on that day, with Privacy 1.15. If the app or the policy changes, change this kit first.

## The recommendation

**Submit Calendar and Contacts now, read-only. Leave sending from Gmail and reading Gmail for later.**

- Four sensitive scopes, plus `openid` and `email`. A sensitive scope needs Google's review and a demo video. It needs no paid security assessment.
- Google says the review "can take up to 10 days to complete".
- First fix what is under "Before submitting". Google compares the policy, the screens and the video.

## Why Merlin exists (paste into the app description)

> Merlin helps fractional executives find their next client. It shows which companies are likely to hire a fractional leader and who can introduce them. A member can connect Google so Merlin can show the companies where they already know someone.

## Before submitting

Google can refuse, or send questions, on these. The first four are done in the app, and must be live first.

**Done**

1. **The words before Google's page.** Google's Workspace policy: "Your disclosure must accompany and immediately precede a request for user consent" and it "Cannot be placed only in a privacy policy or terms of service". Every Connect Google opens one pop-up that says what is read, and only its button goes to Google (`app/post/network/GoogleAsk.tsx`).
2. **What is read.** The pop-up names email addresses and people emailed but never saved, as the policy does.
3. **The line about names in pods.** It shows only while names pass (`RN_POD_REACH`).
4. **Gmail on the homepage.** Works with Google lists Calendar and Contacts.

**Policy words, each needs the owner's yes**

5. **Pods.** Privacy 1.15 says pod-mates see names from Google. On the live app `RN_POD_REACH` is off, so a pod sees a count and never who.
6. **Where to disconnect.** The policy says On Your network. The switch is in Settings, Connections, Google.
7. **A merger or sale.** The policy says members are told first. Google asks for "explicit prior consent from the user".
8. **Clay, while `RN_CLAY` is on.** Enrich with Clay can send Clay the name and the company website of someone the member knows from Google. The policy's list of Google transfers leaves it out.

**One more to decide**

9. **A narrower calendar scope.** Merlin reads only calendars the member owns, and `calendar.events.owned.readonly` covers just those. Google wants "an explanation for why a narrower scope isn't sufficient".

## (a) The OAuth consent screen

In Google Cloud Console, the main project (the one whose client is `GOOGLE_CLIENT_ID`): Google Auth Platform, then Branding, Audience, Data Access and Clients.

| Field | Value |
|---|---|
| App name | `Merlin by Revenue Nomad` |
| User support email | `hello@revenuenomad.com`. The console offers only the address of the person signed in, or a Google Group they manage. |
| App logo | `public/brand/merlin-icon-120.png` (120 x 120 PNG, under 1 MB) |
| Application home page | `https://merlin.revenuenomad.com` |
| Application privacy policy link | `https://merlin.revenuenomad.com/privacy` |
| Application terms of service link | `https://merlin.revenuenomad.com/terms` |
| Authorized domains | `revenuenomad.com` |
| Developer contact information | An address someone reads every day. Google writes there. |
| User type | External |
| Publishing status | In production |

**Scopes (Data Access): exactly these, nothing else.**

| Scope | Type | Used for |
|---|---|---|
| `openid`, `email` | non-sensitive | Which Google account was connected. |
| `https://www.googleapis.com/auth/calendar.events.readonly` | sensitive | Who the member met, and when. |
| `https://www.googleapis.com/auth/calendar.calendarlist.readonly` | sensitive | The other calendars the member owns. |
| `https://www.googleapis.com/auth/contacts.readonly` | sensitive | Saved contacts: name, email, company, title. |
| `https://www.googleapis.com/auth/contacts.other.readonly` | sensitive | Other contacts: name and email. |

The list must match what the app asks for (`MAIN_SCOPES` in `lib/google/config.ts`). A scope the app asks for and the list lacks brings back the warning screen. Leave out every Gmail and Drive scope, and `calendar.readonly`.

**The OAuth client** (Clients, the Web application whose id is `GOOGLE_CLIENT_ID`): one Authorized redirect URI, `https://merlin.revenuenomad.com/api/integrations/google/callback`. Remove test addresses. `RN_PUBLIC_URL` on the server is `https://merlin.revenuenomad.com`.

**APIs on:** Google Calendar API and People API.

## (b) Verify revenuenomad.com in Search Console

Use the Google account that owns the Cloud project.

1. Open https://search.google.com/search-console, Add property, **Domain**, type `revenuenomad.com`, Continue.
2. Copy the TXT record Google shows (`google-site-verification=...`).
3. At the DNS host, add a TXT record on the root (`@`) with that value. Leave the other records alone.
4. Back in Search Console, Verify. DNS can take a day.
5. If someone else verified the domain, they add this account as an Owner under Settings, Users and permissions.

## (c) Scope justifications, ready to paste

One box for all: paste the first. A box each: paste the four after it. Each is 1,000 characters or fewer (`scripts/test-legal.mts` checks).

### All four permissions

> Merlin shows fractional executives which companies they already know someone at. Everything is read-only, and connecting is optional.
> calendar.events.readonly: who they met and when. Never titles, descriptions or locations. Free/busy scopes leave out guests.
> calendar.calendarlist.readonly: finds the other calendars they own.
> contacts.readonly: names, emails, companies and titles of saved contacts.
> contacts.other.readonly: names and emails of people they emailed but never saved.
> Only the member sees who they know. A pod (a small group they joined) sees a count at each company, and only after they say yes to counting. People they pick to invite get an email. Merlin's emails to the member name a contact only after a yes. Their own AI assistant, if they connect one, gets companies and counts, never names. Never sold, used for ads or used to train AI. Turning Google off revokes access and deletes what Merlin read.

### calendar.events.readonly

> Merlin shows a member who they met at a company and when. It also moves a deal in their own pipeline to Meeting, suggests past clients from months of regular meetings, and ranks companies by who they really know. A past client is added only when the member confirms it. Merlin reads each event's start time, status, type and guests (email, name, response, organizer) on calendars the member owns, for the past 24 months and the next 30 days. It asks Google to leave out the title, description, location and attachments. Nothing is written. Free/busy scopes don't return guests, and Merlin needs to know who a meeting was with. A pod (a small group the member joined) sees only a count of people at a company, and only after the member says yes to counting. Never sold, used for ads or used to train AI. Turning Google off deletes it.

### calendar.calendarlist.readonly

> Many members keep client meetings on a second calendar. Merlin uses this scope only to find the calendars the member owns, up to 10 with the main one, so the meetings it shows cover their whole week. It reads each calendar's id, whether it is the main one, the member's access role and whether it was deleted. It never asks for a calendar's name, description or sharing settings. Nothing is written. Without this scope Merlin can read only the main calendar.

### contacts.readonly

> Merlin shows a member which companies they know someone at, and who. It reads each saved contact's name, email addresses, company and job title, and matches them to companies on Merlin. Merlin also tells the member when someone they know has a new job, and lists fractional executives they know so they can invite them. Only people the member picks are emailed. Merlin's emails to the member name a contact only after the member says yes. Merlin never asks for phone numbers, addresses, birthdays, notes or photos. Nothing is written. Calendar events alone miss the people a member knows and hasn't met lately. A pod (a small group the member joined) sees only a count of people at a company, and only after the member says yes to counting. Never sold, used for ads or used to train AI. Turning Google off deletes it.

### contacts.other.readonly

> Many people a member works with are never saved as contacts. Google keeps them as "Other contacts" after an email. Merlin reads only their names and email addresses, and matches them to companies on Merlin by the address, so the member sees who they already know there. contacts.readonly doesn't return these people. Nothing is written. A pod (a small group the member joined) sees only a count of people at a company, and only after the member says yes to counting. Never sold, used for ads or used to train AI. Turning Google off deletes it.

## (d) Demo video (about 2 minutes 20 seconds)

Google's page sets no shortest length. It asks for four things: the grant process in English, the app name on the consent screen, the address bar with the client ID, and what each sensitive scope does in the app. Each has a shot below.

**Get ready**

- A new Google account made for the video, with Google's language set to English. Never use a real inbox.
- Three people who say yes to being in the video, each at a different company already on Merlin. The video shows their name and company. Never put a stranger, or a made-up person at a real company, in it.
- Person A: a saved contact with company and title, and one calendar meeting this month.
- Person B: one meeting this month on a second calendar named Clients, made in the same account.
- Person C: not saved as a contact. Send them one email from the test account, then check that they show under Other contacts at contacts.google.com.
- A weekly meeting with person B from 8 months ago to last month, for shot 8.
- When Google Calendar asks to send invitations, choose Don't send.
- A Merlin test member, signed in, with set-up done. Full window, address bar in view, one take per shot.

| # | Length | Shot | Say |
|---|---|---|---|
| 1 | 10 s | `https://merlin.revenuenomad.com`, signed out. Scroll to the bottom. Point at Privacy and Terms. | "This is Merlin by Revenue Nomad. It helps fractional executives find their next client. Privacy and Terms are linked here." |
| 2 | 10 s | Open `/privacy#google`. Stop on the first sentence. | "This is how Merlin uses Google data, with the Limited Use statement." |
| 3 | 15 s | Signed in: Settings, Connections, Google, Details. Tap Connect Google. The pop-up opens: point at its three lines. Tap Continue with Google. | "Connecting Google is optional and read-only. Merlin says what it reads before Google asks." |
| 4 | 35 s | Google's pages. Pick the account. On the warning screen, open Advanced and go on. On the consent screen, click into the address bar and show `client_id=`. Show the app name. Show each permission. Tick them all. Continue. | "Google shows the name, Merlin by Revenue Nomad. This is our client ID. Merlin asks to see calendar events, the list of calendars, contacts and other contacts. All are read-only." |
| 5 | 10 s | Back in Settings: "Google is connected" and the number of people it added. | "Merlin matches them to companies on Merlin." |
| 6 | 20 s | Warm Paths: person A's company, with their name and "You met this month". Open the company. | "Contacts tells Merlin that I know this person, and their title. Calendar events tell it when we last met." |
| 7 | 20 s | Google Calendar: person B's meeting on the Clients calendar. Then person B's company in Warm Paths. | "This meeting is on a second calendar I own. The calendar list lets Merlin find it." |
| 8 | 10 s | Settings, Your seats: "companies your calendar shows you met with for months". Show Confirm. | "Months of meetings suggest a past client. Nothing is added until I confirm." |
| 9 | 10 s | Person C at contacts.google.com, under Other contacts. Then person C's company in Warm Paths. | "I emailed this person and never saved them. Other contacts lets Merlin show that I know them." |
| 10 | 10 s | Settings, Connections, Google: the switch, then Turn off and delete. | "Turning Google off ends Merlin's access and deletes what it read." |

Upload it to YouTube as Unlisted. Paste the link in the form.

## (e) Checklist

- [ ] The list under Before submitting is done, and the policy that says so is live.
- [ ] `/privacy` and `/terms` open signed out and show `hello@revenuenomad.com` (`RN_SUPPORT_EMAIL`).
- [ ] The domain is verified (b).
- [ ] Data Access lists exactly the scopes in (a).
- [ ] Branding: Verify Branding, then Publish branding.
- [ ] Audience: Publish app. The status reads In production. Set `RN_GOOGLE_PUBLISHED=1` on the server: the pop-up then says what to click on the warning page.
- [ ] The video is up (d).
- [ ] Verification Center: paste (c) and the video link. Submit. Then set `RN_GOOGLE_CHECKING=1`: Settings then says Google is checking Merlin.
- [ ] After Google says yes: set `RN_GOOGLE_VERIFIED=1` on the server. Both lines go away, and Google is offered first.

### Until Google says yes

| Status | What a member sees | Limit |
|---|---|---|
| Testing | Only listed test users can connect, after a warning. | "limited to up to 100 test users". The connection "will expire seven days from the time of consent". |
| In production, not verified | A warning screen first. Anyone can go on past it. | "100 new users in total". The cap "applies over the entire lifetime of the project, and it cannot be reset or changed". |
| Verified | Google's normal consent screen. | None for these scopes. |

Google asks for In production before it takes a submission. It also ends the seven-day sign-outs. Each member who connects before Google says yes uses one of the 100.

During the review, answer Google's email the same day and leave the name, logo, links and scopes alone.

### If Google asks

| Google asks | Answer |
|---|---|
| Where does the policy cover Google data? | `https://merlin.revenuenomad.com/privacy#google`: what is read, used, kept, passed on and deleted, and the Limited Use statement. |
| Why not a narrower calendar scope? | Free/busy scopes don't return guests. Merlin reads only calendars the member owns, so if `calendar.events.owned.readonly` is offered, move to it. That is a change in `lib/google/config.ts` and its tests, and a new shot 4. |
| Why Other contacts? | Members email many people they never save. Merlin reads a name and an email address, nothing else. |
| Do other users see Google data? | A pod-mate can see how many people the member knows at a company, never who. Both must have said yes to counting. Merlin asks: "Let your pod count who you know?" and says "Google contacts included. They don't see who." (`lib/pods/core.ts`) |
| Does Google data go to an AI model? | Merlin's server sends none (`sendable` and `rulesOnly` in `lib/workflows/graphRun.ts`). If the member connects their own assistant and asks, it gets companies, counts, warmth and dates, never a contact's name or email (`myNetworkForClaude` in `lib/google/index.ts`). |
| Who else gets it? | Railway hosts Merlin, and off-site copies are kept in a storage bucket Revenue Nomad controls. Resend carries the invites a member sends and the emails Merlin sends that member. |
| How does a member delete it? | Settings, Connections, Google, switch it off, Turn off and delete. Merlin revokes its access at Google and deletes what it read. |
| What if they remove Merlin in their Google Account? | Merlin's next read fails and it says so. 30 days later it deletes what it read, unless they connect again. |

## Later

### Adding gmail.send (Approve and send, `RN_SEND`)

It costs a second review, of that scope: a justification, a new video that shows it in use, and up to 10 days again. The four scopes above stay approved. Keep `RN_SEND` off until Google says yes: "If your app starts to use the new sensitive or restricted scopes before your app is verified and approved to use them", members see the warning screen again and the 100-user cap applies. Google also says: "Don't attempt to 'future proof' your access". So ask for it when it is about to go live.

### Gmail in its own Google Cloud project

Reading Gmail headers (`https://www.googleapis.com/auth/gmail.metadata`) is a restricted scope. It needs CASA, a paid security assessment, and a new check every year. It is for listed testers only (`RN_GOOGLE_GMAIL=1`, `RN_GOOGLE_GMAIL_TESTERS`). Keep it out of the main project:

1. Make a second Google Cloud project and turn on the Gmail API there.
2. Give it the same branding, External, Testing, with `openid`, `email` and `gmail.metadata` only. Add each tester.
3. Make a Web application client with the same redirect URI as the main one.
4. On the server set `GOOGLE_GMAIL_CLIENT_ID` and `GOOGLE_GMAIL_CLIENT_SECRET`. Never put them in the repo or a message.

Add Gmail then asks on that client, and Merlin keeps its key apart from the main one.

### Files from Google Drive (`RN_GDRIVE`)

`drive.file` is not sensitive: Merlin sees only the files a member picks. Add it under Data Access before it is switched on. It is asked for alone, on a tap.

## To confirm (owner and lawyer)

- Points 5 to 9 under Before submitting.
- Names in pods. If `RN_POD_REACH` goes on, pod-mates see names from Google, and the people named said yes to nothing. Google allows a transfer only for a prominent feature "and only with the user's consent". Leave Google out of names, or ask for that yes on its own, and tell Google first. This is the change most likely to be refused.
- Merlin's emails to that member alone can name a saved contact, after a yes in Settings. They go through Resend.
- Off-site backups hold Google data for up to 30 days. Decide whether they need their own encryption.
- A lawyer reads `/privacy` and `/terms`.

## Google's pages, read December 30, 2026

- API Services User Data Policy ("Last updated February 15, 2024"): https://developers.google.com/terms/api-services-user-data-policy
- Workspace user data and developer policy: https://developers.google.com/workspace/workspace-api-user-data-developer-policy
- Sensitive scope verification (10 days, home page, policy, video): https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
- Unverified apps: https://support.google.com/cloud/answer/7454865
- Manage App Audience (Testing, seven days, the cap): https://support.google.com/cloud/answer/15549945
- Changes to approved app (new scopes): https://support.google.com/cloud/answer/13464018
- Submitting your app for verification: https://support.google.com/cloud/answer/13461325
- **Not read, open them before recording:** Verification requirements (https://support.google.com/cloud/answer/13464321) and Demo video (https://support.google.com/cloud/answer/13804565).

## Where things are

- Pages: `app/privacy/Privacy.tsx`, `app/terms/Terms.tsx`. Code: `lib/google`. Checks: `scripts/test-legal.mts`.
- The Limited Use sentence, as on the page, linked to Google's policy:

> Merlin's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.
