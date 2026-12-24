"use client";

/**
 * The ways in: upload the SOWs, ask Claude or ChatGPT, or add existing clients by hand. Then "What does each client pay you?",
 * the list of clients Merlin already knows of, and one short form after another until the money shows.
 *
 * A client is taken as typed: a name or a website in any form, whether or not the company is on Merlin.
 */
import { useEffect, useRef, useState } from "react";
import type { ClientView, Suggestion, TermInput } from "@/lib/moneyTypes";
import { CompanyField } from "../../../../ui/CompanyField";
import { useToast } from "../../../../ui/shared";
import { copyText } from "../../../hooks";
import { useAppMaybe } from "../../../shell/pages";
import { Who } from "./Client";
import { useMo } from "./nav";
import { B, Back, Card, Choices, Lab, Logo, Low } from "./parts";
import { SOW_FILES, addFiles, useSow } from "./sowStore";
import { loadMoney } from "./store";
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
  const { sow, app } = page.start.ways;
  // One way in is no choice: the list itself.
  if (!sow && !app) return <Add first={first} />;
  return (
    <div>
      {first ? tabs : <Back to={backTo} onClick={back} />}
      <h1 className="mo-h1" tabIndex={-1}>
        {first ? page.start.title : "Add a client."}
      </h1>
      <div className="mo-ways">
        {sow && (
          <label className="mo-way go">
            <Ic d="M12 16V4M7 9l5-5 5 5M4 20h16" />
            <span>
              <b>Upload your SOWs</b>
              <small>PDF or Word</small>
            </span>
            <input type="file" className="mo-file" aria-label="Upload your SOWs" accept={SOW_FILES} multiple onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ""), go({ k: "sow" }))} />
          </label>
        )}
        {app && (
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
  const app = useAppMaybe();
  const known = (app?.infos ?? []).filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain }));
  const list = page.needPay;
  const one = list[0];
  return (
    <div className="mo-narrow">
      {first ? tabs : <Back to={backTo} onClick={back} />}
      <h1 className="mo-h1" tabIndex={-1}>
        {first && page.empty ? page.start.title : "Add your existing clients."}
      </h1>
      {list.length > 0 && (
        <Card>
          <h2 className="mo-h2">What does each client pay you?</h2>
          <ul className="mo-list">
            {list.map((s, i) => (
              <li key={s.id}>
                <button type="button" className="mo-cl" data-need={s.id} onClick={() => go({ k: "pay", ids: [...list.slice(i), ...list.slice(0, i)].map((x) => x.id), n: 0 })}>
                  <Logo f={s.face} />
                  <span className="n">
                    <b>{s.face.name}</b>
                    {s.line && <small>{s.line}</small>}
                  </span>
                  <span className="v need">Add pay</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mo-find">
        <CompanyField
          value={null}
          known={known}
          label="Add another client"
          placeholder={list.length ? "Add another client, name or website" : "Client's name or website"}
          autoFocus={!list.length}
          onChange={(v) => {
            if (!v) return;
            void act({ op: "addClients", clients: [{ name: v.name, ...(v.website ? { site: v.website } : {}), ...(v.id ? { company: v.id } : {}) }] }, { quiet: true });
          }}
        />
      </div>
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
      op={(t) => (s.client ? { op: "setTerm", client: s.id, set: t } : { op: "addClient", suggestion: s.id, term: t })}
      save={last ? "Show my money" : "Save, next client"}
      onSave={(op) => {
        if (op) void act(op, { quiet: true });
        next();
      }}
      foot={
        <div className="mo-links row center">
          {!last && (
            <button type="button" className="mo-link" onClick={next}>
              Skip for now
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
            Not a client now
          </button>
        </div>
      }
    />
  );
}
const fromClient = (c: ClientView | undefined): Suggestion | null => (c ? { id: c.id, client: true, from: "list", face: c.face, line: null, term: null, shared: false } : null);

/** One agreement on file, changed; or another one added. */
export function Terms({ id, term }: { id: string; term: string | null }) {
  const { page, back, backTo, act } = useMo();
  const x = page.clients.find((c) => c.id === id);
  const was = term ? x?.terms.find((t) => t.id === term) : null;
  const live = (x?.terms ?? []).filter((t) => !t.past);
  const [draft, setDraft] = useState<TermInput | null>(null);
  if (!x || (term && !was)) return <Back to={backTo} onClick={back} />;
  const add = (replaces: boolean) => {
    if (!draft) return;
    setDraft(null);
    back();
    void act({ op: "addTerm", client: id, set: draft, ...(replaces && live.length ? { replaces: live[live.length - 1].id } : {}) });
  };
  return (
    <>
      <TermForm
        face={x.face}
        title={was ? `What does ${x.face.name} pay you?` : "What is the new agreement?"}
        start={was ? was.value : null}
        edit={!!was}
        started={!was}
        today={page.today}
        back={back}
        backTo={backTo}
        op={(t) => (was ? { op: "setTerm", client: id, term: was.id, set: t } : { op: "addTerm", client: id, set: t })}
        save={was ? "Save changes" : "Save agreement"}
        onSave={(op) => {
          if (op?.op === "addTerm" && live.length) return setDraft(op.set);
          back();
          if (op) void act(op);
        }}
        top={was ? undefined : <Who x={x} />}
        foot={
          was && x.terms.length > 1 ? (
            <div className="mo-links row">
              <button type="button" className="mo-link" onClick={() => (back(), void act({ op: "dropTerm", client: id, term: was.id }))}>
                Remove this agreement
              </button>
            </div>
          ) : undefined
        }
      />
      {draft && (
        <Low title="Does this replace the first one?" onClose={() => setDraft(null)}>
          <Choices
            label="Replace it or keep both"
            items={[
              { k: "yes", label: "Yes, replace it" },
              { k: "no", label: "No, keep both" },
            ]}
            on={undefined}
            set={(k) => add(k === "yes")}
          />
        </Low>
      )}
    </>
  );
}

/** "Which one has your SOWs?" The member's own Claude or ChatGPT finds them and sends the clients here to be checked. */
export function Ask() {
  const { back, backTo, swap } = useMo();
  const toast = useToast();
  const { state } = useSow(true);
  const [on, setOn] = useState<"claude" | "chatgpt">("claude");
  const name = on === "claude" ? "Claude" : "ChatGPT";
  const say = state?.say?.[on];
  const words = say?.words ?? "Find my signed SOWs and add my clients to Merlin.";
  const asked = useRef(false);
  const copy = async () => {
    // The page opens in the same tap: a browser stops one that opens later.
    const open = say?.open;
    if (open) window.open(open, "_blank", "noopener");
    asked.current = true;
    const ok = await copyText(words);
    toast(ok ? `Copied. Paste it in ${name}.` : "Copy didn't work. Type the words in yourself.", !ok);
  };
  return (
    <div className="mo-narrow">
      <Back to={backTo} onClick={back} />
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
      <section className="mo-card mo-move">
        <Lab>Say this to {name}</Lab>
        <h2 className="mo-h2">{words}</h2>
        <div className="mo-acts">
          <B go onClick={() => void copy()}>
            Copy and open {name}
          </B>
        </div>
      </section>
      {state?.found ? (
        <section className="mo-card mo-move" role="status">
          <Lab>From {name}</Lab>
          <h2 className="mo-h2">{state.found.replace(/ Check (?:them|the terms)\.$/, "")}</h2>
          <div className="mo-acts">
            <B go onClick={() => void loadMoney(true).then(() => swap({ k: "sow" }))}>
              Check them
            </B>
          </div>
        </section>
      ) : (
        <Card>
          <h2 className="mo-h2">You check each client before Merlin saves it.</h2>
        </Card>
      )}
    </div>
  );
}
