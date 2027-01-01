"use client";

/**
 * The ways in: upload the SOWs, ask Claude or ChatGPT, or add existing clients by hand. Then "What do you earn from each client?",
 * the list of clients Merlin already knows of, and one short form after another until the money shows.
 *
 * A client is taken as typed: a name or a website in any form, whether or not the company is on Merlin.
 */
import { useEffect, useState } from "react";
import type { ClientView, MoneyOp, Suggestion, TermField, TermInput } from "@/lib/moneyTypes";
import { ASK, BUILD } from "@/lib/moneyWords";
import type { CompanyValue } from "../../../../ui/CompanyField";
import { useToast } from "../../../../ui/shared";
import { copyText } from "../../../hooks";
import { openSettings } from "../../../settings/at";
import { useAppMaybe } from "../../../shell/pages";
import { Who } from "./Client";
import { Found } from "./Home";
import { useMo } from "./nav";
import { B, Back, Card, ClientField, FreshSite, Instead, Lab, Logo, fresh, placeAt, replacesOf, useThere } from "./parts";
import { SOW_FILES, addFiles, useSow } from "./sowStore";
import { loadMoney, onList } from "./store";
import { TermForm } from "./TermForm";

const Ic = ({ d, children }: { d?: string; children?: React.ReactNode }) => (
  <span className="ic">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d && <path d={d} />}
      {children}
    </svg>
  </span>
);

/** "See which month your income drops." `first`: Money itself, with its tabs, while nothing is on file. */
export function Ways({ first }: { first?: boolean }) {
  const { page, tabs, go, back, backTo } = useMo();
  const { sow, app, build } = page.start.ways;
  // Known by the time "Ask Claude or ChatGPT" is tapped: which of them is connected.
  useSow(app && "once");
  // One way in is no choice: the list itself.
  if (!sow && !app && !build) return <Add first={first} />;
  const found = page.drafts.length > 0;
  return (
    <div>
      {first ? tabs : <Back to={backTo} onClick={back} />}
      <h1 className="mo-h1" tabIndex={-1}>
        {first ? page.start.title : "Add a client."}
      </h1>
      <Found />
      <div className="mo-ways">
        {sow && (
          <label className={`mo-way${found ? "" : " go"}`}>
            <Ic d="M12 16V4M7 9l5-5 5 5M4 20h16" />
            <span>
              <b>Upload your SOWs</b>
              <small>PDF or Word</small>
            </span>
            <input type="file" className="mo-file" aria-label="Upload your SOWs" accept={SOW_FILES} multiple onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""), go({ k: "sow" }))} />
          </label>
        )}
        {build && (
          <button type="button" className="mo-way" data-way="build" onClick={() => go({ k: "build" })}>
            <span className="mo-duo" aria-hidden="true">
              <img src="/brands/claude.png" alt="" />
              <img src="/brands/chatgpt.png" alt="" />
            </span>
            <span>
              <b>{BUILD.title}</b>
              <small>You check every row</small>
            </span>
          </button>
        )}
        {app && !build && (
          <button type="button" className="mo-way" data-way="ask" onClick={() => go({ k: "ask" })}>
            <span className="mo-duo" aria-hidden="true">
              <img src="/brands/claude.png" alt="" />
              <img src="/brands/chatgpt.png" alt="" />
            </span>
            <span>
              <b>Ask Claude or ChatGPT</b>
              <small>If your SOWs are there</small>
            </span>
          </button>
        )}
        <button type="button" className={`mo-way${sow ? "" : " go"}`} data-way="add" onClick={() => go({ k: "add" })}>
          <Ic>
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M19 8v6M16 11h6" />
          </Ic>
          <span>
            <b>Add your existing clients</b>
            {page.start.already && <small>{page.start.already}</small>}
          </span>
        </button>
      </div>
      <p className="mo-foot">{page.start.private}</p>
    </div>
  );
}

