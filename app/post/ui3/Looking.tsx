"use client";

/**
 * "Who's looking", Crystal Ball's third view (RN_VISITORS, lib/visitors; owner approved the design Dec 24, 2026): the companies
 * Merlin could name that looked at the member's own profile or website, and those that looked at 3 or more others: of their function, or
 * of any while too few in theirs have a place here (view.peers).
 * One company opens with why now, its visits, the person the member can reach there and the one next step (NextStep.tsx, the same
 * draft as everywhere, with "Don't mention the visit" above it). A section with nothing in it is not drawn. On a phone the list, the
 * company and "Where Merlin looks" are screens of their own, each with its own entry on the history, so Back goes to the list.
 *
 * The words (lib/visitors/words.ts) name the company and never the person: Merlin can't tell who it was.
 *
 * A company the member's plan doesn't name (view.plan) comes from the server with no name, website or id, only what it is, and is drawn from
 * that alone: Free, and Pro or Ultra once the month's names are used. Its one button leads to the plan that names it.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toTop, usePlace } from "../../ui/place";
import { CompanyLogo, coTint, companyInitials, useToast, Spoken } from "../../ui/shared";
import { openBackEntry } from "../../ui/layer";
import { useElsewhere, useOver } from "../../ui/instant";
import type { CompanyRecord } from "@/lib/company/record";
import type { AlertsView } from "@/lib/inbox";
import { slackLink, type IntegrationsView } from "@/lib/notify/types";
import type { PipelineRec } from "@/lib/pipeline";
import type { PlanView } from "@/lib/tableTypes";
import type { OwnRow } from "@/lib/visitors/core";
import type { LookingRow, LookingView } from "@/lib/visitors/read";
import { ADD_WORDS, OWN_FIRM, YOURS_ONLY, companySiteWords, countWords, dayWord, isNews, kindTitle, kindWords, lookedWords, monthWords, moreWords, namesSeen, namesUsed, newFunctionWords, newNames, othersOne, othersWords, peersWord, readPricing, seeNames, sizePlace, tieWords, trailOf, unnamedWords, wayTag, whereWords, whyShort } from "@/lib/visitors/words";
import type { RnLinkWire } from "@/lib/rnlink/model";
import { MoreNames, NAMES_FAILED, openPlans } from "../Billing";
import { HowThis } from "../HowThis";
import { copyText, useMedia } from "../hooks";
import { alertsLane, lookLane, tapPlace } from "../instantStores";
import { fetchIntegrations } from "../integrationsView";
import type { CoInfo } from "../model";
import { usePipeline } from "../pipelineStore";
import { call as callRn } from "../rnlink/RnLink";
import { openSettings } from "../settings/at";
import { lookOpenedDone, useApp } from "../shell/pages";
import { useUi } from "../ui";
import { PageShell } from "./frames";
import { Ic } from "./icons";
import { Av, CoLogo, Wait } from "./parts";
import { coTitle } from "./model";
import { pipeAddedToast, useCoActs } from "./data";
import { askedOf, dealOf, dealWord, pastTarget, stepWords } from "./dealState";
import { setLookCount } from "./lookCount";
import { useStill } from "./still";
import { FromVisit } from "./LookNote";
import { useNextStep } from "./NextStep";
import "./looking.css";

const API = "/api/visitors/mine";
export type Own = LookingRow & OwnRow;
export const isOwn = (r: LookingRow): r is Own => !!r.days;
/** Its own key, the same when it gets a record or a name. Slack's link names a company by its id. */
export const isAt = (r: LookingRow, sel: string | null) => !!sel && (r.key === sel || r.id === sel);
/** A website in a headline never breaks at its hyphen (a word joiner after it, which takes no room). */
export const whole = (name: string) => name.replace(/-/g, "-\u2060");

