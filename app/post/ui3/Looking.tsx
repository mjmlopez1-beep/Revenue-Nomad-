"use client";

/**
 * "Who's looking", Crystal Ball's third view (RN_VISITORS, lib/visitors; owner approved the design Dec 24, 2026): the companies
 * that looked at the member's own profile or website this week, and those that looked at 3 or more others of their function.
 * One company opens with its visits, the person the member can reach there and the one next step (NextStep.tsx, the same draft as
 * everywhere). A section with nothing in it is not drawn. On a phone the list and the company are two screens; on a computer
 * they are side by side.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { CompanyLogo, coTint, companyInitials, useToast } from "../../ui/shared";
import { ServiceIcon } from "../../ui/ServiceIcon";
import { seatWord } from "@/lib/oppKind";
import type { CompanyRecord } from "@/lib/company/record";
import type { OwnRow } from "@/lib/visitors/core";
import type { LookingRow, LookingView } from "@/lib/visitors/read";
import { countWords, dayWord, lookedWords, readPricing, trailOf, whereWords } from "@/lib/visitors/words";
import { slackLink, type IntegrationsView } from "@/lib/notify/types";
import { firstOf } from "@/lib/partners";
import { openPlans } from "../Billing";
import { copyText } from "../hooks";
import { fetchIntegrations } from "../integrationsView";
import { shown, type CoInfo } from "../model";
import { usePipeline } from "../pipelineStore";
import { useApp } from "../shell/pages";
import { useUi } from "../ui";
import { PageShell } from "./frames";
import { Ic } from "./icons";
import { Av, CoLogo, Wait } from "./parts";
import { coFacts, coTitle } from "./model";
import { pipeAddedToast, useCoActs } from "./data";
import { dealOf, dealWord, stepWords } from "./dealState";
import { useNextStep } from "./NextStep";
import "./looking.css";

const API = "/api/visitors/mine";
type Own = LookingRow & OwnRow;
const isOwn = (r: LookingRow): r is Own => !!r.days;
const keyOf = (r: LookingRow) => r.id ?? r.website ?? "locked";

async function ask(body?: object): Promise<{ view: LookingView | null; error: string | null }> {
  try {
    const r = await fetch(API, { cache: "no-store", ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = (await r.json().catch(() => null)) as (LookingView & { error?: string }) | null;
    return r.ok && j ? { view: j, error: null } : { view: null, error: j?.error ?? "That didn't go through. Try again." };
  } catch {
    return { view: null, error: "That didn't go through. Try again." };
  }
}

/** Who the member can reach there, from the company's one record: the tag on its card. Null: nobody they know or can be introduced by. */
export function wayTag(rec: CompanyRecord | null | undefined): string | null {
  const w = rec?.wayIn;
  if (!w) return null;
  const end = w.nodes[w.nodes.length - 1];
  if (w.kind === "know" && end?.role === "decides") return `You know ${firstOf(end.label)}`;
  return w.kind === "intro" && / can introduce you\.$/.test(w.head) ? `${firstOf(w.nodes[1].label)} can introduce you` : null;
}

