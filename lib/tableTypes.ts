/**
 * The read model Merlin's API returns, and the actions it accepts.
 * Shared by server (lib/table.ts) and client (no Node imports).
 */
import type { Pic } from "./avatar";
import type { OppKind } from "./oppKind";
export type { Pic } from "./avatar";
import type { Entity } from "./tableFields";
import type { RadarStats } from "./radar/types";
import type { CompanyLeads, LeadersRunSummary } from "./leaders/types";
import type { SellsMore } from "./sells2/types";
import type { CompanyFunding, FundingAdminStats } from "./funding/types";
import type { HealthStats } from "./health";
import type { MeSteps } from "./policy/steps";
import type { StorageReport } from "./storage";
import type { Freshness, UsageFunnel } from "./funnel";
import type { MovesWire } from "./moves";
import type { Channel, ManualStage, MoveStage, PipelineView, Stage } from "./pipeline";
import type { PeersView } from "./peersCore";
import type { VoiceProfile } from "./voice";
import type { CreditsMeter } from "./creditsMeter";
import type { ListAlert, ListKind } from "./mcp/alerts";

/**
 * What one field looks like to the viewer.
 * - empty: nobody has added it yet (adding it earns a credit)
 * - locked: someone added it; unlocking costs 1 credit. Never carries the value.
 * - value: visible. `mine` = the viewer added it; `ver` = confirmations by members (a fact
 *   from our own records or the scan with none has ver 0); `iv` = the viewer confirmed it;
 *   `system` = set by the system.
 * - `from` (on value and locked): where a fact nobody added by hand came from. "records" is
 *   Revenue Nomad's own records (the seed), "posting" is the job posting the weekly scan read.
 *   Left out on a fact a member added.
 * - reported: under review. Two members' reports hide a fact for everyone until an admin
 *   reviews it; one report hides it only for that reporter (`mine` is then false). A report
 *   by the seat holder on their own seat, and "This isn't me" on a name a member added, hide
 *   the fact for everyone at once. `byMe`: the viewer is one of the members who reported it
 *   (so the screen can say "You reported this"). Left out otherwise.
 */
export type Cell =
  /** `find`: a person's email the email finder can look for, for this member only (perform "findEmail": free, private to them). */
  | { s: "empty"; find?: true }
  | {
      s: "locked";
      ver: number;
      from?: "records" | "posting" | "research" | "website" | "pattern" | "ownsite" | "starter";
      /** The month the hidden fact is from (YYYY-MM; a seat's rate only YYYY), for a member's fact or the scan's. Its lock says "From a fellow fractional, Mar 2026" (lib/provenance.ts). */
      mon?: string;
      /** A likely email (from "pattern"): how many members' emails at the company's domain follow its pattern. Never a verified email. */
      likely?: number;
      /** A rate on Free (lib/tableFields.ts RATES_PRO): never sold, it shows on the trial, Pro and Ultra. Say "Rates are on Pro", never a price. */
      pro?: true;
      /**
       * A person's email or phone the member may prove blind ("Have their email?", perform "proveContact"): "credit" when a
       * match pays them 1 credit now, "free" when it only shows it (Merlin's own, or already verified). Left out otherwise.
       */
      prove?: "credit" | "free";
    }
  | {
      s: "value";
      v: string;
      mine?: boolean;
      ver: number;
      iv?: boolean;
      /** A member's fact that counts as verified: the month it was (YYYY-MM), "Verified Nov 2026". */
      vat?: string;
      /** Confirming it pays this viewer 1 credit now (the first 3 for a new fact, then 1 each 12 months), before the daily cap and the pending rule. */
      pay?: true;
      system?: boolean;
      /**
       * Where a fact came from when no member added it: our records, the job posting, Revenue Nomad research (a company the weekly scan
       * added, filled from our records), or the company's own website (an About text read from its homepage, lib/about, or a leader
       * read from its team page or a press release, lib/leaders: "Company website"). "pattern": a likely email for a leader from the
       * company's website, built from the pattern of the emails members added at its domain (`likely` says how many).
       */
      from?: "records" | "posting" | "research" | "website" | "pattern" | "ownsite" | "starter";
      /** A company fact read from its own website (how it sells, lib/about/sells.ts): the day the site was last read for it. "From the company's website, checked Nov 24". */
      checked?: string;
      /** A likely email: how many emails on file at the company's domain follow its pattern. It is never shown as verified. */
      likely?: number;
      /** The viewer spent a credit to see this value (it counts in their Unlocked list). Free values never carry it. */
      paid?: boolean;
      /** An email the email finder found for this viewer only (State.finds): private to them, never shared, never sold. */
      found?: true;
      /** Seat holder only: the viewer claimed this seat from the seat scan (claimSeat), so it reads "You claimed this". */
      claimed?: boolean;
      /**
       * Seat holder only: a name from public profiles that nobody has verified yet (the person
       * didn't claim the seat, two members didn't confirm it and no admin did). The app shows a
       * Verify button beside it. Sent only on a value, so only to a viewer who can see the name.
       */
      unverified?: boolean;
      /**
       * Seat holder only: the name belongs to a Merlin member who has signed in (their
       * title; `you` when it's the viewer). Left out for a member who never signed in, the same
       * test the seat holder picker uses, so "Member" always means someone on Merlin now.
       */
      member?: { title: string; you?: boolean };
      /**
       * Company About only: the company has an About the viewer can see, but the table leaves its
       * text out (`v` is ""). GET /api/table?about=<companyId> returns the cell whole, as the
       * table used to carry it (lib/table.ts aboutCells, which server-side readers call too).
       */
      lazy?: true;
      /**
       * A company fact a member fixed, waiting for one other member to agree (perform "fix" and "pickFix").
       * `mine`: the viewer made the fix, so `v` above is already their value and `was` is what everyone else
       * still sees. Otherwise `v` here is the fix, and the viewer can pick which of the two is right.
       */
      fix?: { v: string; mine?: true; was?: string };
      /**
       * Members reported this fact and an admin has not looked yet (owner, Dec 15, 2026: never "Under review" with no
       * value). The value still shows: "verify" to a member who can confirm it (the existing verify action, its rules
       * and its credit), "reported" to the member who reported it. The member who added it sees it plainly (no flag).
       * Never on a person's facts or a seat holder's name: those stay hidden while reported ({ s: "reported" }).
       */
      review?: "verify" | "reported";
    }
  | { s: "reported"; mine: boolean; byMe?: boolean };

export interface PersonRec {
  id: string;
  /** Null for a person at the company level (e.g. a decision maker). */
  engagementId: string | null;
  source: string;
  /** Keyed by contact field: name, title, relationship, email, phone, linkedin. */
  cells: Record<string, Cell>;
  /**
   * A leader read from the company's own website (source "Company website", lib/leaders): when it was
   * read there, and the page. `url` is left out at a locked company, and is the very page the person
   * was read on only for a viewer who sees their name (it may spell it).
   */
  site?: { at: string; url?: string };
}

export interface EngagementRec {
  id: string;
  source: string;
  /** Corroborated by the client company. */
  verified: boolean;
  /** Keyed by engagement field: function, role, type, status, operator, start, end, rate, hours, posting, revenue, employees. */
  cells: Record<string, Cell>;
  people: PersonRec[];
  /** ISO time of the newest fact on this engagement (for "new" badges). */
  updatedAt: string | null;
  /**
   * The viewer is the linked seat holder. Every fact on their own seat is visible to them
   * without credits, and they are the best person to fill in what's missing ("Your seats").
   */
  yours: boolean;
  /**
   * A seat Revenue Nomad found (source "Seat scan") that no member has claimed: nobody is named on
   * it, or the name on it came from public profiles and is unverified (Cell.unverified). Its
   * fractional is not on Merlin yet. The seat holder cell is empty ("Not on Merlin yet") or locked
   * like any named seat's, and is never added to. A member who held it claims it ("claimSeat").
   * Left out on every other seat.
   */
  claimable?: boolean;
  /** The viewer said this seat is theirs ("This is me") and the name on it isn't theirs: an admin is checking. */
  claimWaiting?: boolean;
  /**
   * The viewer's own seat at a company they added, not confirmed yet (State.pendingSeats): what they
   * add at that company is held and earns 0 until a member (or an admin) confirms it. Left out otherwise.
   */
  pending?: true;
  /**
   * A seat a member added at a company new to Merlin that nobody has confirmed yet (State.pendingSeats), whoever views
   * it: the page labels it "Unconfirmed", never "Current", and leaves it out of the counts it shows (audit b9).
   */
  unconfirmed?: true;
  /** The title the open role's own posting says it reports to (lib/facts/posting.ts, RN_SITE_FACTS=1): a title, never a name. Left out at a locked company. */
  reportsTo?: string;
  /**
   * An open role on file that is no sign of this company hiring now (RN_SITE_FACTS=1): the last scan of its board did not
   * list it, it was posted too long ago, or its own posting is for another company. Never "Hiring now". Left out otherwise.
   */
  quiet?: true;
  /** A title that names a leader's rank for work that is not leading a function ("Piano Teacher / Music Director", lib/roleLevel.ts "support"), with RN_SITE_FACTS on. Left out at a locked company. */
  support?: true;
  /**
   * The seat's title reads below Lead: a Manager or Staff title ("Fractional Finance Manager",
   * "Fractional Content Engineer", isBelowLead in lib/seniority.ts). The server reads the stored
   * title, whether or not the viewer can see it, and sends only this flag, never the title.
   * "Recently hired" and everything built on it count leadership seats only (isLeaderHire in
   * app/post/model.ts). The seat still counts as a hire everywhere else (isHire). Left out on every
   * other seat.
   */
  belowLead?: boolean;
  /**
   * A fractional service a firm named this company as a client for (outsourced accounting,
   * bookkeeping, freelance marketers: scripts/add-firm-clients.mjs), not a fractional leader's seat.
   * It makes the company fractional friendly (Friendly.services) but is not a hire: never a repeat
   * hirer, Functions hired or the benchmarks (isHire). Left out on every other seat.
   */
  service?: boolean;
  /**
   * The viewer can "Invite to connect" this seat's holder: they see the name, and the holder is not
   * a member who has signed in (a name from public profiles, or a member who never signed in), so
   * the seat's claim link is how they get on Merlin and connect. `path` is that link with the
   * viewer's invite code ("/claim/<token>?ref=<code>", lib/claimToken.ts). `at`: when the viewer
   * sent it (one record per member and seat). Left out on every other seat, and on a server
   * without the seed key (no claim links).
   */
  invite?: { path: string; at?: string; n?: number; connected?: true };
  /** A named holder who isn't on Merlin, and whom the viewer can still turn to by name. Left out for anyone who isn't to be asked. */
  askable?: true;
  /** A seat holder on Merlin whose name the viewer sees here: their picture (lib/pictureCore.ts). Left out otherwise. */
  holderPic?: Pic;
  /**
   * Open roles found by the weekly scan (and open roles from the seed): the day the posting
   * was first seen and the day it stopped being listed (ISO dates). Free to see and to filter on.
   * Both are left out on a seat that was never listed as an open role; `closed` is null while
   * the role is still open.
   */
  opened?: string | null;
  closed?: string | null;
  /**
   * The same two moments as full ISO times, to show in the viewer's own time zone. `opened` is
   * the day the scan first saw the posting, which is not the day it was posted.
   */
  openedAt?: string | null;
  closedAt?: string | null;
  /** An older posting Merlin found late: an open role like any other, which no list or count calls new. */
  earlier?: true;
  /** It has no link to a posting on file (lib/noLink.ts): the company is asked about it, and nothing says there is a posting to open. */
  noLink?: true;
  /** The ISO day the job board says the role was posted, when it gives one. */
  posted?: string | null;
  /** ISO time a scan last saw the posting listed. */
  lastSeen?: string | null;
  /**
   * What kind of opportunity a listing is (lib/oppKind.ts), only when it is not a direct client's: a confirmed engagement
   * through an intermediary ("via", still active demand, labeled), a talent network's or firm's call, a marketplace, a
   * staffing firm with no client named, an evergreen application, a full-time opening or a contract project. Only
   * direct and via count as hiring now (app/post/model.ts isDemandRole). `kindWhy`: the rule that decided, in plain words.
   * `through`: the intermediary's name on a via listing, left out while the company is locked.
   */
  kind?: OppKind;
  kindWhy?: string;
  through?: string;
  /**
   * Still open on file, but a clean scan of its board has run since it was last seen and did
   * not list it ("Not seen in the last scan"). Left out of ScanSummary.openNow.
   */
  unseen?: boolean;
}

export interface Friendly {
  /** 0 to 100. */
  score: number;
  tier: "High" | "Medium" | "Low" | null;
  /**
   * Seats held fractionally: a fractional type (Fractional, Interim, Advisory, Project), a seat a
   * member published, or a seat a member added with no type. Open roles and postings that came
   * down with no seat holder named are not hires and are not counted.
   */
  fractional: number;
  /** Open fractional roles (demand scans or status Open role). */
  open: number;
  /** Distinct GTM functions hired fractionally (the seats counted in `fractional`). */
  functions: string[];
  /** Members who worked there (any engagement or story). Good for intros. */
  operators: number;
  /** Fractional engagements that started in the last two years. */
  recent: number;
  /**
   * GTM functions of the open roles there now. An open role is a posting, not a hire, so its
   * function is here and not in `functions` (show these as "Hiring now"). A posting that closed
   * with nobody named as its seat holder counts in neither list. Empty when nothing is open.
   */
  hiring?: string[];
  /**
   * Fractional services on file (EngagementRec.service): a firm named the company as a client for
   * outsourced accounting, freelance marketers and the like. Fractional friendly counts them as a
   * past seat (the score and the Past seat tier), but they are not hires: never in `fractional` or
   * `functions`, so never a repeat hirer. Left out when there are none.
   */
  services?: number;
}