export async function ask(body?: object): Promise<{ view: LookingView | null; error: string | null; /** The company on file whose website it is: they are asked if the firm is their own. */ firm?: string; }> {
  try {
    const r = await fetch(API, { cache: "no-store", ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = (await r.json().catch(() => null)) as (LookingView & { error?: string; firm?: string }) | null;
    return r.ok && j ? { view: j, error: null } : { view: null, error: j?.error ?? "That didn't go through. Try again.", ...(j?.firm ? { firm: j.firm } : {}) };
  } catch {
    return { view: null, error: "That didn't go through. Try again." };
  }
}
/** A screen of its own while `on`: Back closes it (app/ui/layer.tsx), as it closes a sheet. */
export function useScreen(on: boolean, close: () => void) {
  const f = useRef(close);
  f.current = close;
  useEffect(() => (on ? openBackEntry(() => f.current()) : undefined), [on]);
}

/** The list in its groups; a group's name shows only over companies it holds. */
export function groupsOf(mine: readonly LookingRow[]): { name: string | null; rows: LookingRow[] }[] {
  return [
    { name: null, rows: mine.filter(isNews) },
    { name: "Earlier", rows: mine.filter((r) => !r.client && !r.dayCount) },
    { name: "Companies you've worked with", rows: mine.filter((r) => r.client) },
  ].filter((g) => g.rows.length);
}

export { useStill };

export function Looking({ head, open }: { head: ReactNode; /** From a Slack post: this company, with its note open. */ open: { id: string | null; write: boolean } | null }) {
  const c = useApp();
  const [held, setView] = useState<LookingView | null>(null);
  const view = useOver(lookLane, held);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = usePlace<"you" | "others">("look.tab", "you");
  const [sel, setSel] = usePlace<string | null>("look.sel", open?.id ?? null, { home: null });
  const [setup, setSetup] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    void lookLane.read(() => ask()).then((r) => (r.view ? setView(r.view) : setFailed(true)));
  }, []);
  useElsewhere(lookLane, load);
  // Read again when the member says what they do: whose peers they are changes with it.
  // A plan taken, or a company opened in the trial, changes what shows by name.
  const opened = useMemo(() => [...(view?.mine ?? []), ...(view?.others ?? [])].filter((r) => r.id && r.shut && c.byId.get(r.id) && !c.byId.get(r.id)!.c.hidden).length > 0, [view, c.byId]);
  useEffect(load, [load, c.me.function, c.me.plan?.name, c.me.plan?.tier, c.me.plan?.lookPlus?.state, opened]);
  useEffect(() => void (view && (lookOpenedDone(), setLookCount(view.mine.filter(isNews).length))), [view]);

  const mine = view?.mine ?? [];
  const others = view?.others ?? [];
  const still = useStill(useMemo(() => [...(view?.mine ?? []), ...(view?.others ?? [])].map((r) => r.key), [view]));
  const at = tab === "you" && !mine.length && others.length ? "others" : tab === "others" && !others.length ? "you" : tab;
  const groups = at === "you" ? groupsOf(mine) : [{ name: null, rows: others }];
  const rows = groups.flatMap((g) => g.rows).map((r) => ({ r, k: r.key }));
  const ids = useMemo(() => [...new Set([...(view?.mine ?? []), ...(view?.others ?? [])].flatMap((r) => (r.id && !r.shut ? [r.id] : [])))], [view]);
  const step = useNextStep(ids);
  // Slack's "Write a note": the company's next step, once it is here.
  const [wrote, setWrote] = useState(false);
  useEffect(() => {
    if (wrote || !open?.write || !open.id || !ids.includes(open.id)) return;
    setWrote(true);
    step.go(open.id);
  }, [wrote, open, ids, step]);
  // A company with no record that the member adds: it is on file now, so the list is read again and its card opens like any other.
  const filed = useMemo(() => {
    const sites = new Set([...(view?.mine ?? []), ...(view?.others ?? [])].flatMap((r) => (!r.id && r.website ? [r.website] : [])));
    return sites.size ? [...c.byId.values()].flatMap((i) => (i.domain && sites.has(i.domain) ? [i.domain] : [])).sort().join() : "";
  }, [view, c.byId]);
  useEffect(() => void (filed && load()), [filed, load]);

  const picked = rows.find((x) => isAt(x.r, sel)) ?? null;
  const row = picked ?? rows[0] ?? null;
  const one = useMedia("(max-width: 999px)");
  useScreen(setup && !!row, () => setSetup(false));
  useScreen(one && !setup && !!picked, () => setSel(null));
  // On a phone the company is a screen of its own: closed, the list is where it was.
  const listAt = useRef(0);
  const alone = one && !!picked;
  useLayoutEffect(() => void (alone || !listAt.current || (window.scrollTo(0, listAt.current), (listAt.current = 0))), [alone]);

  if (!view)
    return (
      <PageShell template="list">
        <div className="u3-wrap">
          {head}
          {failed ? (
            <div className="lk-none" role="status">
              <h1 className="lk-h1">Your visitors didn&apos;t load.</h1>
              <button type="button" className="m-btn m-btn-primary" onClick={load}>
                Try again
              </button>
            </div>
          ) : (
            <Wait line="Loading your visitors" shape="cards" />
          )}
        </div>
      </PageShell>
    );

  if (setup || !row)
    return (
      <PageShell template="list">
        <div className="u3-wrap" data-looking="setup" onClickCapture={still}>
          {row ? <Back onClick={() => setSetup(false)} /> : head}
          <SetUp view={view} set={setView} title={row ? "Where Merlin looks" : view.places.some((p) => p.status === "working" && p.settled) ? countWords(0) : "See which companies look at you."} />
          {row ? null : <div className="lk-set"><Hidden rows={view.hidden} set={setView} /></div>}
        </div>
      </PageShell>
    );
  const news = mine.filter(isNews).length;
  const peers = othersWords(others.length, view.peers);
  const unnamed = (at === "you" ? mine.filter(isNews) : others).filter((r) => r.locked).length;
  /** Pro or Ultra with none of the month's names left, and a company here that has none. */
  const full = !!view.plan && view.plan.name !== "free" && view.plan.used >= view.plan.most && rows.some((x) => x.r.locked);
  const go = (t: "you" | "others") => (setTab(t), setSel(null));
  return (
    <PageShell template="list">
      <div className={`u3-wrap lk${picked ? " picked" : ""}`} data-looking="list" onClickCapture={still}>
        <div className="lk-top">
          {head}
          <h1 className="lk-h1">{at === "you" ? full && unnamed && unnamed < news ? moreWords(unnamed) : countWords(news, mine.filter((r) => r.client && r.dayCount).length) : peers}</h1>
          {at === "others" && view.from && view.peers ? <p className="lk-line">{newFunctionWords(view.from)}</p> : null}
          {view.plan ? <Names plan={view.plan} today={view.today} full={full} unnamed={rows.filter((x) => x.r.locked).length} /> : null}
        </div>
        <div className="lk-cols">
          <div className="lk-list">
            {mine.length && others.length ? (
              <div className="m-seg lk-seg" role="group" aria-label="Who they looked at">
                <button type="button" aria-pressed={at === "you"} onClick={() => go("you")}>
                  At you{news ? `\u00a0·\u00a0${news}` : ""}
                </button>
                <button type="button" aria-pressed={at === "others"} onClick={() => go("others")}>
                  At other {`${peersWord(view.peers)}\u00a0· ${others.length}`.replace("· ", "·\u00a0")}
                </button>
              </div>
            ) : null}
            {view.fn ? null : <AskFunction />}
            {!mine.length && profileToAdd(view.places) ? <AddProfile set={setView} /> : null}
            {groups.map((g, gn) => (
              <Fragment key={g.name ?? gn}>
                {g.name ? <h2 className="lk-group">{g.name}</h2> : null}
                <ul className="lk-cards">
                  {g.rows.map((r) => {
                    const k = rows.find((x) => x.r === r)!.k;
                    return (
                      <li key={k}>
                        <Card r={r} i={r.id ? c.byId.get(r.id) ?? null : null} rec={r.id ? step.records.get(r.id) ?? null : null} today={view.today} on={k === row.k} onClick={() => ((listAt.current = one ? window.scrollY : 0), setSel(k), toTop())} />
                      </li>
                    );
                  })}
                </ul>
              </Fragment>
            ))}
            <Hidden rows={view.hidden} set={setView} />
            <button type="button" className="lk-text" onClick={() => (setSetup(true), toTop())}>
              Where Merlin looks
            </button>
          </div>
          <div className="lk-one">
            <div className="lk-phone">
              <Back onClick={() => setSel(null)} />
            </div>
            <One key={row.k} plan={view.plan} r={row.r} rec={row.r.id ? step.records.get(row.r.id) ?? null : null} today={view.today} fn={view.peers} go={step.go} hold={() => setSel(row.r.key)} set={(v) => (setView(v), setSel((x) => (isAt(row.r, x) ? null : x)))} />
          </div>
        </div>
      </div>
      <FromVisit.Provider value>{step.sheet}</FromVisit.Provider>
    </PageShell>
  );
}

