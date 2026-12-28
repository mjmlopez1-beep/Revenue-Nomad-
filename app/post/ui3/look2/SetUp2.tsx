"use client";

/**
 * The places Merlin looks, on the new Who's looking (RN_LOOK2): the member's own website (while RN_VISITORS_SITES lets them add one),
 * their Revenue Nomad profile, and the case studies they send by private link (where Evidence Bank is open to them). Any one works alone.
 * A member with no Revenue Nomad profile makes one there, in a new tab, and this page finds it by their sign-in email and nothing else.
 */
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "../../../ui/BrandLogo";
import { useToast } from "../../../ui/shared";
import type { LookingView } from "@/lib/visitors/read";
import { ADD_WORDS, NOTICE, OWN_FIRM, companySiteWords, noProfileWords } from "@/lib/visitors/words";
import { HowThis } from "../../HowThis";
import { openEvidence } from "../../evidence/open";
import { copyText } from "../../hooks";
import { openSettings } from "../../settings/at";
import { useApp } from "../../shell/pages";
import { Ic } from "../icons";
import { ALERT_ROW, AskFunction, OwnFirm, SiteForm, ask, useAddProfile, type Refused } from "../Looking";

/** Where a fractional makes a Revenue Nomad profile. */
export const RN_SIGNUP = "https://www.revenuenomad.com/signup";