export interface CompanyRec {
  id: string;
  name: string;
  /**
   * The company has an active open role and the viewer hasn't unlocked it: `name` is
   * HIDDEN_COMPANY, website, LinkedIn and the About come back locked (no About text goes out
   * while the name is hidden: the page describes it by its free facts), HQ is cut to its region and `iconDomain` is null: the page draws the logo from GET
   * /api/logo/<id> (lib/logo.ts), which never names the domain. Unlock with { type: "unlock", entity: "company", id, field: "identity" }.
   * That one credit also opens the role, the posting and the posted rate of each open role there.
   */
  hidden?: boolean;
  /**
   * Nothing is on file here but the company's name, website, LinkedIn page and logo (lib/emptyRow.ts), and the viewer has
   * not opened it: it opens for 0 credits, on every plan, outside the trial's opens and the day's unlocks, up to EMPTY_OPENS_DAILY a UTC day. The page says "Nothing is on
   * file here yet." and "Open it free". Left out everywhere else.
   */
  empty?: true;
  /**
   * Client only, on the Crystal Ball day's rows: a locked company's name shown there free for a
   * trial or Pro member (RadarRow.name). The company stays locked and unbought everywhere else.
   */
  shownName?: string;
  /** Domain to draw the logo from (Website, or a looked-up domain). */
  iconDomain: string | null;
  /** Keyed by company field: website, industry, employees, revenue, hq, linkedin, about. */
  cells: Record<string, Cell>;
  /**
   * The country the HQ names ("United States", "United Kingdom"), read from the HQ however it
   * was typed (lib/geo.ts normalizeHq). Null when there is no HQ or it names no place. Sent for a
   * hidden company too (the HQ cell keeps only its region there).
   */
  country?: string | null;
  /** The US state ("California") or the region or province ("Ontario", "England") the HQ names, else null. */
  region?: string | null;
  friendly: Friendly;
  engagements: EngagementRec[];
  /** Company-level people (decision makers). People tied to an engagement are under that engagement. */
  people: PersonRec[];
  following: boolean;
  /** Fact counts across the company, its engagements and people. */
  facts: { known: number; locked: number; missing: number };
  updatedAt: string | null;
  /** Its newest facts came with an older posting the scan found late: not new since anyone's last visit. */
  earlier?: true;
  /**
   * When Merlin last checked anything at this company (ISO): the newest of a fact added or changed, its website or team
   * page read, and an open role seen on its board. The record says "Checked 3 days ago". Left out when none is on file.
   */
  checkedAt?: string;
  /**
   * A company a member added to Merlin that nobody has confirmed yet (a seat there waits in State.pendingSeats): the page
   * says "Unconfirmed", never "Checked today" (audit b9).
   */
  unconfirmed?: true;
  /** The viewer added something here. */
  mine: boolean;
  /**
   * The viewer created this company (added it to Merlin). Its pick lists earn without the
   * daily limit of 5 (Me.sellEarnLeft), as on a company where they hold a seat. Left out otherwise.
   */
  added?: boolean;
  /**
   * The viewer paid to see this company while it was hidden (Unlock company, or the role or the
   * posting of its open role, which is the same purchase). Left out otherwise, also for a company
   * the viewer sees because they added to it or held a seat there.
   */
  unlocked?: boolean;
  /**
   * The viewer opened this company, whatever way it opened: paid for, free, in the trial, on their plan (they looked
   * at its record), or by someone they know there. "You opened" lists these. Left out while it is locked to them.
   */
  opened?: true;
  /**
   * Open to the viewer only because of a warm path (lib/paths/opens.ts), at no credit: "know" (someone they know is on
   * Merlin's record there, or in their connected Google), "fellow" (a fractional they are connected with held a seat
   * there). Left out when it is locked, theirs for another reason, or open by their plan. The record says why it is open.
   */
  warm?: "know" | "fellow";
  /**
   * Named for one answer only: the viewer looked this company up by its exact name or website
   * (GET ?find=), and the tables still lock it. The page shows it in that search and in the record
   * opened from it, never in a table. Unlock company keeps it named there.
   */
  found?: true;
  /**
   * Who leads each function, read from the company's own website (lib/leaders): the function,
   * level, full-time or fractional, since when, and the page (left out at a hidden company). Never
   * a name. Free, as the company's basics are. Left out when nothing is on file.
   */
  leads?: CompanyLeads;
  /**
   * Its open roles from its own career feed, full-time ones included (lib/read/careers.ts): title, function, day and the
   * posting's link ("locked" at a locked company), and what each posting says about who leads the function. Left out
   * when no career feed answered.
   */
  careers?: import("./read/careers").CompanyCareers;
  /**
   * Raises from SEC Form D filings (lib/funding), newest first: the amount, the day it happened and
   * the kind of security when the filing says, source "SEC filing". A public-source company fact,
   * free like industry and size. At a locked company the band and the month show instead of the
   * exact amount and day (they would find the filing on EDGAR, and with it the name). Left out when none.
   */
  funding?: CompanyFunding;
  /** The money the company's own page or posting says it raised (lib/facts, RN_SITE_FACTS=1), as one line with its source, and the day it was read. Left out at a locked company, and when the filings give the same raise. */
  saysRaised?: { line: string; checkedAt: string };
  /** What the company's own pages add for likeness (lib/like.ts), only while RN_LIKE2 is on. Matching reads it; no page prints it. */
  sellsMore?: SellsMore;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  title: string;
  /** The viewer's GTM function (from onboarding or their title). */
  function: string | null;
  /** What they came for (onboarding). */
  goal: string | null;
  onboarded: boolean;
  /** Never negative. When the ledger is below zero (a fact was removed after its credit was spent) the shortfall is in `owed`. */
  credits: number;
  /** Credits owed when the ledger is below zero, else 0. Earning pays it off first. */
  owed?: number;
  /**
   * Unlocks left today under the daily limit: 100 in any 24 hours, 25 in an account's first 24
   * hours (null = no limit in play). Lower than `credits` means the limit binds before the balance.
   */
  unlocksLeft?: number | null;
  /**
   * A free company open is left today. Trial and Pro (billing live): any company opens free, up to
   * PRO_OPENS_DAILY a UTC day (`proOpens`), outside the day's unlock limit. Billing off: the one
   * free company of the day, which counts toward the day's unlocks like a paid one (a company is 2
   * of them). Never on Free while billing is live: there the free one is Crystal Ball's (`crystal`).
   */
  freeCompany?: boolean;
  /** The trial, billing live: companies it still opens in full today, of TRIAL_OPENS_DAILY. Left out otherwise. */
  proOpens?: { left: number; of: number };
  /** Today's undos of an unlock are used (UNLOCK_UNDOS_DAILY): no page offers one before the spend. */
  undosUsed?: true;
  /**
   * A first the member reached and hasn't seen marked yet (lib/milestones.ts milestoneDue): their first note sent,
   * first reply or first win, from their own pipeline, in the last MILESTONE_FRESH_DAYS days. `company` is its public
   * id. Null when there is none (always sent, so an action's Me clears it).
   */
  milestone?: { kind: "sent" | "replied" | "won"; company: string; at: string } | null;
  /** Pro and Close, billing live: everything opens with no credit and no daily cap, except a person's email and phone (CONTACT_PRICE each). */
  openAll?: true;
  /** Get started: a first note went out (a deal at Sent, an invite or a conversation), and Google or LinkedIn connections are in. */
  /** Pods are on (RN_PODS). `reach`: names may pass in pods (RN_POD_REACH); otherwise counts only. `names`: this member's show. */
  pods?: { reach: boolean; names: boolean };
  /** Warm paths starts with who to go after now (RN_WARM2, lib/paths/warm2.ts). */
  warm2?: true;
  /** Companies in five lists of cards (RN_NEED, app/post/ui3/companies). */
  coTabs?: true;
  started?: {
    note: boolean;
    network: boolean;
    /** Your network isn't on for Merlin (RN_GOOGLE): the old look's Connect Google step is left out. */
    networkOff?: boolean;
    /** The LinkedIn connections file and a contacts CSV can be brought in (RN_PATHS on), with or without Google: the new look's step 3 stays. */
    filesOn?: boolean;
    /** The activation journey (app/post/journey.ts): a company in their pipeline. */
    pipeline?: boolean;
    /** Google (Gmail or Calendar) connected for warm paths. */
    google?: boolean;
    /** Their LinkedIn connections file (or a contacts CSV) brought in. */
    linkedin?: boolean;
    /** A note drafted to a person, or one sent. */
    drafted?: boolean;
    /** An email found for a person through the email-finding tool they connected. */
    emailFound?: boolean;
    /** Finding emails is switched on for Merlin (RN_CLAY=1). */
    emailOn?: boolean;
    /** They invited a fractional: to connect on a seat, from a team-up or referral, or Home's invite sheet (they copied or sent it). */
    invite?: boolean;
    /** People whose email the member's connected email tool found for them. A count only. */
    emailsFound?: number;
    /** Day 1's step 3 (lib/day1.ts): they opened a company they have a warm way into (journeyMark "explore"). */
    explored?: boolean;
    /** The new Home (RN_HOME4): the email step was done once (journeyMark "mail"). */
    mail?: boolean;
    /** Day 1's step 7: a note out to a company in their pipeline (a deal at Sent: Send from Gmail, or I sent it). */
    sent?: boolean;
    /** Step 4 (Connect Slack): companies that fit them post to Slack, or come by email in its place. */
    slack?: "slack" | "email";
    /** They added a fact since they finished the shorter set-up (Me.setup3). */
    shared?: boolean;
  };
  /**
   * Day 1 (lib/day1.ts), the member's own: the company they explored first (public id), their snapshot from when Day 1
   * started (the Day 1 done card's "before"), whether Merlin can see a reply (Gmail read, headers only: owner call b), the
   * invite bonus paid, and Day 3's pod nudge. Left out when there is nothing to say.
   */
  day1?: {
    company?: string;
    start?: import("./day1").Day1Snap & { at: string };
    replyWatch?: boolean;
    bonus?: boolean;
    pod?: import("./day1").PodNudge | null;
    /** Invites they made from their network list (distinct addresses, sent or queued). */
    invites?: number;
  };
  /**
   * How a company in their Crystal Ball opens from Crystal Ball and the Today card, while billing
   * is live (left out otherwise: the 2-credit unlock, as anywhere). "all": Trial and Pro, every
   * Crystal Ball company opens free (people there still cost what they cost). "one": Free, Today's
   * first move (freeMove) opens in full, free, and today's is left. "used": Free, today's is used.
   */
  crystal?: "all" | "one" | "used";
  /**
   * Free while billing is live: today's free move, Today's first move (public company id, lib/moves.ts MoveLog.free).
   * The only company that opens free from Crystal Ball and Today on Free. Left out on every other plan, and before
   * today's moves were worked out.
   */
  freeMove?: string;
  /**
   * Company pick-list answers (industry, employees, revenue and the four under "How they sell")
   * that can still earn a credit today: 5 a day. Not counted on a company the member added or
   * holds a seat at.
   */
  sellEarnLeft?: number;
  /** Credits earned in the last 24 hours, and the cap. */
  earned24h: number;
  earnCap: number;
  /** When earning reopens if at the cap (ISO), else null. */
  earnResetsAt: string | null;
  /** Bonus credits earned at the cap and waiting for room under it (paid automatically). */
  held: number;
  /**
   * Credits waiting for a seat of theirs to be confirmed: facts they added at a company that was
   * new to Merlin with their own seat in it. Paid once another member confirms a fact on that seat,
   * or an admin does ("+4 when confirmed"). 0 or left out when none.
   */
  pending?: number;
  /**
   * Companies (public ids) where that seat of theirs waits to be confirmed: a fact added there earns
   * its credit once the seat is confirmed, so the page says "credit after it's checked" there. Left out when none.
   */
  waitCos?: string[];
  /** An admin (RN_ADMIN_EMAILS). False while an admin sees the table as a member (`asMember`). */
  admin: boolean;
  /**
   * An admin who switched on "See it as a member": this view was built as if they were not an
   * admin (hidden companies hidden, no review list, no pilot metrics). Their actions still run
   * as the admin. Set with the cookie rn_as_member=1 or GET /api/table?as=member; ignored for
   * anyone who is not an admin.
   */
  asMember?: boolean;
  /**
   * Invite code for referrals. The personal sign-in token is never in the view (owner QA audit 2026-12-10, SEC-1): the
   * cookie that carries it is HttpOnly, and the page asks for the link only when the member says so (POST { myLink: "settings" }).
   */
  inviteCode: string;
  /** Members who joined from my invite link. */
  invited: number;
  /** Invites that paid out (the invitee finished set-up). */
  invitesPaid: number;
  /** I joined from an invite and the bonus is still waiting for me to finish set-up. */
  invitePending: boolean;
  /**
   * The invite loop, for the invitee: who invited them, while their invite bonus waits for them to
   * finish set-up (onboarding's first step says so). `both`: the inviter gets REFERRAL_BONUS too (they
   * are under REFERRAL_LIMIT), else only the invitee does. Left out otherwise.
   */
  invitedBy?: { first: string; both: boolean };
  /**
   * Set-up's last screen (RN_LANDING, lib/landing.ts): its button is "Show me companies", to Home. `more`, for a member an
   * email brought: a quiet second link to the inviter's card. `lead` (RN_LANDING_LEAD): they came for a lead a fractional referred to them, so
   * `more` is that lead and the screen's button, and "Show me companies" is the quiet link.
   */
  arrive?: { more?: { href: string; label: string }; lead?: true };
  /** The seats they claimed before set-up, while it isn't finished (RN_LANDING): set-up shows them as done. */
  claimed?: ClaimedSeat[];
  /**
   * The invite loop, for the inviter: fractionals who joined from their invite and that the app
   * hasn't shown them yet (newest last, the last 30 days). `id` is the invitee's public id, for
   * the joinedSeen action. `both`: they both get REFERRAL_BONUS when the invitee finishes set-up
   * (the invitee's bonus is still waiting and the inviter is under REFERRAL_LIMIT). A first name
   * only, never an email.
   */
  joined?: { id: string; first: string; at: string; both: boolean }[];
  /** Facts this member added, and unlocked. */
  added: number;
  unlocked: number;
  /** Seat holders (who held a seat) and hidden companies this member paid to see, for Get started. */
  holdersUnlocked?: number;
  companiesUnlocked?: number;
  /** A person's email or phone this member spent a credit to open (the paid plans' credit step on the journey). */
  contactsUnlocked?: number;
  /** Weekly email of new open roles (on unless they turned it off). */
  digest: boolean;
  /** Asked to be told when Pro is ready. */
  proInterest: boolean;
  /** When they last said they asked LinkedIn for their data download (Connections' "I asked for it", the linkedinRequested action): ISO. Absent until then. */
  linkedinRequestedAt?: string;
  /** Rates this member shared for the benchmarks only. Never shown on a record or to anyone else. */
  benchRates: BenchRate[];
  /** Conversations with a message the member hasn't read yet (Messages). */
  unread?: number;
  /** An email when a member messages them (on unless they turned it off). Sent only while email is on. */
  messageEmail?: boolean;
  /** An email when a peer passes them a lead or asks them to team up (on unless they turned it off). */
  peerEmail?: boolean;
  /** "Fractionals to invite, once a month" (on unless they turned it off). Absent while Merlin doesn't send it. */
  inviteMonthly?: boolean;
  /** "A pod that fits, once a month" (on unless they turned it off). Absent while Merlin doesn't send it. */
  podPicks?: boolean;
  /** Merlin's emails to them may name people from their Google contacts (lib/policy/names.ts). Absent: nothing to answer. `ask`: not answered yet. */
  names?: { on: boolean; ask?: true };
  /** "Let Merlin record what I do" (lib/policy/steps.ts): the switch, and the day it starts. */
  steps?: MeSteps;
  /** What they said Merlin may send to Anthropic, and have not taken back (lib/policy/yeses.ts). Left out when there is none. */
  yeses?: import("./policy/yeses").YesId[];
  /** The ones among them said to words that didn't name Anthropic: asked once more at the next use. */
  yesesAgain?: import("./policy/yeses").YesId[];
  /** No yes for their workflows yet, while Merlin can write: what the Workflows page asks (lib/policy/yeses.ts workflowsAsk). */
  workflowsAsk?: "new" | "again" | null;
  /** RN_EMAIL_CADENCE is on: Crystal Ball comes Mondays unless they picked, the weekly email Sundays (lib/cadence). */
  cadence?: true;
  /** Listed for other members in Referral partners (on unless they turned it off in Your profile). */
  partners?: boolean;
  /**
   * "Show me in the Fractionals directory": true (their full name, seats and clients free to every
   * member), false (out of the directory), null (not chosen yet: Home asks once, and until then they
   * show by first name and last initial).
   */
  fractionals?: boolean | null;
  /** "Hide my name on my seats": their seats read NAME_HIDDEN to everyone else, the connector included. */
  nameHidden?: boolean;
  /** Their own picture (lib/picture.ts): the Nomad variant, or the headshot or company logo they chose. */
  picture?: Pic;
  /** "Let fractionals I'm connected with see where I can help. They never see who I know." Off until they turn it on. */
  sightShare?: boolean;
  /** How other members see this member's name now (lib/memberName.ts nameForOthers): full, first name and last initial, or hidden. */
  shownAs?: string;
  /** Display name changes left in the rolling NAME_CHANGE_DAYS (Settings, Profile and card). */
  nameChangesLeft?: number;
  /**
   * "Are these yours?": the seats on file under the member's own name, once they are proven to be that person
   * (lib/table.ts foundSeatsOf). Nothing is theirs until they claim. The foundSeats action answers. Empty when there are none.
   */
  foundSeats?: FoundSeat[];
  /**
   * Merlin may have seats under their name, and the name is all that matches: "name" offers a code, "code" waits for it
   * (sent or not, it reads the same), "wait" is with an admin. Never a company or a count. `noMail`: email is off, so
   * only an admin can check. Null when there is nothing to ask. The seatAsk action answers.
   */
  seatAsk?: { step: "name" | "code" | "wait"; noMail?: true } | null;
  /** Investors you work with (lib/investors): the member's own list, never anyone else's. Always sent (empty: none). */
  investors?: import("./investors/types").InvestorView[];
  /** Their own shelf of keepsakes, only what they earned, and the ones the first-earn overlay still shows (lib/keepsakes, RN_KEEPSAKES). Absent while keepsakes are off. */
  keepsakes?: import("./keepsakes/catalog").OwnShelf;
  /** The Revenue Nomad link is on (lib/rnlink): set-up and Settings ask GET /api/rnlink for the member's own profile. Absent while off. */
  rnLink?: true;
  /** Set-up opens the Revenue Nomad profile link the member pastes (RN_PROFILE_LINK, lib/rnlink/pasted.ts). Absent while off, and once set-up is done. */
  rnPaste?: true;
  /** The one they pasted before, while rnPaste (Profile.rnTold): the box has it already. */
  rnTold?: string;
  /** Their Revenue Nomad profile's address, however Merlin learned it (lib/rnlink/known.ts, RN_LOOK_CONNECT). */
  rnKnown?: string;
  /** Client agreements from Google Drive (RN_GDRIVE): the offer may show where the page asks GET /api/integrations/google/drive. */
  gdrive?: true;
  /** A reload keeps what they typed in a form (lib/policy/keeps.ts, app/ui/keepForm.ts). */
  keepsTyped?: true;
  /** RN_ONCE: a tap's one-time id may stay in this tab (app/ui/onceId.ts). */
  keepsTaps?: true;
  /** Their card in Fractionals: one line about them and where they are based (Profile.headline, city). */
  headline?: string;
  city?: string;
  /** "Open to leads" on their card in Fractionals (on unless they turned it off, Profile.leadsOff): a fellow fractional can pass them a company. */
  leads?: boolean;
  /** "Sent with Merlin" at the foot of what they send clients (lib/sentWith.ts): on unless a Close member turned it off. */
  sentWith?: boolean;
  /** Crystal Ball goes out by email or Slack at all (Notifications). */
  radar?: boolean;
  /** How often the Crystal Ball email comes, or "off" (Notifications, or the email's own link). */
  radarEmail?: "daily" | "twice" | "weekly" | "off";
  /** Crystal Ball posts to Slack (Notifications), when Slack is connected. */
  radarSlack?: boolean;
  /**
   * Who they hunt: what they chose (onboarding, Settings) together with what their own clients have
   * in common (lib/idealClient.ts). Null until either says something. Settings and onboarding edit
   * `ideal.stated`, never this.
   */
  icp?: Icp | null;
  /** The ideal client's two parts and the learned values they dropped. */
  ideal?: IdealView;
  /**
   * A client of theirs Merlin noticed (a won deal first, else a seat or a case) whose facts their ideal client doesn't
   * have yet: offered, never applied. Nothing filters by it until they say Yes (the idealSuggest action).
   */
  icpSuggest?: IcpSuggest | null;
  /** Where the ideal client they chose came from, for the words beside a list filtered by it. */
  icpSource?: IcpSource | null;
  /** Their own clients, by company: shown as "Your client since Feb 2025" where a fit would be. */
  clients?: ClientMark[];
  /** My signal engine (RN_SIGNALS, lib/signals): Act now in Crystal Ball. Left out while it is off for them. */
  signals?: true;
  /**
   * Their saved views and saved searches, newest last. One list with the Claude connector's
   * alerts (lib/mcp/alerts.ts): a view saved in the app shows there, and one saved there shows here.
   */
  savedViews?: SavedViewRec[];
  /* The new look (lib/ui2.ts, RN_UI2). With the flag off none of these is sent. */
  /** The new look is on for this member (RN_UI2=on, or optin with "Try the new Merlin"). */
  ui2?: boolean;
  /** RN_UI2=optin: the member menu offers "Try the new Merlin" or "Back to the old look". */
  ui2Optin?: true;
  /** The "what this page is for" strips they dismissed (page keys), with the new look on. */
  stripsOff?: string[];
  /* The new design (lib/ui3.ts, RN_UI3). With the flag off, or for a member it doesn't reach, none of these is sent. */
  /** The new design is on for this member (RN_UI3=on, or optin and the admin chose it). */
  ui3?: boolean;
  /** RN_UI3=optin, admins only: the account menu offers "Try the new design" or "Back to the current design". */
  ui3Optin?: true;
  /** The new design's Saved companies and the companies left out of its lists (public ids), while it is on. */
  ui3Saved?: string[];
  ui3Hidden?: string[];
  /** Community in the look of Dec 28, 2026 (lib/ui3.ts comm3On, RN_COMM3). Left out while it is off. */
  comm3?: true;
  /** Crystal Ball's pages stand under it in the menu (lib/ui3.ts crystalMenuOn, RN_CRYSTAL_MENU). Left out while it is off. */
  crystalMenu?: true;
  /** The new Messages (lib/ui3.ts msg2On, RN_MSG2). Left out while it is off. */
  msg2?: true;
  /** The one-screen Proposals is on (RN_PROPOSALS2, lib/proposals/flag.ts). Left out while it is off. */
  proposals2?: true;
  /** The two-page case studies are on (RN_CASES, lib/cases/flag.ts). Left out while off. */
  cases?: true;
  /** Who's looking in Crystal Ball (RN_VISITORS, lib/visitors). Left out while it is off, and until Revenue Nomad's site was first heard from. */
  visitors?: true;
  /** The new Who's looking page and its card on Home (RN_LOOK2). `later`: they said Not now to the card in the last 30 days. Left out while it is off. */
  look2?: { later: boolean; /** The new card on Home (RN_LOOK_HOME). */ home?: true };
  /** The shorter set-up (RN_SETUP3, lib/setup3.ts): "new" theirs to do, "done" finished by it. Left out while it is off, and for who finished the one before. */
  setup3?: "new" | "done";
  /** The first day (RN_FIRSTDAY, lib/firstday.ts): "new" set-up ends with "Unlock company", "step" that step is open, "home" the first Home. Left out otherwise. */
  firstday?: "new" | "step" | "home";
  /** The guided first session (RN_SESSION, lib/session.ts): which stops are done and what is next. Left out while it is off, and for who never had it. */
  session?: import("./session").SessionMe;
  /** The new Home (RN_HOME3, lib/home3.ts). Left out while it is off for them. */
  home3?: true;
  /** The Home approved after it (RN_HOME4, lib/home4.ts). Left out while it is off for them. */
  home4?: true;
  /** Crystal Ball, a company's page and Warm Paths as approved after it (RN_LOOK5, lib/look5.ts). Left out while it is off for them. */
  look5?: true;
  /** Pipeline and Money begin on their own pages (RN_PIPE_START), and the button that adds a company says "Add to pipeline". */
  pipeStart?: true;
  /** Home asks for one thing at a time, each with its picture (RN_LOOK_HOME, RN_HOME3): what they put away. Left out while it is off. */
  asks?: import("./visitors/asks").Asks;
  /** Somebody wrote from one of their public pages (RN_PROOF_LEADS, lib/proof/leads.ts). Left out when nobody did. */
  pageLeads?: true;
  /** Likeness is read by the new rule (RN_LIKE2, lib/like.ts). Left out while it is off. */
  like2?: true;
  /** Admins only, from the switch on: the Data page's card, with the line for the site. */
  visitorsAdmin?: true;
  /** Admins only, while RN_SELLS2_TEST is on: the Data page's card for the test of who companies sell to. */
  sellsTest?: true;
  /** Workflows v2 is on for this member (RN_WORKFLOWS_V2, lib/workflows/v2mode.ts): /api/workflows2 answers. Left out while it is off. */
  wf2?: true;
  /**
   * The fractional functions this member says usually get hired before them (onboarding's "Which
   * fractional usually gets hired before you?", and Your profile), up to 3 (BEFORE_MAX). `[]` is
   * "Not sure". Left out when they were never asked (members from before the question). Only the
   * member reads it as a list: anyone else only ever sees counts, once 20 members of a function answered.
   */
  before?: string[];
  /**
   * The member's first view: the saved view onboarding made ("Your first view"). The table opens on
   * it when the address names no place, while it is still saved. Null otherwise.
   */
  firstView?: string | null;
  /** Onboarding answers so far, while the member hasn't finished it, so another tab or device picks up there. Null otherwise. */
  draft?: OnboardDraft | null;
  /** They said Not now to set-up (and haven't finished it since): Home offers Finish set-up, where they left off. */
  setupLater?: boolean;
  /** Onboarding's "How many clients do you have now?" (CLIENT_COUNTS), and "Are you looking for a new client?". Null when not answered. */
  clientCount?: string | null;
  looking?: boolean | null;
  /**
   * The credits meter (lib/creditsMeter.ts): the share of this period's credits left, a whole
   * percent, with the balance, what was spent in the period, its start and when it resets. The
   * period is since the latest monthly plan grant on Pro and Close, else the UTC month.
   */
  meter?: CreditsMeter;
  /** Their plan, only while billing is live (RN_BILLING=1 with Stripe set up). Left out otherwise: nothing is gated. */
  plan?: PlanView;
  /**
   * Features that are "Coming soon" for this member (lib/soon.ts): their nav entries carry the tag
   * and open the Coming soon page, and the app stops selling them. Left out when none. Proposals and
   * Contracts are soon for admins too while their switch is off. `kept`: what the member already made
   * there, kept as it was. `beta`: the products whose beta they asked for (Request beta access).
   */
  soon?: { keys: import("./soon").SoonKey[]; kept: { proposals: number; contracts: number; evidence: number }; beta?: import("./soon").SoonKey[] };
  /** Close is hidden for this member (RN_CLOSE_HIDDEN, lib/soon.ts; never for an admin): Pro is the one paid plan. Left out otherwise. */
  closeHidden?: true;
  /** Free gets one company a day in Slack, its name hidden (RN_FREE_SLACK). Left out while it is off. */
  freeSlack?: true;
  /**
   * Their writing voice (lib/voice.ts): style conclusions their own Claude saved from their sent
   * mail, or that they typed in Your profile. The notes Merlin drafts are written in it. Only ever
   * their own; left out when none is saved.
   */
  voice?: VoiceProfile;
  /** Their proof for a drafted note (lib/outreachStory.ts MemberProof): their own seats' client facts and Evidence Bank results. Only ever theirs. */
  proof?: import("./outreachStory").MemberProof;
}