/** The month's names are used: that more can be had, that the payment for more failed, or when the next come. One line, with MoreNames beside it. */
export const fullWords = (p: { most: number }, plan: PlanView | undefined, today: string): string => (plan?.lookPlus?.state === "failed" ? NAMES_FAILED : plan?.lookPlus?.sells ? namesSeen(p) : newNames(p, today));
/** What the plan names: on Free the way to names, on Pro and Ultra how many of the month's are used, and once they all are, when the next come. */
export function Names({ plan, today, full, unnamed }: { plan: NonNullable<LookingView["plan"]>; today: string; full: boolean; unnamed: number }) {
  const mine = useApp().me.plan;
  if (plan.name === "free")
    return unnamed ? (
      <button type="button" className="m-btn m-btn-primary lk-see" onClick={() => openPlans("looking")}>
        {seeNames(unnamed)}
      </button>
    ) : null;
  const month = monthWords(today).month;
  if (full)
    return (
      <article className="lk-detail lk-full" data-looking-full>
        <span className="lk-tab gold">{namesUsed(plan)}</span>
        <h2>
          <Spoken>{fullWords(plan, mine, today)}</Spoken>
        </h2>
        <MoreNames plan={mine} />
      </article>
    );
  const share = Math.min(1, plan.used / plan.most);
  return (
    <div className="lk-use">
      <p>
        <b>{namesUsed(plan)}</b>
        <span>{month}</span>
      </p>
      <i aria-hidden>
        <i style={{ width: `${share * 100}%` }} />
      </i>
    </div>
  );
}
/** The month's names are used and this company has none: when the next come. The one place on a company that says so. */
export function NamesUsed({ plan, today }: { plan: NonNullable<LookingView["plan"]>; today: string }) {
  const mine = useApp().me.plan;
  return (
    <>
      <p className="lk-in">{newNames(plan, today)}</p>
      {/* On a phone the company is a screen of its own, without the card above the list that has this button. */}
      <span className="lk-phone lk-more-phone">
        <MoreNames plan={mine} quiet />
      </span>
    </>
  );
}
/** One company the plan doesn't name: what it did, what it is, and what its name opens. The blurred shapes hold nothing. */
export function OneUnnamed({ r, plan, today, fn }: { r: LookingRow; plan: NonNullable<LookingView["plan"]>; today: string; fn: string | null }) {
  const own = isOwn(r);
  const chips = [r.about.size, r.about.place, r.about.know ? KNOW : null].filter((x): x is string => !!x);
  const lines = ["Company", r.opens?.person ? "Who to write to" : null, r.opens?.way ? "Your way in" : null].filter((x): x is string => !!x);
  return (
    <div className="lk-both">
      <article className="lk-detail" data-looking-one>
        <span className="lk-tab">{own ? "Looked at you" : "Looked at others"}</span>
        <h2 className="big">{own ? unnamedWords(r.about, r) : othersOne(kindWords(r.about), fn)}</h2>
        {chips.length ? (
          <p className="lk-chips">
            {chips.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </p>
        ) : null}
        <ul className="lk-blur" aria-hidden>
          {lines.map((x, n) => (
            <li key={x}>
              {x}
              <i style={{ width: [148, 112, 128][n] }} />
            </li>
          ))}
        </ul>
        {plan.name === "free" ? (
          <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("looking")}>
            {seeNames(1)}
          </button>
        ) : (
          <div className="lk-next">
            <NamesUsed plan={plan} today={today} />
          </div>
        )}
      </article>
      {r.about.hiring ? (
        <article className="lk-detail">
          <span className="lk-tab gold">Open role</span>
          <h2>This company is hiring a {r.about.hiring}.</h2>
        </article>
      ) : null}
    </div>
  );
}

