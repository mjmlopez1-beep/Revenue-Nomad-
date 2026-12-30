"use client";
/**
 * Case studies in the menu of the member's own website (RN_SITE_CONNECT). A builder Merlin can connect: one yes, one press to publish, and
 * a look at the website before Merlin says it is there. Any other builder: the link and the line to add by hand, and the same look.
 * What the server says (SiteView) is where they are; a screen here only draws it.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BrandLogo, type Brand as Logo } from "../../../../../ui/BrandLogo";
import { useToast } from "../../../../../ui/shared";
import { HAND, HAND_GROUPS, byHand, chatAsk, chatPress, handOf, typedAs, webPerson, type HandBuilder } from "@/lib/site/hand";
import { LINK_WORDS } from "@/lib/site/menuScript";
import { HowThis } from "../../../../HowThis";
import { WIc } from "../../icons";
import { Failed, Skel } from "../../parts";
import { Field } from "../cases/Fields";
import { copyWords } from "../share/api";
import * as api from "./api";
import { Brand } from "./Company";
import { Look } from "./Look";
import { Address, plainUrl } from "./Public";

export type Came = "open" | "connected" | "denied" | "failed" | "first" | null;
type At = NonNullable<api.SiteView["at"]>;
type Do = (op: Parameters<typeof api.siteDo>[0], body?: Record<string, unknown>) => Promise<api.SiteView | null>;

/** The offer, wherever it is made: on the page that just went public, and beside its numbers. */
export function SiteOffer({ onGo, onNo }: { onGo: () => void; onNo: () => void }) {
  return (
    <section className="prf-list pad" data-site-offer>
      <h2>Put case studies on your website</h2>
      <p>A menu link takes buyers to this page.</p>
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-secondary" onClick={onGo} data-connect-site>
          Connect my website
        </button>
        <button type="button" className="cst-lk gr" onClick={onNo} data-no-site>
          Not now
        </button>
      </div>
    </section>
  );
}
/** The Proof page is public: its address, and the next thing to do with it. */
export function Live({ v, onSite, onNo, onEdit }: { v: api.ProofView; onSite: () => void; onNo: () => void; onEdit: () => void }) {
  return (
    <div className="prf-two wide" data-proof-live>
      <section>
        <h1>Your Proof page is live.</h1>
        <Address url={v.home!.url} on says="Public" />
        {v.no.includes("site") || v.site === "on" ? null : <SiteOffer onGo={onSite} onNo={onNo} />}
        <div className="cst-acts">
          <button type="button" className="cst-lk" onClick={onEdit}>
            Edit the page
          </button>
        </div>
      </section>
      <aside>
        <p>What buyers see</p>
        <Look ask={{}} h={1.1} label="Your Proof page" />
      </aside>
    </div>
  );
}

/** Their menu with the new link: their own company, their own words where Merlin read them. */
function MenuPic({ v, site, words }: { v: api.ProofView; site: string; words: string[] }) {
  const c = v.company && !v.company.solo ? v.company : null;
  const menu = (words.length ? words : ["Services", "About"]).slice(0, 3);
  return (
    <figure className="prf-menu" style={{ "--c": c?.c || "#1c5a41" } as CSSProperties}>
      <div role="img" aria-label={`Your menu with ${LINK_WORDS} in it`}>
        <div aria-hidden="true">
          <span className="b">
            <i />
            <i />
            <i />
            <u>{site || "yourcompany.com"}</u>
          </span>
          <span className="m">
            {c ? <Brand c={c} /> : <b>Your company</b>}
            <span>
              {menu.map((w) => (
                <em key={w}>{w}</em>
              ))}
              <strong>{LINK_WORDS}</strong>
            </span>
          </span>
          <span className="p">
            <s />
            <s />
            <s />
          </span>
        </div>
      </div>
      <figcaption>Your menu with the new link</figcaption>
    </figure>
  );
}
const Duo = ({ children, pic }: { children: ReactNode; pic: ReactNode }) => (
  <div className="prf-two wide prf-site">
    <section>{children}</section>
    <aside>{pic}</aside>
  </div>
);
const Tag = ({ children }: { children: ReactNode }) => (
  <span className="prf-ok">
    <WIc n="check" /> {children}
  </span>
);
const BLogo = ({ b, size = 24 }: { b: Pick<HandBuilder, "brand">; size?: number }) => (b.brand ? <BrandLogo brand={b.brand} size={size} named /> : null);