/** Onboarding's answers to "How many clients do you have now?". */
export const CLIENT_COUNTS = ["0", "1", "2", "3", "4+"] as const;

/**
 * A member's plan as the app shows it (lib/billing). Dates are ISO. Prices and the plans show on
 * any plan, the trial included: Pro can be bought at any point in it.
 */
export interface PlanView {
  name: "free" | "trial" | "pro";
  /** The trial: when it ends, whole days left (1 on the last day), and whether it was extended. */
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  trialExtended: boolean;
  /** A trial ran (it may be over). */
  hadTrial: boolean;
  /** In the trial's last 3 days: the banner and the trial-ending pitch. */
  ending: boolean;
  /** Paid Pro: paid to this date, monthly or yearly, set to end (cancelAt), paused. */
  proUntil: string | null;
  interval: "month" | "year" | null;
  cancelAt: string | null;
  /** The period paid for is over and the next one's payment is on its way (lib/plan.ts renewalHold): the last day of the period being charged. proUntil is a day already past, unless they cancelled. */
  renewing?: { until: string };
  /** "now": paused (Free, no charge) until pausedUntil. "booked": the pause starts at pausedFrom. */
  pause: "now" | "booked" | null;
  pausedFrom: string | null;
  pausedUntil: string | null;
  /** A paid subscription is running (cancel, pause and the portal apply). */
  subscribed: boolean;
  /** The member has a Stripe customer: the portal shows invoices and the card. */
  portal: boolean;
  /**
   * Buying Pro now, on the trial with more than 48 hours left: the first charge lands on this date
   * (the trial's end) and the days left are kept. Null: charged at checkout.
   */
  firstChargeAt: string | null;
  /** Bought during the trial: paid Pro starts on this date with its first charge. Nothing is charged before it. */
  proStartsAt: string | null;
  /** The top-up can be bought (its price is set up). */
  topup: boolean;
  /** "Not now" to "Are you looking for a new client?": the softer pitch, never a hard sell. */
  notLooking: boolean;
  /** Your first reply (lib/firstReply.ts): how many emails its picks may still open free. Absent when it isn't for them. */
  freeEmails?: number;
  /** The annual plan framed by their own rate ("Less than an hour of your time a month."), when they have a rate. */
  annualLine: string | null;
  prices: { month: number; year: number; closeMonth: number; closeYear: number; topup: number; topupCredits: number; proCredits: number };
  /** A founding account (lib/billing/founding.ts): Pro monthly reads FOUNDING_PRICE_LINE wherever its price shows, and its trial is 21 days. Absent for everyone else. */
  founding?: true;
  /** The tier now: Free, Pro, or Close ("close"; the trial is Close). */
  tier: "free" | "pro" | "close";
  /** The tier the subscription is for, paused or not ("pro" or "close"); null with no subscription. The words for cancel, keep, pause and resume name it. */
  paidTier?: "pro" | "close" | null;
  /**
   * The plan the trial nudges toward (lib/billing/rules.ts keepTier): "close" once the member is an
   * active Close user in their trial (anything sent for signature, or 2 or more proposals, documents
   * or Claude drafts), else "pro". The plans sheet's lead plan and primary button, Home's trial card,
   * the trial nudge and the trial-ending emails all follow it.
   */
  keep: "pro" | "close";
  /** Close features are open now (lib/billing/rules.ts canClose): the trial, paid Close, or grandfathered Pro. */
  canClose: boolean;
  /** On Pro from before Close: Close features until this date (the next renewal). Left out otherwise. */
  closeUntil?: string;
  /** closeUntil is the end of the Close trial: Pro was bought during it, and the trial's Close features run to its end. */
  closeFromTrial?: true;
  /** Pro bought during the Close trial, Close features used in it, and the trial ends within 3 days: the banner to keep Close (lib/billing/rules.ts closeEndingDays). */
  closeEnding?: { at: string; days: number };
  /** Close can be bought (its prices are set up). */
  closeOpen: boolean;
  /** The proposal pack can be bought (its price is set up). Only on Close or the trial (canClose). */
  aiPack: boolean;
  /**
   * The value receipt before the trial ends (its last 3 days, from day 11 of 14): what the trial
   * gave them, as lines ("12 unlocks used"), counts only. Empty when nothing happened yet. Left out
   * outside those days.
   */
  receipt?: string[];
  /**
   * The trial's end as a loss, in its last SUMMARY_DAYS (lib/billing/emails.ts trialSummary): what
   * they used ("You opened 16 companies free and sent 3 notes; 1 proposal is out.", null when
   * nothing yet) and what locks ("Tomorrow companies cost 3 credits again ..."). Left out otherwise.
   */
  summary?: { used: string | null; locks: string };
  /**
   * A payment didn't go through (Stripe's invoice.payment_failed) and hasn't been paid since: when it
   * first failed, and whether the plan is holding while Stripe tries again. The banner and Plan and
   * billing say "Your payment didn't go through. Update your card" with the Stripe portal.
   */
  payFailed?: { at: string; retrying: boolean };
  /** A paid plan ended (cancelled, or its payments failed) and the member is on Free: which plan, and the day it ended. */
  paidEnded?: { tier: "pro" | "close"; at: string };
  /** What Free allows now (null: no limit, on Pro). agentAccess: the member's own assistant over the connector (Pro, Close and the trial; not Free). */
  limits: { savedViews: number | null; agentAccess: boolean };
  /** The trial ended without a paid plan and the member hasn't closed Today's trial-ended card yet (PlanRecord.notices.trialEndedSeen). */ // [ux ws1]
  trialEnded?: boolean; // [ux ws1]
  /**
   * The trial ended into Free (never paid): the lane Home's journey card follows (lib/afterTrial.ts), and the
   * member's own trial in counts for the Pro card. Left out on every other plan and before the trial ends.
   */
  afterTrial?: { lane: "aha" | "halfway" | "gave" | "quiet"; numbers: { opened: number; notes: number; conversations: number } };
  /** The member is on paid Pro and hasn't closed Home's one-time Pro welcome yet (PlanRecord.notices.proWelcomeSeen). */
  proWelcome?: boolean;
  /** The trial started in the last few days and the member hasn't closed Home's one-time trial card yet (PlanRecord.notices.trialStartedSeen). */
  trialStarted?: boolean;
  /**
   * New proposals left (lib/proposals/aiUsage.ts aiMeter), on Close and the trial: "4 of 15 proposals left
   * this month" (and from packs), the day the month's start again, and the used-up words. Never dollars or percentages.
   */
  ai?: { trial: boolean; of: number; left: number; pack: number; resetsOn: string | null; usedUp: boolean; canAddPack: boolean; line: string };
  /** A proposal pack the member paid for is waiting: proposals are on Close, and the pack is used once they're on it (BI-06). */
  aiPackKept?: true;
}