/** Their Revenue Nomad profile isn't on Merlin and can be. Until it is, nobody who reads it counts. */
export const profileToAdd = (places: LookingView["places"]): boolean => places.some((p) => p.kind === "profile" && !p.linked && !p.missing);
/**
 * What "Add it" does with Revenue Nomad's answer. Settings opens only when its card has something on it (RnLinkCard draws nothing when
 * there is no profile or no answer). A profile with nothing left to pick has no review there: this tap links it.
 */
export const addStep = (w: RnLinkWire): "settings" | "link" | "linked" | "none" | "later" =>
  !w.on || !w.status || w.status === "later" ? "later" : w.status === "none" ? "none" : w.status === "ask" ? "settings" : w.linked ? "linked" : w.review ? "settings" : "link";
/** Longer than the server waits for Revenue Nomad (lib/rnlink/client.ts TIMEOUT_MS): past it no answer is coming. */
const RN_WAIT_MS = 25_000;
const askRn = (body?: Parameters<typeof callRn>[0]): ReturnType<typeof callRn> => Promise.race([callRn(body), new Promise<null>((r) => setTimeout(() => r(null), RN_WAIT_MS))]);
export type Added = "settings" | "linked" | "none" | "later" | "failed";
/** `find`: from the new page, asked again though Merlin looked today. There the page says what came of it (`said`), and no note does. */
export function useAddProfile(set: (v: LookingView) => void, find = false) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ step: Added; text: string } | null>(null);
  const add = async (): Promise<Added> => {
    setBusy(true);
    setSaid(null);
    let j = await askRn(find ? { op: "find" } : undefined);
    let step = j?.rnlink ? addStep(j.rnlink) : null;
    if (step === "link") {
      j = await askRn({ op: "add", seats: [], facts: [] });
      step = j?.rnlink?.linked ? "linked" : null;
    }
    const r = step === "linked" || step === "none" ? await ask() : null;
    setBusy(false);
    if (step === "settings") return openSettings(c.openPage, "profile", null, "rn-link"), step;
    if (r?.view) set(r.view);
    else if (find) step = step === "linked" ? null : step; // linked there, and the page can't show it yet: said as not through, and the next tap has it
    if (r?.view?.places.some((p) => p.kind === "profile" && p.missing)) step = "none"; // linked, with no public page to look at
    const came: Added = step ?? "failed";
    const text = came === "failed" ? j?.error ?? ADD_WORDS.failed : ADD_WORDS[came];
    if (find) setSaid({ step: came, text });
    else toast(text, came !== "linked");
    return came;
  };
  return { add, busy, said };
}
/** Above the companies that looked at others, for a member nobody can be seen looking at yet. */
export const AddProfile = ({ set }: { set: (v: LookingView) => void }) => {
  const { add, busy } = useAddProfile(set);
  return (
    <div className="lk-detail lk-row">
      <Ic n="person" />
      <b>See who looks at you.</b>
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} aria-busy={busy} onClick={() => void add()}>
        {busy ? ADD_WORDS.busy : "Add your profile"}
      </button>
    </div>
  );
};
/** A member with no function has no peers to compare with: the sheet that asks for it. */
export const AskFunction = () => {
  const c = useApp();
  return (
    <div className="lk-detail lk-row">
      <Ic n="person" />
      <b>What do you do?</b>
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={c.openProfile}>
        Pick your function
      </button>
    </div>
  );
};
export const Back = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="lk-back" onClick={onClick}>
    <Ic n="back" /> Visitors
  </button>
);