export function SetUp2({ view, set, none }: { view: LookingView; set: (v: LookingView) => void; /** Nobody has looked yet: this is the page. */ none: boolean }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  /** They went to make one, or have one: the card that finds it. */
  const [mine, setMine] = useState(false);
  /** The website they typed is this company's on file: is it their own firm? */
  const [firm, setFirm] = useState<string | null>(null);
  const profile = useAddProfile(set, true);
  /** Where they last asked for their profile, how often Revenue Nomad had none, and so what the card says. */
  const [from, setFrom] = useState<"row" | "card">("row");
  const [missed, setMissed] = useState(0);
  /** A tap that opens a card below, or changes the profile's row, brings it to them: on a phone it is off the screen otherwise. */
  const box = useRef<HTMLDivElement>(null);
  const [go, setGo] = useState<{ to: "card" | "row"; n: number }>({ to: "card", n: 0 });
  const bring = (to: "card" | "row") => setGo((g) => ({ to, n: g.n + 1 }));
  useEffect(() => {
    const at = go.n ? box.current?.querySelector<HTMLElement>(go.to === "card" ? "[data-look-card]" : "[data-look-profile]") : null;
    if (!at) return;
    // Its field, when it has one, else its headline: a screen reader says where they are.
    const says = go.to === "card" ? (at.querySelector<HTMLElement>("#lk-site") ?? at.querySelector("h2")) : null;
    if (says?.tagName === "H2") says.tabIndex = -1;
    says?.focus({ preventScroll: true });
    at.scrollIntoView({ block: go.to === "card" ? "start" : "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [go]);
  /** Looks for their profile now, by their sign-in email. None there: the card with what to do. */
  const look = async (at: "row" | "card") => {
    setFrom(at);
    setAdding(false);
    if (at === "row") bring("row");
    const came = await profile.add();
    if (came === "none") (setMissed((n) => n + 1), setMine(true), bring("card"));
    else if (came === "linked") (setMine(false), bring("row"));
    else if (at === "row" && came !== "settings") bring("row"); // longer now: its way back in stays on the screen
  };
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
  const addSite = async (yes: boolean) => {
    setBusy(true);
    const r = await ask({ op: "site", website: site, ...(yes ? { mine: true } : {}), ...(editing ? { id: edit } : {}) });
    setBusy(false);
    setFirm(r.firm ?? null);
    setNo(r.view || r.firm ? null : { text: r.error!, profile: !!r.profile });
    if (r.view) (set(r.view), setEdit(null), setAdding(false));
    bring("card");
  };
  const sites = view.places.filter((p) => p.kind === "website");
  /** A company's on file is none of theirs: they add their own. */
  const has = sites.some((p) => !p.company);
  const rn = view.places.find((p) => p.kind === "profile") ?? null;
  const waits = sites.find((p) => p.status === "waiting") ?? null;
  /** One card of steps at a time: the profile's while they are at it, else the website's. */
  const finding = !!rn && !rn.linked && mine;
  const editing = !!waits && !waits.connected && edit === waits.id;
  const cases = !c.me.soon?.keys.includes("evidence") && (!c.me.plan || !!c.me.plan.canClose);
  const links = view.look2?.links ?? 0;
  /** Until Revenue Nomad's site reports in, a profile there has no visitors to show: the page leads with the website, and says so. */
  const heard = !!view.look2?.rn;
  /** A website looks for nobody until its line was heard from: until then nothing says it is on. */
  const on = view.places.some((p) => p.linked && p.on && (p.kind === "profile" ? heard : p.connected));
  const settled = view.places.some((p) => p.status === "working" && p.settled);
  const title = !none ? "Where Merlin looks" : settled ? "No company Merlin could name yet." : on ? "Merlin will tell you when a company looks." : waits ? "Merlin starts once the line is on your website." : heard || !view.sites ? "See which companies look at you." : "See which companies look at your website.";
  const mail = waits?.line ? `mailto:?subject=${encodeURIComponent(`One line for ${waits.website}`)}&body=${encodeURIComponent(`Hi,\n\nPlease add this line to every page of ${waits.website}, just before </head>:\n\n${waits.line}\n\nIf the website blocks scripts written in its pages, use this one instead:\n\n${waits.plain}\n\nPlease add this to the website's privacy page:\n\n${NOTICE}\n\nThank you.`)}` : null;
  const copy = (words: string, said: string) => void copyText(words).then((ok) => toast(ok ? said : words, !ok));
  const sw = (p: LookingView["places"][number], label: string) => <button type="button" role="switch" aria-checked={p.on} aria-label={label} className="lk-sw" disabled={busy} onClick={() => void send({ op: "place", id: p.id, on: !p.on })} />;
  return (
    <div className="lk-set" ref={box}>
      <article className="lk-detail">
        {none && on ? <span className="lk-tab">{heard && rn?.linked && rn.on ? "Your profile is on" : "Your website is on"}</span> : null}
        <h1 className="lk-h1">{title}</h1>
        <ul className="lk-places l2-places">
          {sites.map((p) => (
            <li key={p.id}>
              <span className="l2-ic"><Ic n="globe" /></span>
              <div>
                <b>{p.website}</b>
                <small>{p.company ? companySiteWords(p.company, p.tie ?? null) : p.status === "working" ? "Working" : p.status === "off" ? "Off" : "Waiting for the line"}</small>
                <button type="button" className="lk-drop" aria-label={`Remove ${p.website}`} disabled={busy} onClick={() => (p.connected && drop !== p.id ? setDrop(p.id) : void send({ op: "unsite", id: p.id }))}>
                  {drop === p.id ? "Remove it with its visits" : "Remove"}
                </button>
              </div>
              {!p.company ? (
                sw(p, p.website!)
              ) : p.tie ? null : (
                <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void send({ op: "site", website: p.website, mine: true }).then((ok) => ok && bring("card"))}>
                  {OWN_FIRM.yes}
                </button>
              )}
            </li>
          ))}
          {view.sites && !has ? (
            <li className={heard ? undefined : "l2-long"}>
              <span className="l2-ic"><Ic n="globe" /></span>
              <div>
                <b>Your website</b>
                <small>Add one line, about 2 minutes</small>
              </div>
              <button type="button" className="m-btn m-btn-primary m-btn-sm" aria-expanded={adding} onClick={() => (setAdding(true), setMine(false), bring("card"))}>
                {heard ? "Add it" : "Add your website"}
              </button>
            </li>
          ) : null}
          {rn ? (
            <li data-look-profile>
              <BrandLogo brand="revenue-nomad" size={42} named />
              <div>
                <b>Revenue Nomad profile</b>
                <small role="status">{from === "row" && profile.busy ? ADD_WORDS.busy : from === "row" && profile.said && profile.said.step !== "none" ? profile.said.text : profile.said?.step === "linked" ? profile.said.text : !heard ? "Visits to it come to Merlin soon" : !rn.linked ? "Free, buyers find you there" : rn.status === "working" ? "Working" : rn.status === "off" ? "Off" : "Waiting for its first visit"}</small>
                {rn.linked ? null : (
                  <button type="button" className="lk-drop" disabled={profile.busy} onClick={() => void look("row")}>
                    I already have one
                  </button>
                )}
              </div>
              {rn.linked ? (
                sw(rn, "Revenue Nomad profile")
              ) : (
                <a className={`m-btn ${view.sites ? "m-btn-secondary" : "m-btn-primary"} m-btn-sm`} href={RN_SIGNUP} target="_blank" rel="noopener noreferrer" onClick={() => (setMine(true), setAdding(false), bring("card"))}>
                  Create it
                </a>
              )}
            </li>
          ) : null}
          {cases ? (
            <li>
              <span className="l2-ic"><Ic n="doc" /></span>
              <div>
                <b>Your case studies</b>
                <small>{links ? `${links} private ${links === 1 ? "link" : "links"} sent` : "See who opens the ones you send"}</small>
              </div>
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => openEvidence(c)}>
                {links ? "Send another" : "Make one"}
              </button>
            </li>
          ) : null}
        </ul>
      </article>
      {finding ? (
        <article className="lk-detail" data-look-find data-look-card>
          <span className="lk-tab">Almost there</span>
          <h2>{missed ? noProfileWords(c.me.email ?? "your sign-in email") : "Finish your profile on Revenue Nomad."}</h2>
          <p className="l2-p">{missed ? "Use that email on Revenue Nomad, then look again." : "Use the same email there as here."}</p>
          {missed ? null : <p className="l2-mail">{c.me.email}</p>}
          <button type="button" className="m-btn m-btn-primary" disabled={profile.busy} aria-busy={profile.busy} onClick={() => void look("card")}>
            {profile.busy ? ADD_WORDS.busy : "Find my profile"}
          </button>
          <p className="l2-said" role="status">
            {from === "card" && profile.said ? (profile.said.step === "none" ? (missed > 1 ? ADD_WORDS.again : null) : profile.said.text) : null}
          </p>
          <a className="m-btn m-btn-secondary" href={RN_SIGNUP} target="_blank" rel="noopener noreferrer">
            Finish on Revenue Nomad
          </a>
        </article>
      ) : null}
      {finding ? null : view.sites && waits && !editing ? (
        <article className="lk-detail" data-look-line data-look-card>
          <span className="lk-tab">Your website</span>
          <h2>Put this line on every page of {waits.website}.</h2>
          <button type="button" className="m-btn m-btn-primary" onClick={() => copy(waits.line!, "Copied, now paste it just before </head> on your website.")}>
            Copy the line
          </button>
          <a className="m-btn m-btn-secondary" href={mail!}>
            Email my web person
          </a>
          <h3>Your privacy page needs these words too.</h3>
          <p className="l2-notice">{NOTICE}</p>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => copy(NOTICE, "Copied, now paste it on your privacy page.")}>
            Copy the words
          </button>
          <HowThis>
            <p>Use the plain line if your website blocks scripts written in its pages.</p>
            <p>If your website has a content security policy, allow {/\/\/([^"/]+)/.exec(waits.plain!)?.[1] ?? "Merlin"} in it for scripts and connections.</p>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => copy(waits.plain!, "Copied, now paste it just before </head> on your website.")}>
              Copy the plain line
            </button>
          </HowThis>
          {waits.connected ? null : (
            <button type="button" className="lk-text" onClick={() => (setSite(waits.website!), setNo(null), setEdit(waits.id), bring("card"))}>
              Change the website
            </button>
          )}
        </article>
      ) : view.sites && firm && (editing || (adding && !has)) ? (
        <article className="lk-detail" data-look-card>
          <span className="lk-tab">Your website</span>
          <OwnFirm firm={firm} busy={busy} yes={() => void addSite(true)} no={() => (setFirm(null), setSite(""), bring("card"))} />
        </article>
      ) : view.sites && (editing || (adding && !has)) ? (
        <article className="lk-detail" data-look-site data-look-card>
          <h2>What is your website?</h2>
          <SiteForm site={site} type={(v) => (setSite(v), setNo(null))} editing={editing} busy={busy} no={no} add={rn && !rn.linked ? () => (setNo(null), void look("row")) : null} submit={() => void addSite(false)} />
        </article>
      ) : null}
      {view.fn ? null : <AskFunction />}
      {on ? (
        <article className="lk-detail lk-row">
          <Ic n="bell" />
          <b>Hear when a company looks.</b>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => openSettings(c.openPage, "notif", null, ALERT_ROW)}>
            Choose alerts
          </button>
        </article>
      ) : null}
    </div>
  );
}