/**
 * One fact in Home's "Confirm what you know" (GET /api/table?confirm=1, lib/table.ts confirmQueueFor): a fact
 * another member added, on a company the member knows, that confirming earns a credit for under the confirm
 * rules. `id` is the record's public id (a company or a seat), for the verify and report actions. `company`
 * names the company only once it is open to the member; a locked one is described by its industry, size and
 * region, never named. `seat`: the seat's function, for a fact about a seat.
 */
export interface ConfirmItem {
  entity: "company" | "engagement";
  id: string;
  field: string;
  /** The fact's name ("Industry", "Start month") and its value as the member sees it. */
  label: string;
  value: string;
  company: { id: string; name: string | null; described: string };
  seat?: string | null;
  /** Why it is in the queue: a company they held a seat at, one in their pipeline, or one in their function and ideal client. */
  why: "seat" | "pipeline" | "fit";
}
export interface ConfirmQueue {
  items: ConfirmItem[];
  /** Credits earned in the last 24 hours, and the cap (EARN_CAP). At the cap the card says so, and nothing more earns today. */
  earned: number;
  cap: number;
}

/** The most functions "Which fractional usually gets hired before you?" takes. */
export const BEFORE_MAX = 3;

/**
 * Onboarding's answers so far (the onboardDraft action), saved after each step. `before` null is
 * not answered yet, `[]` is "Not sure". `views`: the saved views the first view step made (the
 * first view, then the open roles one), and `saved` what they were saved as, so going back and
 * saving again replaces them. `at`: when the browser that saved it did (its own clock).
 */
export interface OnboardDraft {
  step: number;
  function: string | null;
  title: string;
  icp: Icp | null;
  before: string[] | null;
  /** "Also show open <function> roles" on the first view step. */
  roles: boolean;
  /** "Email me new ones each week" on the first view step. */
  email: boolean;
  /** "How many clients do you have now?" (CLIENT_COUNTS) and "Are you looking for a new client?" on step 1, null until answered. */
  clientCount?: string | null;
  looking?: boolean | null;
  /** Clients typed on Find your seats: a company's public id, or "name:" and a name we don't have. */
  clients: string[];
  views: string[];
  saved: string | null;
  /**
   * The new look's set-up (app/onboard/Setup.tsx): the seats on file under the member's name they
   * said "Yes, this is mine" to (public engagement ids), so another device shows them answered.
   */
  mine?: string[];
  at: string;
}

/**
 * A member's Ideal Fractional Profile (IFP): the companies they want as clients. Each list is "any of these", and an empty list means any. Values are
 * the pick lists' spelling (RN_INDUSTRIES, RN_EMPLOYEES, RN_REVENUE); countries as the company
 * records spell them ("United States"). An empty `countries` is "Anywhere".
 */
export interface Icp {
  industries: string[];
  employees: string[];
  revenue: string[];
  countries: string[];
  /**
   * The criteria added with the richer fit (lib/idealClient.ts), each optional so an ideal client
   * saved before them loads as it was: who the client sells to (RN_INDUSTRIES), how big its own
   * customers are (CUSTOMER_SIZES), its business model (BUSINESS_MODELS), sales motion (RN_MOTIONS,
   * or "Sales-led" for Inside or Enterprise sales), deal size and sales cycle.
   */
  sellsTo?: string[];
  customerSize?: string[];
  businessModel?: string[];
  motion?: string[];
  dealSize?: string[];
  salesCycle?: string[];
}

/** The criteria of an ideal client, in the order the pages list them. */
export type IcpKey = "industries" | "sellsTo" | "customerSize" | "businessModel" | "motion" | "revenue" | "employees" | "dealSize" | "salesCycle" | "countries";
/** One value the ideal client learned from the member's own clients, and which clients it came from (their names, to the member alone). */
export interface LearnedValue {
  v: string;
  from: string[];
}
export type IcpLearned = Partial<Record<IcpKey, LearnedValue[]>>;
/** Learned values the member dropped: remembered, so the next recompute doesn't bring them back. */
export type IcpDropped = Partial<Record<IcpKey, string[]>>;
/**
 * The member's ideal client in its two parts (Me.ideal): what they chose (`stated`, never changed
 * by learning), what their clients have in common (`learned`, without the dropped values), and
 * the values they dropped. Me.icp is the two together.
 */
export interface IcpSuggest {
  /** The company's public id. */
  id: string;
  /** Its name, when the member's table shows it; else null (described by its facts). */
  name: string | null;
  /** A won deal, a seat they held, or an Evidence Bank case. */
  kind: "win" | "seat" | "case";
  industry: string | null;
  size: string | null;
  country: string | null;
  /** How the client sells, as Yes adds it ("B2B", "Mid-market", "Inside sales"). Left out when none is on file. */
  sells?: string[];
  /** The values Yes adds to the ideal client. */
  icp: Icp;
}
/** Where the stated ideal client came from: onboarding, Settings, or a client the member said Yes to. */
export interface IcpSource {
  how: "signup" | "settings" | "client";
  /** For "client": the company as the member's table names it, else null. */
  name?: string | null;
  kind?: IcpSuggest["kind"];
}
export interface IdealView {
  stated: Icp | null;
  learned: IcpLearned;
  dropped: IcpDropped;
  /** The values Merlin suggested at set-up that are still in it. Left out when that was never kept (set up before Dec 30, 2026). */
  guessed?: IcpDropped;
}
/**
 * A company that is the member's own client (a seat held now or before, a won deal, or an Evidence
 * Bank case there): never fit-scored. `words`: "Your client since Feb 2025", "Past client, 2022".
 */
export interface ClientMark {
  /** The company's public id. */
  id: string;
  current: boolean;
  words: string;
  /** Their client on Money (its id there), for the way to it. */
  money?: string;
  /** Some of it is from Money: the member's pages read it, and their connector gets `was` (null: nothing). */
  told?: { was: string | null };
}

/** What a saved view matches in the weekly email: open roles by their free facts only, or new hires for a view that follows them. */
export interface SavedViewCriteria {
  function?: string;
  functions?: string[];
  industry?: string[];
  /** Who the company sells to (the full table's Sells to filter): any of these. */
  sellsTo?: string[];
  employees?: string[];
  revenue?: string[];
  hq?: string;
  country?: string[];
  fractionalFriendly?: boolean;
  /**
   * "Recently hired" (Filters.hiredFn and .hiredWithin, lib/hired.ts): the view follows hires in
   * these functions (none: any) with a start in the last `hiredWithin` months (0: any time). The
   * weekly email and alerts then list companies that newly match, never open roles.
   */
  hiredFn?: string[];
  hiredWithin?: number;
}

/** One saved view (Save this view) or saved search (the connector's alerts). */
export interface SavedViewRec {
  id: string;
  name: string;
  /** The table's place as an address query ("v=hiring&f=fn:Sales"), or null for a search saved in Claude. */
  place: string | null;
  criteria: SavedViewCriteria;
  /** Email me new matches each week. */
  email: boolean;
  createdAt: string;
  /*
   * A saved list's own fields (BUILD_PLAN F5, lib/hunt.ts savedViewsOut). The server sends them on
   * every view; a view the app makes before it is saved (a starter list, one just saved) may leave
   * them out, and lib/hunt.ts listOf reads them with their defaults.
   */
  /** What the list holds; null: what its place says. */
  kind?: ListKind | null;
  /** The workbench's columns for it, by column id, in order. Empty: the table's own. */
  cols?: string[];
  /** A "Made for you" list Merlin made from the ideal client. */
  starter?: boolean;
  /** When the member last opened it in the app (ISO), or null. */
  openedAt?: string | null;
  /** Its alert: on, what sets it off, how often, by email, Slack and the bell (lib/mcp/alerts.ts alertOf). */
  alert?: ListAlert;
}

/* ---------- messages between members ---------- */

/** One message in a conversation. `mine`: the viewer wrote it. Never carries an email address or a member id. */
export interface MessageRec {
  id: string;
  mine: boolean;
  /** In a pod's thread: who wrote it (their first name), and their picture. */
  who?: string;
  pic?: Pic;
  /** In a pod's thread: the writer's public member id, so two people with one first name never read as one. */
  mate?: string;
  at: string;
  text: string;
  /** The viewer reported this message (it goes to the admins' review list). */
  reported?: boolean;
  /** An admin removed it after a report. `text` is then empty. */
  removed?: boolean;
  /** The viewer's own messages: the id the page gave the note (message.send `cid`), so it knows which one landed. */
  cid?: string;
  /** Merlin's own line in a pod (a proposal started): nobody takes it back here (RN_MSG2). */
  sys?: true;
  /** A company shared here (RN_MSG2), as this reader may see it. `text` then says the same in words. */
  co?: SharedCo;
  /** The message it answers (RN_MSG2, lib/talk2.ts), while this reader can see that one: it stands under it, not among the others. */
  re?: string;
  /** What answers it: how many, the last one's time, and who wrote them (public ids, the last three). */
  th?: { n: number; at: string; by: string[] };
  /** Reactions, with the first names of who. */
  rx?: { e: string; n: number; mine?: true; who: string[] }[];
  /** The words in it that name someone in the pod. `me`: the reader. */
  men?: { w: string; me?: true }[];
}
/** A message that has the words the member looked for. `text`: the words around them. */
export interface FoundMessage {
  conv: string;
  id: string;
  re?: string;
  /** Who wrote it, and the pod it is in. "You" is the member. */
  who: string;
  mate?: string;
  pic?: Pic;
  pod?: string;
  at: string;
  text: string;
}
/** A company shared in a message. `locked`: this reader can't name it yet, so it carries its industry and size and nothing else. */
export interface SharedCo {
  id: string;
  name: string;
  locked?: true;
  industry: string | null;
  size: string | null;
}

/**
 * A conversation between two members about one seat. GET /api/table?messages=1 returns the
 * viewer's own, newest first. `started`: the viewer started it (they unlocked the seat holder);
 * otherwise the viewer is the seat holder it was about. Ids are public ids.
 */
export interface ConversationRec {
  id: string;
  started: boolean;
  /**
   * partners: started from Referral partners, about no seat (`about` has empty ids). invite: opened
   * by itself when a seat holder claimed their seat through the other member's invite (Invite to
   * connect); `started` is the inviter, and `about` is empty until the seat is proven to be theirs. Left out on a conversation about a seat a member unlocked.
   */
  kind?: "partners" | "invite" | "team" | "pod";
  /** A team's shared thread (kind team): the team's id, for its space on Peers. */
  teamId?: string;
  /** A pod's group thread (Talk, lib/pods): its members by first name. `with` names the pod. */
  /** `people` (RN_MSG2): everyone in it as the viewer may see them, the viewer too. `keeps`: the pod is at, or near, the most messages it keeps. */
  pod?: { id: string; members: string[]; people?: { id: string; name: string; first: string; title: string; fn: string | null; pic: Pic; me?: true }[]; lead?: true; /** At, or near, the most Merlin keeps of it. */ keeps?: true };
  /** An intro ask from a pod-mate (kind pod): the line, and the answer once given. Free on every plan. */
  podAsk?: { line: string; status: "open" | "made" | "no"; mine: boolean };
  /** The other member: name, title and public id. Never their email or phone. */
  with: { id?: string; name: string; first: string; title: string; pic?: Pic };
  about: {
    companyId: string;
    engagementId: string;
    /** The company as the viewer sees it (HIDDEN_COMPANY, "Locked company", while it is locked for them). */
    company: string;
    /** The seat as the viewer can see it: its role, else its function, else null. */
    seat: string | null;
    /** "2023 to 2024", "2023 to now", or null. */
    years: string | null;
  };
  messages: MessageRec[];
  /** Asked for in parts (?tail, ?thread): how many older messages were left out. Never there on the whole list. */
  earlier?: number;
  /** Messages from the other member the viewer hasn't read. */
  unread: number;
  status: "open" | "closed";
  /** Who closed it ("Not now", or a block). */
  closedBy?: "you" | "them";
  /** The viewer blocked the other member. */
  blocked?: boolean;
  /** The viewer can send a message here now. */
  canSend: boolean;
  updatedAt: string;
}

/** Admins: a reported message. Only that one message, never the rest of its conversation. */
export interface ReportedMessage {
  id: string;
  text: string;
  /** Who wrote it and who reported it (names). */
  from: string;
  reporter: string;
  at: string;
  reportedAt: string;
}

export interface BenchRate {
  id: string;
  /** The seat it is about, when shared from one of the member's own seats. */
  engagementId: string | null;
  function: string;
  kind: "monthly" | "hourly";
  /** Dollars a month or dollars an hour. */
  amount: number;
}

export interface LedgerRow {
  at: string;
  delta: number;
  reason: string;
  company: string;
  field: string;
  /** A fact on a seat the member added that waits to be confirmed: it earns its credit then ("+1 when confirmed"). */
  pending?: true;
  /** A workflow spent it (lib/workflows): the workflow's name ("by your workflow ..."). */
  wf?: string;
  /** An email Your first reply opened free: whose, while the member can see them. */
  who?: string;
}

/**
 * One benchmark figure. It counts people, not rows: a member counts once per group however many
 * rates they have in it (with the middle of them), a Rate Index row counts once, and so does a
 * record of ours. Amounts are rounded: dollars a month to the nearest 250 and dollars an hour to
 * the nearest 5, or to the nearest 1,000 and 25 while the figure has fewer than
 * `Benchmarks.rangeN` contributors.
 *
 * Only contributors who count are in a figure at all: seed members, our records, Rate Index rows,
 * and joined accounts that proved their email or had a fact confirmed by two members. A viewer's
 * own rates are left out of the figures that viewer sees (`withoutYours`).
 */
export interface RateStat {
  /**
   * Different contributors. When `median` is sent: everyone in the figure. Below the floor:
   * the contributors counted toward `min`, for the progress line ("3 of 5"), so `min - n` more
   * are needed. Rates shared privately and rates on records are counted apart (the larger count
   * is sent): a private rate joins a figure only with 5 private ones in it.
   */
  n: number;
  /** Trusted contributors this figure needs before it shows numbers: 5, or 20 when it counts Rate Index data. */
  min: number;
  /**
   * This figure includes Rate Index data (when shown), or is counting toward the 20 (when not).
   * False when it is, or will be, made from member rates and our own records alone.
   */
  indexed?: boolean;
  /**
   * The middle half. Sent only when the figure has at least `Benchmarks.rangeN` trusted
   * contributors (and 10 private ones, when it includes private rates). Check for it, not for `n`.
   */
  p25?: number;
  median?: number;
  p75?: number;
  /**
   * The viewer has a rate in this group, and it is left out of what they see here (n included),
   * so nothing they share can move a number they can read. Other members' figures include it.
   */
  withoutYours?: boolean;
}
/**
 * The benchmark row for rates whose client's revenue is not on file (QA audit DATA-8: By company size listed 19 people
 * in one band and none in six, under a total of 76, with nothing saying where the rest were). Sent only for a function
 * that has such rates. Never a size a member can pick.
 */
export const SIZE_NOT_ON_FILE = "Size not on file";
export interface BenchmarkRow {
  function: string;
  /** Client revenue band at the time of the seat (RN_REVENUE), "All", or SIZE_NOT_ON_FILE. */
  revenue: string;
  /** Either figure on the row is `indexed` (see RateStat). A group with a few survey rows and no figure counting them is not. */
  indexed: boolean;
  /** Monthly retainers, in dollars a month. */
  monthly: RateStat;
  /** Hourly rates, in dollars an hour. */
  hourly: RateStat;
}
/**
 * The landing page's live rate benchmark (signed out, lib/table.ts publicBenchmark): aggregates only,
 * from the same figures members see (benchmarks, no viewer), shown only where a band has at least
 * PUBLIC_BENCH_MIN contributors. Never a member's rate, company or name.
 */