/** "Add your existing clients.": who is known of, and a box for anyone else. */
export function Add({ first }: { first?: boolean }) {
  const { page, tabs, go, back, backTo, act } = useMo();
  const list = page.needPay;
  const one = list[0];
  /** The one added last, while its website is asked for. */
  const [named, setNamed] = useState("");
  const added = named && fresh.has(named) ? [...list.filter((x) => x.client), ...page.clients].find((x) => !x.face.site && x.face.name.toLowerCase() === named) : undefined;
  return (
    <div className="mo-narrow">
      {first ? tabs : <Back to={backTo} onClick={back} />}
      <h1 className="mo-h1" tabIndex={-1}>
        {first && page.empty ? page.start.title : "Add your existing clients."}
      </h1>
      {list.length > 0 && (
        <Card>
          <h2 className="mo-h2">What do you earn from each client?</h2>
          <ul className="mo-list">
            {list.map((s, i) => (
              <li key={s.id}>
                <button type="button" className="mo-cl" data-need={s.id} onClick={() => go({ k: "pay", ids: [...list.slice(i), ...list.slice(0, i)].map((x) => x.id), n: 0 })}>
                  <Logo f={s.face} />
                  <span className="n">
                    <b>{s.face.name}</b>
                    {s.line && <small>{s.line}</small>}
                  </span>
                  <span className="v need">Add price</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ClientField
        value={null}
        label="Add another client"
        placeholder={list.length ? "Client name or website" : undefined}
        autoFocus={!list.length}
        onChange={(v) => {
          if (!v) return;
          const op: MoneyOp = { op: "addClients", clients: [{ name: v.name, ...(v.website ? { site: v.website } : {}), ...(v.id ? { company: v.id } : {}) }] };
          // On the list with pay, or gone: this is their next agreement.
          const had = onList(op);
          if (had && [...page.clients, ...page.past].some((c) => c.id === had && c.pay)) return go({ k: "terms", id: had, term: null });
          if (!had && !v.website && !v.id) (fresh.add(v.name.toLowerCase()), setNamed(v.name.toLowerCase()));
          void act(op, { quiet: !had });
        }}
      />
      {added && (
        <Card label={`Website of ${added.face.name}`}>
          <h2 className="mo-h2">{added.face.name} is on your list.</h2>
          <FreshSite f={added.face} client={added.id} />
        </Card>
      )}
      {one && (
        <B go full onClick={() => go({ k: "pay", ids: list.map((x) => x.id), n: 0 })}>
          Start with {one.face.short}
        </B>
      )}
      <p className="mo-foot">{page.start.private}</p>
    </div>
  );
}

/** One client's pay, in a line of them: "Client 1 of 3". */
export function Pay({ ids, n }: { ids: string[]; n: number }) {
  const { page, back, backTo, swap, home, act } = useMo();
  // Kept as it was when this screen opened: once saved, the page no longer lists it.
  const [s] = useState<Suggestion | null>(() => page.needPay.find((x) => x.id === ids[n]) ?? fromClient(page.clients.find((x) => x.id === ids[n])));
  /** A won deal with a client on the list: on top of what they pay now, not in place of it. */
  const [extra, setExtra] = useState(false);
  const instead = replacesOf(s);
  const last = n >= ids.length - 1;
  const next = () => (last ? home() : swap({ k: "pay", ids, n: n + 1 }));
  useEffect(() => {
    if (!s) next();
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  return (
    <TermForm
      face={s.face}
      over={ids.length > 1 ? `Client ${n + 1} of ${ids.length}` : null}
      start={s.term}
      shared={s.shared}
      today={page.today}
      back={back}
      backTo={backTo}
      op={(t) => (s.client ? { op: "setTerm", client: s.id, set: t } : { op: "addClient", suggestion: s.id, term: t, ...(instead && extra && t.kind !== "project" ? { extra: true } : {}) })}
      last={(t) => instead && t.kind !== "project" && <Instead words={instead} extra={extra} set={setExtra} />}
      save={last ? ASK.done : ASK.saveNext}
      onSave={(op) => {
        if (op) void act(op, { quiet: true, adds: true });
        next();
      }}
      foot={(keep) => (
        <div className="mo-links row center">
          {!last && (
            <button
              type="button"
              className="mo-link"
              onClick={() =>
                keep((op) => {
                  if (op) void act(op, { quiet: true });
                  home();
                })
              }
            >
              {ASK.done}
            </button>
          )}
          <button
            type="button"
            className="mo-link"
            onClick={() => {
              void act(s.client ? { op: "removeClient", client: s.id } : { op: "notClient", suggestion: s.id });
              next();
            }}
          >
            Remove
          </button>
        </div>
      )}
    />
  );
}
const fromClient = (c: ClientView | undefined): Suggestion | null => (c ? { id: c.id, client: true, from: "list", face: c.face, line: null, term: null, shared: false } : null);

/** One agreement on file, changed; or another one added. */
export function Terms({ id, term, at }: { id: string; term: string | null; at?: TermField }) {
  const { page, back, backTo, act } = useMo();
  const x = page.clients.find((c) => c.id === id) ?? page.past.find((c) => c.id === id);
  const was = term ? x?.terms.find((t) => t.id === term) : null;
  /** Work on top of what they pay now, not in place of it. */
  const [extra, setExtra] = useState(false);
  const instead = was ? null : replacesOf(x);
  // Typed wrong, or no website for the logo: fixed with the rest.
  const [who, setWho] = useState<CompanyValue | null>(x ? { name: x.face.name, website: x.face.site } : null);
  /** The box for it is open, over the questions. */
  const [renaming, setRenaming] = useState(false);
  const there = !!x && (!term || !!was);
  useThere(there, back);
  if (!there) return <Back to={backTo} onClick={back} />;
  return (
    <TermForm
      face={x.face}
      title={was ? `What do you earn from ${x.face.name}?` : "What's the new contract?"}
      start={was ? was.value : null}
      edit={!!was}
      at={at}
      cursor
      started={!was}
      today={page.today}
      back={back}
      backTo={backTo}
      op={(t) => (was ? { op: "setTerm", client: id, term: was.id, set: t } : { op: "addTerm", client: id, set: t, ...(instead && extra && t.kind !== "project" ? { extra: true } : {}) })}
      save={was ? "Save changes" : "Save contract"}
      onSave={(op) => {
        back();
        const other = was && who && (who.name !== x.face.name || (who.website && who.website !== x.face.site));
        if (other) void act({ op: "rename", client: id, name: who.name, ...(who.website ? { site: who.website } : {}) }, { quiet: !!op });
        if (op) void act(op);
      }}
      {...(was ? (renaming ? { top: <ClientField label="Client" value={who} onChange={setWho} autoFocus /> } : {}) : { who: <Who x={x} /> })}
      last={(t) => instead && t.kind !== "project" && <Instead words={instead} extra={extra} set={setExtra} />}
      foot={
        was ? (
          <div className="mo-links row center">
            {!renaming && (
              <button type="button" className="mo-link" onClick={() => (setRenaming(true), placeAt())}>
                Change company
              </button>
            )}
            {x.terms.length > 1 && (
              <button type="button" className="mo-link" onClick={() => (back(), void act({ op: "dropTerm", client: id, term: was.id }))}>
                Remove this contract
              </button>
            )}
          </div>
        ) : undefined
      }
    />
  );
}

/** "Which one has your SOWs?" The member's own Claude or ChatGPT finds them and sends the clients here to be checked. */
export function Ask() {
  const { back, backTo, swap } = useMo();
  const app = useAppMaybe();
  const toast = useToast();
  const { state } = useSow("poll");
  const [picked, setOn] = useState<"claude" | "chatgpt" | null>(null);
  // The one that is connected, until the member says.
  const on = picked ?? (state?.say.chatgpt.connected && !state.say.claude.connected ? "chatgpt" : "claude");
  const name = on === "claude" ? "Claude" : "ChatGPT";
  const say = state?.say?.[on];
  const words = say?.words ?? "Find my signed SOWs in my files and add my clients to Merlin.";
  const first = say?.connected === false;
  const copy = async () => {
    // The page opens in the same tap: a browser stops one that opens later.
    const open = say?.open;
    if (open) window.open(open, "_blank", "noopener");
    const ok = await copyText(words);
    toast(ok ? `Copied. Paste it in ${name}.` : "Copy didn't work. Select the text and copy it.", !ok);
  };
  const found = state?.found;
  return (
    <div className="mo-narrow">
      <Back to={backTo} onClick={back} />
      {/* Clients that wait to be checked are the next thing to do. */}
      {found && (
        <section className="mo-card mo-move" role="status" style={{ margin: "0 0 20px" }}>
          <Lab hot>From your SOWs</Lab>
          <h2 className="mo-h2">{found}</h2>
          <div className="mo-acts">
            <B go onClick={() => void loadMoney(true).then(() => swap({ k: "sow" }))}>
              Check them
            </B>
          </div>
        </section>
      )}
      <h1 className="mo-h1" tabIndex={-1}>
        Which one has your SOWs?
      </h1>
      <div className="mo-pick2" role="group" aria-label="Which one has your SOWs?">
        {(["claude", "chatgpt"] as const).map((k) => (
          <button key={k} type="button" data-app={k} aria-pressed={on === k} onClick={() => setOn(k)}>
            <img src={`/brands/${k}.png`} alt="" />
            {k === "claude" ? "Claude" : "ChatGPT"}
          </button>
        ))}
      </div>
      {first && (
        <section className="mo-card mo-move" data-connect={on}>
          <Lab hot>Step 1 of 2</Lab>
          <h2 className="mo-h2">{name} can&apos;t reach Merlin yet.</h2>
          <div className="mo-acts">
            <B go={!found} onClick={() => app && openSettings(app.openPage, "conn", on)}>
              Connect {name}
            </B>
          </div>
        </section>
      )}
      <section className="mo-card mo-move">
        <Lab>Say this to {name}</Lab>
        <h2 className="mo-h2">{words}</h2>
        <div className="mo-acts">
          <B go={!first && !found} onClick={() => void copy()}>
            Copy and open {name}
          </B>
        </div>
      </section>
      {!found && (
        <Card>
          <h2 className="mo-h2">You check each client before Merlin saves it.</h2>
        </Card>
      )}
    </div>
  );
}