export function Looking({ head, open }: { head: ReactNode; /** From a Slack post: this company, with its note open. */ open: { id: string | null; write: boolean } | null }) {
  const c = useApp();
  const [view, setView] = useState<LookingView | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"you" | "others">("you");
  const [sel, setSel] = useState<string | null>(open?.id ?? null);
  const [setup, setSetup] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    void ask().then((r) => (r.view ? setView(r.view) : setFailed(true)));
  }, []);
  useEffect(load, [load]);

  const mine = view?.mine ?? [];
  const others = view?.others ?? [];
  const at = tab === "you" && !mine.length && others.length ? "others" : tab === "others" && !others.length ? "you" : tab;
  const rows = at === "you" ? mine : others;
  const ids = useMemo(() => [...new Set([...(view?.mine ?? []), ...(view?.others ?? [])].flatMap((r) => (r.id && !r.locked ? [r.id] : [])))], [view]);
  const step = useNextStep(ids);
  // Slack's "Write a note": the company's next step, once it is here.
  const [wrote, setWrote] = useState(false);
  useEffect(() => {
    if (wrote || !open?.write || !open.id || !ids.includes(open.id)) return;
    setWrote(true);
    step.go(open.id);
  }, [wrote, open, ids, step]);

  if (!view)
    return (
      <PageShell template="list">
        <div className="u3-wrap">
          {head}
          {failed ? (
            <div className="lk-none" role="status">
              <h1 className="lk-h1">Who&apos;s looking didn&apos;t load.</h1>
              <button type="button" className="m-btn m-btn-primary" onClick={load}>
                Try again
              </button>
            </div>
          ) : (
            <Wait line="Loading who's looking" shape="cards" />
          )}
        </div>
      </PageShell>
    );

  const picked = rows.find((r) => keyOf(r) === sel) ?? null;
  const row = picked ?? rows[0] ?? null;
  const seat = view.fn ? seatWord(view.fn) : "fractionals";
  if (setup || !row)
    return (
      <PageShell template="list">
        <div className="u3-wrap" data-looking="setup">
          {head}
          {row ? <Back onClick={() => setSetup(false)} /> : null}
          <SetUp view={view} set={setView} quiet={!row && view.places.some((p) => p.status === "working")} />
        </div>
      </PageShell>
    );
  return (
    <PageShell template="list">
      <div className={`u3-wrap lk${picked ? " picked" : ""}`} data-looking="list">
        <div className="lk-top">
          {head}
          <h1 className="lk-h1">{countWords(rows.length, at === "you" ? "you" : `other ${seat}`)}</h1>
        </div>
        <div className="lk-cols">
          <div className="lk-list">
            {mine.length && others.length ? (
              <div className="m-seg lk-seg" role="group" aria-label="Who they looked at">
                <button type="button" aria-pressed={at === "you"} onClick={() => (setTab("you"), setSel(null))}>
                  At you · {mine.length}
                </button>
                <button type="button" aria-pressed={at === "others"} onClick={() => (setTab("others"), setSel(null))}>
                  At other {seat} · {others.length}
                </button>
              </div>
            ) : null}
            <ul className="lk-cards">
              {rows.map((r, n) => (
                <li key={`${keyOf(r)} ${n}`}>
                  <Card r={r} i={r.id ? c.byId.get(r.id) ?? null : null} rec={r.id ? step.records.get(r.id) ?? null : null} today={view.today} seat={seat} on={r === row} onClick={() => (setSel(keyOf(r)), window.scrollTo({ top: 0 }))} />
                </li>
              ))}
            </ul>
            <button type="button" className="lk-text" onClick={() => setSetup(true)}>
              Where Merlin looks
            </button>
          </div>
          <div className="lk-one">
            <div className="lk-phone">
              <Back onClick={() => setSel(null)} />
            </div>
            <One key={keyOf(row)} r={row} rec={row.id ? step.records.get(row.id) ?? null : null} today={view.today} seat={seat} go={step.go} set={(v) => (setView(v), setSel(null))} />
          </div>
        </div>
      </div>
      {step.sheet}
    </PageShell>
  );
}

const Back = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="lk-back" onClick={onClick}>
    <Ic n="back" /> Who&apos;s looking
  </button>
);

/** The company's logo, by its record, or by its website when Merlin has no record of it yet. */
function Logo({ r, i, s }: { r: LookingRow; i: CoInfo | null; s: number }) {
  if (i) return <CoLogo i={i} s={s} />;
  const name = r.name ?? r.website;
  return (
    <span className={`m-logo${name ? "" : " locked"}`} data-initials={name ? companyInitials(name).slice(0, 2) : undefined} aria-hidden style={{ "--s": `${s}px`, "--fs": `${Math.round(s / 2.6)}px`, ...(name ? { "--mt-bg": coTint(name).background, "--mt-fg": coTint(name).color } : {}) } as React.CSSProperties}>
      <CompanyLogo name={name ?? "Locked company"} domain={r.website} hidden={!name} />
    </span>
  );
}
const nameOf = (r: LookingRow, i: CoInfo | null) => (r.locked ? (i ? coTitle(i) : "A locked company") : (r.name ?? r.website ?? "This company"));
const peopleWords = (r: LookingRow, seat: string) => `Looked at ${r.people} ${seat} this week`;