export interface PublicBench {
  /** The function shown (the one with the most contributors whose band can show). */
  function: string;
  /** "Monthly retainer". */
  pricing: string;
  /** Contributors in the monthly figure. */
  n: number;
  /** Dollars a month, rounded to the nearest $500. */
  p25: number;
  median: number;
  p75: number;
  /** The hourly median for the same function (rounded to $5) and its contributors, when it reaches the floor. */
  hourly: { median: number; n: number } | null;
  /** The client-size band closest to showing: its name and contributors so far (below the floor). */
  nextBand: { revenue: string; n: number } | null;
  /** The floor used. */
  min: number;
  /** When it was computed (ISO), shown as the month. */
  at: string;
}
export interface Benchmarks {
  /** The floor for a group with no Rate Index data (5). Each RateStat carries its own `min`. */
  minN: number;
  /** Trusted contributors a figure needs before its range (p25 to p75) is sent: 10. Below it, the median alone. */
  rangeN?: number;
  /**
   * Rates on file that could be read as monthly or hourly. An admin's view only: never sent to a member (owner decision
   * 2026-12-13: a member never learns how big Merlin is); each figure says its own people instead.
   */
  total?: number;
  rows: BenchmarkRow[];
  /** Free while billing is live: medians by function only, no ranges and no client-size rows (Pro has them). */
  limited?: boolean;
  /** Free while billing is live (owner decision, Dec 16, 2026): no rate at all, `rows` empty. Say RATES_PRO. */
  proOnly?: boolean;
}

export interface View {
  demo: boolean;
  /**
   * Signed out only (app/api/table GET): which switchable features are on, so the landing page
   * names only those. Workflows (RN_WORKFLOWS, Beta), Google (RN_GOOGLE with a Google client) and
   * Granola (RN_GRANOLA=1). Older servers leave `granola` out.
   */
  live?: { workflows: boolean; google: boolean; /** Signing up agrees to this version of the Privacy Policy, and the form says so (lib/policy/words.ts JOIN_AGREE). */ agree?: string; granola?: boolean; /** Approve and send (lib/send, RN_SEND). */ send?: boolean; /** "Coming soon" features (lib/soon.ts, RN_SOON): the landing page names them with the tag and does not sell them. */ soon?: import("./soon").SoonKey[]; /** Close hidden (RN_CLOSE_HIDDEN): Free and Pro only. */ closeHidden?: true; /** Free gets one company a day in Slack, its name hidden (RN_FREE_SLACK). */ freeSlack?: true; /** With it, the live rate benchmark (aggregates only), when a function reaches the floor. */ bench?: PublicBench };
  /** The view is drawn in the new look (Me.ui2, lib/ui2.ts). Left out with the flag off. */
  ui2?: boolean;
  me: Me | null;
  /** On the wire only (GET ?compact=2): the shared records' invite links carry the code `from`; the page reads it as the member's own, `to`. */
  codes?: { from: string; to: string };
  /** Signed out: companies come back with every gated cell locked and people names hidden. */
  companies: CompanyRec[];
  /**
   * The sizes of the whole of Merlin are worked out for the server and admins only: what the API sends anyone else
   * carries `starter` alone (lib/table.ts sealStats, owner decision 2026-12-13: a member never learns how big Merlin is).
   */
  stats: {
    companies?: number;
    engagements?: number;
    people?: number;
    fractionalFriendly?: number;
    openRoles?: number;
    /** Open roles first seen in the last 7 days. Never sent to a member or a visitor. */
    openedWeek?: number;
    members?: number;
    facts?: number;
    /** Credits a new member starts with. */
    starter: number;
  };
  ledger: LedgerRow[];
  /**
   * Admins: reported facts. A fact is hidden for everyone once two members report it; until
   * then only its reporter sees it as under review. A seat holder's report on their own seat, and
   * "This isn't me" on a name a member added, hide the fact at once and are listed here too.
   */
  reported: {
    entity: Entity;
    id: string;
    field: string;
    record: string;
    label: string;
    value: string;
    /** The company the record is on (for "Open record"). */
    companyId: string;
    /** Who added the fact: a member's name, or "Seed data". */
    addedBy: string;
    /** Names of the members who reported it. */
    reporters: string[];
    /**
     * Hidden from every member until an admin decides: two reports, a seat holder's report on
     * their own seat, or "This isn't me" on a name a member added. False while it is hidden only
     * for its reporters (one report, or a posting that is still listed).
     */
    hidden?: boolean;
    /** ISO time of the latest report. */
    reportedAt: string | null;
  }[];
  /** Whether sign-in emails can be sent (an email provider is configured). */
  email: boolean;
  /** Messages arrive by themselves (RN_CHAT_LIVE, lib/chatLive.ts). */
  chatLive?: true;
  /**
   * Where a person can write to Revenue Nomad, read from RN_SUPPORT_EMAIL and RN_INTRO_EMAIL at
   * run time (never baked into a build). `support`: sign-in help, questions and feedback.
   * `intro`: asking for an intro to a seat holder. Null when not set. Sent signed out too, for
   * the sign-in screens.
   */
  contact?: { support: string | null; intro: string | null };
  /** Rate benchmarks by function and client revenue band. Sent to signed-in members only. */
  benchmarks?: Benchmarks;
  /** The weekly scan of open fractional GTM roles. Sent to signed-in members only. */
  scan?: ScanSummary;
  /** Pilot metrics. Admins only. */
  admin?: AdminStats;
  /** Admins: messages members reported, waiting for a decision. */
  reportedMessages?: ReportedMessage[];
  /**
   * The table's version when this view was built, "<boot>:<commits>" (viewVersion in lib/table.ts).
   * An action's answer carries the version after it, so the page can tell whether other members
   * changed the table since (more than one commit later, or a restart). Older servers leave it out.
   */
  version?: string;
}

export interface ScanSummary {
  lastRunAt: string | null;
  /** The last run in which at least one job board answered cleanly. This is the "last scan" members see. */
  lastOkAt?: string | null;
  /**
   * Open roles on file now (not counting those a clean scan no longer saw), opened in the last
   * 7 days (first seen this week, and posted in the last 14 days when the board gives a date),
   * and closed in the last 30. Whole-table counts: never sent to a member (lib/table.ts sealStats), admins only.
   */
  openNow?: number;
  opened7?: number;
  closed30?: number;
  /** Open roles in the viewer's function that opened in the last 7 days. */
  mine7: number;
  /** The weekly email goes out after a scan: email is set up and RN_DIGEST is not 0. */
  digest: boolean;
}

export interface AdminStats {
  /** The new admin pages show (RN_ADMIN3, app/post/admin3). Left out: the portal as it was. */
  v3?: true;
  /** Request beta access on the Coming soon pages (lib/soon.ts): members on each product's waitlist, counts only. */
  beta?: Record<import("./soon").SoonKey, number>;
  /** Who asked, per product, newest first: name, email and when (ISO). Admin only. */
  betaWho?: Record<import("./soon").SoonKey, { name: string; email: string; at: string }[]>;
  members: { total: number; joined: number; onboarded: number; active7: number; active30: number };
  credits: { atZero: number; low: number; median: number };
  /** Facts added and unlocked, all time and in the last 7 days. */
  activity: { adds: number; unlocks: number; adds7: number; unlocks7: number };
  /**
   * The 20 members with the most facts added in the last 7 days, most first. Counts facts on
   * records that still stand (a removed fact drops out). `privateRates` is how many
   * benchmark-only rates the member has on file, never an amount. `memberId` is a public id.
   */
  recentAdds?: { memberId: string; name: string; adds24h: number; adds7: number; privateRates: number; lastAt: string | null }[];
  /**
   * Members who picked themselves as the seat holder of an open role in the last 30 days, newest
   * first. `closed`: the claim closed the role for everyone (the account counts: a seed member,
   * a proven email, or a fact two members confirmed). Otherwise the name was kept and the role
   * stayed open. `standing`: the name is still on the seat. `company` is the real name (admins
   * see every company). `memberId` and `engagementId` are public ids.
   */
  roleClaims?: { memberId: string; name: string; company: string; engagementId: string; at: string; closed: boolean; standing: boolean }[];
  /**
   * Seats on file a member claimed as theirs, newest first (a claim of a named seat is kept for good, any other 30 days).
   * `standing`: their name is still on the seat (not released or removed). Public ids.
   */
  seatClaims?: { memberId: string; name: string; company: string; engagementId: string; at: string; standing: boolean; /** How they were shown to be the person on the seat. */ how?: "email" | "link" | "code" | "admin" | "record" | "open"; undone?: true }[];
  /**
   * Seat-holder names from public profiles. `shown`: unverified names show now (the switch is on and
   * the table has fewer than `limit` seats, past and current, not open roles). `on`: the admins'
   * switch. Counts are seats: names still on seats (`onFile`, of which `unverified`), names members
   * claimed, and names taken off. `claims`: "This is me" from members whose own name doesn't match,
   * waiting for an admin, oldest first, with the name on file. Public ids.
   */
  names?: {
    shown: boolean;
    on: boolean;
    limit: number;
    seats: number;
    onFile: number;
    unverified: number;
    claimed: number;
    removed: number;
    claims: { memberId: string; member: string; engagementId: string; company: string; seat: string | null; onFile: string; /** The name on file is theirs too, and nothing showed they are that person. */ same?: true; at: string }[];
    /** Remove my name requests from the public page that no email could confirm, oldest first: an admin takes the name off or leaves it. */
    forget?: { id: string; name: string; company: string; email: string | null; at: string; /** An older request that fits this name and somebody else's there. */ old?: true }[];
  };
  /** Members who hit zero credits while trying to unlock, and how many times. */
  /**
   * Fractional firms, agencies or marketplaces still on the table because a member holds a seat
   * there (lib/firmRemoval.ts). Every other firm is removed. `companyId` is a public id.
   */
  firmReview?: { companyId: string; company: string; reason: string; at: string }[];
  walls: { members: number; hits: number };
  /**
   * Demand for locked companies, as counts only (never which company a member looked at): a view
   * is one member opening one locked company's record (or its card) on one UTC day. `unlocked`:
   * of those views, how many the same member then unlocked. Over the last 7 and 30 days.
   */
  lockedViews?: { views7: number; members7: number; unlocked7: number; views30: number; members30: number; unlocked30: number };
  /**
   * Members' own seats at companies new to Merlin, waiting to be confirmed so their credits are
   * paid (confirmSeat). Oldest first. `credits`: what it pays. Public ids.
   */
  pendingSeats?: { memberId: string; name: string; company: string; engagementId: string; at: string; credits: number }[];
  /**
   * Blind tries at a person's email or phone that didn't match (perform "proveContact"), for an admin to check like any
   * fact added: who typed what, and what is on file. Oldest first. "Checked" clears one (perform "proveCheck").
   */
  proveChecks?: { key: string; name: string; company: string; person: string; field: string; typed: string; onFile: string; at: string }[];
  /** Pro waitlist: who asked, who saw the offer, and where they clicked. */
  pro: { interested: number; views: number; byWhere: Record<string, number> };
  /**
   * Billing, while it is live: members on the trial, on Pro (paused counts as Free), on Free;
   * trials that ended and how many of those paid; monthly recurring revenue in cents (a yearly plan
   * counts a twelfth); subscriptions that ended this calendar month; top-ups (all time and this
   * month). Counts and money only.
   */
  /**
   * Lookups by exact name (the action "find"), the last 24 hours: companies looked up (new ones,
   * counted toward the limit), members who looked any up, members at their limit, lookups that
   * matched nothing, and members at that limit.
   */
  finds?: { today: number; members: number; atCap: number; misses: number; missCap: number };
  billing?: {
    trial: number;
    pro: number;
    free: number;
    paused: number;
    trialsEnded: number;
    trialsPaid: number;
    mrrCents: number;
    churnMonth: number;
    topups: number;
    topupCents: number;
    topupsMonth: number;
    paidMonthCents: number;
  };
  topUnlocked: { field: string; n: number }[];
  topAdded: { field: string; n: number }[];
  scan: { lastRunAt: string | null; openNow: number; opened7: number; closed30: number; sources: { source: string; fetched: number; matched: number; error?: string }[] };
  /**
   * Each job board the scan reads. `healthy` is false when its last run failed, matched nothing,
   * or matched under half of `baseline` (its last healthy count). Roles from a board that is not
   * healthy are never closed on its word. `workedAt` is the last run it gave postings on. `low`: it
   * gave under half of its usual for the second run in a row.
   */
  boards?: { source: string; healthy: boolean; lastOkAt: string | null; baseline: number; workedAt?: string | null; low?: true }[];
  digest: { enabled: boolean; lastSentAt: string | null; sent: number; optedOut: number };
  /** Members linked to a seat on file, and facts still missing on those seats. */
  seats: { linkedMembers: number; factsMissing: number };
  benchmarks: { memberRates: number; privateRates: number; indexRates: number };
  /** Messages between members, counts only (admins never read conversations). */
  messages?: { started: number; replied3d: number; closed: number; blocked: number; reported: number };
  /** The next-client radar (lib/radar), counts only: members with it on, sent today and this week, opens and clicks. */
  radar?: RadarStats;
  /** Crystal Ball's model: observed transitions and the new facts, counts only. */
  radarModel?: NonNullable<RadarStats["model"]>;
  /** Alerts in Slack and webhooks (lib/notify), counts only. */
  integrations?: { slackConnected: number; webhookConnected: number; broken: number; sent: { roles: number; message: number; seat: number; radar: number; test: number }; failed: number };
  /**
   * About texts read from company websites (lib/about). `enabled`: RN_ABOUT=1. `run`: the run under
   * way, else the last one (null before the first). `onFile`: each company's last try. `waiting`:
   * companies with a website and no About that were never tried. `withAbout`: companies with an
   * About from any source, out of `companies`. `reasons`: the most common reasons for a skip or failure.
   */
  about?: {
    enabled: boolean;
    running: boolean;
    run: { startedAt: string; endedAt: string | null; total: number; done: number; filled: number; unchanged: number; skipped: number; failed: number } | null;
    onFile: { filled: number; skipped: number; failed: number };
    waiting: number;
    withAbout: number;
    companies: number;
    reasons: { why: string; n: number }[];
    /**
     * How companies sell, read from their own websites by the same daily read (lib/about/sells.ts). `enabled`: RN_ABOUT=1 and
     * RN_ABOUT_SELLS not 0. `read`: companies whose site was read for it. `due`: companies a run would read now. `any`: companies
     * holding at least one such fact from a website, then each fact's count. `daysForAll`: days one full pass takes on the schedule.
     */
    sells?: { enabled: boolean; read: number; due: number; any: number; sellsTo: number; customerSize: number; businessModel: number; motion: number; withWebsite: number; perDay: number; daysForAll: number };
  };
  /**
   * Who leads each function, read from company websites (lib/leaders). `enabled`: RN_LEADERS=1.
   * `run`: the run under way, else the last one. `onFile`: what the state holds, counted per
   * company (companies read, pages read, with a team page, with a press page, none found, failed,
   * left alone by robots.txt, skipped) and per function (found, fractional or interim, full-time).
   * `due`: companies a run would read now. `reasons`: the most common reasons for a skip or failure.
   */
  leaders?: {
    enabled: boolean;
    running: boolean;
    run: LeadersRunSummary | null;
    /** `named`: leaders on file with their name kept (a function's leader or the top leader, at a United States company). */
    onFile: { companies: number; read: number; pages: number; team: number; press: number; functions: number; fractional: number; fullTime: number; none: number; failed: number; robots: number; skipped: number; named?: number };
    due: number;
    /**
     * Coverage: companies with a site of their own to read, read OK in the last 90 days, with a
     * team page read then, the last read, members' reports of a full-time leader, the daily
     * background batch, how many days it takes to read every company due at that batch, and the
     * UTC day it last ran.
     */
    coverage?: { sites: number; known: number; withTeam: number; lastReadAt: string | null; reports: number; dailyBatch: number; daysToCover: number; lastDaily: string | null; /** With RN_SITE_FACTS on: lib/facts/words.ts factsKnownLine. */ facts?: { companies: number; hq: number; hire: number } };
    reasons: { why: string; n: number }[];
  };
  /** Funding events from SEC Form D filings (lib/funding), counts only: the last run, all runs, events in the last 30 days. `enabled`: RN_FUNDING=1. */
  funding?: FundingAdminStats;
  /** Investors you work with (lib/investors): firms members follow, and portfolio companies first seen in the last 7 days. Counts only. */
  investors?: import("./investors/types").InvestorAdminStats & { graph?: import("./investors/graph").GraphAdminStats };
  /** Health (lib/health.ts): activation, retention, facts, credits, invites, plans, outcomes, and what's working. Counts only. */
  health?: HealthStats;
  /** The data volume (lib/storage.ts): the state file, the backups, uploaded files by folder, and free space. Sizes only. */
  storage?: StorageReport;
  /** Usage (lib/funnel.ts): visits, sign-ups, first open, first pipeline add, trial to paid and return visits, for 7 days, 30 days and all time. Counts only. */
  usageFunnel?: UsageFunnel;
  /** Data freshness (lib/funnel.ts): the newest and oldest fact, companies with a fact from the last 90 days, open roles. Counts and dates only. */
  freshness?: Freshness;
  /**
   * Server errors (lib/errorRate.ts): the last 5 minutes of answers and how many were 5xx (`full` once the server has
   * counted for 5 minutes), and the last alert emailed to the admins since the server started. `on`: counting (production).
   */
  errors?: {
    on: boolean;
    now: { requests: number; errors: number; rate: number; full: boolean; since: string };
    last: { at: string; rate: number; requests: number; errors: number; top: { path: string; n: number }[]; mailed: number; to: number } | null;
  };
}