/** Something to paste elsewhere. Where the browser won't copy, it is there to select. */
function Copy({ label, words, said }: { label: string; words: string; said: string }) {
  const toast = useToast();
  return (
    <div className="prf-copy">
      <span>
        <small>{label}</small>
        <code className={words.startsWith("<script") ? "one" : undefined}>{words}</code>
      </span>
      <button type="button" className="m-btn m-btn-secondary" aria-label={`Copy: ${label}`} onClick={async () => ((ok) => toast(ok ? said : "Select the words to copy them", !ok))(await copyWords(words))}>
        Copy
      </button>
    </div>
  );
}
const Steps = ({ list }: { list: readonly string[] }) => (
  <ol className="prf-steps">
    {list.map((s) => (
      <li key={s}>{s}</li>
    ))}
  </ol>
);
const Got = ({ rows }: { rows: [boolean, string][] }) => (
  <ul className="prf-got">
    {rows.map(([ok, t]) => (
      <li key={t} className={ok ? "" : "no"}>
        <WIc n={ok ? "check" : "x"} /> {t}
      </li>
    ))}
  </ul>
);

export function Site({ v, came, onChange, onBack, onNo }: { v: api.ProofView; came: Came; onChange: () => void; onBack: () => void; onNo: () => void }) {
  const [s, setS] = useState<api.SiteView | null>(null);
  const [err, setErr] = useState("");
  const [no, setNo] = useState(came === "failed" ? "That didn’t connect. Try again." : came === "first" ? "Disconnect your website first." : "");
  const [busy, setBusy] = useState("");
  /** What a builder changed that Merlin did not ask for: shown until their next press. */
  const [more, setMore] = useState<NonNullable<At["more"]>>([]);
  /** A screen they opened themselves, over where they are. */
  const [over, setOver] = useState<"" | "question" | "steps">("");
  const [spot, setSpot] = useState<{ site: string; b: string | null; menu: string[] } | null>(null);
  const [looking, setLooking] = useState(false);
  const load = useCallback(async () => {
    const r = await api.siteView();
    if (api.failed(r)) {
      setErr(r.error);
      return;
    }
    setErr("");
    setS(r);
    return r;
  }, []);
  const see = useCallback(async (site: string) => {
    setLooking(true);
    const r = await api.siteSpot(site);
    setLooking(false);
    if (api.failed(r)) return r.error;
    setSpot(r);
    return "";
  }, []);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    void load().then((r) => {
      const site = r && (r.site || v.guess);
      if (site) void see(site);
    });
  }, [load, see, v.guess]);
  const run: Do = async (op, body) => {
    // Asking whether a change is written never holds up a press.
    if (busy && busy !== "draft") return null;
    setBusy(op);
    setNo("");
    setMore([]);
    const r = await api.siteDo(op, body);
    setBusy("");
    if (api.failed(r)) {
      setNo(r.error);
      // A connection that ended: the screen says so.
      if (r.status === 409) void load().then((x) => x?.at?.ended && setNo(""));
      return null;
    }
    if (op === "draft" && s?.at?.draft && r.at && !r.at.draft && r.at.step !== "hand" && !r.at.more) setNo(`${r.at.builder.name} didn’t make the change.`);
    if (r.left) setNo(`Take the link off yourself. ${r.left} ended the connection.`);
    setS(r);
    setMore(r.at?.more ?? []);
    onChange();
    return r;
  };
  const start = async (builder: string, at: string) => {
    setBusy("start");
    setNo("");
    const r = await api.siteStart(builder, at);
    if (!api.failed(r)) return window.location.assign(r.url);
    setBusy("");
    setNo(r.error);
  };
  /* Just connected: the link goes in at once. Nothing is public before their own press. */
  const putFor = useRef("");
  useEffect(() => {
    if (s?.at?.step !== "add" || s.at.live || s.at.asks || putFor.current === s.at.url) return;
    putFor.current = s.at.url ?? "";
    void run("put");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  if (err && !s) return <Failed what="Your website didn’t load" error={err} retry={() => void load()} />;
  if (!s) return <Skel />;
  const site = s.at?.url ? plainUrl(s.at.url) : spot?.site || s.site || v.guess;
  const pic = <MenuPic v={v} site={site} words={spot?.menu ?? []} />;
  const bad = no ? (
    <p className="cst-err" role="alert">
      {no}
    </p>
  ) : null;
  const back = (t: string, to: () => void) => (
    <button type="button" className="cst-lk cst-back" onClick={to}>
      <WIc n="back" /> {t}
    </button>
  );
  const home = back("Your Proof page", onBack);
  const p = { s, v, site, busy, run, bad, pic };

  if (s.at && over !== "question")
    return (
      <>
        {home}
        <Connected key={`${s.at.step}${s.at.ended ?? ""}`} {...p} start={start} at={s.at} more={more} reload={load} onDone={onBack} />
      </>
    );
  if (!s.at && !s.built && !site)
    return (
      <>
        {home}
        <Where onSite={see} />
      </>
    );
  if (!s.at && !s.built && looking && !spot) return <>{home}<Skel rows={2} line={`Looking at ${site}`} /></>;
  const made = spot?.b ?? null;
  const can = (k: string | null) => s.can.some((c) => c.key === k);
  if (over === "question" || (!s.built && ((made && !can(made)) || !s.can.length)))
    return (
      <>
        {over === "question" ? back("Your website", () => setOver("")) : home}
        <Question
          site={site}
          made={made}
          had={s.built?.key ?? s.built?.name ?? null}
          busy={!!busy}
          bad={bad}
          onNo={over || v.no.includes("site") ? undefined : onNo}
          onPick={(b) => {
            if (b && can(b)) return void start(b, site);
            void run("built", { b, site }).then((r) => r && setOver("steps"));
          }}
          can={can}
        />
      </>
    );
  if (s.built && (!s.built.can || s.built.saw || over === "steps")) {
    const steps = over === "steps" || !s.built.saw;
    return (
      <>
        {steps ? back("Your website", () => setOver("question")) : home}
        {steps ? <ByHand {...p} b={s.built} onCheck={() => void run("check").then((r) => r && setOver(""))} /> : <Result {...p} b={s.built} onSteps={() => setOver("steps")} onDone={onBack} />}
      </>
    );
  }
  /* A builder Merlin can connect. */
  const one = s.can.find((c) => c.key === (s.built?.key ?? made)) ?? s.can[0];
  return (
    <>
      {home}
      <Duo pic={pic}>
        <h1>Put case studies on your website</h1>
        <p className="prf-say">{`Merlin adds ${LINK_WORDS} to your menu.`}</p>
        {s.visits ? <p className="prf-say">Merlin also shows who visits.</p> : null}
        {came === "denied" ? <p className="prf-say">{`${one.name} is not connected.`}</p> : null}
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1 prf-go" disabled={!!busy} onClick={() => void start(one.key, site)} data-connect={one.key}>
            <BrandLogo brand={one.key as Logo} size={24} named /> {`Connect ${one.name}`}
          </button>
        </div>
        {bad}
        <div className="cst-acts">
          <button type="button" className="cst-lk" disabled={!!busy} onClick={() => void run("built", { b: one.key, site }).then((r) => r && setOver("steps"))} data-myself>
            Do it myself
          </button>
          {v.no.includes("site") ? null : (
            <button type="button" className="cst-lk gr" onClick={onNo} data-no-site>
              Not now
            </button>
          )}
        </div>
        <p className="prf-else">Built with something else?</p>
        <div className="prf-logos">
          {HAND.filter((b) => b.brand && !can(b.key)).slice(0, 6).map((b) => (
            <button key={b.key} type="button" aria-label={b.name} title={b.name} disabled={!!busy} onClick={() => void run("built", { b: b.key, site }).then((r) => r && setOver("steps"))}>
              <BLogo b={b} size={28} />
            </button>
          ))}
        </div>
        {one.key === "webflow" ? <Hidden name={one.name} /> : null}
      </Duo>
    </>
  );
}
const Hidden = ({ name }: { name: string }) => (
  <HowThis>
    <p>Merlin adds the link when your website opens.</p>
    <p>{`You won’t see it in ${name}’s editor.`}</p>
  </HowThis>
);

/* ---------- a builder Merlin connects ---------- */

interface Part {
  s: api.SiteView;
  v: api.ProofView;
  site: string;
  busy: string;
  run: Do;
  bad: ReactNode;
  pic: ReactNode;
}
const WHY: Record<NonNullable<At["why"]>, (name: string) => string> = {
  plan: (n) => `Your ${n} plan doesn’t allow this.`,
  none: () => "Merlin couldn’t find your menu.",
  full: () => "Your menu has no room for the link.",
  same: () => "Your menu has a Case studies link already.",
  error: () => "Merlin’s link didn’t work on your website.",
  role: (n) => `Your ${n} account can’t change the menu.`,
  more: (n) => `${n} changed more than Merlin asked for.`,
  added: () => "",
  there: () => "",
};
/** Everything a builder changed that Merlin did not ask for. It is refused already, and always open to read. */
const MoreCard = ({ name, more }: { name: string; more: NonNullable<At["more"]> }) => (
  <div className="prf-list pad prf-part" data-more>
    <h2>{`${name} also changed this`}</h2>
    <p>None of it was used.</p>
    {more.map((l, i) => (
      <div key={i} className="prf-copy">
        <span>
          <b>{l.add === null ? l.line : l.add ? "Added" : "Taken out"}</b>
          {l.file ? <small>{l.file}</small> : null}
          {l.add === null ? null : <code>{l.line}</code>}
        </span>
      </div>
    ))}
  </div>
);
function Connected({ s, at, site, busy, run, bad, pic: menu, reload, onDone, start, more }: Part & { start: (builder: string, at: string) => Promise<void>; more: NonNullable<At["more"]>; at: At; reload: () => Promise<api.SiteView | undefined>; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [mine, setMine] = useState(false);
  const n = at.builder.name;
  const else1 = more.length ? <MoreCard name={n} more={more} /> : null;
  const pic = else1 ?? menu;
  /* Lovable writes the change itself, for the member's credits: taking it out again is their choice too. */
  const inCode = at.asks && at.step !== "add" && at.step !== "pick" && at.step !== "hand" && !at.out;
  const off = sure && inCode ? (
    <div className="prf-list pad" role="alertdialog" aria-label={`Disconnect ${n}`}>
      <h2>Take the link out of your website too?</h2>
      <p>{credits(n)}</p>
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-primary" disabled={!!busy} onClick={() => void run("out").then((r) => r && setSure(false))} data-out>
          {busy === "out" ? `Asking ${n}` : `Ask ${n}`}
        </button>
        <button type="button" className="m-btn m-btn-secondary" disabled={!!busy} onClick={() => void run("off")} data-off-yes>
          {busy === "off" ? "Disconnecting" : "Leave the link"}
        </button>
        <button type="button" className="cst-lk gr" onClick={() => setSure(false)}>
          Keep it connected
        </button>
      </div>
    </div>
  ) : sure ? (    <div className="prf-list pad" role="alertdialog" aria-label={`Disconnect ${n}`}>
      <h2>{at.asks ? `Disconnect ${n}?` : `Disconnect ${n} and remove the link?`}</h2>
      {at.live || at.asks || at.step === "add" || at.step === "pick" || at.why === "plan" ? null : <p>{`${n} also publishes your other changes.`}</p>}
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-primary" disabled={!!busy} onClick={() => void run("off")} data-off-yes>
          {busy === "off" ? "Disconnecting" : "Disconnect"}
        </button>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => setSure(false)}>
          Keep it
        </button>
      </div>
    </div>
  ) : (
    <div className="cst-acts">
      <button type="button" className="cst-lk gr" onClick={() => setSure(true)} data-off>
        {`Disconnect ${n}`}
      </button>
    </div>
  );
  if (at.ended)
    return (
      <Duo pic={pic}>
        <h1>{sure ? `Disconnect ${n}?` : `${n} ended the connection.`}</h1>
        <p className="prf-say" data-ended={at.ended}>{at.ended === "up" ? "Your Case studies link is still on your website." : `${n} still has your Case studies link.`}</p>
        <div className="cst-acts">
          {sure ? (
            <>
              <button type="button" className="m-btn m-btn-primary" disabled={!!busy} onClick={() => void run("off")} data-off-yes>
                {busy === "off" ? "Disconnecting" : "Disconnect"}
              </button>
              <button type="button" className="m-btn m-btn-secondary" onClick={() => setSure(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void start(at.builder.key, site)} data-again>
              {busy === "start" ? `Opening ${n}` : "Connect again"}
            </button>
          )}
        </div>
        {bad}
        {sure ? null : off}
      </Duo>
    );
  const tag = <Tag>{`${n} is connected`}</Tag>;
  if (sure)
    return (
      <Duo pic={pic}>
        {tag}
        {off}
        {bad}
      </Duo>
    );
  if (at.step === "pick")
    return (
      <Duo pic={pic}>
        {tag}
        <h1>Which website is yours?</h1>
        <div className="prf-list">
          {(at.sites ?? []).map((x) => (
            <button key={x.id} type="button" className="prf-r" disabled={!!busy} onClick={() => void run("pick", { id: x.id })} data-pick={x.id}>
              <span>
                {x.name}
                <small>{plainUrl(x.url)}</small>
              </span>
              <WIc n="chev" />
            </button>
          ))}
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (at.live && at.step === "add")
    return (
      <Duo pic={pic}>
        {tag}
        <h1>{`Add ${LINK_WORDS} to your menu`}</h1>
        <p className="prf-say">The link goes live right away.</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("put")} data-add-link>
            {busy === "put" ? "Adding the link" : "Add the link"}
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (at.asks && at.step === "add")
    return (
      <Duo pic={pic}>
        {tag}
        <h1>{`Ask ${n} to add ${LINK_WORDS}`}</h1>
        <p className="prf-say">{credits(n)}</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("put")} data-ask-it>
            {busy === "put" ? `Asking ${n}` : `Ask ${n}`}
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (at.draft) return <Draft at={at} busy={busy} run={run} bad={bad} pic={pic} />;
  if (at.out)
    return (
      <Duo pic={pic}>
        {tag}
        <h1>Publish your website to take the link off.</h1>
        <p className="prf-say">{`${n} also publishes your other changes.`}</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("publish")} data-publish-site>
            {busy === "publish" ? "Publishing" : "Publish my website"}
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (((at.live && !at.opens) || at.asks) && at.step === "look")
    return (
      <Duo pic={pic}>
        <Tag>{at.asks ? "Published" : "The link is added"}</Tag>
        <h1>Merlin can’t see the link yet.</h1>
        <p className="prf-say">Your website can take a few minutes to show it.</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("check")} data-check-site>
            {busy === "check" ? "Checking" : "Check again"}
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onDone}>
            Finish later
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (at.step === "add")
    return (
      <Duo pic={pic}>
        {tag}
        <h1>{bad ? "Merlin couldn’t add the link." : `Adding ${LINK_WORDS} to your menu`}</h1>
        {bad ?? <Skel rows={1} line="Adding the link" />}
        {bad ? (
          <>
            <div className="cst-acts">
              <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("put")}>
                Try again
              </button>
            </div>
            {off}
          </>
        ) : null}
      </Duo>
    );
  if (at.old)
    return (
      <Duo pic={pic}>
        {tag}
        <h1>Your Proof page has a new address.</h1>
        <p className="prf-say">The link in your menu still opens the old one.</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("put")}>
            Update the link
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  if (at.step === "publish" && !mine)
    return (
      <Duo pic={pic}>
        {tag}
        <h1>Publish your website to show the link.</h1>
        <p className="prf-say">{`${n} also publishes your other changes.`}</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("publish")} data-publish-site>
            {busy === "publish" ? "Publishing" : "Publish my website"}
          </button>
          {at.later ? (
            <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => setMine(true)} data-i-did>
              I published it
            </button>
          ) : (
            <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={!!busy} onClick={() => void run("later").then((r) => r && onDone())} data-later>
              I’ll publish it later
            </button>
          )}
        </div>
        {bad}
        {at.asks ? null : <Hidden name={n} />}
        {off}
      </Duo>
    );
  if (at.step === "look" || at.step === "publish")
    return (
      <Duo pic={pic}>
        <Tag>{at.live ? "The link is added" : "Published"}</Tag>
        <LookFor site={site} reload={reload} />
        {off}
      </Duo>
    );
  if (at.step === "hand") {
    const same = at.why === "same";
    if (at.asks && !same)
      return (
        <Duo pic={
          <>
            {else1}
            <div className="prf-list pad prf-part">
              <h2>{`Or ask in ${n}’s chat`}</h2>
              <pre>{chatAsk({ url: s.link, line: null })}</pre>
              <div className="cst-acts">
                <CopyAsk words={chatAsk({ url: s.link, line: null })} second />
              </div>
            </div>
          </>
        }>
          <h1>{WHY[at.why ?? "none"](n)}</h1>
          <p className="prf-say">{at.why === "more" ? "Your website didn’t change." : credits(n)}</p>
          <div className="cst-acts">
            <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("put")}>
              {busy === "put" ? `Asking ${n}` : `Ask ${n} again`}
            </button>
            <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={!!busy} onClick={() => void run("check")} data-check-site>
              {busy === "check" ? "Checking" : "Check my website"}
            </button>
          </div>
          {bad}
          {off}
        </Duo>
      );
    return (
      <Duo pic={
        <div className="prf-list pad prf-part">
          <h2>{same ? "Point it at your Proof page" : "Add the menu link"}</h2>
          <Steps list={same ? ["Open your website’s menu where you edit it.", `Open the ${LINK_WORDS} link.`, "Paste the address.", "Publish your website."] : byHand(at.builder.key).menu.steps} />
          {same ? null : <Copy label="Link title" words={LINK_WORDS} said="The title is copied" />}
          <Copy label="Link" words={s.link} said="The address is copied" />
        </div>
      }>
        <h1>{WHY[at.why ?? "none"](n)}</h1>
        <p className="prf-say">{same ? "Change where it goes yourself." : "Add the link yourself."}</p>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("check")} data-check-site>
            {busy === "check" ? "Checking" : "Check my website"}
          </button>
          <a className="m-btn m-btn-secondary cst-b1" href={webPerson({ site, url: s.link, line: null })}>
            Send to my web person
          </a>
          <button type="button" className="cst-lk" disabled={!!busy} onClick={() => void run("put")}>
            {at.asks ? `Ask ${n} again` : "Let Merlin try again"}
          </button>
        </div>
        {bad}
        {off}
      </Duo>
    );
  }
  return (
    <Duo pic={at.line ? <LineCard b={at.builder} title="Show who visits" line={at.line} /> : pic}>
      {tag}
      <h1>{`${LINK_WORDS} is on your website.`}</h1>
      <Got rows={[[true, "Buyers open it from your menu"], ...(at.track ? [[true, "Merlin shows who visits your website"] as [boolean, string]] : [])]} />
      <div className="cst-acts">
        <a className="m-btn m-btn-primary cst-b1" href={at.url} target="_blank" rel="noopener">
          See it
        </a>
        <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onDone}>
          Done
        </button>
        {at.line ? (
          <button type="button" className="cst-lk" disabled={!!busy} onClick={() => void run("check")} data-check-line>
            {busy === "check" ? "Checking" : "Check Merlin’s line"}
          </button>
        ) : null}
      </div>
      {bad}
      {off}
    </Duo>
  );
}
const credits = (name: string) => `${name} uses a few of your credits.`;
/** The builder writes the change; the member reads its lines before anything of it is accepted. */
function Draft({ at, busy, run, bad, pic }: Pick<Part, "busy" | "run" | "bad" | "pic"> & { at: At }) {
  const n = at.builder.name;
  const d = at.draft!;
  const [never, setNever] = useState(false);
  const ready = !!d.lines;
  const poll = useRef(run);
  poll.current = run;
  useEffect(() => {
    if (ready) return;
    const t = window.setInterval(() => void poll.current("draft"), 4000);
    const end = window.setTimeout(() => setNever(true), 90_000);
    return () => (window.clearInterval(t), window.clearTimeout(end));
  }, [ready]);
  const no = (
    <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={busy === "accept"} onClick={() => void run("accept", { yes: false })} data-draft-no>
      {ready ? "Don’t use it" : "Stop"}
    </button>
  );
  if (!ready)
    return (
      <Duo pic={pic}>
        <h1>{`${n} is writing the change`}</h1>
        <p className="prf-say">{never ? "You can close this page and come back." : "You check it first."}</p>
        <div className="prf-gap">
          <Skel rows={1} line="Writing the change" />
        </div>
        {bad}
        <div className="cst-acts">{no}</div>
      </Duo>
    );
  return (
    <Duo pic={
      <div className="prf-list pad prf-part" data-draft-lines>
        <h2>{d.way === "out" ? "What is removed" : "What is added"}</h2>
        <Got rows={d.lines!.map((l) => [true, l.line.startsWith("<script") ? "Shows who visits your website" : `${LINK_WORDS} in your menu`])} />
        <HowThis label="See the code">
          {d.lines!.map((l) => (
            <div key={l.line} className="prf-copy">
              <span>
                <small>{l.file}</small>
                <code>{l.line}</code>
              </span>
            </div>
          ))}
        </HowThis>
      </div>
    }>
      <h1>{d.way === "out" ? "Take the link out?" : `Add ${LINK_WORDS} to your menu?`}</h1>
      <p className="prf-say">{`${n} changes only ${d.lines!.length === 1 ? "one line" : `${d.lines!.length} lines`}.`}</p>
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy} onClick={() => void run("accept", { yes: true })} data-draft-yes>
          {busy === "accept" ? "One moment" : "Use this change"}
        </button>
        {no}
      </div>
      {bad}
    </Duo>
  );
}
/** Their website opens with a code used once: the page itself says whether the link is in its menu. */
function LookFor({ site, reload }: { site: string; reload: () => Promise<api.SiteView | undefined> }) {
  const [open, setOpen] = useState("");
  const [went, setWent] = useState(0);
  const [quiet, setQuiet] = useState(false);
  const [err, setErr] = useState("");
  const code = useCallback(async () => {
    const r = await api.siteLook();
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    setOpen(r.open);
  }, []);
  useEffect(() => void code(), [code]);
  useEffect(() => {
    if (!went) return;
    setQuiet(false);
    const t = window.setInterval(() => void reload(), 2500);
    const end = window.setTimeout(() => (window.clearInterval(t), setQuiet(true), void code()), 45_000);
    return () => (window.clearInterval(t), window.clearTimeout(end));
  }, [went, reload, code]);
  return (
    <>
      <h1>{quiet ? "Merlin didn’t see the link yet." : went ? "Looking for the link" : `See ${LINK_WORDS} on your website`}</h1>
      <p className="prf-say">{quiet ? "A new page can take a few minutes to show." : `Merlin checks the menu when ${site} opens.`}</p>
      <div className="cst-acts">
        <a className="m-btn m-btn-primary cst-b1" href={open || undefined} aria-disabled={!open} target="_blank" rel="noopener" onClick={() => open && setWent((x) => x + 1)} data-see-site>
          {went ? "Open it again" : "Open my website"}
        </a>
      </div>
      {err ? (
        <p className="cst-err" role="alert">
          {err}
        </p>
      ) : null}
    </>
  );
}

