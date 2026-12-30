"use client";
/** Their website's own menu on their Proof page: which links show, and where each one leads. Nothing changes for buyers before "Save the menu". */
import { useCallback, useEffect, useRef, useState } from "react";
import { MENU_LIMITS, linkOf, oursAt, type MenuLink } from "@/lib/proof/menu";
import { LINK_WORDS } from "@/lib/site/menuScript";
import { useToast } from "../../../../../ui/shared";
import { Skel, Switch } from "../../parts";
import { Field } from "../cases/Fields";
import * as api from "./api";
import { Look } from "./Look";
import { plainUrl } from "./Public";

export function MenuEdit({ v, onView, onDone }: { v: api.ProofView; onView: (v: api.ProofView) => void; onDone: () => void }) {
  const toast = useToast();
  const [links, setLinks] = useState<MenuLink[] | null>(v.menu?.links ?? null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  /** The one being changed; one past the end is new. */
  const [at, setAt] = useState<number | null>(null);
  const [form, setForm] = useState({ t: "", u: "" });
  const read = useCallback(async () => {
    setBusy("read");
    setErr("");
    const r = await api.menuRead();
    setBusy("");
    if (api.failed(r)) return setErr(r.error), setLinks((x) => x ?? []);
    if (!r.links.length) setErr("Merlin couldn’t read your menu.");
    setLinks((x) => (r.links.length ? r.links : (x ?? [])));
  }, []);
  const once = useRef(false);
  useEffect(() => {
    if (once.current || links) return;
    once.current = true;
    void read();
  }, [links, read]);
  if (!links) return <Skel rows={3} line="Reading your menu" />;

  const open = (i: number) => {
    setErr("");
    setAt(i);
    setForm(links[i] ? { t: links[i].t, u: plainUrl(links[i].u) } : { t: "", u: "" });
  };
  const keep = () => {
    const x = linkOf({ ...form, on: links[at!]?.on ?? true });
    if (!x) return setErr(form.t.trim() ? "Enter an address like yourcompany.com/about." : "Add a title for the link.");
    setErr("");
    setLinks(at! < links.length ? links.map((y, k) => (k === at ? x : y)) : [...links, x]);
    setAt(null);
  };
  const save = async () => {
    setBusy("save");
    setErr("");
    const r = await api.menuSave(links);
    setBusy("");
    if (api.failed(r)) return setErr(r.error);
    onView(r);
    toast("Your menu is on your Proof page");
    onDone();
  };
  const on = links.filter((x) => x.on);
  const place = oursAt(on);
  /* Case studies sits among the links that show. */
  const before = on[place] ? links.indexOf(on[place]) : links.length;
  const form1 = (
    <form
      className="prf-r prf-mform"
      onSubmit={(e) => {
        e.preventDefault();
        keep();
      }}
    >
      <Field label="Title">
        <input className="cst-in" autoFocus value={form.t} maxLength={MENU_LIMITS.words} onChange={(e) => setForm({ ...form, t: e.target.value })} />
      </Field>
      <Field label="Address">
        <input className="cst-in" value={form.u} maxLength={MENU_LIMITS.url} placeholder="yourcompany.com/about" onChange={(e) => setForm({ ...form, u: e.target.value })} />
      </Field>
      <div className="cst-acts">
        <button type="submit" className="m-btn m-btn-secondary">
          Keep this link
        </button>
        <button type="button" className="cst-lk gr" onClick={() => (setAt(null), setErr(""))}>
          Cancel
        </button>
      </div>
    </form>
  );
  const ours = (
    <div key="ours" className="prf-r">
      <span>{LINK_WORDS}</span>
      <em>This page</em>
    </div>
  );
  return (
    <div className="prf-two wide" data-menu-edit>
      <section>
        <h1>Your website’s menu</h1>
        <p className="prf-say">Buyers see the same menu on your Proof page.</p>
        <div className="prf-list">
          {links.flatMap((x, i) => [
            ...(i === before ? [ours] : []),
            at === i ? (
              <div key={i}>{form1}</div>
            ) : (
              <div key={i} className="prf-r" data-menu-link={x.t}>
                <span>
                  {x.t}
                  <small>{plainUrl(x.u)}</small>
                </span>
                <button type="button" className="cst-lk" aria-label={`Edit ${x.t}`} onClick={() => open(i)}>
                  Edit
                </button>
                <Switch on={x.on} set={(y) => setLinks(links.map((z, k) => (k === i ? { ...z, on: y } : z)))} label={`Show ${x.t}`} />
              </div>
            ),
          ])}
          {before === links.length ? ours : null}
          {at === links.length ? form1 : null}
        </div>
        {links.length < MENU_LIMITS.links && at === null ? (
          <div className="cst-acts">
            <button type="button" className="cst-lk" onClick={() => open(links.length)} data-menu-add>
              Add a link
            </button>
          </div>
        ) : null}
        {links.length >= MENU_LIMITS.links ? <p>This menu is full at {MENU_LIMITS.links} links.</p> : null}
        {err ? (
          <p className="cst-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" disabled={!!busy || at !== null} onClick={() => void save()} data-menu-save>
            {busy === "save" ? "Saving" : "Save the menu"}
          </button>
          <button type="button" className="cst-lk gr" disabled={!!busy || at !== null} onClick={() => void read()} data-menu-read>
            {busy === "read" ? "Reading your website" : "Read my website again"}
          </button>
        </div>
      </section>
      <aside>
        <p>What buyers see</p>
        <Look ask={{ menu: links }} h={1.1} label="Your Proof page" />
      </aside>
    </div>
  );
}
