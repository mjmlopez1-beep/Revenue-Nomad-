"use client";

/**
 * Merlin's line, and how it gets on the member's website: copy it, send it to whoever looks after the website, or have their own Claude or
 * ChatGPT add it; then the steps for what the website is built with. Every step and the prompt come from lib/visitors/siteSteps.ts.
 */
import { useRef, useState } from "react";
import { BrandLogo } from "../../../ui/BrandLogo";
import { useToast } from "../../../ui/shared";
import { CARD_BUILDERS, GROUPS, OPEN_LONG, chatRequest, sitePrompt } from "@/lib/visitors/siteSteps";
import { NOTICE, mailWords } from "@/lib/visitors/words";
import { HowThis } from "../../HowThis";
import { copyText } from "../../hooks";
import { useApp } from "../../shell/pages";
import { Ic } from "../icons";
import { useDialog } from "../work/parts";

/** What this member picked, on this screen only: nothing is sent. */
const BUILT = (id: string) => `rn_site_built:${id}`;
const kept = (id: string): string | null => {
  try {
    const k = window.localStorage.getItem(BUILT(id));
    return CARD_BUILDERS.some((b) => b.key === k) ? k : null;
  } catch {
    return null;
  }
};
const APPS = [
  { key: "claude", name: "Claude", href: "https://claude.ai/new" },
  { key: "chatgpt", name: "ChatGPT", href: "https://chatgpt.com/" },
] as const;

export interface SiteLine {
  website: string;
  line: string;
  plain: string;
}

export function SiteSteps({ site }: { site: SiteLine }) {
  const c = useApp();
  const toast = useToast();
  const [built, setBuilt] = useState<string | null>(() => kept(c.me.id));
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLButtonElement>(null);
  const [asked, setAsked] = useState<"yes" | "no" | null>(null);
  const on = CARD_BUILDERS.find((b) => b.key === built) ?? null;
  const prompt = sitePrompt({ ...site, notice: NOTICE });
  /** Words the browser would not copy: they stay in a box until the member has them. */
  const [stuck, setStuck] = useState<Words | null>(null);
  const copy = async (w: Words) => ((await copyText(w.words)) ? (setStuck(null), toast(w.said)) : setStuck(w));
  /** Kept on this screen, and the list closes over the steps. */
  const pick = (key: string) => {
    setBuilt(key);
    setOpen(false);
    picker.current?.focus({ preventScroll: true });
    try {
      window.localStorage.setItem(BUILT(c.me.id), key);
    } catch {
      /* a browser that keeps nothing asks again next time */
    }
  };
  // Always copied before the sheet with the two links opens: the prompt is too long to travel in one.
  const ask = async () => setAsked((await copyText(prompt)) ? "yes" : "no");
  return (
    <>
      <div className="l2-ways">
        <button type="button" className="m-btn m-btn-primary" onClick={() => void copy({ what: "line", words: site.line, said: "Copied, now paste it on your website." })}>
          Copy the line
        </button>
        <a className="m-btn m-btn-secondary" href={mailWords(site)}>
          Email my web person
        </a>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => void ask()}>
          <BrandLogo brand="claude" size={18} named />
          <BrandLogo brand="chatgpt" size={18} named />
          Ask Claude or ChatGPT
        </button>
      </div>
      <h3 id="l2-built">What is your website built with?</h3>
      <button ref={picker} type="button" className="l2-pick l2-builtwith" aria-expanded={open} aria-controls="l2-all" aria-describedby="l2-built" onClick={() => setOpen((x) => !x)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        {on?.name ?? "Pick one"}
        <Ic n="down" />
      </button>
      <div id="l2-all" className="l2-every" hidden={!open} onKeyDown={(e) => e.key === "Escape" && (setOpen(false), picker.current?.focus())}>
        {GROUPS.map((g) => (
          <div key={g.key} role="group" aria-label={g.name}>
            <b>{g.name}</b>
            <div>
              {CARD_BUILDERS.filter((b) => b.group === g.key).map((b) => (
                <button key={b.key} type="button" className="l2-chip" aria-pressed={b.key === built} onClick={() => pick(b.key)}>
                  {b.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div aria-live="polite">
        {on && !open ? (
          <>
            {on.steps ? (
              <ol className="l2-steps" data-look-steps={on.key}>
                {on.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            ) : (
              <p className="l2-cant" data-look-steps={on.key}>{on.cant}</p>
            )}
            {on.group === "chat" ? (
              <button type="button" className="m-btn m-btn-secondary l2-req" onClick={() => void copy({ what: "request", words: chatRequest(site.line), said: `Copied, now paste it in ${on.name}'s chat.` })}>
                Copy the request
              </button>
            ) : null}
            {on.plan ? <p className="l2-plan">{on.plan}</p> : null}
          </>
        ) : null}
      </div>
      {on?.steps && !open ? (
        <HowThis key={on.key} label="Line not working?">
          <p>{OPEN_LONG}</p>
          <p>Use the plain line if your website blocks scripts written in its pages.</p>
          <p>If your website has a content security policy, allow {/\/\/([^"/]+)/.exec(site.plain)?.[1] ?? "Merlin"} in it for scripts and connections.</p>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy({ what: "plain line", words: site.plain, said: "Copied, now paste it on your website." })}>
            Copy the plain line
          </button>
        </HowThis>
      ) : null}
      <HowThis label="Privacy recommendation">
        <p>Add this statement to your privacy page.</p>
        <p className="l2-notice">{NOTICE}</p>
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy({ what: "statement", words: NOTICE, said: "Copied, now paste it on your privacy page." })}>
          Copy the statement
        </button>
      </HowThis>
      {asked ? <CopySheet what="prompt" words={prompt} copied={asked === "yes"} again={ask} onClose={() => setAsked(null)} /> : null}
      {stuck ? <CopySheet what={stuck.what} words={stuck.words} copied={false} again={() => copy(stuck)} onClose={() => setStuck(null)} /> : null}
    </>
  );
}

interface Words {
  /** What it is, in the box's headline. */
  what: string;
  words: string;
  /** Once copied. */
  said: string;
}
/**
 * The prompt, copied: two plain links, so no browser, a phone's included, holds the new tab back. They are there only once it is copied.
 * Anything the browser would not copy: the words themselves, to select, and a way to try again.
 */
function CopySheet({ what, words, copied, again, onClose }: { what: string; words: string; copied: boolean; again: () => Promise<void>; onClose: () => void }) {
  const ref = useDialog(onClose);
  return (
    <div className="m-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet" role="dialog" aria-modal="true" aria-labelledby="l2-ask-h" data-look-ask={copied ? "copied" : "not"}>
        <div className="l2-sh">
          <h2 className="m-h3" id="l2-ask-h">
            {copied ? "Your prompt is copied." : `The ${what} didn't copy.`}
          </h2>
          <button type="button" className="m-iconbtn plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        {copied ? (
          <>
            <p>Paste it where your website is connected.</p>
            <div className="l2-apps">
              {APPS.map((a) => (
                <a key={a.key} className="m-btn m-btn-secondary" href={a.href} target="_blank" rel="noopener noreferrer">
                  <BrandLogo brand={a.key} size={18} named />
                  {`Open ${a.name}`}
                </a>
              ))}
            </div>
          </>
        ) : (
          <>
            <p>Select these words and copy them yourself.</p>
            <textarea readOnly value={words} aria-label={`The ${what}`} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="m-btn m-btn-secondary" onClick={() => void again()}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