/** The company's logo, by its record, or by its website when Merlin has no record of it yet. */
export function Logo({ r, i, s }: { r: LookingRow; i: CoInfo | null; s: number }) {
  if (r.locked && !r.id)
    return (
      <span className="lk-lock" aria-hidden style={{ width: s, height: s }}>
        <Ic n="lock" />
      </span>
    );
  if (i && (r.locked || !r.shut)) return <CoLogo i={i} s={s} />;
  const name = r.name ?? r.website;
  return (
    <span className={`m-logo${name ? "" : " locked"}`} data-initials={name ? companyInitials(name).slice(0, 2) : undefined} aria-hidden style={{ "--s": `${s}px`, "--fs": `${Math.round(s / 2.6)}px`, ...(name ? { "--mt-bg": coTint(name).background, "--mt-fg": coTint(name).color } : {}) } as React.CSSProperties}>
      <CompanyLogo name={name ?? "Locked company"} domain={r.website} hidden={!name} seed={r.id ?? undefined} />
    </span>
  );
}
export const nameOf = (r: LookingRow, i: CoInfo | null) => (r.locked ? (i ? coTitle(i) : kindTitle(r.about)) : (r.name ?? r.website ?? "This company"));
const KNOW = "You know someone here";
/** Its row in Notifications (settings/SettingsPage.tsx NotifSec). */
export const ALERT_ROW = "notif-looking";
/** Why now, as the company's one record says it (lib/company/record.ts), without its name. */
const whyOf = (r: LookingRow, rec: CompanyRecord | null) => (!r.locked && rec?.reason ? whyShort(rec.reason.line, rec.name) : null);
export const CLIENT_WORDS = { now: "Your client", past: "Past client" } as const;

/** One company in the list: its name or its kind, its size and place, and what stands out. */
export function Card({ r, i, rec, today, on, onClick }: { r: LookingRow; i: CoInfo | null; rec: CompanyRecord | null; today: string; on: boolean; onClick: () => void }) {
  const own = isOwn(r);
  const way = r.locked || r.client ? (r.about.know ? KNOW : null) : wayTag(rec);
  // A named one goes by the role's own title, as its page does. A locked one by its function alone: the title could give it away.
  const said = whyOf(r, rec);
  // An earlier one says when it looked.
  const late = own && !r.dayCount;
  const line = late ? whereWords(r) : sizePlace(r.about) ?? (own ? whereWords(r) : r.locked ? null : r.about.kind);
  const tags = [
    r.client ? ["client", CLIENT_WORDS[r.client]] : null,
    !r.client && r.about.hiring ? ["way", said && /^Hiring an? /.test(said) ? said : `Hiring a ${r.about.hiring}`] : null,
    own && !late && r.back ? ["again", "Back again"] : null,
    own && !late && readPricing(r) ? ["hot", "Read pricing"] : null,
    way ? ["way", way] : null,
  ].filter((x): x is string[] => !!x);
  return (
    <button type="button" className={`lk-card${on ? " on" : ""}`} onClick={onClick} data-looking-row>
      <Logo r={r} i={i} s={46} />
      <span className="lk-card-t">
        <span className="lk-card-n">
          <b>{nameOf(r, i)}</b>
          {own && !late ? <span>{dayWord(r.latest, today)}</span> : null}
        </span>
        {line ? <span className="lk-sub">{line}</span> : null}
        {tags.length ? (
          <span className="lk-tags">
            {tags.map(([k, t]) => (
              <i key={t} className={k}>
                {t}
              </i>
            ))}
          </span>
        ) : null}
      </span>
      <Ic n="right" className="lk-go" />
    </button>
  );
}

/** Who the card shows at a company: the way in, or, once something went out, the person the deal is with, as the button writes to them. */
export function personAt(rec: Pick<CompanyRecord, "wayIn"> | null, deal: PipelineRec | null): { is: string; label: string; sub: string | null; tie: string | null } | null {
  if (pastTarget(deal)) return deal!.to.name && !deal!.other && !askedOf(deal) ? { is: "Your contact there", label: deal!.to.name, sub: deal!.to.role ?? null, tie: null } : null;
  const n = rec?.wayIn?.nodes.find((x) => x.role !== "you" && x.label !== "Who decides");
  return n ? { is: n.role === "decides" ? "Who decides there" : "Your way in", label: n.label, sub: n.sub ?? null, tie: tieWords(n.role === "decides" ? wayTag(rec) : rec!.wayIn.head) } : null;
}