/* ---------- any other website ---------- */

function Where({ onSite }: { onSite: (site: string) => Promise<string> }) {
  const [t, setT] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="prf-narrow"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void onSite(t).then((x) => (setBusy(false), setErr(x)));
      }}
      data-site-where
    >
      <h1>What is your website?</h1>
      <Field label="Its address">
        <input className="cst-in" value={t} inputMode="url" autoComplete="url" placeholder="yourcompany.com" onChange={(e) => setT(e.target.value)} />
      </Field>
      {err ? (
        <p className="cst-err" role="alert">
          {err}
        </p>
      ) : null}
      <div className="cst-acts">
        <button type="submit" className="m-btn m-btn-primary cst-b1" disabled={busy || !t.trim()}>
          {busy ? "Looking" : "Next"}
        </button>
      </div>
    </form>
  );
}
function Question({ site, made, had, busy, bad, can, onPick, onNo }: { site: string; made: string | null; had: string | null; busy: boolean; bad: ReactNode; can: (k: string | null) => boolean; onPick: (b: string | null) => void; onNo?: () => void }) {
  const first = had ?? made;
  const [on, setOn] = useState<string | null>(handOf(first)?.key ?? null);
  const [typed, setTyped] = useState(first && !handOf(first) ? first : "");
  const pick = typed.trim() ? (typedAs(typed)?.key ?? typed.trim()) : on;
  const name = handOf(pick)?.name ?? pick;
  return (
    <div data-site-question>
      <h1>What is your website built on?</h1>
      {made ? <p className="prf-say">{`${site} looks like ${handOf(made)!.name}.`}</p> : null}
      {HAND_GROUPS.map((g) => (
        <div key={g.key} role="group" aria-label={g.name}>
          <p className="prf-else">{g.name}</p>
          <div className="prf-made">
            {HAND.filter((b) => b.group === g.key).map((b) => (
              <button key={b.key} type="button" aria-pressed={pick === b.key} onClick={() => (setOn(b.key), setTyped(""))}>
                <BLogo b={b} /> {b.name}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="prf-narrow">
        <Field label="Something else">
          <input className="cst-in" value={typed} maxLength={40} placeholder="Type its name" onChange={(e) => (setTyped(e.target.value), setOn(null))} />
        </Field>
      </div>
      {bad}
      <div className="cst-acts">
        <button type="button" className="m-btn m-btn-primary cst-b1" disabled={busy || !pick} onClick={() => onPick(pick)} data-built-yes>
          {!pick ? "Pick one" : can(pick) ? `Connect ${name}` : `Yes, ${name}`}
        </button>
        <button type="button" className="cst-lk" disabled={busy} onClick={() => onPick(null)} data-built-none>
          I don’t know
        </button>
        {onNo ? (
          <button type="button" className="cst-lk gr" onClick={onNo} data-no-site>
            Not now
          </button>
        ) : null}
      </div>
    </div>
  );
}
type Built = NonNullable<api.SiteView["built"]>;
/** One alert the day Merlin can connect it. Asked once. */
function Alert({ b, busy, run }: { b: Built; busy: string; run: Do }) {
  if (!b.name || b.can || b.alert === "no") return null;
  const h = handOf(b.key);
  return (
    <section className="prf-alert" data-site-alert={b.alert ?? "ask"}>
      {h ? <BLogo b={h} /> : null}
      <h2>{b.alert ? `Merlin will alert you when ${b.name} is ready.` : `Get an alert when Merlin can connect ${b.name}?`}</h2>
      <div className="cst-acts">
        {b.alert ? (
          <button type="button" className="cst-lk" disabled={!!busy} onClick={() => void run("alert", { on: false })}>
            Turn it off
          </button>
        ) : (
          <>
            <button type="button" className="m-btn m-btn-secondary" disabled={!!busy} onClick={() => void run("alert", { on: true })} data-alert-me>
              Alert me
            </button>
            <button type="button" className="cst-lk gr" disabled={!!busy} onClick={() => void run("alert", { on: false })}>
              Not now
            </button>
          </>
        )}
      </div>
    </section>
  );
}
function LineCard({ b, n, title, line }: { b: { key: string | null }; n?: number; title: string; line: string }) {
  const h = byHand(b.key).line;
  return (
    <section className="prf-list pad prf-part" data-hand="line">
      <h2>
        {n ? <i aria-hidden="true">{n}</i> : null}
        {title}
      </h2>
      {h.cant ? (
        <p>{h.cant}</p>
      ) : (
        <>
          {h.plan ? <p>{h.plan}</p> : null}
          <Steps list={h.steps} />
          <Copy label="Merlin’s line" words={line} said="The line is copied" />
        </>
      )}
    </section>
  );
}
function MenuCard({ b, n, title, link }: { b: Built; n?: number; title: string; link: string }) {
  const m = byHand(b.key).menu;
  return (
    <section className="prf-list pad prf-part" data-hand="menu">
      <h2>
        {n ? <i aria-hidden="true">{n}</i> : null}
        {title}
      </h2>
      <Steps list={m.steps} />
      <Copy label="Link title" words={LINK_WORDS} said="The title is copied" />
      <Copy label="Link" words={link} said="The address is copied" />
      {m.help ? (
        <a className="cst-lk" href={m.help} target="_blank" rel="noopener noreferrer">
          {`${b.name}’s own help`}
        </a>
      ) : null}
    </section>
  );
}
function ByHand({ s, b, site, busy, run, bad, onCheck }: Part & { b: Built; onCheck: () => void }) {
  const h = handOf(b.key);
  const check = (first: boolean) => (
    <button type="button" className={`m-btn ${first ? "m-btn-primary" : "m-btn-secondary"} cst-b1`} disabled={!!busy || !site} onClick={onCheck} data-check-site>
      {busy === "check" ? "Checking" : "Check my website"}
    </button>
  );
  if (h?.group === "chat") {
    const ask = chatAsk({ url: s.link, line: b.line });
    return (
      <div className="prf-two wide prf-site" data-by-chat={h.key}>
        <section>
          <h1>{`Ask ${h.name} to add ${LINK_WORDS}`}</h1>
          <Steps list={["Copy the request.", `Paste it in ${h.name}’s chat.`, "Check the change it shows you.", chatPress(h.key)]} />
          <div className="cst-acts">
            <CopyAsk words={ask} />
            {check(false)}
          </div>
          {bad}
          <Alert b={b} busy={busy} run={run} />
        </section>
        <aside className="prf-list pad prf-part">
          <h2>
            <BLogo b={h} /> Your request
          </h2>
          <pre>
            {b.line ? (
              <>
                {ask.split(b.line)[0]}
                <code className="one">{b.line}</code>
                {ask.split(b.line)[1].replace(/^\n/, "")}
              </>
            ) : (
              ask
            )}
          </pre>
        </aside>
      </div>
    );
  }
  return (
    <div data-by-hand={b.key ?? "else"}>
      <h1>{`Add ${LINK_WORDS} to ${b.name ?? "your website"}`}</h1>
      <Alert b={b} busy={busy} run={run} />
      <div className={b.line ? "prf-parts" : "prf-parts one"}>
        <MenuCard b={b} n={b.line ? 1 : undefined} title="Add the menu link" link={s.link} />
        {b.line ? <LineCard b={b} n={2} title="Show who visits" line={b.line} /> : null}
      </div>
      {bad}
      <div className="cst-acts">
        {check(true)}
        <a className="m-btn m-btn-secondary cst-b1" href={webPerson({ site, url: s.link, line: b.line })}>
          Send to my web person
        </a>
      </div>
    </div>
  );
}
function CopyAsk({ words, second }: { words: string; second?: boolean }) {
  const toast = useToast();
  return (
    <button type="button" className={`m-btn ${second ? "m-btn-secondary" : "m-btn-primary"} cst-b1`} onClick={async () => ((ok) => toast(ok ? "The request is copied" : "Select the request to copy it", !ok))(await copyWords(words))} data-copy-ask>
      Copy the request
    </button>
  );
}
function Result({ s, b, site, busy, run, bad, pic, onSteps, onDone }: Part & { b: Built; onSteps: () => void; onDone: () => void }) {
  const w = b.saw!;
  const link = w.link === "yes" || w.link === "said";
  const line = !b.line || w.line !== false;
  const all = link && line;
  const again = (cls: string) => (
    <button type="button" className={`m-btn ${cls} cst-b1`} disabled={!!busy} onClick={() => void run("check")} data-check-site>
      {busy === "check" ? "Checking" : "Check again"}
    </button>
  );
  const open = (cls: string, t: string) => (
    <a className={`m-btn ${cls} cst-b1`} href={`https://${site}`} target="_blank" rel="noopener">
      {t}
    </a>
  );
  const rows: [boolean, string][] = [[link, link ? "Menu link found" : "Menu link not found"], ...(b.line ? [[line, line ? "Merlin’s line found" : "Merlin’s line not found"] as [boolean, string]] : [])];
  if (all)
    return (
      <Duo pic={pic}>
        <Tag>{w.link === "said" ? "Your website" : "Checked just now"}</Tag>
        <h1>{w.link === "said" ? `${LINK_WORDS} is in your menu.` : `${LINK_WORDS} is on your website.`}</h1>
        {w.link === "said" ? null : <Got rows={rows} />}
        <div className="cst-acts">
          {open("m-btn-primary", "See it")}
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onDone}>
            Done
          </button>
        </div>
        <Alert b={b} busy={busy} run={run} />
      </Duo>
    );
  if (w.link === "blind")
    return (
      <Duo pic={pic}>
        <h1>Merlin can’t read your menu.</h1>
        <p className="prf-say">{`Open your website and look for ${LINK_WORDS}.`}</p>
        <div className="cst-acts">
          {open("m-btn-primary", "Open my website")}
          <button type="button" className="m-btn m-btn-secondary cst-b1" disabled={!!busy} onClick={() => void run("said")} data-i-see-it>
            I see it
          </button>
          <button type="button" className="cst-lk" onClick={onSteps}>
            See the steps
          </button>
        </div>
        {bad}
      </Duo>
    );
  const n = rows.filter(([ok]) => ok).length;
  const chat = handOf(b.key)?.group === "chat";
  return (
    <div className="prf-two wide prf-site" data-site-missing={link ? "line" : "link"}>
      <section>
        {b.line ? <span className="prf-tag gold">{`${n} of 2 found`}</span> : null}
        <h1>{link ? "Merlin’s line is missing." : `${LINK_WORDS} isn’t in your menu yet.`}</h1>
        <Got rows={rows} />
        <div className="cst-acts">
          {again("m-btn-primary")}
          <button type="button" className="cst-lk" onClick={chat ? onSteps : onDone}>
            {chat ? "See the steps" : "Finish later"}
          </button>
        </div>
        {bad}
      </section>
      {link && b.line ? <LineCard b={b} title={`Add the line in ${b.name ?? "your website"}`} line={b.line} /> : <MenuCard b={b} title="Add the menu link" link={s.link} />}
    </div>
  );
}