export type Action =
  /** Add a missing fact to a company, engagement or person. */
  /** `memberId` (seat holder only): the member picked from the search, which links the seat to them. */
  | { type: "fill"; entity: Entity; id: string; field: string; value: string; memberId?: string; /** One of the first day's three facts about their own client (lib/firstday.ts). */ first?: true }
  /**
   * `from: "crystal"` (a company's own unlock, field identity, from Crystal Ball or the Today card):
   * the server checks the company is in the member's Crystal Ball. Trial and Pro open it for 0
   * credits; Free opens one a UTC day in full (Me.crystal). Refused for a company not in it.
   * `contactPrice`: what the page says an email or phone costs. One is never charged more than the page showed (lib/contactPriceSeen.ts).
   */
  | { type: "unlock"; entity: Entity; id: string; field: string; from?: "crystal"; contactPrice?: number; /** The page showed this free (an email in Your first reply, or a company with nothing on file): it opens for 0 credits or is refused, never charged. */ free?: true; /** The shorter set-up's "Unlock company" and "Unlock email" (lib/firstPicks.ts): the UTC day they were picked. Each is charged once a set-up, and the company that opens free today is refused. "firstday": the first day's "Unlock company" (lib/firstday.ts), once a member. */ setup?: string }
  /**
   * The email finder, a member's private tool: show this member the email Merlin found for a person (Cell.find), free.
   * Only they ever see it (State.finds): never another member, the exchange or the connector for anyone else.
   */
  | { type: "findEmail"; id: string }
  /** Admins: confirm a member's own seat at a company that was new to Merlin, so its credits are paid (AdminStats.pendingSeats). */
  | { type: "confirmSeat"; engagementId: string }
  /** Admins: a blind try at an email or phone that didn't match, checked (AdminStats.proveChecks). */
  | { type: "proveCheck"; key: string }
  /** A locked company's record was opened, or its card expanded: counted for Pilot metrics (once a member, company and day). */
  | { type: "lockedView"; companyId: string }
  /** A company record was opened (any company): the usage funnel's first open, written once a member (State.firstOpen). */
  | { type: "companyOpened"; companyId: string; /** Others looked at since (Pro): one save for them all. */ more?: string[] }
  /**
   * Unlock several facts in one go (e.g. a whole engagement). Costs what each costs (lib/priceWords.ts priceOf). A hidden
   * company is one purchase with the role, posting and rate of each open role there: asking for
   * the company (`identity`), or such a role, posting or rate, buys all of them for 1 credit. At a
   * company the member can see, an open role's role, posting and rate are one purchase too.
   */
  /** `from: "crystal"`: Trial and Pro only, the company in it opens for 0 credits when it is in their Crystal Ball (the rest costs what it costs). */
  /**
   * `quote: true` (the workbench's bulk runs): nothing is spent. POST /api/table answers
   * `{ quote: UnlockQuote }`, worked out by the same unlock run as a dry run (lib/unlockQuote.ts),
   * in batches of UNLOCK_BATCH, naming any limit that stops part of the run.
   */
  | { type: "unlockMany"; items: { entity: Entity; id: string; field: string }[]; from?: "crystal"; quote?: boolean; contactPrice?: number }
  /**
   * Take back an unlock just made: `undoId` and `at` are the ActionResult.undoId and undo the unlock
   * answered with. Within UNLOCK_UNDO_MS only, and only while nothing came after it (another credit
   * spent or earned, a message to someone it opened): its credits come back and what it opened locks
   * again. The id alone names it. Without one (a page from before undo ids) the time does, only while
   * a single unlock of the member's has that time.
   */
  | { type: "undoUnlock"; at: string; undoId?: string }
  /**
   * Add a company (one click from a URL) and optionally an engagement and people there.
   * A company is never duplicated: same website, else same name, is the same company.
   */
  | {
      type: "add";
      company: string;
      /**
       * A new company goes on the shared list by the rules a client typed in Money goes by (lib/clientNames.ts): a person's name or a
       * number waits for the website. A seat the member held goes in as they name it, unless whoever sends it can ask for the website.
       */
      askSite?: true;
      /**
       * The company on file the member picked in the company field (its public id): the Add goes there, whatever
       * `company` says (a locked one's is how it reads without its name). Only with a seat of their own
       * (operatorMemberId "me"): picking a company is never a way to name a locked one without a seat there.
       */
      companyId?: string;
      website?: string;
      companyFields?: Record<string, string>;
      /** Add the details to this engagement instead of matching one. */
      engagementId?: string;
      /** Force a new engagement under the company (unless an empty one is there to fill). */
      newEngagement?: boolean;
      engagementFields?: Record<string, string>;
      /** The member picked as the seat holder (with engagementFields.operator). */
      operatorMemberId?: string;
      people?: Record<string, string>[];
    }
  /**
   * Find a company by its exact name or website (lib/table.ts exactMatches). A match opens the
   * company for the member at no cost, for good (within REVEAL_DAILY_FREE / REVEAL_DAILY_PRO new
   * ones a day); anything else opens nothing. The answer's `found`: "new", "again" or "none".
   */
  | { type: "find"; text: string }
  /** Add a person at a company, optionally tied to one engagement. */
  | { type: "addPerson"; companyId: string; engagementId?: string | null; person: Record<string, string> }
  /** Suggested additions from the member's own connections file or CSV (lib/paths/suggest.ts, RN_SUGGEST): the keys they ticked. */
  | { type: "suggestAdd"; keys: string[] }
  | { type: "follow"; companyId: string; on: boolean }
  /**
   * Investors you work with (lib/investors): add a firm by its name or website (a firm on file by `firmId`), change how
   * the member knows it (`rel`), or take it off their list. The list is theirs alone.
   */
  | { type: "investor"; op: "add" | "rel" | "remove"; name?: string; website?: string; firmId?: string; rel?: string }
  /**
   * "They have a full-time Sales leader": a member's fact about who leads a function at a company
   * they can see, with a title from the pick list (lib/leaders/types.ts memberRoles). It earns 1
   * credit like any fact, and Crystal Ball stops pointing at that function there for everyone.
   * `from`: the Crystal Ball page or the record.
   */
  | { type: "leaderReport"; companyId: string; fn: string; role: string; from?: "radar" | "record" }
  /** A need a member heard at a company ("they asked me for a CFO"), as a fact without the person: 1 credit like any fact. */
  | { type: "needReport"; companyId: string; fn: string }
  /**
   * Crystal Ball's "What counts most" (lib/radar/tune.ts): Less, Normal or More for each group of
   * signal kinds. `tune` replaces what was set ({} puts everything back to Normal).
   */
  | { type: "radarTune"; tune: Record<string, number> }
  /**
   * Crystal Ball's "Why not" (lib/radar/out.ts): take a company out with a reason (`out`), bring it
   * back (`back`), or ask for one Merlin held back to come first tomorrow (`anyway`). Earns nothing.
   */
  | { type: "radarOut"; companyId: string; op: "out" | "back" | "anyway"; reason?: string }
  /**
   * Onboarding answers, and Your profile. `before`: up to BEFORE_MAX functions, `[]` for "Not
   * sure" (left out: unchanged). `firstView`: the id of the saved view onboarding made (null takes
   * it off). `guessed`: the values of `icp` Merlin suggested, so Settings never says the member chose them.
   * It marks the member onboarded and drops their onboarding draft.
   */
  | { type: "idealDrop"; key: IcpKey; value: string; on?: boolean }
  | { type: "idealSuggest"; companyId: string; answer: "yes" | "no" }
  /**
   * `setupLater`: true is onboarding's Not now (the app opens, nothing else is answered or assumed, and the answers
   * so far stay as the draft for Finish set-up); false is set-up finished.
   */
  | { type: "profile"; function?: string; goal?: string; title?: string; icp?: Icp | null; before?: string[]; firstView?: string | null; clientCount?: string | null; looking?: boolean | null; guessed?: IcpDropped; setupLater?: boolean; /** Finished by the shorter set-up (lib/setup3.ts). */ setup3?: true; /** Finished on a page that has the first day's step (lib/firstday.ts). */ firstday?: true }
  /** The first day's step is over: the trial starts and Home opens (lib/firstday.ts). */
  | { type: "firstday"; op: "done" | /** The new Home's first card: used, "Not now", and its Undo. */ "used" | "away" | "back" | /** The first Home's companies, opened on the server. */ "seen"; /** away, back: the card's company, put away with it. */ id?: string }
  /** The guided first session's own marks (lib/session.ts). */
  | { type: "session"; op: "later" | "back" | "never"; stop: import("./session").Stop }
  | { type: "session"; op: "noNote" | "copied" | "done" | "noSite" }
  /** Onboarding's answers so far, after each step (null drops them). Nothing changes once the member is onboarded. */
  | { type: "onboardDraft"; draft: OnboardDraft | null }
  /**
   * Settings, Profile and card: the name the member shows by (lib/memberName.ts displayNameProblem),
   * at most NAME_CHANGES_MAX changes in NAME_CHANGE_DAYS, each logged. Their own seats take it.
   */
  | { type: "displayName"; name: string }
  /**
   * "Are these yours?" (Me.foundSeats): `mine` claims them (`skip`: the public ids of the ones that
   * aren't, said "This isn't me" on), `notMine` says "This isn't me" on every one.
   */
  | { type: "foundSeats"; answer: "mine" | "notMine"; skip?: string[]; /** The seats that were on the screen. */ seen?: string[] }
  /** Me.seatAsk: `send` a code to the address on file (app/api/table/route.ts), check the `code`, ask an `admin`, or `no`, not them. */
  | { type: "seatAsk"; op: "send" | "admin" | "no" }
  | { type: "seatAsk"; op: "code"; code: string }
  /**
   * Saved views, in the same store as the connector's alerts. save: `place` and `criteria` from
   * the table, `name` (else one made from the criteria), `email` (on unless false). A view the
   * member already has (the same place, or for a search saved in Claude the same criteria: see
   * sameView in lib/hunt.ts) is not saved again: the answer says "You saved this view already, as
   * …" and carries that view's `id`. rename: `id` and `name`, cleaned as save cleans it. delete:
   * `id`. restore: put a view just removed back (Undo): `view` as Me.savedViews had it and `at`,
   * its place in the list; it keeps its id. email: turn the weekly email for `id` on or off
   * (`on`). At most 20.
   */
  | {
      type: "savedView";
      op: "save" | "rename" | "delete" | "restore" | "email" | "alert" | "list" | "opened";
      id?: string;
      name?: string;
      place?: string;
      criteria?: SavedViewCriteria;
      email?: boolean;
      on?: boolean;
      view?: SavedViewRec;
      at?: number;
      /**
       * A saved list's own fields (F5). save and list: its kind, columns and starter flag; save and
       * alert: its alert (on, triggers, how often, email, Slack, the bell). alert: `id` and `list.alert`; list: `id` and the fields
       * that change; opened: `id` (the lists table's Opened and New read it).
       */
      list?: { kind?: ListKind; cols?: string[]; starter?: boolean; alert?: Partial<ListAlert> };
    }
  | { type: "report"; entity: Entity; id: string; field: string }
  /** Confirm a value you can see is correct (one confirmation per member per value). */
  | { type: "verify"; entity: Entity; id: string; field: string }
  /**
   * Blind confirm of a person's email or phone the member can't see yet ("Have their email?"): they type it. A match earns
   * like a confirmation and the value shows; a miss earns nothing, shows nothing and is saved for an admin to check.
   */
  | { type: "proveContact"; id: string; field: "email" | "phone"; value: string }
  /**
   * Fix a company fact you can see: put the right value in. It shows for you at once and for everyone else once one
   * other member agrees (pickFix). FIX_DAILY_MAX a UTC day. Your own fix again changes it (no new fix); its old value takes it back.
   */
  | { type: "fix"; entity: Entity; id: string; field: string; value: string }
  /** "Which is right?": pick the fact as it is ("old") or another member's fix ("fix"). The first other member to pick settles it. */
  | { type: "pickFix"; entity: Entity; id: string; field: string; pick: "fix" | "old" }
  | { type: "review"; entity: Entity; id: string; field: string; decision: "keep" | "remove" }
  /** Admins: remove a fact a member added, with no report needed. Credits go back the way a review removal does. */
  | { type: "adminRemove"; entity: Entity; id: string; field: string }
  /** Admins: remove every fact this member added (`memberId` is a public id), their benchmark-only rates and the empty records left behind. */
  | { type: "adminRemoveMember"; memberId: string }
  /** Admins: who the clean-up of company websites hid at a company (no `seat`), or put one back ("Sales", "top"). `companyId` is a public id. */
  | { type: "adminLeaderBack"; companyId: string; seat?: string }
  /**
   * Share a rate for the benchmarks only. It counts in the medians and is never shown with the
   * member's name or the seat. Earns 1 credit (inside the daily cap). One per seat, at most 3
   * that aren't tied to a seat the member holds, and at most 5 saved in any 24 hours.
   */
  | { type: "benchRate"; engagementId?: string; function?: string; pricing: "Monthly retainer" | "Hourly"; rate: string; revenue?: string }
  | { type: "benchRateRemove"; id: string }
  /**
   * "Is this your seat? Claim it": a seat Revenue Nomad found (EngagementRec.claimable) becomes the
   * viewer's. Their name goes on it (behind the usual lock), it shows on Your seats, and the facts
   * they add there earn as usual. The claim earns nothing. 3 per rolling 24 hours. "This isn't me"
   * gives it back.
   */
  /**
   * Claim a seat from the seat scan. `preview`: claim nothing, return what the seat says (its
   * title, function and dates, as `claim`) so the member can check it is theirs first.
   */
  | { type: "claimSeat"; engagementId: string; preview?: boolean }
  /** "This isn't me": unlink the viewer from a seat matched to them by name. */
  | { type: "notMine"; engagementId: string }
  /**
   * Take back a fact the viewer added (the Undo on the toast, or reopening an answer on Your
   * seats). Allowed while no other member has unlocked or confirmed it: the field opens again and
   * the credit it earned comes off the balance (ledger row "Took back the HQ"). A fact that paid
   * the invite bonus stays (edit it instead), and so does a correction of our records on the
   * viewer's own seat (it earned nothing).
   */
  | { type: "retract"; entity: Entity; id: string; field: string }
  /**
   * Product signals for the pilot: hitting zero credits on an unlock ("wall"), seeing the Pro
   * offer ("pro_view") and asking to hear about Pro ("pro_interest"). `where` names the place.
   */
  | { type: "signal"; name: "wall" | "pro_view" | "pro_interest" | "radar_opened" | "radar_clicked"; where: string }
  /**
   * `fractionals`: "Show me in the Fractionals directory" (Your profile, and Home's one-time question).
   * `partners`: the same switch under its old name (Referral partners).
   */
  /** `nameHidden`: "Hide my name on my seats". Off is kept only with `tapped`: the member turned it off where it read On. */
  /**
   * The new look's fields (lib/ui2.ts): `ui2` "Try the new Merlin" (true) or "Back to the old look"
   * (false), only while RN_UI2 is optin; `stripOff` dismisses a page's "what this page is for"
   * strip and `stripOn` brings it back (Profile.stripsOff).
   */
  | { type: "settings"; /** Who's looking on Home (lib/visitors/home.ts): a card's Not now (`on`) or its Undo, and a lead that was answered. */ lookOffer?: { id: string; on: boolean }; leadDone?: string; digest?: boolean; messageEmail?: boolean; peerEmail?: boolean; inviteMonthly?: boolean; podPicks?: boolean; names?: boolean; podNames?: boolean; steps?: boolean; yesBack?: string; /** The name of the words on the card (lib/policy/yeses.ts ASKED). */ yesAgain?: string; /** From a page left open since Home had a card: nothing is done with them. */ changesShown?: string[]; changesClosed?: string[]; partners?: boolean; fractionals?: boolean; nameHidden?: boolean; tapped?: boolean; sightShare?: boolean; headline?: string; city?: string; leads?: boolean; sentWith?: boolean; radar?: boolean; radarEmail?: "daily" | "twice" | "weekly" | "off"; radarSlack?: boolean; ui2?: boolean; stripOff?: string; stripOn?: string; ui3?: boolean; ui3Save?: { id: string; on: boolean }; ui3Hide?: { id: string; on: boolean }; lookLater?: boolean; keepsakeSeen?: string[]; rnProfile?: string }
  /**
   * Fractionals: "Unlock · 1 credit" on a fractional not on Merlin yet (FractionalRec.id). The same
   * purchase as who held one of their seats: every seat of theirs then shows who held it, with the role.
   */
  | { type: "unlockFractional"; id: string }
  /**
   * Activate your fractional profile, from a claim link only (app/api/table/names, op "activate"):
   * claim the seats of the link's fractional, but those in `skip` (public seat ids), connect with
   * everyone who invited them, and "Show me in the Fractionals directory" (`show`, on unless false).
   */
  | { type: "activate"; engagementId: string; skip?: string[]; show?: boolean }
  /** The invite loop: the inviter closed the line saying these fractionals joined from their invite (Me.joined ids). It doesn't come back. */
  | { type: "joinedSeen"; ids: string[] }
  /** Today's one-time cards: the member closed it ("trialEnded": the trial-ended card), kept in PlanRecord.notices. */ // [ux ws1]
  | { type: "betaRequest"; product: import("./soon").SoonKey } // Request beta access on a Coming soon page: kept once, with its time
  | { type: "noticeSeen"; kind: "trialEnded" | "proWelcome" | "trialStarted" | "aiUsage" } // [ux ws1]
  /** Home's one-time moment for a first (lib/milestones.ts): it was shown. It and the firsts before it don't come back. */
  | { type: "milestoneSeen"; kind: "sent" | "replied" | "won" }
  /** Why are you leaving? (lib/leaving.ts), after the member cancelled a paid plan: optional, kept on their profile (Profile.leaving). */
  | { type: "leaving"; reason: "fulltime" | "enough" | "results" | "price" | "other" }
  /** Connections' "I asked for it": the member asked LinkedIn for their data download. Sets Me.linkedinRequestedAt to now (asked again, the new date). */
  | { type: "linkedinRequested" }
  /**
   * The activation journey (app/post/journey.ts), on the member's own profile: they copied or sent an invite from
   * Home's invite sheet (`who`: the fractional's search id, "r:…", when it was for one).
   */
  | { type: "journeyMark"; what: "invite"; who?: string }
  /** Day 1 (lib/day1.ts): step 3, a warm-path company opened; Day 1's start snapshot (the page's warm count); Day 3's pod card closed. */
  | { type: "journeyMark"; what: "explore"; companyId: string }
  | { type: "journeyMark"; what: "start"; warm?: number | null }
  | { type: "journeyMark"; what: "podNo" }
  /** Day 1's step 6: the note to the decision maker drafted (the sheet opened with it). */
  | { type: "journeyMark"; what: "draft" }
  /** The new Home (RN_HOME4): the email step was done once. It stays done when their next company has no email on file. */
  | { type: "journeyMark"; what: "mail" }
  | { type: "journeyMark"; what: "slackEmail" }
  /**
   * Your three moves today (lib/moves.ts): the member did the move at this company (it leaves the
   * list for DONE_DAYS and counts for the month), snoozed it (hidden for SNOOZE_DAYS), or took
   * that back. `id` is the company's public id; the server checks it is in their own Crystal Ball.
   * Theirs alone: it changes nothing anyone else sees, and nothing in Crystal Ball itself.
   */
  | { type: "move"; id: string; op: "done" | "snooze" | "undo"; /** "Not now": it never comes back by itself. */ gone?: true }
  /**
   * Mark as sent, or the move's note used (Open in Gmail, Copy, Message on Merlin): the move is done
   * and the company goes into the member's pipeline at Sent (lib/pipeline.ts), with the channel and
   * who it went to as the note had them. Undo takes the new entry back too.
   */
  | { type: "move"; id: string; op: "sent"; channel?: Channel; to?: { name?: string | null; role?: string | null; google?: boolean }; intro?: boolean }
  /**
   * Your pipeline (lib/pipeline.ts, lib/pipelineActions.ts): each member's own. Merlin moves the
   * stages by what it sees; these are what the member does. `id` is an entry's id. Each answers with
   * the whole PipelineView as `pipeline`.
   *  - sent: a drafted note was used at a company outside today's moves (a record, Your network).
   *    `intro`: it asked the person for an introduction (recorded as an intro too).
   *  - followed: a drafted follow-up was used. snooze: the follow-up 3 days later.
   *  - close: Lost or Not now, one tap. move: any stage but Went quiet, by hand ("Move to...", via
   *    "you"), on every plan. reopen: undo a close, a Went quiet or a Won.
   *  - correct: a detected Replied, Meeting or Won was wrong. remove: not a deal at all.
   *  - note: a private note. won: the terms of a won deal (for Add it as your seat), and seat: the
   *    seat it became (`engagementId`, the member's own seat at that company).
   *  - intro: the member asked the other member in a conversation for an intro at the seat's company.
   *    introMark: either side marks an intro made, declined or back to asked.
   */
  | { type: "pipeline.sent"; companyId: string; channel?: Channel; to?: { name?: string | null; role?: string | null; google?: boolean }; from?: "network" | "record"; intro?: boolean; /** Sent from Warm paths (RN_WARM2): follow up in a week. */ week?: boolean; /** The member's "Mark as sent": answered "Moved to Sent." and kept for Undo (pipeline.unsent). */ mark?: boolean; /** "Yes, I sent it" on Home's plan: refused when the company's deal has moved on since (lib/pipeline.ts noteSeen). */ seen?: string }
  | { type: "pipeline.followed"; id: string; seen?: string }
  | { type: "pipeline.snooze"; id: string; /** "Later": back the next day. */ tomorrow?: true }
  /** Home's Late card: hide these deals' late reminders until their next move changes (Hide this, Clear all), or `undo` that. */
  | { type: "pipeline.hideLate"; ids: string[]; undo?: boolean }
  /** Home's Late card: the late next move is done (lib/pipeline.ts doneMove). */
  | { type: "pipeline.done"; id: string }
  | { type: "pipeline.close"; id: string; stage: ManualStage }
  /** `from`: the stage the page showed. A deal is only moved off Won by a page that showed it there (its terms go with it). */
  | { type: "pipeline.move"; id: string; stage: MoveStage; from?: Stage }
  | { type: "pipeline.reopen"; id: string; from?: Stage }
  | { type: "pipeline.correct"; id: string }
  /** `ids`: Undo of a list just added. Each one still a Target nobody touched is taken out, in one go; any other stays. */
  | { type: "pipeline.remove"; id: string; ids?: string[] }
  | { type: "pipeline.note"; id: string; text: string; /** The opened form's own id (lib/pipeline.ts PipelineDealAction). */ tap?: string }
  | { type: "pipeline.won"; id: string; pricing: "hourly" | "monthly" | "once"; rate: number | string; hours?: number | string | null; start?: string | null; months?: number | string | null; merlin?: boolean; /** The terms the form showed (WonTerms.at), null for none: refused when they were changed since. */ seen?: string | null }
  | { type: "pipeline.seat"; id: string; engagementId: string }
  | { type: "pipeline.intro"; conversationId: string }
  | { type: "pipeline.introMark"; id: string; status: "made" | "declined" | "asked" }
  /** Add companies from a list (the workbench's "Add to pipeline"): each one the member can see waits at Target. Up to PIPELINE_ADD_MAX. */
  | { type: "pipeline.add"; companyIds: string[]; /** Home's "Add to pipeline" on one of today's picks: it is kept as from Crystal Ball, and holds its place there today. */ from?: "crystal" }
  /**
   * Your writing voice (lib/voice.ts): save the style conclusions the member typed in Your profile
   * (every field one value from its list, checked on the server), or remove the profile. Never text
   * from a message.
   */
  | { type: "voice"; voice?: unknown; remove?: boolean }
  /**
   * Your private notes on a company (lib/companyNotes.ts, the company page's Notes and activity):
   * add one, change one (`noteId`) or remove one. Any company on file, open or locked. Answers with
   * the member's notes there as `notes`, newest first. Only they ever see them.
   */
  | { type: "companyNote"; op: "add" | "edit" | "remove"; companyId: string; noteId?: string; text?: string }
  /**
   * The one drafted note to a person (lib/personDrafts.ts): what the member made of Merlin's draft to
   * them, kept so every page that drafts to that person (Warm Paths, the company page, the person
   * card) opens it as they left it. `key` is personDraftKey (the company's public id and the person's
   * name). `op: "clear"` goes back to Merlin's draft. Private to the member; never sent anywhere.
   */
  | { type: "personDraft"; op: "save" | "clear"; key: string; subject?: string; body?: string }
  /**
   * Invite to connect (EngagementRec.invite): the member sent the seat holder a note with the seat's
   * claim link. One record per member and seat ("Invited Nov 18"): sending again keeps the first date
   * and the latest note. When the holder claims the seat through the link, both get the invite bonus
   * where it applies and a conversation opens with the note as its first message.
   */
  | { type: "invite"; engagementId: string; note?: string }
  /** The bell's inbox (lib/inbox.ts): mark lines read (every line without `ids`). */
  | { type: "inbox.read"; ids?: string[] }
  /** An alert that is no list (lib/inbox.ts FIXED_NAMES): Companies you follow, Someone you know changed jobs, A company looked at you. */
  | { type: "alerts.fixed"; key: "follows" | "known" | "looking"; on?: boolean; email?: boolean; slack?: boolean; bell?: boolean }
  /** Send a test of one alert to the bell (Alerts, "Send a test"). */
  | { type: "alerts.test"; alert: string }
  /**
   * Messages between members (lib/messages.ts). Start one with the holder of a seat the viewer
   * can see (unlocked, or free) who has signed in. `engagementId` and `conversationId` are public ids.
   */
  /** `cid`: the note's own id, made where it was written. The same id sent again (a retry) is the same note, never a second one. */
  | { type: "message.start"; engagementId: string; text: string; cid?: string }
  /** Connect with a member listed in Referral partners (PartnersView.members): a conversation about no seat. `memberId` is a public id. */
  | { type: "message.connect"; memberId: string; text: string; cid?: string }
  | { type: "message.send"; conversationId: string; text: string; cid?: string; /** A company to share, by its public id (RN_MSG2). `text` is then left out. */ share?: string; /** The message it answers (RN_MSG2). */ re?: string }
  /** A reaction on or off (RN_MSG2). Answers with that message's reactions as `rx`. */
  | { type: "message.react"; conversationId: string; messageId: string; e: string; on: boolean }
  /** What was said with these words in it, in the member's own conversations (RN_MSG2). Answers with `said`. */
  | { type: "message.find"; q: string }
  /** "Not now": closes it. The other side sees that they aren't taking intros right now. */
  | { type: "message.close"; conversationId: string }
  /** Block (or unblock) the other member: they can't start a conversation with the viewer, and this one closes. */
  | { type: "message.block"; conversationId: string; on?: boolean }
  | { type: "message.report"; conversationId: string; messageId: string }
  | { type: "message.read"; conversationId: string }
  /** Admins: decide on a reported message. */
  | { type: "message.review"; reportId: string; decision: "keep" | "remove" }
  /**
   * Peers (lib/peers.ts, lib/peersCore.ts). Ids are public ids (a member's, a company's, a seat's), or
   * a pass's or a team's own id. Each answers with the whole PeersView as `peers`.
   *  - pass: pass a lead to a peer (a member), with a note. `roleId`: the open role it is about.
   *    answer: the peer takes it (`take` true: into their pipeline) or not.
   *  - mute: `on` false alone, which lifts a mute from before the feature was removed (owner, Dec 22, 2026). A new one is refused.
   *  - team: ask a peer to pursue a company together. teamAnswer: join or not. teamLeave: either side.
   *    teamDraft: the shared note draft.
   *  - circleJoin (the circle Merlin proposed, or a new one with `circleId` null), circleLeave,
   *    circlePost (this month's thread), circleRead.
   *  - seen: From your peers on Home was seen.
   */
  | { type: "grow.invite"; who?: string; email?: string; name?: string; how?: "send" | "copy" | "linkedin" | "gmail"; note?: string; monthly?: boolean }
  | { type: "grow.inviteMany"; ids: string[] | "all"; monthly?: boolean }
  | { type: "grow.offerSeen" }
  /** "Wrong email?" on an invite just sent to a typed address: `id` is that invite, `email` the right one. */
  | { type: "grow.fix"; id: string; email: string }
  /** Connect with a member (a public id), on Merlin only: a request they answer on Home. connectNo is their "Not now". */
  | { type: "grow.connect"; member: string }
  | { type: "grow.connectNo"; member: string }
  | { type: "peer.pass"; companyId: string; memberId: string; note?: string; /** PMF F4: share the member's way in. */ way?: boolean; roleId?: string | null; from?: "crystal" | "role" | "record" | "deal" | "connector" }
  | { type: "peer.answer"; id: string; take: boolean; /** "Not for me": the reason picked (lib/peersCore.ts DECLINE_WHYS). */ why?: string }
  | { type: "peer.mute"; memberId: string; on: boolean }
  | { type: "peer.team"; companyId: string; memberId: string; note?: string }
  | { type: "peer.teamAnswer"; id: string; join: boolean }
  | { type: "peer.teamLeave"; id: string }
  | { type: "peer.teamDraft"; id: string; text: string }
  | { type: "peer.circleJoin"; circleId?: string | null }
  | { type: "peer.circleLeave" }
  | { type: "peer.circlePost"; text: string }
  | { type: "peer.circleRead" }
  | { type: "peer.seen" }
  | { type: "peer.invite"; companyId: string; who: string; intent: "team" | "refer"; note?: string; via?: "copy" | "linkedin" | "gmail"; roleId?: string | null }
  | { type: "peer.inviteSeen"; id: string }
  /** PMF F4: refer a lead to someone not on Merlin by email (Merlin emails them once, on this tap). */
  | { type: "peer.refer"; companyId: string; name: string; email: string; why?: string; way?: boolean; roleId?: string | null; from?: "crystal" | "role" | "record" | "deal" | "connector" }
  /** PMF F4: turn a referred lead's link off, or send a new one once it expired. */
  | { type: "peer.linkOff"; id: string }
  | { type: "peer.linkAgain"; id: string }
  /** PMF F4: Not now on the company page's Refer offer. */
  | { type: "peer.offerNo"; companyId: string }
  /**
   * Admins, seat-holder names from public profiles (Pilot metrics). show: the switch "Show names
   * from public profiles until we reach N seats" (`on`). approve or decline: a member's claim
   * waiting on a seat (`memberId`). verify: the name on file is right. remove: take it off (whoever
   * paid to see it gets the credit back). Ids are public ids.
   */
  | { type: "names"; op: "show"; on: boolean }
  | { type: "names"; op: "approve" | "decline" | "undo"; engagementId: string; memberId: string }
  | { type: "names"; op: "verify" | "remove"; engagementId: string }
  /** Admins: a Remove my name request with no confirming email (AdminStats.names.forget): take the name off, or leave it. */
  | { type: "names"; op: "forgetRemove" | "forgetDismiss"; id: string }
  /** Admins: run the open-role scan now. */
  | { type: "scanNow" }
  /** Admins: fill About texts from company websites now (lib/about; only with RN_ABOUT=1). Runs in the background. */
  | { type: "aboutNow" }
  /** Admins: read who leads each function from company websites (lib/leaders; only with RN_LEADERS=1), the next 200 companies or all of them. Runs in the background. */
  | { type: "leadersNow"; scope?: "next" | "all" };