function Card({ r, i, rec, today, seat, on, onClick }: { r: LookingRow; i: CoInfo | null; rec: CompanyRecord | null; today: string; seat: string; on: boolean; onClick: () => void }) {
  const way = r.locked ? null : wayTag(rec);
  const own = isOwn(r);
  const tags = [own && r.back ? ["again", "Back again"] : null, own && readPricing(r) ? ["hot", "Read pricing"] : null, way ? ["way", way] : null].filter((x): x is string[] => !!x);
  if (!tags.length && own) tags.push(["", "First visit"]);
  return (
    <button type="button" className={`lk-card${on ? " on" : ""}`} onClick={onClick} data-looking-row>
      <Logo r={r} i={i} s={46} />
      <span className="lk-card-t">
        <span className="lk-card-n">
          <b>{nameOf(r, i)}</b>
          {own ? <span>{dayWord(r.latest, today)}</span> : null}
        </span>
        <span className="lk-sub">{own ? whereWords(r) : peopleWords(r, seat)}</span>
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
    </button>
  );
}

/** One company: its visits, who the member can reach there, and the next step. */
function One({ r, rec, today, seat, go, set }: { r: LookingRow; rec: CompanyRecord | null; today: string; seat: string; go: (id: string) => void; set: (v: LookingView) => void }) {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const acts = useCoActs();
  const pipe = usePipeline(false).view;
  const [busy, setBusy] = useState(false);
  const i = r.id ? c.byId.get(r.id) ?? null : null;
  const name = nameOf(r, i);
  const own = isOwn(r);
  const deal = r.id ? dealOf(pipe?.entries, r.id) : null;
  const size = i && !r.locked ? shown(i.c.cells.employees) : null;
  const facts = i && !r.locked ? [shown(i.c.cells.industry), size ? `${size} people` : null].filter(Boolean).join(" · ") : i ? coFacts(i) : null;
  const place = i && !r.locked ? shown(i.c.cells.hq) : null;
  const trail = own ? trailOf(r, today).slice(0, 7) : [];
  const way = r.locked ? null : rec?.wayIn;
  const who = way?.nodes.find((n) => n.role !== "you" && n.label !== "Who decides") ?? null;
  const wrong = async () => {
    setBusy(true);
    const x = await ask({ op: "wrong", website: r.website });
    setBusy(false);
    if (!x.view) return toast(x.error!, true);
    set(x.view);
    toast(`${name} is hidden.`, false, { action: { label: "Undo", onClick: () => void ask({ op: "right", website: r.website }).then((y) => (y.view ? set(y.view) : toast(y.error!, true))) } });
  };
  return (
    <article className="lk-detail" data-looking-one>
      <div className="lk-who">
        <Logo r={r} i={i} s={72} />
        <div>
          <b>{name}</b>
          {facts ? <small>{facts}</small> : null}
          {place ? <small>{place}</small> : null}
        </div>
      </div>
      <h2>{own ? lookedWords(r.locked ? "This company" : name, r) : `${r.locked ? "This company" : name} looked at ${r.people} ${seat} this week.`}</h2>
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
      {who && way ? (
        <div className="lk-person">
          <Av name={who.label} s={42} />
          <div>
            <b>
              {who.label}
              {who.sub ? `, ${who.sub}` : ""}
            </b>
            <small>{way.head}</small>
          </div>
        </div>
      ) : null}
      {r.locked ? (
        <button type="button" className="m-btn m-btn-primary" onClick={() => (r.id ? c.openCompany(r.id) : openPlans("locked"))}>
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
            <button type="button" className="m-btn m-btn-secondary" disabled={acts.busy === r.id} onClick={() => void acts.addPipe(r.id!).then((x) => pipeAddedToast(toast, x, { id: r.id!, openCompany: c.openCompany, draft: () => go(r.id!) }))}>
              Add to targets
            </button>
          )}
        </>
      ) : (
        <button type="button" className="m-btn m-btn-primary" onClick={() => ui.openAdd({ query: r.website ?? "" })}>
          Add this company
        </button>
      )}
      {!r.locked && own ? (
        <button type="button" className="lk-text" disabled={busy} onClick={() => void wrong()}>
          Wrong company?
        </button>
      ) : null}
    </article>
  );
}

