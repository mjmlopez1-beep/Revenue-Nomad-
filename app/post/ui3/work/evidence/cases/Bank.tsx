"use client";
/**
 * Evidence Bank with the two-page case studies (RN_CASES). Empty: one start screen with the ways in, the member's own Claude or
 * ChatGPT, 6 questions, or the reviews on their Revenue Nomad profile when they have one. Then a picture of each case study with what happened to it last, what is left to finish, and the past
 * clients with none. Free makes one, through the questions. The member's own page: clients show by name here.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toTop, usePlace } from "../../../../../ui/place";
import { useToast } from "../../../../../ui/shared";
import * as evidence from "../../../../evidence/api";
import { backToProposal, evidenceHandoff, onOpenEvidence, takeEvidenceSeat } from "../../../../evidence/open";
import type { LinkView } from "@/lib/caseShare/types";
import type { App } from "../../../../../onboard/connectApps";
import { WIc } from "../../icons";
import { Failed, More, Skel, type MenuItem } from "../../parts";
import * as api from "./api";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { AppButtons, BuildWith, Got, asked, landed } from "./BuildWith";
import { Check } from "./Check";
import { EXAMPLE } from "./example";
import { Flow, type Seed } from "./Flow";
import { HID, hidden, ASK, DETAIL, docOf, gapSteps, lineOf, nameOf, type StepKey } from "./model";
import { Ready, useApprove } from "./Ready";
import type { PaperPart } from "../../../../../c/Paper";
import { RN_SIGNUP } from "@/lib/rnlink/model";
import { CONNECT_WORDS } from "@/lib/visitors/words";
import { Shot } from "./Shot";
import { LinkFor, Note, PlanCard, UseIt } from "./Use";
import { BankFiles, BankMade, BankWay, useBankDrive } from "../../../../gdrive/BankDrive";
import * as proof from "../proof/api";
import { CompanyCard } from "../proof/Company";
import { MenuEdit } from "../proof/Menu";
import { Leads } from "../proof/Leads";
import { Look } from "../proof/Look";
import { OwnAddress } from "../proof/Own";
import { Edit, Numbers } from "../proof/Proof";
import { Address, Public, Start } from "../proof/Public";
import { Live, Site, type Came } from "../proof/Site";
import { onOpenReader, takeReader } from "../../../../evidence/openReader";
import * as evb from "../bank2/api";
import { BankHome, None, SharePanel } from "../bank2/slot";
import { openedAddress, takeOpenedLead, takeOpenedSite, useAppMaybe } from "../../../../shell/pages";
import "./cases.css";
import "../proof/proof.css";

type Scr = { k: "home" } | { k: "live" } | { k: "site"; came: Came } | { k: "made"; ids: string[] } | { k: "build"; app: App } | { k: "check"; id: string; part?: PaperPart } | { k: "ready" | "use" | "link"; id: string } | { k: "note"; id: string; link: LinkView; /** From a reader (RN_EVBANK): Back is Evidence Bank, and `swap` picks another case study first. */ from?: true; swap?: boolean } | { k: "public"; id: string } | { k: "company"; then: Scr } | { k: "start"; name: string | null } | { k: "proof" | "proofEdit" | "menu" | "own" } | { k: "leads"; lead: string | null };
/** The screens of one case study that a member comes back to. */
const KEPT = ["check", "ready", "use"];
interface Asking {
  id: string | null;
  steps: StepKey[];
  seed?: Seed;
  app?: string;
  then: "ready" | "check";
  back?: string | null;
}