/**
 * What POST { action } returns. `cells` are the cells the action changed, as the actor now
 * sees them (ids are the public ids the view uses), and `me` is the actor's new counts, so
 * the client can update the screen without waiting for a full GET.
 */
/**
 * What a bulk unlock would spend, from a dry run of the unlock itself (lib/unlockQuote.ts), so a
 * workbench run shows one quote and one confirm before any credit moves. The run goes to the
 * server in batches of UNLOCK_BATCH (the most one unlockMany takes); each batch is quoted on the
 * state as it is now.
 */
export interface UnlockQuote {
  /** Facts asked for (after the run's cap, UNLOCK_QUOTE_MAX). */
  asked: number;
  /** Each batch as it would go to the server: how many facts, and the credits it would spend. */
  batches: { n: number; cost: number }[];
  /** The facts that fit, from the start of the list: all of them, or the part before `stop`. */
  fits: number;
  /** Credits the part that fits would spend. 0 when it all opens free (the trial's opens, Crystal Ball). */
  cost: number;
  /** The server's own words for the limit or the refusal that stops the rest ("You can unlock 12 more today. ..."). Null when it all fits. */
  stop: string | null;
  /** The member's balance now, and after the part that fits. */
  credits: number;
  after: number;
}

export type ActionResult = {
  message: string;
  /** seatAsk's code: right, wrong, needs a new one, or no more tries today. */
  seatCode?: "ok" | "wrong" | "new" | "stop";
  /** personDraft: the draft as it is now kept (null once cleared). */
  personDraft?: { subject: string; body: string; at: string } | null;
  /** companyNote: the member's notes on that company, as they now stand, newest first. */
  notes?: { id: string; at: string; text: string; edited?: string }[];
  /** The record the action touched (a public id). */
  id?: string;
  capped?: boolean;
  cells?: { entity: Entity; id: string; field: string; cell: Cell }[];
  me?: Pick<Me, "credits" | "earned24h" | "earnResetsAt" | "held" | "added" | "unlocked" | "holdersUnlocked" | "companiesUnlocked" | "contactsUnlocked" | "owed" | "unlocksLeft" | "sellEarnLeft"> & Partial<Me>;
  /** Message actions: the conversation as the viewer now sees it, and their unread count. */
  conversation?: ConversationRec;
  /** The one message's reactions after message.react, and what message.find found. */
  rx?: MessageRec["rx"];
  said?: FoundMessage[];
  unread?: number;
  /** find: "new" (opened now), "again" (open for them already) or "none" (no exact match); `ids`: every company it matched; `findsLeft`: new finds left today. */
  found?: "new" | "again" | "none";
  ids?: string[];
  findsLeft?: number;
  /** claimSeat with `preview`: what the unclaimed seat says, for "Is this you?". */
  claim?: { role: string | null; function: string | null; start: string | null; end: string | null; status: string | null };
  /**
   * What the action changed, as the actor now sees it, so the page needn't download the table
   * again (app/api/table/route.ts adds these to the answer of POST { action }). `companies`: the
   * records of the companies it touched, built as the full view builds them. `me` is then the
   * whole Me. `ledgerNew`: credit history rows the action wrote, newest first. `benchmarks` and
   * `scan` when they may have moved, `reported` for an admin. `partial`: some of what it changed
   * isn't here (too many companies, or a record that is gone), so the page loads the table again
   * soon. `version`: the table's version after the action (see View.version).
   */
  companies?: CompanyRec[];
  ledgerNew?: LedgerRow[];
  benchmarks?: Benchmarks;
  scan?: ScanSummary;
  reported?: View["reported"];
  partial?: boolean;
  version?: string;
  /** The "move" action: today's moves as they now stand (the next best in place of the one done or snoozed), with their records in `companies`. */
  moves?: MovesWire;
  /** An unlock that spent credits: when it was made. Pass it back as undoUnlock's `at`, with `undoId`, to take the unlock back (within UNLOCK_UNDO_MS). */
  undo?: string;
  /** With `undo`: this unlock's own id. Two unlocks can share a time, never an id. */
  undoId?: string;
  /** This unlock opened one of Your first reply's free emails: how many are left after it. `again`: a wrong one's replacement, which used none. */
  freeEmail?: { left: number; again?: true };
  /** Pipeline actions: the member's pipeline as it now stands (lib/pipeline.ts PipelineView). */
  pipeline?: PipelineView;
  /** A pipeline action that can be taken back (pipeline.unsent): when the tap was, and the deals it changed. Left out: it changed nothing, so no Undo is offered. */
  tap?: { at: string; ids: string[] };
  /** pipeline.add: the deals it made. One that was there already, or came back, is not among them. */
  made?: string[];
  /** Peer actions: the Peers page as it now stands (lib/peersCore.ts PeersView). */
  peers?: PeersView;
  /** unlockMany with `quote: true`: what the run would spend. Nothing was spent. */
  quote?: UnlockQuote;
};