/** The places Merlin looks, on or off, and Slack. `quiet`: everything works and nobody has looked. */
function SetUp({ view, set, quiet }: { view: LookingView; set: (v: LookingView) => void; quiet: boolean }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState("");
  const [integ, setInteg] = useState<IntegrationsView | null>(null);
  useEffect(() => void fetchIntegrations().then(setInteg), []);
  const send = async (body: object) => {
    setBusy(true);
    const r = await ask(body);
    setBusy(false);
    if (r.view) set(r.view);
    else toast(r.error!, true);
    return !!r.view;
  };
  const own = view.places.filter((p) => p.kind === "website");
  const waits = own.find((p) => p.status === "waiting") ?? null;
  const slack = integ?.slackApp && integ.allowed && c.me.plan?.name !== "free" ? slackLink(integ) : null;
  const mail = waits?.line ? `mailto:?subject=${encodeURIComponent(`One line for ${waits.website}`)}&body=${encodeURIComponent(`Hi,\n\nPlease add this line to every page of ${waits.website}, just before </head>:\n\n${waits.line}\n\nThank you.`)}` : null;
  return (
    <div className="lk-set">
      <article className="lk-detail">
        <h1 className="lk-h1">{quiet ? "No company looked at you this week." : "See which companies look at you."}</h1>
        <ul className="lk-places">
          {view.places.map((p) => (
            <li key={p.id}>
              <i className={`lk-dot ${p.status}`} aria-hidden />
              <div>
                <b>{p.kind === "profile" ? "Revenue Nomad profile" : p.website}</b>
                <small>{!p.linked ? "Not on Merlin yet" : p.status === "working" ? "Working" : p.status === "off" ? "Off" : p.kind === "profile" ? "Waiting for its first visit" : "Waiting for the line"}</small>
              </div>
              {p.linked ? (
                <button type="button" role="switch" aria-checked={p.on} aria-label={p.kind === "profile" ? "Revenue Nomad profile" : p.website!} className="lk-sw" disabled={busy} onClick={() => void send({ op: "place", id: p.id, on: !p.on })} />
              ) : (
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={c.openProfile}>
                  Add it
                </button>
              )}
            </li>
          ))}
        </ul>
        {view.sites && waits ? (
          <>
            <button type="button" className="m-btn m-btn-primary" onClick={() => void copyText(waits.line!).then((ok) => toast(ok ? "Copied. Paste it just before </head> on your website." : waits.line!, !ok))}>
              Copy the line
            </button>
            <a className="m-btn m-btn-secondary" href={mail!}>
              Email it to my web person
            </a>
          </>
        ) : view.sites && !own.length ? (
          <form onSubmit={(e) => (e.preventDefault(), void send({ op: "site", website: site }))}>
            <label className="lk-label" htmlFor="lk-site">
              Your website
            </label>
            <input id="lk-site" className="lk-in-site" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} placeholder="yourname.com" value={site} onChange={(e) => setSite(e.target.value)} />
            <button type="submit" className="m-btn m-btn-primary" disabled={busy || !site.trim()}>
              Add my website
            </button>
          </form>
        ) : null}
      </article>
      {slack && slack.state !== "loading" ? (
        <article className="lk-detail lk-slack">
          <ServiceIcon service="slack" size={26} />
          <div>
            <b>{slack.state === "on" ? "Slack alerts are on" : "Get alerts in Slack"}</b>
            <small>{slack.state === "on" ? "One post a day for each company" : "The moment a company looks"}</small>
          </div>
          {slack.state === "on" ? null : (
            <a className="m-btn m-btn-secondary m-btn-sm" href="/api/integrations/slack/start">
              Connect
            </a>
          )}
        </article>
      ) : null}
    </div>
  );
}
