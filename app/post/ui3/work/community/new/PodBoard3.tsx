"use client";

/**
 * A pod's board in the look of Dec 28, 2026 (RN_COMM3): the same cards, stages and actions as pods/PodMore.tsx Board. A card
 * opens a panel with everything on it. Add a company (new, owner, Dec 28, 2026) takes any company, on Merlin or not.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlace } from "../../../../../ui/place";
import { CompanyField, type CompanyValue } from "../../../../../ui/CompanyField";
import { findCompany } from "../../../../../ui/find";
import { SITE_SHAPE, SiteAsk } from "../../../../../ui/SiteAsk";
import { sharedName } from "@/lib/clientNames";
import { hostOf } from "@/lib/companyDirectory";
import { SITE_NEEDED } from "@/lib/siteNeeded";
import { BOARD_CLOSES, BOARD_COLUMNS, BOARD_FILTERS, CARDS_FULL, count, type BoardColumn } from "@/lib/pods/core";
import type { CardView, PodPageView } from "../../../../pods/api";
import { Logo, type Go, type Run } from "../../../../pods/parts";
import { dealCompany } from "../../../../pipeline/model";
import { useApp } from "../../../../shell/pages";
import { useUi } from "../../../../ui";
import { WIc } from "../../icons";
import { Av, Menu, type MenuItem } from "../../parts";
import { Panel, num } from "./pieces3";
import { cardLine } from "./words3";

const LABELS = BOARD_COLUMNS.map((c) => c.label);
const LIST = `${LABELS.slice(1, -1).join(", ")} and ${LABELS[LABELS.length - 1]}`;
/** Cards a column shows before "See more". */
const FIRST = 3;
type Mate = PodPageView["members"][number];