export function CaseBank() {
  const toast = useToast();
  const [v, setV] = useState<api.CasesView | null>(null);
  const [err, setErr] = useState("");
  const [now, setScr] = useState<Scr>({ k: "home" });
  /** Which case study was on screen, so a reload or Back from another page finds it: "ready:<id>". Half-made ones are not kept. */
  const [kept, setKept] = usePlace<string>("cases.at", "");
  const [flow, setFlow] = useState<Asking | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api.list();
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    setV(r);
  }, []);
  useEffect(() => void load(), [load]);
  /* Their public pages (RN_CASE_PAGES): asked for only when they are on. */
  const [web, setWeb] = useState<proof.ProofView | null>(null);
  const noHome = () => void proof.no("home").then((r) => !proof.failed(r) && setWeb(r));
  const noSite = () => void proof.no("site").then((r) => !proof.failed(r) && setWeb(r));
  const pages = !!v?.pages;
  const loadWeb = useCallback(async () => {
    const r = await proof.view();
    if (!proof.failed(r)) setWeb(r);
  }, []);
  useEffect(() => void (pages && loadWeb()), [pages, loadWeb]);
  const go = (x: Scr) => {
    setScr(x);
    setAdding(false);
    setKept(KEPT.includes(x.k) && "id" in x ? `${x.k}:${x.id}` : "");
    toTop();
  };
  const put = (r: api.CaseRow) => setV((x) => (x ? { ...x, cases: x.cases.some((y) => y.id === r.id) ? x.cases.map((y) => (y.id === r.id ? r : y)) : [r, ...x.cases] } : x));
  const me = useAppMaybe()?.me;
  const gd = useBankDrive(!!me?.gdrive, v, put, toast);
  /* Evidence Bank's results and the Share panel (RN_EVBANK, ../bank2). */
  const results = !!me?.evbank;
  const [sharing, setSharing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [shared, setShared] = useState(0);
  const toUse = (id: string) => (results ? setSharing(id) : go({ k: "use", id }));
  const row = (id: string) => v?.cases.find((x) => x.id === id) ?? null;

  /** Free holds one: a second start goes back to the first. */
  const full = !!v && v.can === "one" && v.cases.length > 0;
  const ask = (seed?: Seed, back?: string | null) => setFlow({ id: null, steps: ASK, seed, then: "ready", back });
  const finish = (r: api.CaseRow) => setFlow({ id: r.id, steps: r.c.page.at || !r.gaps.length ? ASK : gapSteps(r.gaps), then: "ready" });
  const gaps = (r: api.CaseRow) => setFlow({ id: r.id, steps: gapSteps(r.gaps), app: r.from ?? undefined, then: r.at === "check" ? "check" : "ready" });
  const openRow = (r: api.CaseRow) => (r.at === "ready" ? go({ k: "ready", id: r.id }) : r.at === "check" ? (r.gaps.length ? gaps(r) : r.blank?.part === "result" ? setFlow({ id: r.id, steps: ["result"], then: "check" }) : go({ k: "check", id: r.id })) : finish(r));

  /* Opened at one reader of a private link: the note to them, or what they read. */
  const toReader = () => {
    const at = results ? takeReader(openedAddress()) : null;
    if (!at) return false;
    void evb.link(at.id).then((l) => {
      if ("error" in l) return toast(l.error, true);
      go(at.follow ? { k: "note", id: l.caseId, link: l, from: true, ...(at.another ? { swap: true } : {}) } : { k: "link", id: l.caseId });
    });
    return true;
  };
  useEffect(() => onOpenReader(() => void toReader()), [results]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Opened from a seat, or from a proposal that has no case study yet. */
  const came = useRef(false);
  const seatAt = useCallback((x: api.CasesView, seat: string | null) => {
    if (!seat) return;
    const cl = x.clients.find((y) => y.seatId === seat);
    const had = cl?.caseId ? x.cases.find((y) => y.id === cl.caseId) : undefined;
    if (had) return had.locked ? undefined : openRow(had);
    if (x.can === "one" && x.cases.length) return;
    ask({ seatId: seat });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!v || came.current) return;
    came.current = true;
    if (toReader()) return;
    const lead = v.pages ? takeOpenedLead() : null;
    if (lead) return go({ k: "leads", lead: lead === "1" ? null : lead });
    const site = v.pages ? takeOpenedSite() : null;
    if (site) return go({ k: "site", came: site });
    const h = evidenceHandoff();
    if (h && !h.opened && !(v.can === "one" && v.cases.length)) {
      h.opened = true;
      return ask({ name: h.client, problem: h.problem, scope: h.scope, role: h.role }, h.back);
    }
    const seat = takeEvidenceSeat();
    const [k, id] = kept.split(":");
    if (!seat && KEPT.includes(k) && v.cases.some((x) => x.id === id && !x.locked)) return setScr({ k: k as "ready" | "use" | "check", id });
    seatAt(v, seat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  useEffect(() => onOpenEvidence((seat) => v && seatAt(v, seat)), [v, seatAt]);

  /* Their Revenue Nomad profile: looked for once when Merlin has not yet, and read only when they tap. */
  const lookedRn = useRef(false);
  useEffect(() => {
    if (!v?.rnAsk || lookedRn.current) return;
    lookedRn.current = true;
    void api.lookRn().then((found) => (found ? load() : undefined));
  }, [v, load]);
  const [reading, setReading] = useState(false);
  const [noRn, setNoRn] = useState(false);
  const fromRn = async () => {
    if (reading) return;
    setReading(true);
    const r = await api.reviews();
    if (api.failed(r)) toast(r.error, true);
    else {
      await load();
      if (r.none) setNoRn(true);
      else if (r.ids.length) go({ k: "made", ids: r.ids });
      else if (r.line) toast(r.line);
    }
    setReading(false);
  };

  if (err && !v) return <Failed what="Your case studies didn’t load" error={err} retry={() => void load()} />;
  if (!v) return <Skel />;

  const home = () => (go({ k: "home" }), void load(), pages && void loadWeb());
  /** Their company is asked for once, before the first public page. */
  const seePage = (id: string) => go(web && !web.company && !Object.keys(web.pages).length ? { k: "company", then: { k: "public", id } } : { k: "public", id });
  const openProof = () => go({ k: web?.home?.on && web.seen ? "proof" : "proofEdit" });
  const back = (t: string, to: () => void) => (
    <button type="button" className="cst-lk cst-back" onClick={to}>
      <WIc n="back" /> {t}
    </button>
  );
  const over = flow ? (
    <Flow
      key={`${flow.id ?? "new"}:${flow.steps.join()}`}
      view={v}
      row={flow.id ? row(flow.id) : null}
      steps={flow.steps}
      seed={flow.seed}
      app={flow.app}
      side={flow.steps === DETAIL ? 2 : 1}
      last={flow.steps === ASK ? "Make the page" : flow.steps === DETAIL ? "Finish the page" : "See the page"}
      onRow={put}
      onClose={() => (setFlow(null), void load())}
      onDone={(r) => {
        put(r);
        const { back, then } = flow;
        setFlow(null);
        if (back) return backToProposal(back, { id: r.id, title: docOf(r.c, v.me).head });
        go({ k: r.at === "ready" ? "ready" : then === "ready" && r.at === "going" ? "check" : then, id: r.id });
        void load();
      }}
    />
  ) : null;

  const at = "id" in now ? row(now.id) : null;
  // A blank came to light in a case that was in use: nothing of it goes anywhere, and the member is on that line.
  const scr: Scr = at?.blank && at.at !== "ready" && ["ready", "use", "link", "note", "public"].includes(now.k) ? ({ k: "check", id: at.id } as const) : now;
  let body: React.ReactNode;
  if (scr.k === "leads") body = <Leads id={scr.lead} me={v.me.name} onOpen={(lead) => go({ k: "leads", lead })} onBack={home} onCount={() => void loadWeb()} />;
  else if (web && scr.k === "company")
    body = (
      <>
        {back("Evidence Bank", home)}
        <CompanyCard v={web} cases={v.cases} me={v.me} onSaved={(x) => (setWeb(x), toast(x.company?.solo ? "Your pages use your own name" : "Your company is on every page"), go(scr.then))} onLater={() => go(scr.then)} />
      </>
    );
  else if (web && scr.k === "start") body = <Start name={scr.name} onView={setWeb} onLater={() => (noHome(), home())} onDone={(x) => go({ k: x.site ? "live" : "proofEdit" })} />;
  else if (web?.home && scr.k === "live")
    body = (
      <>
        {back("Evidence Bank", home)}
        <Live v={web} onSite={() => go({ k: "site", came: null })} onNo={() => noSite()} onEdit={() => go({ k: "proofEdit" })} />
      </>
    );
  else if (web?.home?.on && web.site && scr.k === "site") body = <Site v={web} came={scr.came} onChange={() => void loadWeb()} onBack={openProof} onNo={() => (noSite(), openProof())} />;
  else if (scr.k === "site" && !web) body = <Skel />;
  else if (web?.home && scr.k === "proof")
    body = (
      <>
        {back("Evidence Bank", home)}
        <Numbers v={web} onView={setWeb} cases={v.cases} onEdit={() => go({ k: "proofEdit" })} onLeads={() => go({ k: "leads", lead: null })} onSite={() => go({ k: "site", came: null })} />
      </>
    );
  else if (web?.home && web.menu && scr.k === "menu")
    body = (
      <>
        {back("Your Proof page", () => go({ k: "proofEdit" }))}
        <MenuEdit v={web} onView={setWeb} onDone={() => go({ k: "proofEdit" })} />
      </>
    );
  else if (web?.home && web.own && scr.k === "own")
    body = (
      <>
        {back("Your Proof page", () => go({ k: "proofEdit" }))}
        <OwnAddress site={web.company?.site || web.guess} onLive={() => void proof.view().then((r) => (proof.failed(r) ? undefined : setWeb(r)))} onDone={() => go({ k: "proofEdit" })} />
      </>
    );
  else if (web?.home && scr.k === "proofEdit")
    body = (
      <>
        {back(web.home.on && web.seen ? "Your Proof page" : "Evidence Bank", web.home.on && web.seen ? () => go({ k: "proof" }) : home)}
        <Edit v={web} view={v} onView={setWeb} onCase={(id) => go({ k: "public", id })} onCompany={() => go({ k: "company", then: { k: "proofEdit" } })} onDown={home} onMenu={() => go({ k: "menu" })} onOwn={() => go({ k: "own" })} onSite={() => go({ k: "site", came: null })} />
      </>
    );
  else if (scr.k === "public" && at) {
    const id = at.id;
    body = web ? (
      <>
        {back("Share", () => go({ k: "use", id }))}
        <Public key={id} row={at} view={v} v={web} onView={setWeb} onFirst={() => go({ k: "start", name: nameOf(at.c) })} onCompany={() => go({ k: "company", then: { k: "public", id } })} onHome={openProof} />
      </>
    ) : (
      <Skel />
    );
  } else if (scr.k === "build")
    body = <BuildWith key={scr.app} app={scr.app} view={v} reload={load} onBack={home} onApp={(app) => go({ k: "build", app })} onQuestions={() => (home(), ask())} onCheck={(r) => go({ k: r.at === "ready" ? "ready" : "check", id: r.id })} onGaps={gaps} />;
  else if (scr.k === "made") {
    const got = scr.ids.map(row).filter((r): r is api.CaseRow => !!r);
    body = (
      <div data-made-rn>
        <button type="button" className="cst-lk cst-back" onClick={home}>
          <WIc n="back" /> Evidence Bank
        </button>
        <h1>{`${got.length} case ${got.length === 1 ? "study" : "studies"} from your Revenue Nomad profile`}</h1>
        <p className="cst-sub">{got.length === 1 ? "Only you can see it until you share it" : "Only you can see them until you share one"}</p>
        <div className="cst-tiles">
          {got.map((r) => (
            <Got key={r.id} r={r} me={v.me} done="Ready to use" onOpen={() => (r.gaps.length && r.at !== "ready" ? gaps(r) : go({ k: r.at === "ready" ? "ready" : "check", id: r.id }))} />
          ))}
        </div>
      </div>
    );
  } else if ((scr.k === "note" || scr.k === "check" || scr.k === "ready" || scr.k === "use" || scr.k === "link") && at) {
    const up = scr.k === "note" ? (scr.from ? null : ({ k: "link", id: at.id } as const)) : scr.k === "link" ? ({ k: "use", id: at.id } as const) : null;
    body = (
      <>
        <button type="button" className="cst-lk cst-back" onClick={() => (up ? go(up) : home())}>
          <WIc n="back" /> {scr.k === "note" && !scr.from ? "The link" : scr.k === "link" ? "Share" : "Evidence Bank"}
        </button>
        {scr.k === "note" ? (
          <Note key={scr.link.id} row={at} link={scr.link} view={v} swapping={scr.swap} />
        ) : scr.k === "check" ? (
          <Check key={`${at.id}:${scr.part ?? ""}`} row={at} view={v} first={scr.part} onRow={put} onDone={(r) => go({ k: "ready", id: r.id })} />
        ) : scr.k === "ready" ? (
          <Ready key={at.id} row={at} view={v} onRow={put} onUse={() => toUse(at.id)} onChange={() => go({ k: "check", id: at.id })} onHead={() => go({ k: "check", id: at.id, part: "head" })} onDetail={() => setFlow({ id: at.id, steps: DETAIL, then: "ready" })} />
        ) : scr.k === "use" ? (
          <UseIt row={at} view={v} web={web ? { on: !!web.pages[at.id]?.on, go: () => seePage(at.id) } : undefined} onRow={put} onLink={() => go({ k: "link", id: at.id })} />
        ) : (
          <LinkFor row={at} view={v} onRow={() => void load()} onBooking={(booking, email) => setV({ ...v, booking, me: { ...v.me, email } })} onNote={(link) => go({ k: "note", id: at.id, link })} />
        )}
      </>
    );
  } else if (gd.made) body = <BankMade rows={gd.made.map(row).filter((r): r is api.CaseRow => !!r)} side={<ExampleFig />} onOpen={openRow} onBack={() => (gd.done(), void load())} />;
  else if (gd.items.length) body = <BankFiles d={gd} side={<ExampleFig />} onQuestions={() => (gd.done(), ask())} />;
  else if (results && (!v.cases.length || adding)) body = <None v={v} gd={gd} ask={ask} build={(app) => go({ k: "build", app })} fromRn={fromRn} reading={reading} noRn={noRn} onBack={adding && v.cases.length ? () => (setAdding(false), toTop()) : undefined} />;
  else if (results)
    body = (
      <BankHome
        v={v}
        tick={shared}
        on={{ open: openRow, share: setSharing, use: (id) => go({ k: "use", id }), links: (id) => go({ k: "link", id }), add: () => (setAdding(true), toTop()), put, reload: load }}
        more={web ? <ProofTop quiet v={web} onNo={noHome} ready={v.cases.find((r) => r.at === "ready" && !r.locked)?.id ?? null} onProof={openProof} onStart={() => go({ k: "start", name: null })} onLeads={(lead) => go({ k: "leads", lead })} onCase={seePage} /> : null}
      />
    );
  else body = <Home files={gd.on ? <BankWay d={gd} /> : null} v={v} top={web ? <ProofTop v={web} onNo={noHome} ready={v.cases.find((r) => r.at === "ready" && !r.locked)?.id ?? null} onProof={openProof} onStart={() => go({ k: "start", name: null })} onLeads={(lead) => go({ k: "leads", lead })} onCase={seePage} /> : null} full={full} sure={sure} setSure={setSure} ask={() => ask()} go={go} onRow={put} openRow={openRow} finish={finish} reload={load} say={toast} fromRn={() => void fromRn()} reading={reading} noRn={noRn} />;
  return (
    <div className="cst">
      {body}
      {over}
      {sharing && row(sharing) ? (
        <SharePanel row={row(sharing)!} view={v} web={web ? { on: !!web.pages[sharing]?.on, go: () => seePage(sharing) } : undefined} onClose={() => setSharing(null)} onMore={() => go({ k: "use", id: sharing })} onShared={() => (setShared((n) => n + 1), void load())} />
      ) : null}
    </div>
  );
}

/** Over the case studies: a message that waits, then the Proof page or the way to one. */
function ProofTop({ quiet, v, onNo, ready, onProof, onStart, onLeads, onCase }: { /** The messages are on the page already (RN_EVBANK). */ quiet?: boolean; v: proof.ProofView; onNo: () => void; ready: string | null; onProof: () => void; onStart: () => void; onLeads: (id: string | null) => void; onCase: (id: string) => void }) {
  const up = Object.values(v.pages).some((p) => p.on && !p.waits);
  return (
    <>
      {v.leads?.open && !quiet ? (
        <section className="prf-next" data-new-leads>
          <div>
            <span className="prf-tag">New lead</span>
            <h2>{v.leads.open === 1 ? "1 person wants to talk to you." : `${v.leads.open} people want to talk to you.`}</h2>
          </div>
          <button type="button" className="m-btn m-btn-primary cst-b1" onClick={() => onLeads(null)}>
            Open your leads
          </button>
        </section>
      ) : null}
      {!v.home?.on && !v.home?.held && (up || ready) && !v.no.includes("home") ? (
        <section className="prf-next prf-offer" data-proof-top>
          <div>
            <span className="prf-tag soft">Your Proof page</span>
            <h2>{up ? "Put your public case studies on one page." : "Put your case studies on the web."}</h2>
            <div className="cst-acts">
              <button type="button" className="m-btn m-btn-primary cst-b1" onClick={up ? onStart : () => onCase(ready!)} data-open-proof>
                {up ? "Start your Proof page" : "See the page"}
              </button>
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onNo} data-no-home>
                Not now
              </button>
            </div>
          </div>
          <Look ask={up ? {} : { caseId: ready! }} h={0.62} label="Your page" />
        </section>
      ) : v.home?.on || v.home?.held || v.leads?.n ? (
        <section className="prf-next" data-proof-top>
          <div>
            <span className="prf-tag soft">Your Proof page</span>
            {v.home?.on ? <Address url={v.home.url} on says="Public" /> : <h2>{v.home?.held ? "Merlin took your Proof page down after a report." : "Messages from your pages"}</h2>}
          </div>
          <div className="cst-acts">
            {v.leads?.n && !v.leads.open ? (
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={() => onLeads(null)}>
                Your leads
              </button>
            ) : null}
            {!v.home?.on ? null : (
              <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onProof} data-open-proof>
                Open your Proof page
              </button>
            )}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** The clients on their profile with no case study, in a line. */
const onProfile = (n: string[]) => (n.length === 1 ? `${n[0]} is on your profile` : n.length === 2 ? `${n[0]} and ${n[1]} are on your profile` : `${n[0]} and ${n.length - 1} more clients are on your profile`);

const ExampleFig = () => (
  <figure className="cst-ex">
    <Shot d={EXAMPLE} label="An example case study" />
  </figure>
);

function Home({ files, v, top, full, sure, setSure, ask, go, onRow, openRow, finish, reload, say, fromRn, reading, noRn }: { onRow: (r: api.CaseRow) => void; files: React.ReactNode; noRn: boolean; fromRn: () => void; reading: boolean; v: api.CasesView; /** Their Proof page and new messages. */ top: React.ReactNode; full: boolean; sure: string | null; setSure: (x: string | null) => void; ask: () => void; go: (x: Scr) => void; openRow: (r: api.CaseRow) => void; finish: (r: api.CaseRow) => void; reload: () => Promise<unknown>; say: (t: string, bad?: boolean) => void }) {
  const [adding, setAdding] = useState(false);
  const ok = useApprove(onRow);
  const free = v.can === "one";
  const waiting = asked.get();
  const got = waiting ? landed(v, waiting).filter((r) => r.at !== "ready").length : 0;
  const build = (app: App) => go({ k: "build", app });
  const known = !!useAppMaybe()?.me.rnKnown;
  const rn = noRn ? (
    <section className="cst-card" data-way="no-profile" role="status">
      <span className="cst-tab">Revenue Nomad</span>
      <div>
        <h2 className="cst-big">{known ? CONNECT_WORDS.other : "No Revenue Nomad profile uses this email"}</h2>
        <p>{known ? CONNECT_WORDS.same(v.signIn).replace(", then connect.", ", then try again.") : v.signIn}</p>
        <a className="m-btn m-btn-secondary cst-b1 full" href={known ? "https://www.revenuenomad.com" : RN_SIGNUP} target="_blank" rel="noopener noreferrer">
          <BrandLogo brand="revenue-nomad" size={24} named /> {known ? CONNECT_WORDS.open : "Create a profile"}
        </a>
      </div>
    </section>
  ) : v.rn ? (
    <section className="cst-card" data-way="reviews">
      <span className="cst-tab">{v.rn.reviews ? `${v.rn.reviews} ${v.rn.reviews === 1 ? "review" : "reviews"}` : "One tap"}</span>
      <div>
        <h2 className="cst-big">{v.rn.reviews === null || v.rn.reviews ? "Use my Revenue Nomad reviews" : "Use my Revenue Nomad profile"}</h2>
        {v.rn.clients.length ? <p>{onProfile(v.rn.clients)}</p> : null}
        <button type="button" className="m-btn m-btn-secondary cst-b1 full" disabled={reading} onClick={fromRn} data-reviews>
          <BrandLogo brand="revenue-nomad" size={24} named /> {reading ? "Reading your profile" : "Build from my profile"}
        </button>
      </div>
    </section>
  ) : null;
  const ways = (
    <div className="cst-ways">
      {files}
      {free ? null : (
        <section className="cst-card" data-way="app">
          <span className="cst-tab green">{files ? "Claude or ChatGPT" : "From work you already have"}</span>
          <div>
            <h2 className="cst-big">{files ? "Build it from your past work" : "Claude or ChatGPT builds it from your past work"}</h2>
            <AppButtons go={build} cls="full" />
          </div>
        </section>
      )}
      <section className="cst-card" data-way="questions">
        <span className="cst-tab">About 2 minutes</span>
        <div>
          <h2 className="cst-big">Answer 6 questions and Merlin designs it</h2>
          <button type="button" className={`m-btn ${free ? "m-btn-primary" : "m-btn-secondary"} cst-b1 full`} onClick={ask} data-questions>
            Start the questions
          </button>
        </div>
      </section>
      {rn}
      {free ? <PlanCard line="Claude or ChatGPT can build your case studies on Pro" /> : null}
    </div>
  );
  if (!v.cases.length || adding)
    return (
      <div data-start>
        {adding ? (
          <button type="button" className="cst-lk cst-back" onClick={() => setAdding(false)}>
            <WIc n="back" /> Evidence Bank
          </button>
        ) : null}
        <h1>{v.cases.length ? "Build your next case study" : "Build your first case study"}</h1>
        <div className="cst-st">
          {ways}
          <ExampleFig />
        </div>
      </div>
    );
  const drop = async (r: api.CaseRow) => {
    setSure(null);
    const x = await api.remove(r.id);
    if (api.failed(x)) return say(x.error, true);
    await reload();
    say(`${nameOf(r.c)} is removed`);
  };
  const card = async (r: api.CaseRow) => {
    const x = await evidence.card(r.id, !r.card);
    if (evidence.failed(x)) return say(x.error, true);
    await reload();
    say(r.card ? "Taken off your Fractionals card" : "Your Fractionals card shows it");
  };
  const going = v.cases.filter((r) => r.at === "going" && !r.locked);
  const done = v.cases.filter((r) => r.at !== "going" || r.locked);
  const left = v.clients.filter((x) => !x.caseId);
  const side = going.length || (left.length && !free) || got || full || v.rn || noRn;
  return (
    <div data-bank>
      <div className="cst-hd">
        <h1>Evidence Bank</h1>
        {full ? null : v.cases.length >= v.limit ? (
          <p className="cst-sub">{`Evidence Bank holds ${v.limit} case studies`}</p>
        ) : (
          <button type="button" className="m-btn m-btn-primary cst-b1" onClick={() => setAdding(true)}>
            <WIc n="plus" /> New case study
          </button>
        )}
      </div>
      {top}
      <div className={side ? "cst-bk" : ""}>
        <div className={`cst-tiles${side ? " two" : ""}`}>
          {done.map((r) => {
            const menu: MenuItem[] = [
              ...(r.at === "ready" && !free ? [{ t: r.card ? "Take it off my card" : "Show on my Fractionals card", go: () => void card(r) }] : []),
              { t: "Remove it", danger: true, go: () => setSure(r.id) },
            ];
            return (
              <article key={r.id} className="cst-tile" data-case={nameOf(r.c)}>
                <button type="button" className="cst-pic" aria-label={`Open ${nameOf(r.c)}`} disabled={r.locked} onClick={() => openRow(r)}>
                  <Shot d={docOf(r.c, v.me)} h={0.86} />
                </button>
                <div>
                  <h2>{nameOf(r.c)}</h2>
                  {hidden(r.c) ? <p className="cst-hid">{HID}</p> : null}
                  <p>{r.locked ? "Pro opens this one" : r.at === "check" ? (r.gaps.length ? `${r.gaps.length} ${r.gaps.length === 1 ? "part is" : "parts are"} missing` : r.blank ? "One line is not finished" : "Check it before you use it") : lineOf(r)}</p>
                  {sure === r.id ? (
                    <div className="cst-acts" role="alertdialog" aria-label={`Remove ${nameOf(r.c)}`}>
                      <button type="button" className="m-btn m-btn-primary" onClick={() => void drop(r)}>
                        Remove it
                      </button>
                      <button type="button" className="m-btn m-btn-secondary" onClick={() => setSure(null)}>
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <div className="cst-acts">
                      {r.locked ? null : r.at === "check" ? (
                        <button type="button" className="m-btn m-btn-primary" onClick={() => openRow(r)}>
                          {r.gaps.length ? "Fill it in" : r.blank ? "Finish this line" : "Check it"}
                        </button>
                      ) : (
                        <>
                          {r.approved ? (
                            <button type="button" className="m-btn m-btn-primary" onClick={() => go({ k: "use", id: r.id })}>
                              Share
                            </button>
                          ) : (
                            <button type="button" className="m-btn m-btn-primary" disabled={ok.busy} onClick={() => void ok.approve(r.id)}>
                              Approve it
                            </button>
                          )}
                          <button type="button" className="m-btn m-btn-secondary" onClick={() => openRow(r)}>
                            Change it
                          </button>
                        </>
                      )}
                      <More label={`More for ${nameOf(r.c)}`} items={menu} />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {side ? (
          <aside>
            {got && waiting ? (
              <section className="cst-card" data-landed>
                <span className="cst-tab">New</span>
                <div>
                  <h2>{got === 1 ? "A new case study is ready to check" : `${got} new case studies are ready to check`}</h2>
                  <button type="button" className="m-btn m-btn-primary" onClick={() => build(waiting.app)}>
                    See {got === 1 ? "it" : "them"}
                  </button>
                </div>
              </section>
            ) : null}
            {going.map((r) => {
              const n = r.c.page.at ? 7 - r.c.page.at + 1 : r.gaps.length || 7;
              return (
                <section key={r.id} className="cst-card" data-finish={nameOf(r.c)}>
                  <span className="cst-tab gold">To finish</span>
                  <div>
                    <h2>{`${nameOf(r.c)} has ${n} ${n === 1 ? "question" : "questions"} left`}</h2>
                    <div className="cst-pg" aria-hidden="true">
                      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                        <i key={i} className={i <= 7 - n ? "on" : ""} />
                      ))}
                    </div>
                    <div className="cst-acts">
                      <button type="button" className="m-btn m-btn-primary" onClick={() => finish(r)}>
                        Finish it
                      </button>
                      <button type="button" className="m-btn m-btn-secondary" onClick={() => (sure === r.id ? void drop(r) : setSure(r.id))}>
                        {sure === r.id ? "Yes, remove it" : "Remove it"}
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
            {rn}
            {full && v.plan ? <PlanCard line={v.plan.line.replace(/\.$/, "")} /> : null}
            {left.length && !free ? (
              <section className="cst-card" data-left>
                <span className="cst-tab">Past clients</span>
                <div>
                  <h2>{left.length === 1 ? `${left[0].name} has no case study yet` : `${left.length} past clients have no case study yet`}</h2>
                  <AppButtons go={build} cls="full quiet" />
                </div>
              </section>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