/**
 * GET /api/table?partners=1: the Referral partners page's server half (lib/table.ts partnersView).
 * Counts only where it is about other members, and never an email. The page's "Partners at your
 * kind of clients" comes from the member's own view of the table, with its locks.
 */
export interface PartnersView {
  /** The function the order is about: the viewer's, or null when they haven't named one. */
  fn: string | null;
  /**
   * Lines backed by at least `min` companies: at that many companies, the first fractional `fn`
   * seat there started `when` (before or after) the first fractional seat in the viewer's function.
   * Dated seats only. Most companies first.
   */
  order: { fn: string; when: "before" | "after"; companies: number }[];
  /** Companies with a dated fractional seat in the viewer's function and one in another function. */
  companies: number;
  /** Companies a line needs, and members' answers the counts need (20 each). */
  min: number;
  /**
   * Members in the viewer's function who said which fractionals usually get hired before them
   * (`n`, "Not sure" included), and how many named each function. Null below `min` answers.
   */
  answers: { n: number; fns: { fn: string; n: number }[] } | null;
  /** Members listed as referral partners (not the viewer), most relevant first: first name, title, function, ideal clients. */
  members: { id: string; first: string; title: string; fn: string | null; icp: Icp | null; conversationId?: string }[];
  /** Listed members in all (`members` holds the first of them). */
  total: number;
  /** The viewer is listed for other members. */
  listed: boolean;
  /**
   * "Partners at your kind of clients" leads with the seat's title while who held it is locked
   * (lib/table.ts partnerTitles). Seat public id -> its title, cut of the company's name and never
   * holding the holder's name, an email or a link. Only this page: elsewhere the role still sells
   * with who held it (SEAT_BUNDLE).
   */
  titles?: Record<string, string>;
}

/* ---------- Fractionals ---------- */

/**
 * One fractional, as the viewer may see them (GET /api/table?fractionals=1, lib/fractionals.ts).
 * Never a person key, a source id or an email. A name the viewer hasn't unlocked never reaches the
 * page: `name`, `first` and `initials` are left out then.
 */
/** The free facts of a locked company, and the seat's function: what a locked row shows, and no key. */
export interface SeatTags {
  industry: string | null;
  employees: string | null;
  revenue: string | null;
  /** HQ country and region ("United States", "Texas"). */
  country: string | null;
  region: string | null;
  /** The seat's function ("Sales"). */
  fn: string | null;
}
export type FractionalSeat = { id: string; co: string; now: boolean; tags?: undefined } | { id?: undefined; co?: undefined; now: boolean; tags: SeatTags };
/** The same record with every seat's ids: on the server only (lib/fractionals.ts fractionalRecords), never sent. */
export type FractionalRecFull = Omit<FractionalRec, "seats"> & {
  seats: { id: string; co: string; now: boolean }[];
  /** Server only (lib/peers.ts inviteSeat): the seat and link peer search's team-up and referral invites use. */
  team?: { path: string; seat: string };
};

export interface FractionalRec {
  /** The record's public id (an HMAC). */
  id: string;
  /** "Dana Whitfield", or "Dana W." for a member who hasn't chosen yet. Left out while locked. */
  name?: string;
  first?: string;
  initials?: string;
  /** A member who has signed in: Message. Otherwise "Not on Merlin yet": Invite to connect. */
  onMerlin: boolean;
  /** When they joined Merlin (members who joined, not those from our records). */
  since?: string;
  /** The viewer's own record. */
  you?: boolean;
  /** The viewer's own record, and they are out of the directory: only they see it. */
  hidden?: boolean;
  /** The name is locked: "Unlock · 1 credit". */
  locked?: boolean;
  /** The viewer paid for this fractional (a seat of theirs, or the person): the Unlocked tab. */
  unlocked?: boolean;
  /** The title they lead with, when the viewer can see it: a member's own, else their newest seat's role. */
  title?: string;
  /** Their function and level, read from their titles (free). */
  fn: string | null;
  level: string | null;
  /** Every function they held seats in. */
  fns: string[];
  /**
   * Their seats, newest first, and whether each is current. A seat at a company the viewer sees by
   * name carries its public seat and company ids, and the page draws it from its own table. A seat
   * at a company locked to the viewer (Free, or a trial company not opened) carries no id of any
   * kind, only the company's free facts (`tags`): nothing in it can be matched to a row of the
   * member's table by a key (owner decision 2026-12-10).
   */
  seats: FractionalSeat[];
  now: number;
  past: number;
  /** The clients they serve: what a member states, or read from their seats ("seats"), and the one line the table shows. */
  clients: { from: "stated" | "seats"; industries: string[]; employees: string[]; revenue: string[]; countries: string[]; line: string } | null;
  /** The clients look like the viewer's Ideal Fractional Profile. */
  fits: boolean;
  /** A member whose card shows: their picture (lib/picture.ts). Left out otherwise, and the page draws the variant for `id`. */
  pic?: Pic;
  /** Members: their public member id (Message), and the conversation already open with them. */
  memberId?: string;
  conversationId?: string;
  /**
   * Connect (lib/connectCore.ts): not on Merlin yet and the viewer may connect with them. The join link with the viewer's
   * invite code, the seat it is for, the viewer's last send and how many (connectStage reads them), and `connected` once
   * they joined through the viewer's link.
   */
  /** `seat`: only for a seat at a company the viewer sees (a locked company's seat id never goes out). */
  /**
   * `reach` (Fractionals only, lib/grow.ts connectReach): what one tap does. "send" sends; "ask" opens the sheet that asks
   * for their email; "copy" opens the sheet with why Merlin can't email them now. Never the address itself.
   */
  invite?: { path: string; seat?: string; at?: string; n?: number; connected?: true; reach?: "send" | "ask" | "copy" };
  /** A member on Merlin the viewer is connected with (lib/paths/links.ts linksOf): their card reads "Connected". */
  connected?: true;
  /**
   * They hold or held seats at companies in the viewer's Crystal Ball (any day it keeps): how many
   * companies ("Serves 2 companies in your Crystal Ball"), whether one of those seats is current,
   * and the names of the ones the viewer can see by name (unlocked, theirs, or someone they know
   * there) for the prefilled message. A locked company is counted and never named. Left out at 0.
   */
  ball?: { n: number; now: boolean; names: string[] };
  /** Evidence Bank cases they chose to show on their card (Close): the title and one outcome each, the client hidden unless they named it. */
  cases?: { title: string; outcome?: string }[];
  /** Their keepsakes, as other members see them (lib/keepsakes, RN_KEEPSAKES): members in the directory who show their shelf. */
  keepsakes?: import("./keepsakes/catalog").PublicShelf;
  /** Their one line about themselves and where they are based (Profile.headline, city): members in the directory, and the viewer's own record. */
  headline?: string;
  city?: string;
  /** A member on Merlin the viewer can reach: open to leads, or not taking leads now (Profile.leadsOff). */
  leads?: "open" | "off";
  /**
   * Companies the viewer has in common with them, from the seats the record lists: where both held a
   * seat ("seat"), else ones in the viewer's pipeline ("pipeline"), else in their Crystal Ball
   * ("ball"). Named only where the viewer sees the company; the rest are counted as locked.
   */
  common?: { names: string[]; locked: number; why: "seat" | "pipeline" | "ball" };
}

/** GET /api/table?fractionals=1: the directory. */
export interface FractionalsView {
  records: FractionalRec[];
  /** The viewer's function (for Different from yours and Same as yours). */
  fn: string | null;
  /** The viewer is in the directory (null: not chosen yet). */
  shown: boolean | null;
}

/** GET /api/table?fractionals=home: Home's one quiet line. Fractionals who serve the member's kind of client and joined in the last 7 days. */
export interface FractionalsHome {
  n: number;
  /** Up to 3, for the faces: initials only, of members whose name the viewer may see. */
  initials: string[];
}

/**
 * What a member came for (Me.goal): onboarding's first question until it ended on a first view.
 * Members who answered it keep their answer, and the table still opens on it for them. New
 * members get one from their answers: "adjacent" (no fractional in their function yet), or
 * "friendly" when their function is a catch-all (app/onboard/firstView.ts goalFor).
 */
export const GOALS = [
  { key: "roles", label: "Open fractional roles" },
  { key: "friendly", label: "Companies that hire fractionals again" },
  { key: "adjacent", label: "Companies that have not hired my function yet" },
  { key: "intro", label: "A fractional who held the seat and can tell me about it" },
] as const;

/** One seat of Me.foundSeats: what the seat says, and its company. */
export interface FoundSeat {
  id: string;
  role: string | null;
  fn: string | null;
  start: string | null;
  end: string | null;
  now: boolean;
  company: string | null;
  /** The company's public id, for its logo. */
  companyId?: string;
  facts: string;
}

/** One seat of Me.claimed. `companyId`: the company's public id. `checking`: an admin checks the claim first. */
export interface ClaimedSeat extends FoundSeat {
  companyId: string;
  checking?: true;
}

/** The owner's data accuracy report: counts only, never a name, a website or an About. */
export interface AccuracyReport {
  at: string;
  companies: number;
  /** Labeled IT Services, with an About that reads as software (lib/industryMap.ts readsAsSoftware). */
  itServicesReadsAsSoftware: number;
  /** Whose industry the company's own words would change (refineIndustry): our records' or the website's value, and a member's (never changed). */
  industryWouldChange: number;
  industryWouldChangeMemberSet: number;
  /** A website of its own and no About. */
  websiteNoAbout: number;
  /** Websites that led to a login page, and of those how many have a marketing site found. */
  loginPages: number;
  loginPagesWithSite: number;
  /** No Sells to on file. */
  noSellsTo: number;
  about: { withWebsite: number; withAbout: number; coverage: number; read: number; due: number; perDay: number; daysLeft: number };
  /**
   * A generic tech industry (IT Services, or a raw label such as "IT Services and IT Consulting"): `before` as it is on
   * file, `after` as everything reads it now (the company's own words read again, correctedFields).
   */
  genericIndustry: { before: number; after: number };
  /** Websites on file that disagree with the company's LinkedIn page (its slug or the site it lists), and how many read the verified one now. */
  websiteDisagrees: number;
  websiteCorrected: number;
  /** Logos: no website of its own (no logo can be read), and of those with one, found, looked up with none, not looked up yet. */
  logo: { noWebsite: number; found: number; none: number; notYet: number };
  /** How many companies have each key fact on file. */
  onFile: { industry: number; revenue: number; employees: number; hq: number; website: number; linkedin: number; about: number; sellsTo: number };
  /** Public company ids picked at random for a manual spot-check. Ids only. */
  sample: string[];
}
