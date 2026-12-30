"use client";
/**
 * Your picture (Settings, Profile and card): pick an avatar, upload a headshot, or use your
 * company's logo, and remove it (app/api/picture, lib/picture.ts). Each choice saves at once.
 * Other members see it on your card, in messages and on your seats; a headshot or a logo only
 * where your name shows.
 */
import { Lane, NOT_SAVED, useOver } from "../../ui/instant";
import { useEffect, useRef, useState } from "react";
import { AV_COUNT, type Pic } from "@/lib/avatar";
import { Avatar } from "../../ui/Avatar";
import { useApp } from "../shell/pages";

type Tab = "avatar" | "photo" | "logo";
interface View {
  pic: Pic;
  kind: "default" | "set" | "photo" | "logo";
  logoOf?: string;
  cos: { id: string; name: string; now: boolean }[];
}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_MAX = 2 * 1024 * 1024;

const call = async (method: string, body?: BodyInit, headers?: Record<string, string>, leaving = false): Promise<View> => {
  const r = await fetch("/api/picture", { method, body, headers: { accept: "application/json", ...headers }, cache: "no-store", ...(leaving ? { keepalive: true } : {}) });
  const j = (await r.json().catch(() => null)) as (View & { error?: string }) | null;
  if (!r.ok || !j || j.error) throw new Error(j?.error || "That didn't go through. Try again.");
  return j;
};

type Shown = { pic: Pic | null; kind: View["kind"] };
const avatarLane = new Lane<Shown>("avatar", "Your picture");
export function PicturePicker({ say }: { say: (t: string, err?: boolean) => void }) {
  const c = useApp();
  const me = c.me;
  const [view, setView] = useState<View | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    call("GET")
      .then((v) => live && setView(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // An avatar tapped shows as picked at once (app/ui/instant.ts).
  const { pic, kind } = useOver(avatarLane, { pic: view?.pic ?? me.picture ?? null, kind: view?.kind ?? "default" } as Shown);
  const run = async (f: () => Promise<View>, done: string) => {
    setBusy(true);
    setErr(null);
    try {
      const v = await f();
      setView(v);
      await c.refresh();
      say(done);
    } catch (e) {
      const m = e instanceof Error ? e.message : "That didn't go through. Try again.";
      setErr(m);
      say(m, true);
    } finally {
      setBusy(false);
    }
  };
  const pick = async (n: number) => {
    setErr(null);
    const put = (leaving: boolean) => call("PUT", JSON.stringify({ avatar: n }), { "content-type": "application/json" }, leaving).then((v) => ({ ok: true, message: "", land: () => (setView(v), void c.refresh()) }), (e: unknown) => ({ ok: false, message: e instanceof Error ? e.message : NOT_SAVED }));
    const r = await avatarLane.tap({ key: "avatar", show: () => ({ kind: "set", pic: { n } }) as Shown, save: put });
    if (r.overtaken) return;
    if (!r.ok) setErr(r.message);
    say(r.ok ? "Your avatar is up to date." : r.message, !r.ok);
  };
  const logo = (id: string) => run(() => call("PUT", JSON.stringify({ logo: id }), { "content-type": "application/json" }), "Your picture is now your company's logo.");
  const remove = () => run(() => call("DELETE"), "You're back to your avatar.");
  const upload = (f: File | undefined) => {
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) return setErr("Use a JPG, PNG or WebP photo.");
    if (f.size > PHOTO_MAX) return setErr("That photo is over 2 MB. Pick a smaller one.");
    void run(() => call("POST", f, { "content-type": f.type, "x-merlin-upload": "1" }), "Your picture is now your headshot.");
  };

  const now = kind === "photo" ? "Your headshot" : kind === "logo" ? `${view?.logoOf ?? "Your company"}'s logo` : "Your avatar";
  return (
    <section className="st-pic" aria-labelledby="st-pic-h">
      <div className="st-pic-top">
        <Avatar className="st-pic-now" name={me.name} id={me.id} pic={pic} s={64} label="" />
        <div className="st-pic-t">
          <h3 id="st-pic-h" className="st-field-l">
            Your picture
          </h3>
          <span className="st-field-h">{now}. Members see it on your card, in messages and on your seats. A photo or logo shows only where your name shows.</span>
        </div>
      </div>
      <div className="st-pic-tabs" role="group" aria-label="Choose your picture">
        <button type="button" className={`st-pic-tab${tab === "avatar" ? " on" : ""}`} aria-expanded={tab === "avatar"} onClick={() => (setErr(null), setTab(tab === "avatar" ? null : "avatar"))}>
          Pick an avatar
        </button>
        <button type="button" className={`st-pic-tab${tab === "photo" ? " on" : ""}`} aria-expanded={tab === "photo"} onClick={() => (setErr(null), setTab(tab === "photo" ? null : "photo"))}>
          Upload a headshot
        </button>
        <button type="button" className={`st-pic-tab${tab === "logo" ? " on" : ""}`} aria-expanded={tab === "logo"} onClick={() => (setErr(null), setTab(tab === "logo" ? null : "logo"))}>
          Use your company&apos;s logo
        </button>
      </div>
      {tab === "avatar" && (
        <div className="st-pic-pane">
          <span className="st-field-h">Tap one to use it.</span>
          <div className="st-pic-grid" role="radiogroup" aria-label="Avatars">
            {Array.from({ length: AV_COUNT }, (_, n) => {
              const on = (kind === "set" || kind === "default") && pic?.n === n;
              return (
                <button key={n} type="button" role="radio" aria-checked={on} aria-label={`Avatar ${n + 1}`} className={`st-pic-opt${on ? " on" : ""}`} onClick={() => void pick(n)}>
                  <Avatar name="" pic={{ n }} s={48} label="" />
                </button>
              );
            })}
          </div>
        </div>
      )}
      {tab === "photo" && (
        <div className="st-pic-pane">
          <span className="st-field-h">Your headshot (JPG, PNG or WebP), under 2 MB. Merlin crops it to a square.</span>
          <input ref={file} type="file" accept={PHOTO_TYPES.join(",")} className="st-pic-file" aria-label="Your headshot (JPG, PNG or WebP)" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
          <button type="button" className="m-btn m-btn-primary st-pic-go" disabled={busy} aria-busy={busy} onClick={() => file.current?.click()}>
            {busy ? "Saving" : "Choose a photo"}
          </button>
        </div>
      )}
      {tab === "logo" && (
        <div className="st-pic-pane">
          {view && !view.cos.length ? (
            <span className="st-field-h">Add your company as one of your seats first. Merlin takes its logo from the company&apos;s own website.</span>
          ) : (
            <>
              <span className="st-field-h">From the company&apos;s own website. Tap your company.</span>
              <div className="st-pic-cos">
                {(view?.cos ?? []).map((co) => (
                  <button key={co.id} type="button" className={`st-pic-co${kind === "logo" && view?.logoOf === co.name ? " on" : ""}`} disabled={busy} onClick={() => void logo(co.id)}>
                    <Avatar name={co.name} pic={{ n: pic?.n ?? 0, src: `/api/logo/${co.id}`, logo: true }} s={40} label="" />
                    <span>
                      <b>{co.name}</b>
                      <small>{co.now ? "Your current seat" : "A past seat"}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {err && (
        <p className="st-field-h st-field-err" role="alert">
          {err}
        </p>
      )}
      {kind !== "default" && (
        <button type="button" className="st-pic-remove" disabled={busy} onClick={() => void remove()}>
          Remove your picture
        </button>
      )}
    </section>
  );
}
