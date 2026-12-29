"use client";

/**
 * Settings / Connections (Settings.dc.html): every source Merlin may read and every place it may
 * post, one row each, with its service's icon (<ServiceIcon>), what it reads, what it never does,
 * its last activity, what it feeds, and an on/off switch the way Claude's connectors have one.
 *   Off to on: that source's own connect flow (model.ts connectStep): Google's OAuth, Add to Slack
 *   (or the webhook URL form), Connect Granola (or its API key form), the file picker of the LinkedIn
 *   connections file, the data export or a contacts CSV, Agent access's steps. While it runs the
 *   switch says Connecting; cancelled or failed, it is back to off with plain words (model.ts staysOff).
 *   On to off: the question first ("Turn off Google? ..."), then that source's own delete (model.ts
 *   REMOVE, calls.ts runRemove): Google's Disconnect and delete everything, the file deletes, Slack's
 *   and the webhook's Remove, Granola's Disconnect, an agent's revoke.
 * Manage (or Details, while off) opens the row below itself: Read again, Drop Gmail, the channel, the
 * export's counts and the rest.
 *
 * Google moved here from Your network (connect, Read again, Gmail, what your agent saved, delete).
 * Google stays private to the member: only they see what it brings in (Google's Limited Use rules).
 */
import { Loading } from "../states";
import { onlyYou, seenBy } from "@/lib/policy/words";
import { GOOGLE, GRANOLA } from "@/lib/externalSteps";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { IntegrationsView } from "@/lib/notify/types";
import type { NetworkView } from "@/lib/google/types";
import { linkedInInWords, type PathsView } from "@/lib/paths/types";
import type { GranolaStatus } from "@/lib/granola/types";
import { useToast } from "../../ui/shared";
import { GoogleG, GooglePodLine, GooglePolicyLink, startGoogle, useGoogleSaid } from "../network/Network";
import { NameAsk, NameSwitch } from "../network/NameAsk";
import { GOOGLE_ERROR_LINE, GOOGLE_PENDING, netAct, NOTICE_WORDS, useReadAgain, type GoogleNotice } from "../network/useNetwork";
import { loadKnown, useKnown } from "../network/usePaths";
import { knownLine } from "@/lib/countRules";
import { googleAdded, googleAddedWords } from "../network/googleAdded";
import { CsvAct, LinkedInAct } from "../network/ConnectPanel";
import { ExportPanel } from "../network/ExportPanel";
import type { ExportInfo } from "@/lib/linkedin/types";
import { ConnectForm, SlackWaiting } from "../Integrations";
import { ServiceIcon, type Service } from "../../ui/ServiceIcon";
import { ConnToggle } from "../../ui/ConnToggle";
import { connectKey, loadGranola, startGranola, useGranolaNotice } from "../granolaClient";
import { GRANOLA_READS } from "../GranolaSection";
import "../granola.css";
import { openPlans } from "../Billing";
import { closeTierName } from "@/lib/billing/rules";
import { useApp } from "../shell/pages";
import type { ConnKey } from "./at";
import { REMOVE, appsOf, connectStep, csvTucked, dayWords, staysOff, type ConnRow, type Feed } from "./model";
import { AppDetail } from "./AppConnect";
import { ConnCard } from "./ConnCard";
import { runRemove, send } from "./calls";
import { FathomRow } from "./FathomRow";
import { DriveRow } from "./DriveRow";
import { ClayConnRow } from "./ClayConnRow";

export interface ConnData {
  net: { view: NetworkView | null; off: boolean };
  paths: PathsView | null;
  /** The LinkedIn data export, as GET /api/paths/export has it. */
  lix: ExportInfo | null;
  integ: IntegrationsView | null;
  setInteg: (v: IntegrationsView) => void;
  granola: GranolaStatus | null;
  apps: { id: string; name: string; connectedAt: string; lastUsedAt: string }[] | null;
  reloadApps: () => Promise<unknown>;
}

/** Each row's icon: the service's own (LinkedIn's on these signed-in pages only), a plain glyph for a webhook or a file. */
export const CONN_ICON: Record<ConnKey, Service> = { google: "google", linkedin: "linkedin", lix: "linkedin", csv: "csv", slack: "slack", hook: "webhook", granola: "granola", claude: "claude", chatgpt: "chatgpt" };