/** One company: why now, its visits, who the member can reach there, and the next step. */
export function One({ plan, ...x }: { plan: LookingView["plan"]; r: LookingRow; rec: CompanyRecord | null; today: string; fn: string | null; go: (id: string) => void; /** Stay on this one while it gets its record. */ hold: () => void; set: (v: LookingView) => void }) {
  return plan && x.r.locked ? <OneUnnamed r={x.r} plan={plan} today={x.today} fn={x.fn} /> : <OneNamed {...x} />;
}
function OneNamed({ r, rec, today, fn, go, hold, set }: { r: LookingRow; rec: CompanyRecord | null; today: string; fn: string | null; go: (id: string) => void; hold: () => void; set: (v: LookingView) => void }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const acts = useCoActs();
  const pipe = usePipeline(false).view;
  const [busy, setBusy] = useState(false);
  const i = r.id ? c.byId.get(r.id) ?? null : null;
  const name = nameOf(r, i);
  const said = r.locked ? "This company" : name;
  const own = isOwn(r);
  const deal = r.id ? dealOf(pipe?.entries, r.id) : null;
  const kind = r.about.kind;
  const rest = sizePlace(r.about);
  const why = whyOf(r, rec);
  const trail = own ? trailOf(r, today).slice(0, 7) : [];
  const who = r.locked || r.client ? null : personAt(rec, deal);
  const tie = who?.tie ?? null;
  const wrong = async () => {
    setBusy(true);
    const x = await ask({ op: "wrong", website: r.website });
    setBusy(false);
    if (!x.view) return toast(x.error!, true);
    set(x.view);
    const ref = x.view.hidden.find((h) => h.website === r.website)?.ref;
    const action = { label: "Undo", onClick: () => void ask({ op: "right", ref }).then((y) => (y.view ? set(y.view) : toast(y.error!, true, { action }))) };
    toast(`${name} is hidden.`, false, { action });
  };
  return (
    <article className="lk-detail" data-looking-one>
      <div className="lk-who">
        <Logo r={r} i={i} s={72} />
        <div>
          {r.locked ? <b>{name}</b> : null}
          {kind ? <small>{kind}</small> : null}
          {rest ? <small>{rest}</small> : null}
          {r.client ? (
            <span className="lk-tags">
              <i className="client">{CLIENT_WORDS[r.client]}</i>
            </span>
          ) : null}
        </div>
      </div>
      <h2>{own ? lookedWords(r.locked ? "this company" : whole(said), r) : othersOne(whole(said), fn)}</h2>
      {why ? (
        <p className="lk-why">
          <Ic n="trend" /> {why}
        </p>
      ) : null}
      {trail.length ? (
        <ol className="lk-trail">
          {trail.map((t, n) => (
            <li key={n} className={t.hot ? "hot" : undefined}>
              {t.page}
              <span>{t.day}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {who ? (
        <>
          <p className="lk-role">{who.is}</p>
          <div className="lk-person">
            <Av name={who.label} s={42} />
            <div>
              <b>
                {who.label}
                {who.sub ? `, ${who.sub.split(" · ")[0]}` : ""}
              </b>
              {tie ? <small>{tie}</small> : null}
            </div>
          </div>
        </>
      ) : null}
      {r.locked || r.client || r.shut ? (
        <button type="button" className={`m-btn ${r.shut ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => (r.id ? c.openCompany(r.id) : openPlans("looking"))}>
          {r.id ? "Open the company" : "See Pro"}
        </button>
      ) : r.id ? (
        <>
          <button type="button" className="m-btn m-btn-primary" onClick={() => go(r.id!)}>
            {stepWords(rec, deal) ?? "Write a note"}
          </button>
          {deal ? (
            <p className="lk-in">{dealWord(deal)}</p>
          ) : (
            <button type="button" className="m-btn m-btn-secondary" disabled={acts.busy === r.id} onClick={() => void acts.addPipe(r.id!).then((x) => pipeAddedToast(toast, x, { id: r.id!, openCompany: c.openCompany, draft: () => go(r.id!), behind: true }))}>
              Add to targets
            </button>
          )}
        </>
      ) : (
        <button type="button" className="m-btn m-btn-primary" onClick={() => (hold(), ui.openAdd({ query: r.website ?? "", mode: "company" }))}>
          Add this company
        </button>
      )}
      {r.website ? (
        <button type="button" className="lk-text" disabled={busy} onClick={() => void wrong()}>
          Wrong company?
        </button>
      ) : null}
    </article>
  );
}

/** After "Show again": it is on the list again, or only off this one. It may have no visit left to show, or others may have said it is wrong too. */
export const againWords = (name: string, r: LookingRow, v: Pick<LookingView, "mine" | "others">): string =>
  [...v.mine, ...v.others].some((x) => (!!r.id && x.id === r.id) || (!!r.website && x.website === r.website)) ? `${name} is back on your list.` : `${name} is off your hidden list.`;
/** What this member hid with "Wrong company?", behind one line, each with its way back. */
export function Hidden({ rows, set }: { rows: LookingView["hidden"]; set: (v: LookingView) => void }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <>
      <button type="button" className="lk-text" aria-expanded={open} onClick={() => setOpen(!open)}>
        {rows.length} hidden
      </button>
      {open ? <HiddenList rows={rows} set={set} /> : null}
    </>
  );
}
export function HiddenList({ rows, set }: { rows: LookingView["hidden"]; set: (v: LookingView) => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const again = async (r: LookingView["hidden"][number], name: string) => {
    setBusy(true);
    const x = await ask({ op: "right", ref: r.ref });
    setBusy(false);
    if (!x.view) return toast(x.error!, true);
    set(x.view);
    toast(againWords(name, r, x.view));
  };
  return (
    <ul className="lk-hidden">
      {rows.map((r) => {
        const i = r.id ? c.byId.get(r.id) ?? null : null;
        const name = nameOf(r, i);
        return (
          <li key={r.ref}>
            <Logo r={r} i={i} s={36} />
            <b>{name}</b>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" aria-label={`Show ${name} again`} disabled={busy} onClick={() => void again(r, name)}>
              Show again
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The website they typed is a company's on file: theirs, or not. */
export function OwnFirm({ firm, busy, yes, no }: { firm: string; busy: boolean; yes: () => void; no: () => void }) {
  return (
    <div data-look-firm>
      <h2>{companySiteWords(firm, null)}</h2>
      <p className="l2-p">{YOURS_ONLY}</p>
      <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={yes}>
        {OWN_FIRM.yes}
      </button>
      <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={no}>
        {OWN_FIRM.no}
      </button>
    </div>
  );
}
/** Why the website they typed was not added. */
export interface Refused {
  text: string;
}
/** The one field for their website. What is wrong stands under it, above the button, and what they typed stays. */
export function SiteForm({ site, type, editing, busy, no, submit, label, first }: { site: string; type: (v: string) => void; editing: boolean; busy: boolean; no: Refused | null; submit: () => void; /** Shown over the field where no headline asks for it. */ label?: boolean; /** The button's words, where nothing was tapped to get here: the field waits, and takes no focus. */ first?: string }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (no) field.current?.focus();
  }, [no]);
  return (
    <form noValidate onSubmit={(e) => (e.preventDefault(), submit())}>
      {label ? (
        <label className="lk-label" htmlFor="lk-site">
          Your website
        </label>
      ) : null}
      <input ref={field} id="lk-site" className="lk-in-site" autoFocus={!label && !first} aria-label={label ? undefined : "Your website"} aria-invalid={!!no || undefined} aria-describedby={no ? "lk-site-no" : undefined} inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} placeholder="yourname.com" value={site} onChange={(e) => type(e.target.value)} />
      <p id="lk-site-no" className="lk-no" role="alert">
        {no?.text}
      </p>
      <button type="submit" className="m-btn m-btn-primary" disabled={busy || !site.trim()}>
        {first ?? (editing ? "Save website" : "Add website")}
      </button>
      <p className="l2-p">{YOURS_ONLY}</p>
    </form>
  );
}
/** What the row about alerts says: Slack is on once a channel is connected and this alert posts there. */
function useSlackOn(): boolean {
  const c = useApp();
  const [integ, setInteg] = useState<IntegrationsView | null>(null);
  const [held, setAlerts] = useState<AlertsView | null>(null);
  const alerts = useOver(alertsLane, held);
  const read = useCallback(() => {
    void fetchIntegrations().then((v) => v && setInteg(v));
    void alertsLane.read(() => fetch("/api/table?alerts=1", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<AlertsView>) : null))).then((v) => v && setAlerts(v)).catch(() => {});
  }, []);
  // Back from connecting Slack, here or in another tab: read again.
  useEffect(() => (read(), window.addEventListener("focus", read), () => window.removeEventListener("focus", read)), [read]);
  useElsewhere(alertsLane, read);
  const p = alerts?.prefs.looking;
  return !!c.me.visitors && slackLink(integ).state === "on" && !!p?.on && p.slack;
}
/** The way to this page's alerts. */
export function AlertsRow() {
  const c = useApp();
  const on = useSlackOn();
  return (
    <>
      <Ic n="bell" />
      <b data-look-alerts={on ? "slack" : "none"}>{on ? "Slack is on." : "Hear when a company looks."}</b>
      <button type="button" className={on ? "lk-text" : "m-btn m-btn-secondary m-btn-sm"} onClick={() => openSettings(c.openPage, "notif", null, ALERT_ROW)}>
        {on ? "Change" : "Choose alerts"}
      </button>
    </>
  );
}
/** The places Merlin looks, on or off, and the way to its alerts. */
export function SetUp({ view, set, title }: { view: LookingView; set: (v: LookingView) => void; title: string }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState("");
  /** The website being corrected: one that was never heard from. */
  const [edit, setEdit] = useState<string | null>(null);
  /** The website whose Remove was tapped once: one with visits asks again. */
  const [drop, setDrop] = useState<string | null>(null);
  const [firm, setFirm] = useState<string | null>(null);
  const profile = useAddProfile(set);
  const send = async (body: object) => {
    setBusy(true);
    const r = await ask(body);
    setBusy(false);
    if (r.view) set(r.view);
    else if (r.firm) setFirm(r.firm);
    else toast(r.error!, true);
    return !!r.view;
  };
  /** What is wrong with the website in the field, said by it and never over it. */
  const [no, setNo] = useState<Refused | null>(null);
  const addSite = async (mine: boolean) => {
    setBusy(true);
    const r = await ask({ op: "site", website: site, ...(mine ? { mine } : {}), ...(editing ? { id: edit } : {}) });
    setBusy(false);
    setFirm(r.firm ?? null);
    setNo(r.view || r.firm ? null : { text: r.error! });
    if (r.view) (set(r.view), setEdit(null));
  };
  const own = view.places.filter((p) => p.kind === "website" && !p.company);
  const waits = own.find((p) => p.status === "waiting") ?? null;
  const editing = !!waits && !waits.connected && edit === waits.id;
  const mail = waits?.line ? `mailto:?subject=${encodeURIComponent(`One line for ${waits.website}`)}&body=${encodeURIComponent(`Hi,\n\nPlease add this line just before </head> on every page of ${waits.website}:\n\n${waits.line}\n\nUse this one if the website blocks scripts written in its pages:\n\n${waits.plain}\n\nThank you.`)}` : null;
  const copy = (line: string) => void copyText(line).then((ok) => toast(ok ? "Line copied." : line, !ok));
  return (
    <div className="lk-set">
      <article className="lk-detail">
        <h1 className="lk-h1">{title}</h1>
        <ul className="lk-places">
          {view.places.map((p) => (
            <li key={p.id}>
              <i className={`lk-dot ${p.company ? "off" : p.status}`} aria-hidden />
              <div>
                <b>{p.kind === "profile" ? "Revenue Nomad profile" : p.website}</b>
                <small>{p.company ? companySiteWords(p.company, p.tie ?? null) : p.missing ? "No public profile under your sign-in email" : !p.linked ? "Not on Merlin yet" : p.status === "working" ? "Working" : p.status === "off" ? "Off" : p.kind === "profile" ? "Waiting for its first visit" : "Waiting for the line"}</small>
                {p.kind === "website" ? (
                  <button type="button" className="lk-drop" aria-label={`Remove ${p.website}`} disabled={busy} onClick={() => (p.connected && drop !== p.id ? setDrop(p.id) : void send({ op: "unsite", id: p.id }))}>
                    {drop === p.id ? "Remove it with its visits" : "Remove"}
                  </button>
                ) : null}
              </div>
              {p.company ? (
                p.tie ? null : (
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void send({ op: "site", website: p.website, mine: true })}>
                    {OWN_FIRM.yes}
                  </button>
                )
              ) : p.linked ? (
                <button type="button" role="switch" aria-checked={p.on} aria-label={p.kind === "profile" ? "Revenue Nomad profile" : p.website!} className="lk-sw" onClick={() => void tapPlace(p.id, !p.on, set).then((r) => !r.ok && !r.overtaken && toast(r.message, true))} />
              ) : p.missing ? null : (
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={profile.busy} aria-busy={profile.busy} onClick={() => void profile.add()}>
                  {profile.busy ? ADD_WORDS.busy : "Add it"}
                </button>
              )}
            </li>
          ))}
        </ul>
        {view.sites && waits && !editing ? (
          <>
            <button type="button" className="m-btn m-btn-primary" onClick={() => copy(waits.line!)}>
              Copy the line
            </button>
            <a className="m-btn m-btn-secondary" href={mail!}>
              Email my web person
            </a>
            <HowThis>
              <p>Use the plain line if your website blocks scripts written in its pages.</p>
              <p>Allow {/\/\/([^"/]+)/.exec(waits.plain!)?.[1] ?? "Merlin"} for scripts and connections if your website has a content security policy.</p>
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => copy(waits.plain!)}>
                Copy the plain line
              </button>
            </HowThis>
            {waits.connected ? null : (
              <button type="button" className="lk-text" onClick={() => (setSite(waits.website!), setNo(null), setEdit(waits.id))}>
                Change the website
              </button>
            )}
          </>
        ) : view.sites && firm ? (
          <OwnFirm firm={firm} busy={busy} yes={() => void addSite(true)} no={() => (setFirm(null), setSite(""))} />
        ) : view.sites && (editing || !own.length) ? (
          <SiteForm label site={site} type={(v) => (setSite(v), setNo(null))} editing={editing} busy={busy || profile.busy} no={no} submit={() => void addSite(false)} />
        ) : null}
      </article>
      {view.fn ? null : <AskFunction />}
      <article className="lk-detail lk-row">
        <AlertsRow />
      </article>
    </div>
  );
}
