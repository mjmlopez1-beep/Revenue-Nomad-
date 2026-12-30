"use client";

/**
 * The places Merlin looks, on the new Who's looking (RN_LOOK2): the member's own website (while RN_VISITORS_SITES lets them add one),
 * their Revenue Nomad profile, and the case studies they send by private link (where Evidence Bank is open to them). Any one works alone.
 * A member with no Revenue Nomad profile makes one there, in a new tab, and this page finds it by their sign-in email and nothing else.
 */
import { RN_SIGNUP } from "@/lib/rnlink/model";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "../../../ui/BrandLogo";
import { useToast } from "../../../ui/shared";
import type { LookingView } from "@/lib/visitors/read";
import { ADD_WORDS, CONNECT_WORDS, OWN_FIRM, companySiteWords, noProfileWords } from "@/lib/visitors/words";
import { openEvidence } from "../../evidence/open";
import { openSettings } from "../../settings/at";
import { useApp } from "../../shell/pages";
import { Ic } from "../icons";
import { ALERT_ROW, AskFunction, OwnFirm, SiteForm, ask, useAddProfile, type Refused } from "../Looking";
import { ConnectProfile } from "./ConnectProfile";
import { Tick } from "./ExampleList";
import { Scene } from "./Scene";
import { SiteFlow } from "./site/SiteFlow";
import { SiteSteps } from "./SiteSteps";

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
    // Beside the places on a wide screen, the card is mostly in view already: then nothing moves.
    const beside = matchMedia("(min-width: 1100px)").matches;
    at.scrollIntoView({ block: go.to === "card" && !beside ? "start" : "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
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
    setNo(r.view || r.firm ? null : { text: r.error! });
    if (r.view) (set(r.view), setEdit(null), setAdding(false));
    bring("card");
  };
  const sites = view.places.filter((p) => p.kind === "website");
  /** A company's on file is none of theirs: they add their own. */
  const has = sites.some((p) => !p.company);
  const rn = view.places.find((p) => p.kind === "profile") ?? null;
  /** Merlin knows their profile there: one tap connects it (RN_LOOK_CONNECT). */
  const known = !!view.look2?.connect && !!rn?.known;
  const [asking, setAsking] = useState(false);
  const waits = sites.find((p) => p.status === "waiting") ?? null;
  /** One card of steps at a time: the profile's while they are at it, else the website's. */
  const finding = !!rn && !rn.linked && mine;
  const editing = !!waits && !waits.connected && edit === waits.id;
  /** No website yet: the page is one big scene, with its field in it (RN_LOOK_CONNECT). */
  const first = !!view.look2?.connect && view.sites && none && !has;
  const cases = (!view.look2?.connect || !!c.me.cases) && !c.me.soon?.keys.includes("evidence") && (!c.me.plan || !!c.me.plan.canClose);
  const links = view.look2?.links ?? 0;
  /** Until Revenue Nomad's site reports in, a profile there has no visitors to show: the page leads with the website, and says so. */
  const heard = !!view.look2?.rn;
  /** A website looks for nobody until its line was heard from: until then nothing says it is on. */
  const on = view.places.some((p) => p.linked && p.on && (p.kind === "profile" ? heard : p.connected));
  const settled = view.places.some((p) => p.status === "working" && p.settled);
  /** The new way onto their own website, one thing on each screen (RN_LOOK_SITE): the page is that, and their other places are under it. */
  const flow = !!view.look2?.site && view.sites && !!waits && !waits.connected && !waits.company && !finding && !editing;
  const title = flow || !none ? "Where Merlin looks" : settled ? "No company Merlin could name yet." : on ? "Merlin will tell you when a company looks." : waits ? "Merlin starts once the line is on your website." : heard || !view.sites ? "See which companies look at you." : "See which companies visit your website.";
  const sw = (p: LookingView["places"][number], label: string) => <button type="button" role="switch" aria-checked={p.on} aria-label={label} className="lk-sw" disabled={busy} onClick={() => void send({ op: "place", id: p.id, on: !p.on })} />;
  /** Connected while Revenue Nomad sends no visits yet, or a test member's: the row says so, with no switch to wonder about. */
  const joined = !!view.look2?.connect && !!rn && (!!rn.shown || (rn.linked && rn.on && !heard));
  const siteRows = (
    <>
      {sites.map((p) => (
        <li key={p.id}>
          <span className="l2-ic"><Ic n="globe" /></span>
          <div>
            <b>{p.website}</b>
            <small>{p.company ? companySiteWords(p.company, p.tie ?? null) : p.status === "working" ? "Working" : p.status === "off" ? "Off" : view.look2?.site ? "Not connected yet" : "Waiting for the line"}</small>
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
    </>
  );
  const others = (
    <>
      {rn ? (
        <li data-look-profile>
          <BrandLogo brand="revenue-nomad" size={42} named />
          <div>
            <b>Revenue Nomad profile</b>
            <small role="status">{from === "row" && profile.busy ? ADD_WORDS.busy : from === "row" && profile.said && profile.said.step !== "none" ? profile.said.text : profile.said?.step === "linked" ? profile.said.text : joined ? (heard ? "Waiting for its first visit" : CONNECT_WORDS.soon) : view.look2?.connect && rn.linked && !heard ? "Off" : known ? "See who visits it" : !heard ? "Visits to it come to Merlin soon" : !rn.linked ? "Free, buyers find you there" : rn.status === "working" ? "Working" : rn.status === "off" ? "Off" : "Waiting for its first visit"}</small>
            {joined && rn.linked ? (
              <button type="button" className="lk-drop" disabled={busy} onClick={() => void send({ op: "place", id: rn.id, on: false })}>
                {CONNECT_WORDS.off}
              </button>
            ) : null}
            {rn.linked || known ? null : (
              <button type="button" className="lk-drop" disabled={profile.busy} onClick={() => void look("row")}>
                I already have one
              </button>
            )}
          </div>
          {joined ? (
            <span className="l2-on">
              <Tick /> {CONNECT_WORDS.on}
            </span>
          ) : rn.linked && view.look2?.connect && !heard ? (
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} onClick={() => void send({ op: "place", id: rn.id, on: true })}>
              {CONNECT_WORDS.back}
            </button>
          ) : rn.linked ? (
            sw(rn, "Revenue Nomad profile")
          ) : known ? (
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => setAsking(true)}>
              {CONNECT_WORDS.yes}
            </button>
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
    </>
  );
  const form = <SiteForm site={site} type={(v) => (setSite(v), setNo(null))} editing={editing} busy={busy} no={no} submit={() => void addSite(false)} first={first ? "Add your website" : undefined} />;
  const own = firm ? <OwnFirm firm={firm} busy={busy} yes={() => void addSite(true)} no={() => (setFirm(null), setSite(""), bring("card"))} /> : null;
  return (
    <div className="lk-set l2-set" ref={box}>
      {flow ? <SiteFlow key={waits!.id} place={waits!} change={() => (setSite(waits!.website!), setNo(null), setEdit(waits!.id), bring("card"))} done={() => void ask().then((r) => r.view && set(r.view))} /> : null}
      {first ? (
        <Scene>
          <h1>{title}</h1>
          {own ?? form}
          <ul className="lk-places l2-places">
            {siteRows}
            {others}
          </ul>
        </Scene>
      ) : (
        <article className="lk-detail">
          {none && on ? <span className="lk-tab">{heard && rn?.linked && rn.on ? "Your profile is on" : "Your website is on"}</span> : null}
          {flow ? <h2>{title}</h2> : <h1 className="lk-h1">{title}</h1>}
          <ul className="lk-places l2-places">
            {siteRows}
            {view.sites && !has ? (
              <li className={heard ? undefined : "l2-long"}>
                <span className="l2-ic"><Ic n="globe" /></span>
                <div>
                  <b>Your website</b>
                  <small>Takes about 2 minutes</small>
                </div>
                <button type="button" className="m-btn m-btn-primary m-btn-sm" aria-expanded={adding} onClick={() => (setAdding(true), setMine(false), bring("card"))}>
                  {heard ? "Add it" : "Add your website"}
                </button>
              </li>
            ) : null}
            {others}
          </ul>
        </article>
      )}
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
      {finding || flow ? null : view.sites && waits && !editing ? (
        <article className="lk-detail" data-look-line data-look-card>
          <span className="lk-tab">Your website</span>
          <h2>Put this line on every page of {waits.website}.</h2>
          <SiteSteps site={{ website: waits.website!, line: waits.line!, plain: waits.plain! }} />
          {waits.connected ? null : (
            <button type="button" className="lk-text" onClick={() => (setSite(waits.website!), setNo(null), setEdit(waits.id), bring("card"))}>
              Change the website
            </button>
          )}
        </article>
      ) : first ? null : view.sites && firm && (editing || (adding && !has)) ? (
        <article className="lk-detail" data-look-card>
          <span className="lk-tab">Your website</span>
          {own}
        </article>
      ) : view.sites && (editing || (adding && !has)) ? (
        <article className="lk-detail" data-look-site data-look-card>
          <h2>What is your website?</h2>
          {form}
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
      {asking ? <ConnectProfile onClose={() => setAsking(false)} onDone={() => (setAsking(false), void ask().then((r) => r.view && set(r.view)), bring("row"))} /> : null}
    </div>
  );
}