/** The four kinds of connection, each under its own heading so the page reads top to bottom. */
type Group = "know" | "alerts" | "calls";
const GROUP_OF: Record<ConnKey, Group> = { google: "know", linkedin: "know", lix: "know", claude: "know", chatgpt: "know", csv: "know", slack: "alerts", hook: "alerts", granola: "calls" };
const GROUPS: { k: Group; h: string; lead: string }[] = [
  { k: "know", h: "Who you know", get lead() { return `Each one turns the people you know into warm paths. ${onlyYou()}`; } },
  { k: "alerts", h: "Where your alerts go", lead: "Merlin posts the alerts you pick but can't read anything there." },
  { k: "calls", h: "Your calls", lead: "Draft from a call you pick." },
];
/** Who you know, in the order the owner asked for: Google, LinkedIn, Claude and ChatGPT, then any other contacts file. */
const KNOW_ORDER: ConnKey[] = ["google", "linkedin", "lix", "claude", "chatgpt", "csv"];

export function Connections({ rows, open, setOpen, data, onNotif, flash, newGoogle = false }: { rows: ConnRow[]; open: ConnKey | null; setOpen: (k: ConnKey | null) => void; data: ConnData; onNotif: () => void; flash: (t: string, err?: boolean) => void; newGoogle?: boolean }) {
  const c = useApp();
  const [asking, setAsking] = useState<ConnKey | null>(null);
  const [busy, setBusy] = useState<ConnKey | null>(null);
  // A switch turned on whose connect flow is open (the card below it, or a file picker).
  const [pending, setPending] = useState<ConnKey | null>(null);
  // Other contacts files, once Google, LinkedIn and Claude or ChatGPT are in: behind a small link (model.ts csvTucked).
  const [showCsv, setShowCsv] = useState(false);
  const knownAll = useKnown().known?.count?.known ?? null;
  const nameOf = (k: ConnKey) => rows.find((r) => r.key === k)?.name ?? "It";
  // Connected: the switch is simply on. Its card closed with nothing connected: back to off, said plainly.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (pending && rows.find((r) => r.key === pending)?.on) setPending(null);
  }, [rows, pending]);
  useEffect(() => {
    const before = wasOpen.current;
    wasOpen.current = open;
    if (pending && before === pending && open !== pending && !rows.find((r) => r.key === pending)?.on) {
      setPending(null);
      flash(staysOff(nameOf(pending)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Landing on a card (?open=, or openSettings with a row): it comes into view.
  useEffect(() => {
    if (open) document.getElementById(`conn-${open}`)?.scrollIntoView({ block: "nearest" });
  }, [open]);
  /** The flow ended with nothing connected (the picker closed, the file failed): the switch is back to off. */
  const stop = (k: ConnKey) => (why?: string) => {
    setPending((p) => (p === k ? null : p));
    flash(staysOff(nameOf(k), why), !!why);
  };
  const appsFor = (k: ConnKey) => (k === "claude" || k === "chatgpt" ? appsOf(data.apps ?? [], k) : []);
  const remove = async (r: ConnRow) => {
    setBusy(r.key);
    const res = await runRemove(REMOVE[r.key], appsFor(r.key));
    setBusy(null);
    setAsking(null);
    if (!res.ok) return flash(res.error, true);
    if (r.key === "slack" || r.key === "hook") {
      const v = (res.data as { view?: IntegrationsView } | undefined)?.view;
      if (v) data.setInteg(v);
    }
    if (r.key === "claude" || r.key === "chatgpt") data.reloadApps();
    if (r.key === "linkedin" || r.key === "csv" || r.key === "lix") void loadKnown(true);
    if (r.key === "granola") void loadGranola(true);
    if (open === r.key) setOpen(null);
    flash(`${r.name} is off. Merlin deleted what it had from there.`);
  };
  /** Off to on: that source's own connect flow (model.ts connectStep). */
  const turnOn = (r: ConnRow) => {
    const step = connectStep(r.key, { googleConfigured: !!data.net.view?.configured, slackApp: !!data.integ?.slackApp, granolaOauth: !!data.granola?.oauth });
    switch (step.go) {
      case "none":
        return flash(staysOff(r.name, step.why), true);
      case "google":
        // Their pods see names: its own button, with the line that says so beside it.
        if (data.net.view?.podLine) return setOpen(r.key);
        setPending(r.key);
        return startGoogle();
      case "slack-oauth":
        setPending(r.key);
        return window.location.assign(step.url);
      case "granola-oauth":
        setPending(r.key);
        return startGranola(step.back);
      case "open":
        setPending(r.key);
        setAsking(null);
        return setOpen(r.key);
    }
  };
  const flip = (r: ConnRow) => {
    if (busy) return;
    if (pending === r.key) {
      // Turned back off before anything connected.
      setPending(null);
      if (open === r.key) setOpen(null);
      return flash(staysOff(r.name));
    }
    if (r.on) return setAsking(asking === r.key ? null : r.key);
    turnOn(r);
  };
  const tucked = csvTucked(rows) && !showCsv && open !== "csv";
  const card = (r: ConnRow) => {
    const op = open === r.key;
    const waiting = pending === r.key && !r.on;
    // Granola by key: the card is open on its key form and nothing is connecting until a key is pasted and sent
    // (the form's own button then says Checking). So no "Connecting" on the card or its switch before that.
    const keyFirst = r.key === "granola" && !data.granola?.oauth;
    const connecting = waiting && !keyFirst;
    return (
      <ConnCard
        key={r.key}
        id={r.key}
        tile={r.key}
        icon={<ServiceIcon service={CONN_ICON[r.key]} size={24} />}
        name={r.name}
        gives={r.sub}
        status={connecting ? (r.key === "claude" || r.key === "chatgpt" ? `Waiting for ${r.name}` : "Connecting") : waiting ? "Paste your key below" : r.status}
        tone={r.trouble ? "warn" : r.on ? "on" : ""}
        since={r.since}
        toggle={<ConnToggle name={r.name} on={r.on} pending={connecting} busy={busy === r.key} disabled={(!!busy && busy !== r.key) || r.status === "Loading" || r.status === "Not set up on Merlin"} onFlip={() => flip(r)} />}
        open={op}
        onOpen={() => (setOpen(op ? null : r.key), setAsking(null))}
      >
        {r.remove && asking === r.key && (
          <div className="st-conn-ask">
            <div className="st-ask" role="group" aria-label="Please confirm">
              <span>{r.remove.ask}</span>
              <span className="st-ask-acts">
                <button type="button" className="btn btn-sm st-btn-red" disabled={busy === r.key} aria-busy={busy === r.key} onClick={() => void remove(r)}>
                  {busy === r.key ? "Turning off" : r.remove.yes}
                </button>
                <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(null)}>
                  Keep it on
                </button>
              </span>
            </div>
          </div>
        )}
        {r.key === "google" && r.on ? newGoogle && c.me.names?.ask ? <NameAsk at="connect" c={c} /> : <NameSwitch c={c} say={flash} /> : null}
        {op && (
          <div className="st-conn-detail">
            <Detail k={r.key} row={r} data={data} onNotif={onNotif} flash={flash} pick={waiting} onStop={stop(r.key)} onDone={() => setPending((p) => (p === r.key ? null : p))} />
          </div>
        )}
      </ConnCard>
    );
  };
  return (
    <>
      <div className="st-conn" aria-label="Connections">
        {c.me.gdrive ? <DriveRow on flash={flash} /> : null}
        {GROUPS.map((g) => {
          const list = rows.filter((r) => GROUP_OF[r.key] === g.k).sort((a, b) => KNOW_ORDER.indexOf(a.key) - KNOW_ORDER.indexOf(b.key));
          const shown = list.filter((r) => !(r.key === "csv" && tucked));
          const fathom = g.k === "calls" ? <FathomRow flash={flash} /> : null;
          if (!shown.length && !fathom) return null;
          return (
            <section key={g.k} className="st-cgroup" aria-label={g.h}>
              <div className="st-cgroup-h">
                <h2>{g.h}</h2>
                <span>{g.lead}</span>
              </div>
              {/* The one known count (Home, the menu, My Network, People): each card below counts its own file, and someone in two is one person here (QA audit DATA-1). */}
              {g.k === "know" && knownAll !== null && knownAll > 0 && (
                <p className="st-known-all" role="note" data-known-all={knownAll}>
                  {knownLine(knownAll)} in all. Each card counts its own. Someone in two of them is one person.
                </p>
              )}
              <div className="st-ccards">
                {shown.map(card)}
                {/* Fathom, a call recorder for the call workflows (RN_FATHOM): a card beside Granola's. */}
                {fathom}
              </div>
              {g.k === "know" && list.some((r) => r.key === "csv") && tucked && (
                <button type="button" className="tp-flink st-more" onClick={() => (setShowCsv(true), c.phone || setOpen(null))}>
                  Add another contacts file
                </button>
              )}
            </section>
          );
        })}
        {/* Enrich with Clay (RN_CLAY, optin: admins): a card like the others, with the same switch. */}
        <ClayConnRow />
      </div>
      <p className="st-note">Merlin never reads the text of an email or a message, through any connection. Turn one off and what it gave Merlin is deleted as its card says. Connections never spend a credit.</p>
    </>
  );
}

/** A row's "what it feeds": each a link to that page. */
function Feeds({ feeds }: { feeds: Feed[] }) {
  const c = useApp();
  const go = (f: Feed) => {
    if (f.page === "people") return c.table.setRecordType("people"), c.openPage("table");
    if (f.page === "seats") return c.openSeats();
    c.openPage(f.page);
  };
  return (
    <>
      {feeds.map((f) => (
        <button key={f.label} type="button" className="st-feed" onClick={() => go(f)} title={f.why}>
          {f.label}
        </button>
      ))}
    </>
  );
}

function Facts({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <div className="st-facts">
      <span className="st-kicker">{title}</span>
      {rows.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}

/** What opens under a row: how to connect it, or what is on file and what else it can do. */
function Detail({ k, row, data, onNotif, flash, pick, onStop, onDone }: { k: ConnKey; row: ConnRow; data: ConnData; onNotif: () => void; flash: (t: string, err?: boolean) => void; /** Its switch was just turned on: open the file picker at once. */ pick?: boolean; /** The connect flow ended with nothing connected. */ onStop?: (why?: string) => void; /** The file went in: the switch is on, never "stays off". */ onDone?: () => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const said = useGoogleSaid();
  // Read again now: "Reading…", then the read's real result, never "Done." before it ran (audit b6).
  const readAgain = useReadAgain(data.net.view, flash);
  const nowMs = Date.now();
  if (k === "google") {
    const v = data.net.view;
    const g = v?.google ?? null;
    const run = async (key: string, op: "sync" | "drop-gmail" | "forget-claude") => {
      setBusy(key);
      const r = await netAct(op);
      setBusy(null);
      flash(r.error ?? r.message ?? "Done.", !!r.error);
    };
    if (!v) return <Loading line="Loading Google" shape="lines" />;
    if (!g)
      return (
        <div className="st-detail">
          <div className="st-detail-main">
            <strong className="st-detail-h">Connect Google to bring in who you know</strong>
            <span>Merlin reads your contacts and calendar, read only, and matches them to companies on Merlin. This is part of Connect your network, and it turns into warm paths. {onlyYou("it")}</span>
            <ol className="st-steps">
              {GOOGLE.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            {v.configured && !v.verified ? <span className="st-faint">{GOOGLE_PENDING}</span> : null}
            {v.configured ? (
              <span className="st-acts">
                <button type="button" className="btn btn-pine st-g" onClick={() => startGoogle("", said)}>
                  <GoogleG size={16} /> Connect Google
                </button>
                <GooglePolicyLink />
              </span>
            ) : (
              <span className="st-faint">Google isn&apos;t set up on Merlin yet. Your LinkedIn connections file or a contacts file works without it.</span>
            )}
          </div>
          <Facts title="WHAT MERLIN KEEPS" rows={[["Per company", "Counts and dates"], ["Per person", "Name, title, email"], ["Seen by", seenBy()], ["Cost", "Free, no credits"]]} />
          <FeedsBox row={row} />
        </div>
      );
    const added = googleAdded(v);
    return (
      <div className="st-detail">
        <div className="st-detail-main">
          <strong className="st-detail-h">Google is connected{g.email ? ` as ${g.email}` : ""}</strong>
          {added && !v.syncing ? <span data-google-added>{googleAddedWords(added)}</span> : null}
          <span>Merlin reads your contacts and calendar once a day, read only. It keeps counts and dates, never what a meeting or an email was about. {onlyYou("it")}{seenBy() === "Only you" ? " None of it feeds another member's counts." : ""}</span>
          {g.status === "reconnect" && (
            <span className="st-warn" role="status">
              Google access was removed{g.goneAt ? ` on ${dayWords(g.goneAt, nowMs)}` : ""}. Reconnect{g.deleteOn ? ` before ${dayWords(`${g.deleteOn}T12:00:00Z`, nowMs)}` : " within 30 days"} or Merlin deletes what it read from Google.
            </span>
          )}
          {g.status !== "reconnect" && g.error && !v.syncing ? (
            <span className="st-warn" role="status" data-google-error>
              {GOOGLE_ERROR_LINE}
            </span>
          ) : null}
          <span className="st-acts">
            {g.status === "reconnect" ? (
              <>
                <button type="button" className="btn btn-pine btn-sm st-g" onClick={() => startGoogle("", said)}>
                  <GoogleG size={16} /> Reconnect Google
                </button>
                <GooglePodLine />
              </>
            ) : (
              <button type="button" className="btn btn-sm" disabled={!!busy || v.syncing || readAgain.reading} aria-busy={v.syncing || readAgain.reading} onClick={() => void readAgain.start()}>
                {v.syncing || readAgain.reading ? "Reading…" : "Read again now"}
              </button>
            )}
            {v.gmail && (
              <button type="button" className="btn btn-sm" disabled={!!busy} aria-busy={busy === "gmail"} onClick={() => void run("gmail", "drop-gmail")}>
                Drop Gmail
              </button>
            )}
            {v.claude && (
              <button type="button" className="btn btn-sm" disabled={!!busy} aria-busy={busy === "claude"} onClick={() => void run("claude", "forget-claude")}>
                Delete what your agent saved
              </button>
            )}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => c.openPage("warm")}>
              See your warm paths
            </button>
          </span>
          <span className="st-faint">If you remove Merlin at Google instead, Merlin deletes what it kept after 30 days. Remove deletes it at once.</span>
        </div>
        <Facts
          title="ON FILE NOW"
          rows={[
            // The same counts Home, Warm Paths and My Network say (network/googleAdded.ts), never a second count of warm paths.
            ["People you know", (added?.people ?? 0).toLocaleString("en-US")],
            ["At companies on Merlin", (added?.companies ?? 0).toLocaleString("en-US")],
            ...(added?.fit != null ? [["That fit you", added.fit.toLocaleString("en-US")] as [string, ReactNode]] : []),
            ["Last read", g.syncedAt ? dayWords(g.syncedAt, nowMs) : v.syncing ? "Reading now" : "Not yet"],
            ["Seen by", seenBy()],
          ]}
        />
        <FeedsBox row={row} />
      </div>
    );
  }
  if (k === "lix") {
    const x = data.lix;
    return (
      <div className="st-detail">
        <div className="st-detail-main">
          <strong className="st-detail-h">{x ? "Your LinkedIn data export is in" : "Bring in your LinkedIn data export"}</strong>
          <span>The whole .zip LinkedIn gives you, read on this device. You see which files Merlin reads and which it never opens, and tick what it may use. Only you see it.</span>
        </div>
        <Facts
          title={x ? "ON FILE NOW" : "WHAT MERLIN KEEPS"}
          rows={
            x
              ? [
                  ["Connections", (x.counts.connections ?? 0).toLocaleString("en-US")],
                  ["Invited, not connected", (x.counts.invites ?? 0).toLocaleString("en-US")],
                  ["Warmth from messages", `${(x.counts.warm ?? 0).toLocaleString("en-US")} people`],
                  ["Who vouched", (x.counts.vouch ?? 0).toLocaleString("en-US")],
                  ["Roles to confirm", (x.counts.positions ?? 0).toLocaleString("en-US")],
                  ["Brought in", dayWords(x.at, nowMs)],
                  ["Seen by", "Only you"],
                ]
              : [["Per person", "Profile link, name, message counts and days"], ["Never", "A message's words"], ["Seen by", "Only you"], ["Cost", "Free, no credits"]]
          }
        />
        <FeedsBox row={row} />
        {/* The pick, the consent screen and the results take the row's whole width. */}
        <div className="lx-full">
          <ExportPanel autoPick={pick} onStop={pick ? onStop : undefined} />
        </div>
      </div>
    );
  }
  if (k === "linkedin" || k === "csv") {
    const info = k === "linkedin" ? data.paths?.linkedin : data.paths?.csv;
    return (
      <div className="st-detail">
        <div className="st-detail-main">
          <strong className="st-detail-h">{k === "linkedin" ? (info ? "Your LinkedIn connections file is in" : "Add your LinkedIn connections file") : info ? "Your contacts file is in" : "Add a contacts file"}</strong>
          <span>
            {k === "linkedin"
              ? `Your own copy of your connections, a file LinkedIn gives you. It has each person's name and profile link, and Merlin matches them to the people on Merlin by both. It never asks for your LinkedIn sign-in. ${onlyYou()}`
              : "Any list with a name and a company. You match the columns and see a preview before anything is saved. Only the columns you pick reach Merlin."}
          </span>
          {k === "linkedin" ? (
            <LinkedInAct paths={data.paths} autoPick={pick} onStop={pick ? onStop : undefined} onAdded={(li) => (onDone?.(), toast(li ? linkedInInWords(li) : `Your LinkedIn file is in. ${onlyYou("it")}`), void loadKnown(true))} />
          ) : (
            <CsvAct paths={data.paths} wide={!c.phone} autoPick={pick} onStop={pick ? onStop : undefined} onAdded={() => (onDone?.(), toast(`Your contacts are in. ${onlyYou()}`), void loadKnown(true))} />
          )}
        </div>
        <Facts
          title={info ? "ON FILE NOW" : "WHAT MERLIN KEEPS"}
          rows={
            info
              ? [
                  ["People in the file", info.rows.toLocaleString("en-US")],
                  ...(info.namesOnly ? [["Matched by profile link", (info.byLink ?? 0).toLocaleString("en-US")] as [string, string]] : []),
                  ["At companies on Merlin", info.matched.toLocaleString("en-US")],
                  ["Added", dayWords(info.at, nowMs)],
                  ["Seen by", seenBy()],
                ]
              : [["Per person", k === "linkedin" ? "Name, profile link, the date you connected" : "Name, company, title"], ["Seen by", seenBy()], ["Cost", "Free, no credits"]]
          }
        />
        <FeedsBox row={row} />
      </div>
    );
  }
  if (k === "slack" || k === "hook") {
    const integ = data.integ;
    const d = k === "slack" ? integ?.slack ?? null : integ?.webhook ?? null;
    const field = k === "slack" ? "slack" : "webhook";
    const op = async (key: string, body: Record<string, unknown>): Promise<string | null> => {
      setBusy(key);
      const r = await send<{ view?: IntegrationsView; message?: string }>("/api/integrations", body);
      setBusy(null);
      if (!r.ok) return r.error;
      if (r.data?.view) data.setInteg(r.data.view);
      if (r.message && r.message !== "Saved.") flash(r.message);
      return null;
    };
    if (!integ) return <Loading line="Loading" shape="lines" />;
    return (
      <div className="st-detail">
        <div className="st-detail-main">
          {k === "slack" && integ.slackWaiting && (
            <SlackWaiting
              w={integ.slackWaiting}
              busy={busy === "confirm"}
              onYes={() => void op("confirm", { op: "confirmSlack" }).then((e) => e && flash(e, true))}
              onNo={() => void op("drop", { op: "dropSlack" }).then((e) => e && flash(e, true))}
            />
          )}
          {d ? (
            <>
              <strong className="st-detail-h">{k === "slack" ? (d.channel ? `Posting to ${d.channel}${d.team ? ` in ${d.team}` : ""}` : "Posting to Slack") : "Posting to your webhook"}</strong>
              <span>{k === "slack" ? "Merlin can post to this one channel and nothing else. You choose which alerts go there in Notifications." : "The same alerts you chose for Slack, one post each."}</span>
              {d.problem && (
                <span className="st-warn" role="status">
                  {d.problem}
                  {d.broken ? " Alerts to it have stopped. Remove it and connect a new URL." : ""}
                </span>
              )}
              <span className="st-acts">
                <button type="button" className="btn btn-sm" disabled={!!busy || d.broken} aria-busy={busy === "test"} onClick={() => void op("test", { op: "test", field }).then((e) => e && flash(e, true))}>
                  {busy === "test" ? "Sending" : "Send a test"}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={onNotif}>
                  Choose what is posted
                </button>
              </span>
              <span className="st-faint">A webhook URL works like a password for its channel. Merlin keeps it sealed and shows only its last four characters.</span>
            </>
          ) : k === "slack" ? (
            <>
              <strong className="st-detail-h">Get alerts in Slack</strong>
              <span>Slack asks which channel Merlin can post to. It can't do anything else. Merlin sends a test message before it saves anything.</span>
              {integ.slackApp && (
                <span className="st-acts">
                  <a className="btn btn-pine st-g" href="/api/integrations/slack/start">
                    <ServiceIcon service="slack" size={18} /> Add to Slack
                  </a>
                </span>
              )}
              <ConnectForm
                id="st-slack-url"
                label={integ.slackApp ? "Or paste a Slack webhook URL you made" : "Slack webhook URL"}
                placeholder="https://hooks.slack.com/services/…"
                button="Connect Slack"
                busy={busy === "connect"}
                field="slack"
                onConnect={(url) => op("connect", { op: "connect", field: "slack", url })}
                hint="Make an incoming webhook in your own Slack and paste its URL. Workflow Builder webhooks work too."
              />
            </>
          ) : (
            <>
              <strong className="st-detail-h">Send alerts to another tool</strong>
              <span>Make a webhook trigger in Zapier, Make or n8n, then paste its URL. Merlin sends a test post first.</span>
              <ConnectForm
                id="st-hook-url"
                label="Webhook URL"
                placeholder="https://hooks.zapier.com/hooks/catch/…"
                button="Connect webhook"
                busy={busy === "connect"}
                field="webhook"
                onConnect={(url) => op("connect", { op: "connect", field: "webhook", url })}
                hint="It has to start with https://. Merlin waits at most 5 seconds for an answer."
              />
            </>
          )}
        </div>
        <Facts
          title={d ? "ON FILE NOW" : "BY PLAN"}
          rows={
            d
              ? [["URL", d.masked], ["Since", dayWords(d.addedAt, nowMs)], ["Last post", d.lastOkAt ? dayWords(d.lastOkAt, nowMs) : "Not yet"], ["Pace", "1 post per kind, per 15 minutes"]]
              : [["Free", "A weekly post of new roles"], ["Pro and the trial", "Every alert, as it happens"], ["Cost", "No credits"]]
          }
        />
        <FeedsBox row={row} />
      </div>
    );
  }
  if (k === "granola") return <GranolaDetail row={row} status={data.granola} flash={flash} />;
  // Claude or ChatGPT: the steps, the wait, and what to ask once it is connected (AppConnect.tsx).
  return <AppDetail kind={k} apps={data.apps} reloadApps={data.reloadApps} flash={flash} side={<FeedsBox row={row} />} />;
}

/** Under every card: what it reads, what it never does, its last activity and what it feeds. */
function FeedsBox({ row }: { row: ConnRow }) {
  return (
    <div className="st-facts st-feedsbox">
      <span className="st-kicker">WHAT IT READS</span>
      <span className="st-fb-t">{row.reads}</span>
      <span className="st-kicker">NEVER</span>
      <span className="st-fb-t">{row.never}</span>
      <span className="st-kicker">LAST ACTIVITY</span>
      <span className="st-fb-t">{row.last}</span>
      <span className="st-kicker">WHAT IT FEEDS</span>
      <Feeds feeds={row.feeds} />
    </div>
  );
}

/**
 * Granola (RN_GRANOLA): Connect Granola (one button to Granola's consent page and back here, with
 * "Granola connected"), or when Granola's sign-in isn't available a personal API key, checked
 * once, kept sealed. One status and one Disconnect (the row's Remove) either way. Drafting from a
 * call is Close.
 */
function GranolaDetail({ row, status, flash }: { row: ConnRow; status: GranolaStatus | null; flash: (t: string, err?: boolean) => void }) {
  // "Yours on the trial" is the trial's own words: a paying member never reads them.
  const onTrial = useApp().me.plan?.name === "trial";
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [going, setGoing] = useState(false);
  useGranolaNotice((t, bad) => flash(t, bad));
  if (!status) return null;
  const connect = async () => {
    const k = key.trim();
    if (!k) return setErr("Paste the API key from Granola. It starts with grn_.");
    setBusy(true);
    const r = await connectKey(k);
    setBusy(false);
    if (r.error !== undefined) return setErr(r.error);
    setKey("");
    setErr(null);
    void loadGranola(true);
    flash(r.message);
  };
  const oauth = status.via === "oauth";
  const keyForm = (
    <form
      className="st-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void connect();
      }}
    >
      <label className="st-label" htmlFor="st-granola-key">
        Granola API key
      </label>
      <span className="st-inrow">
        <input id="st-granola-key" className={`input raw${err ? " bad" : ""}`} type="password" autoComplete="off" spellCheck={false} placeholder="grn_…" value={key} aria-invalid={!!err} onChange={(e) => (setKey(e.target.value), err && setErr(null))} />
        <button type="submit" className={`btn${status.oauth ? "" : " btn-pine"}`} disabled={busy} aria-busy={busy}>
          {busy ? "Checking" : status.oauth ? "Connect this key" : "Connect Granola"}
        </button>
      </span>
      {err && (
        <span className="st-err" role="alert">
          {err}
        </span>
      )}
    </form>
  );
  return (
    <div className="st-detail">
      <div className="st-detail-main">
        {status.connected ? (
          <>
            <strong className="st-detail-h">Granola is connected</strong>
            <span>{oauth ? "Connected with your Granola account. " : ""}When you start a proposal, Merlin lists your recent calls with that company. It drafts from the call you pick. If you turn on a call workflow, it reads each new call with someone from outside your company. It keeps the drafts, never the transcript.</span>
            {status.broken && <span className="st-warn">{oauth ? "Granola stopped letting Merlin read your calls. Disconnect, then connect Granola again." : "Granola stopped accepting this key. Remove it, make a new key in Granola and connect that one."}</span>}
            {!status.canDraft && (
              <span className="st-acts">
                <span className="st-faint">Drafting a proposal from a call is part of {closeTierName()}. {oauth ? "Granola stays connected." : "Your key stays connected."}</span>
                <button type="button" className="btn btn-sm" onClick={() => openPlans("proposals")}>
                  See the {closeTierName()} plan
                </button>
              </span>
            )}
          </>
        ) : status.oauth ? (
          <>
            <strong className="st-detail-h">Connect Granola to draft proposals from your calls</strong>
            <span>{GRANOLA_READS}</span>
            <span className="gr-signin">
              <button type="button" className="btn btn-pine" aria-busy={going} disabled={going} onClick={() => (setGoing(true), startGranola())}>
                {going ? "Opening Granola" : "Connect Granola"}
              </button>
              <span className="st-faint">You say yes at Granola, then come back here.</span>
            </span>
            <details className="gr-keyalt">
              <summary>Or paste a Granola API key</summary>
              <span className="st-faint">A key from Granola, {GRANOLA.where}. It needs a Granola Business or Enterprise plan. Merlin checks it with one call, then keeps it sealed.</span>
              {keyForm}
            </details>
          </>
        ) : (
          <>
            <strong className="st-detail-h">Connect Granola to draft proposals from your calls</strong>
            <span>Paste an API key from Granola. Merlin checks it with one call, then keeps it sealed. You only ever see its last four characters.</span>
            {keyForm}
          </>
        )}
      </div>
      <Facts
        title={status.connected ? "ON FILE NOW" : "GOOD TO KNOW"}
        rows={
          status.connected
            ? [[oauth ? "Access" : "Key", oauth ? "Your Granola account, kept sealed" : status.last4 ? `Ends ${status.last4}, kept sealed` : "Kept sealed"], ["Part of", closeTierName()]]
            : [["Without it", "Paste a transcript instead"], ["Part of", closeTierName() === "Pro" ? (onTrial ? "Pro, yours on the trial" : "Pro") : onTrial ? "Ultra, yours on the trial" : "Ultra"]]
        }
      />
      <FeedsBox row={row} />
    </div>
  );
}

/** The words for Google's return (?google=connected, from Your network's old address): said once, in the page's flash. */
export const googleNoticeWords = (n: GoogleNotice) => NOTICE_WORDS[n];