export function Board3({ pod, go, run }: { pod: PodPageView; go: Go; run: Run }) {
  const [filter, setFilter] = useState(pod.board.filter);
  useEffect(() => setFilter(pod.board.filter), [pod.board.filter]);
  const [showHidden, setShowHidden] = usePlace<boolean>(`pod.hidden.${pod.id}`, false);
  const [archived, setArchived] = useState(false);
  const [how, setHow] = useState(false);
  const [open, setOpen] = usePlace<string | null>(`pod.card.${pod.id}`, null, { sheet: true, ok: (id) => !id || pod.board.cards.some((c) => c.id === id) });
  const [menu, setMenu] = useState<{ id: string; at: HTMLElement } | null>(null);
  const [wide, setWide] = useState<BoardColumn[]>([]);
  const hidden = useMemo(() => new Set(pod.board.hidden), [pod.board.hidden]);
  const seen = pod.board.cards.filter((c) => showHidden || !hidden.has(c.id));
  const is = (c: CardView, f: string) => (f === "mine" ? c.mine : f === "helping" ? c.helpingMe : true);
  const cards = seen.filter((c) => is(c, filter));
  const nHidden = pod.board.cards.filter((c) => hidden.has(c.id)).length;
  // A phone shows one stage at a time. It opens on the first stage with a card.
  const [stage, setStage] = usePlace<BoardColumn>(`pod.stage.${pod.id}`, () => BOARD_COLUMNS.find((c) => pod.board.cards.some((x) => x.column === c.key))?.key ?? BOARD_COLUMNS[0].key);
  const full = pod.board.live >= pod.board.max;
  // Every change to a card says the stage it was in on this screen, so a card a pod-mate just moved is never changed blind.
  const move = (c: CardView, to: string) => void run({ op: "move", pod: pod.id, card: c.id, column: to, from: c.column }, () => (BOARD_COLUMNS.some((x) => x.key === to) ? setStage(to as BoardColumn) : setOpen(null)));
  const plan = (c: CardView) => void run({ op: "plan", pod: pod.id, company: c.company.id }, () => go({ k: "plan", id: pod.id, co: c.company.id }));
  const hide = (c: CardView) => void run({ op: "hideCard", pod: pod.id, card: c.id, on: !hidden.has(c.id) });
  const archive = (c: CardView) => void run({ op: "archive", pod: pod.id, card: c.id, on: true, from: c.column }, () => setOpen(null));
  const help = (c: CardView) => void run({ op: "help", pod: pod.id, card: c.id, on: !c.helpingMe });
  const items = (c: CardView): MenuItem[] => {
    const next = BOARD_COLUMNS[BOARD_COLUMNS.findIndex((x) => x.key === c.column) + 1];
    return [
      ...(next ? [{ t: `Move to ${next.label}`, go: () => move(c, next.key) }] : []),
      { t: "Pick another stage", go: () => setOpen(c.id) },
      { t: "Plan account", go: () => plan(c) },
      { t: hidden.has(c.id) ? "Show it again" : "Hide for me", go: () => hide(c) },
      { t: "Archive", go: () => archive(c) },
    ];
  };
  const shown = open ? pod.board.cards.find((c) => c.id === open) ?? null : null;
  const inMenu = menu ? pod.board.cards.find((c) => c.id === menu.id) ?? null : null;
  return (
    <section aria-label="Board">
      <div className="cx3-chips cx3-bchips">
        <div role="group" aria-label="Show">
          {BOARD_FILTERS.map((x) => (
            <button key={x.key} type="button" className="cx3-ch" aria-pressed={filter === x.key} onClick={() => (setFilter(x.key), void run({ op: "filter", pod: pod.id, filter: x.key }))}>
              {x.label} <u>{num(seen.filter((c) => is(c, x.key)).length)}</u>
            </button>
          ))}
        </div>
        <div>
          {nHidden > 0 && (
            <button type="button" className="bi-lk" aria-pressed={showHidden} onClick={() => setShowHidden((x) => !x)}>{showHidden ? "Put hidden away" : `Hidden ${nHidden}`}</button>
          )}
          {pod.board.archived.length > 0 && (
            <button type="button" className="bi-lk" aria-haspopup="dialog" data-archived onClick={() => setArchived(true)}>{`Archived ${num(pod.board.archived.length)}`}</button>
          )}
          <button type="button" className="bi-lk" aria-expanded={how} aria-controls="cx3-how" onClick={() => setHow((x) => !x)}>How this works</button>
        </div>
      </div>
      <div id="cx3-how" className="bi-card bi-pd cx3-how" data-how hidden={!how}>
        {`The board uses your pipeline's stages: ${LIST}. ${LABELS[0]} is the pod's own, before anyone takes the card. ${BOARD_CLOSES.map((c) => c.label).join(" and ")} move a card to Archived. Moving a card here never changes your own pipeline. The board holds up to ${count(pod.board.max, "card", "cards")}.`}
      </div>
      {full && <p className="cx3-say">{CARDS_FULL}</p>}
      <div className="cx3-stages" role="group" aria-label="Stage">
        {BOARD_COLUMNS.map((col) => (
          <button key={col.key} type="button" className="cx3-ch" aria-pressed={stage === col.key} onClick={() => setStage(col.key)}>
            {col.label} <u>{cards.filter((c) => c.column === col.key).length}</u>
          </button>
        ))}
      </div>
      <div className="cx3-cols">
        {BOARD_COLUMNS.map((col) => {
          const all = cards.filter((c) => c.column === col.key);
          const list = wide.includes(col.key) ? all : all.slice(0, FIRST);
          return (
            <section key={col.key} className={`cx3-col${stage === col.key ? " on" : ""}`} aria-label={`${col.label}, ${count(all.length, "company", "companies")}`}>
              <h2>
                {col.label} <small>{num(all.length)}</small>
              </h2>
              {list.map((c) => (
                <Card key={c.id} c={c} pod={pod} dim={hidden.has(c.id)} onOpen={() => setOpen(c.id)} onMenu={(at) => setMenu((m) => (m ? null : { id: c.id, at }))} menuOpen={menu?.id === c.id} onHelp={() => help(c)} />
              ))}
              {all.length > list.length && (
                <button type="button" className="bi-lk cx3-colmore" onClick={() => setWide((x) => [...x, col.key])}>{`See ${all.length - list.length} more`}</button>
              )}
              {!all.length && <p className="cx3-none-here">{col.key === "won" ? "Move a company here when they sign." : "None yet"}</p>}
            </section>
          );
        })}
      </div>
      {menu && inMenu && <Menu anchor={menu.at} items={items(inMenu)} within={menu.at.closest<HTMLElement>(".cx3-cols")} onClose={() => setMenu(null)} />}
      {shown && <CardPanel c={shown} pod={pod} hidden={hidden.has(shown.id)} onClose={() => setOpen(null)} move={(to) => move(shown, to)} plan={() => plan(shown)} hide={() => hide(shown)} archive={() => archive(shown)} help={() => help(shown)} />}
      {archived && (
        <Panel label="Archived" onClose={() => setArchived(false)} head={<h2>{`${count(pod.board.archived.length, "company", "companies")} off the board`}</h2>}>
          {full && <p className="cx3-say">{CARDS_FULL}</p>}
          <ul className="cx3-rows">
            {pod.board.archived.map((c) => (
              <li key={c.id}>
                <span className="cx3-p">
                  <Logo t={c.company} />
                  <span>
                    <b>{c.company.name}</b>
                    <small>{`${c.archived?.why ?? "Archived"} by ${c.archived?.by === "You" ? "you" : c.archived?.by ?? "a pod-mate"}`}</small>
                  </span>
                </span>
                <button type="button" className="bi-btn low" disabled={full} onClick={() => void run({ op: "archive", pod: pod.id, card: c.id, on: false })}>
                  Bring back<span className="sr-only"> {c.company.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </section>
  );
}

const av = (m: Mate, s: number) => <Av key={m.id} name={m.name} id={m.id} pic={m.pic} s={s} />;
const mates = (pod: PodPageView, ids: readonly string[]) => ids.map((id) => pod.members.find((m) => m.id === id)).filter((m): m is Mate => !!m);
const HelpWords = ({ on }: { on: boolean }) =>
  on ? (
    <>
      <WIc n="check" />
      Helping
    </>
  ) : (
    <>I&apos;ll help</>
  );

function Card({ c, pod, dim, onOpen, onMenu, menuOpen, onHelp }: { c: CardView; pod: PodPageView; dim: boolean; onOpen: () => void; onMenu: (at: HTMLElement) => void; menuOpen: boolean; onHelp: () => void }) {
  const who = mates(pod, c.helping);
  const line = cardLine(c);
  const face = who.length > 2 ? who.slice(0, 1) : who;
  return (
    <article className={`bi-card cx3-bc${dim ? " dim" : ""}`} data-card-co={c.company.id}>
      <div className="cx3-bc-t">
        <Logo t={c.company} />
        {who.length > 0 && (
          <span className="cx3-stk" role="img" aria-label={`Helping: ${who.map((m) => (m.me ? "you" : m.first)).join(", ")}`}>
            {face.map((m) => av(m, 26))}
            {who.length > face.length && <small>{`+${who.length - face.length}`}</small>}
          </span>
        )}
        <button type="button" className="cx3-dots" data-card-menu aria-label={`More for ${c.company.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={(e) => onMenu(e.currentTarget)}>
          <WIc n="more" />
        </button>
      </div>
      <button type="button" className="cx3-bc-n" data-card-open aria-haspopup="dialog" onClick={onOpen}>
        {c.company.name}
      </button>
      {line && (
        <small>
          {line.said && <span className="sr-only">{line.said} </span>}
          {line.text}
        </small>
      )}
      <button type="button" className={`bi-btn${c.helpingMe ? " tint" : ""}`} aria-pressed={c.helpingMe} aria-label={`${c.helpingMe ? "Helping" : "I'll help"} with ${c.company.name}`} onClick={onHelp}>
        <HelpWords on={c.helpingMe} />
      </button>
    </article>
  );
}

function CardPanel({ c, pod, hidden, onClose, move, plan, hide, archive, help }: { c: CardView; pod: PodPageView; hidden: boolean; onClose: () => void; move: (to: string) => void; plan: () => void; hide: () => void; archive: () => void; help: () => void }) {
  const app = useApp();
  const [leaving, setLeaving] = useState(false);
  const by = pod.members.find((m) => m.id === c.byId) ?? null;
  const forWho = mates(pod, c.forIds ?? []);
  const helping = mates(pod, c.helping);
  const people = (ms: Mate[]) => (
    <span className="cx3-people">
      {ms.map((m) => (
        <span key={m.id}>
          {av(m, 26)}
          {m.me ? "You" : m.first}
        </span>
      ))}
    </span>
  );
  return (
    <Panel
      label={c.company.name}
      onClose={onClose}
      head={
        <>
          <Logo t={c.company} lg />
          <div>
            <h2>{c.company.name}</h2>
            <small>{`Added by ${c.by === "You" ? "you" : c.by}`}</small>
          </div>
        </>
      }
      foot={
        <>
          <button type="button" className={`bi-btn${c.helpingMe ? " tint" : ""}`} aria-pressed={c.helpingMe} onClick={help}>
            <HelpWords on={c.helpingMe} />
          </button>
          <button type="button" className="bi-btn lime" onClick={plan}>Plan account</button>
        </>
      }
    >
      <h3 id="cx3-stage">Stage</h3>
      <div className="cx3-seven" role="group" aria-labelledby="cx3-stage">
        {BOARD_COLUMNS.map((x) => (
          <button key={x.key} type="button" className="cx3-ch" data-stage={x.key} aria-pressed={c.column === x.key} onClick={() => c.column !== x.key && move(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      {c.note && (
        <div className="cx3-note">
          {by && av(by, 34)}
          <div>
            <b>{c.by === "You" ? "Your note" : `${c.by}'s note`}</b>
            <p>{c.note}</p>
          </div>
        </div>
      )}
      <dl className="cx3-dl">
        {forWho.length > 0 && <div><dt>For</dt><dd>{people(forWho)}</dd></div>}
        {c.fns.length > 0 && <div><dt>Function</dt><dd>{c.fns.map((f) => <span key={f} className="cx3-tag">{f}</span>)}</dd></div>}
        {c.fromInside && <div><dt>Came from</dt><dd><span className="cx3-tag g">From inside</span></dd></div>}
        <div><dt>Helping</dt><dd>{helping.length ? people(helping) : "Nobody yet"}</dd></div>
        {c.own && <div><dt>Your pipeline</dt><dd>{c.own}</dd></div>}
      </dl>
      {leaving ? (
        <div className="cx3-note cx3-leave" role="group" aria-label="Archive this card">
          <div>
            <b>Why is it leaving the board?</b>
            <div>
              {BOARD_CLOSES.map((x) => (
                <button key={x.key} type="button" className="bi-btn low" onClick={() => move(x.key)}>{x.label}</button>
              ))}
              <button type="button" className="bi-btn low" onClick={archive}>Just archive</button>
              <button type="button" className="bi-lk" onClick={() => setLeaving(false)}>Keep it</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="cx3-links">
          <button type="button" className="bi-lk" onClick={() => app.openCompany(c.company.id)}>See company</button>
          <button type="button" className="bi-lk" onClick={hide}>{hidden ? "Show it again" : "Hide for me"}</button>
          <button type="button" className="bi-lk cx3-red" onClick={() => setLeaving(true)}>Archive</button>
        </div>
      )}
    </Panel>
  );
}

/* ---------- Add a company ---------- */

/**
 * Any company goes on the pod's board: typed or picked, by name or website. One Merlin doesn't have is added the way Add a
 * company adds one. A person's name or a number is on no list, so its website is asked for. One still locked for the member goes on without its name. Under it, the pod's
 * closest companies that are not on the board, a tap each.
 */
export function AddCompany({ pod, run, onClose }: { pod: PodPageView; run: Run; onClose: () => void }) {
  const app = useApp();
  const ui = useUi();
  const [value, setValue] = useState<CompanyValue | null>(null);
  const [got, setGot] = useState<{ id: string | null; locked: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);
  const site = useRef("");
  const known = useMemo(() => app.infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain })), [app.infos]);
  const full = pod.board.live >= pod.board.max;
  const on = useMemo(() => new Set(pod.board.cards.map((c) => c.company.id)), [pod.board.cards]);
  const near = pod.targets.filter((t) => t.level !== "none" && !t.board && !on.has(t.id)).slice(0, 6);
  const choose = async (v: CompanyValue | null) => {
    const n = ++seq.current;
    setValue(v);
    setGot(null);
    setErr(null);
    site.current = "";
    if (!v) return;
    const mine = dealCompany(app.infos, v);
    if (mine) return setGot({ id: mine.c.id, locked: false });
    const f = await findCompany(v.website ?? v.name);
    if (n !== seq.current) return;
    if (f?.error) return setErr(f.error);
    const r = f?.recs[0] ?? null;
    setGot({ id: r?.id ?? v.id ?? null, locked: !!r?.hidden });
  };
  const asks = !!value && !!got && !got.id && !sharedName(value.name, value.website);
  const put = (id: string) => run({ op: "card", pod: pod.id, company: id });
  const add = async () => {
    if (!value) return setErr("Type a company's name or its website first.");
    if (busy) return;
    if (!got) return void choose(value);
    const website = (asks ? hostOf(site.current) : null) ?? value.website;
    if (!got.id && !sharedName(value.name, website)) return setErr(site.current.trim() && !hostOf(site.current) ? SITE_SHAPE : SITE_NEEDED);
    setBusy(true);
    setErr(null);
    let id = got.id;
    if (!id) {
      const a = await ui.act({ type: "add", company: value.name, website: website ?? undefined }, { quiet: true, silentError: true });
      id = a.ok ? ((a as { id?: string }).id ?? null) : null;
      if (!id) return (setBusy(false), setErr(a.ok ? "Merlin couldn't add that company. Check its name, then try again." : a.message));
      setGot({ id, locked: false });
    }
    const r = await put(id);
    setBusy(false);
    if (r) onClose();
    else setErr("The company wasn't added. Try again.");
  };
  return (
    <Panel
      label="Add a company"
      onClose={onClose}
      head={<h2>Add a company</h2>}
      foot={
        <button type="button" className="bi-btn lime" data-add-go disabled={full} aria-busy={busy || (!!value && !got && !err)} onClick={() => void add()}>
          {busy ? "Adding" : "Add to board"}
        </button>
      }
    >
      <h3 id="cx3-addco">The company&apos;s name or website</h3>
      <CompanyField value={value} known={known} label="The company's name or website" autoFocus onChange={(v) => void choose(v)} />
      {asks && <SiteAsk key={value.name} name={value.name} onSave={(w) => choose({ name: value.name, website: w })} onDraft={(t) => ((site.current = t), setErr(null))} />}
      {full && <p className="cx3-say">{CARDS_FULL}</p>}
      {got?.locked && <p className="cx3-small">This company shows on the board without its name until you open it.</p>}
      {err && <p className="cx3-err" role="alert">{err}</p>}
      {near.length > 0 && !full && (
        <>
          <h3>Companies your pod knows</h3>
          <ul className="cx3-rows">
            {near.map((t) => (
              <li key={t.id}>
                <span className="cx3-p">
                  <Logo t={t} />
                  <span>
                    <b>{t.name}</b>
                    <small>{t.line}</small>
                  </span>
                </span>
                <button type="button" className="bi-btn low" data-add-co={t.id} onClick={() => void put(t.id)}>
                  Add<span className="sr-only"> {t.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
