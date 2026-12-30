"use client";

/**
 * How Merlin gets on the member's own website (RN_LOOK_SITE; owner, Dec 30, 2026): one thing on each screen. What the website is built with,
 * then either their own Claude or ChatGPT does it, or four steps by hand, then a test that says so in the button and moves on by itself.
 * Every step comes from lib/visitors/siteSteps.ts. Where they are is kept in this browser, so a reload changes nothing.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "../../../../ui/BrandLogo";
import { useToast } from "../../../../ui/shared";
import type { LookingView } from "@/lib/visitors/read";
import { BUILDERS, CARD_BUILDERS, OPEN_LONG, askRequest, askWhat, builtName, chatRequest, guideOf } from "@/lib/visitors/siteSteps";
import { mailWords, noticeWords } from "@/lib/visitors/words";
import { HowThis } from "../../../HowThis";
import { agents } from "../../../evidence/api";
import { copyText } from "../../../hooks";
import { openSettings } from "../../../settings/at";
import { useApp } from "../../../shell/pages";
import { ask } from "../../Looking";
import { ExampleList, Tick } from "../ExampleList";
import { Scene } from "../Scene";
import { askLink, keepAt, readAt, type At } from "./model";
import { BuilderLogo, SitePic, Spin, StepPic } from "./pics";
import { useLive } from "./useLive";
import "./site.css";

const APPS = [
  { key: "claude", name: "Claude" },
  { key: "chatgpt", name: "ChatGPT" },
] as const;
/** The ones on the first screen of the list, most common first. */
const FIRST = ["wordpress", "wix", "squarespace", "webflow", "godaddy", "hubspot", "framer", "lovable"];
/** After this long without a word, the test says so. When the website's own page has no code on it, sooner. */
const QUIET_MS = 25_000;
const OFF_MS = 5_000;
/** "Verified" is seen before the page moves on. */
const SEEN_MS = 1_600;

const newMark = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, "-").replace(/\//g, "_");

export function SiteFlow({ place, change, done }: { place: LookingView["places"][number]; /** Another website, or a typo in this one. */ change: () => void; /** Merlin heard from it: the page reads itself again. */ done: () => void }) {
  const c = useApp();
  const toast = useToast();
  const id = place.id;
  const host = place.website!;
  const [at, setAt] = useState<At>({ on: "found" });
  const [built, setBuilt] = useState(place.built ?? null);
  const [all, setAll] = useState(false);
  const [test, setTest] = useState<{ since: number; said: "no" | "off" | null } | null>(null);
  const [mark, setMark] = useState("");
  const [after, setAfter] = useState<"claude" | "chatgpt" | null>(null);
  const testing = !!test && !test.said;
  const { v } = useLive(id, testing ? 2_000 : 8_000);
  const heard = !!v?.heard;
  const top = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => (setAt(readAt(id)), setMark(newMark())), [id]);
  const go = useCallback((to: At) => (moved.current = true, setTest(null), setAt(to), keepAt(id, to)), [id]);
  // A new screen starts at its headline, for a reader and for the keyboard.
  const where = `${at.on}${at.on === "guide" ? at.n : ""}${test ? (test.said ?? "test") : ""}${heard}${after}`;
  useEffect(() => {
    if (!moved.current) return;
    top.current?.focus({ preventScroll: true });
    const y = top.current?.getBoundingClientRect().top ?? 0;
    if (y < 60 || y > window.innerHeight - 120) top.current?.scrollIntoView({ block: "center" });
  }, [where]);

  useEffect(() => {
    if (!testing) return;
    const t = window.setInterval(() => {
      const past = Date.now() - test!.since;
      if (v?.look === "off" && past > OFF_MS) (moved.current = true), setTest({ ...test!, said: "off" });
      else if (past > QUIET_MS) (moved.current = true), setTest({ ...test!, said: "no" });
    }, 500);
    return () => window.clearInterval(t);
  }, [testing, test, v?.look]);

  // Heard: "Verified", then on by itself. Someone whose Claude or ChatGPT helped is offered Merlin in it, once it worked.
  const end = useRef(done);
  end.current = done;
  const helper = at.on === "asked" ? at.app : null;
  useEffect(() => {
    if (!heard || after) return;
    moved.current = true;
    const t = window.setTimeout(() => {
      keepAt(id, null);
      if (!helper) return end.current();
      void agents().then((r) => (!("error" in r) && !r.some((x) => new RegExp(helper === "claude" ? "claude" : "chatgpt|openai", "i").test(x.name)) ? setAfter(helper) : end.current()));
    }, SEEN_MS);
    return () => window.clearTimeout(t);
  }, [heard, after, helper, id]);

  const name = builtName(built);
  const builder = BUILDERS.find((b) => b.key === built) ?? null;
  const guide = guideOf(built);
  const words = { website: host, line: place.line!, notice: noticeWords(true) };
  const request = askRequest(words);
  const code = builder?.group === "chat" ? chatRequest(place.line!) : place.line!;
  const copy = async (what: string, words_: string) => {
    const ok = await copyText(words_);
    toast(ok ? `The ${what} is copied.` : `The ${what} didn't copy. Select it and copy it yourself.`, !ok);
    return ok;
  };
  const pick = async (b: string | null) => {
    setBuilt(b);
    setAll(false);
    if (b) go({ on: "found" });
    const r = await ask({ op: "built", id, b });
    if (r.error) toast(r.error, true);
  };
  const begin = () => {
    moved.current = true;
    setTest({ since: Date.now(), said: null });
    // Beside the tab, never before it: a browser holds back a tab that waits for an answer.
    void ask({ op: "test", id, mark });
    // The next test has a mark of its own.
    window.setTimeout(() => setMark(newMark()), 0);
  };

  const Asks = ({ main, what }: { main?: boolean; what?: string }) => (
    <div className="sl-two">
      {APPS.map((a) => (
        <a key={a.key} className={`m-btn ${main ? "m-btn-primary" : "m-btn-secondary"}`} href={askLink(a.key, what ?? request)} target="_blank" rel="noopener noreferrer" onClick={() => (void copyText(what ?? request), go({ on: "asked", app: a.key }))}>
          <BrandLogo brand={a.key} size={20} named /> Ask {a.name}
        </a>
      ))}
    </div>
  );
  const Chip = () => (
    <span className="sl-chip">
      <BuilderLogo k={built} /> {host}
    </span>
  );
  const testBtn = (label = "Test connection") =>
    testing ? (
      <button type="button" className="m-btn m-btn-primary" disabled aria-busy>
        <Spin /> Testing
      </button>
    ) : (
      <a className="m-btn m-btn-primary" href={`https://${host}/#merlin=${mark}`} target="_blank" rel="noopener noreferrer" onClick={begin}>
        {label}
      </a>
    );
  const q = (t: string, f: () => void) => (
    <button key={t} type="button" className="sl-q" onClick={f}>
      {t}
    </button>
  );
  const mail = (t: string, cls = "sl-q") => (
    <a className={cls} href={mailWords({ website: host, line: place.line!, plain: place.plain! }, true)}>
      {t}
    </a>
  );
  const h = (t: string) => (
    <h1 ref={top} tabIndex={-1}>
      {t}
    </h1>
  );
  const screen = (key: string, left: React.ReactNode, pic?: React.ReactNode, sand = false) => (
    <div className={`sl-flow${sand ? " sand" : ""}`} data-site-step={key}>
      <Scene pic={pic}>{left}</Scene>
    </div>
  );
  const own = (on: boolean) => <SitePic host={host} who={c.me.name || host} what={c.me.function ? `Fractional ${c.me.function}` : null} heard={on} />;

  if (after) {
    const app = after === "claude" ? "Claude" : "ChatGPT";
    return screen(
      "after",
      <>
        <span className="l2-on"><Tick /> {host} is connected</span>
        {h(`Ask ${app} who looked at you.`)}
        <p className="l2-p">{`Connect Merlin to your ${app} for this.`}</p>
        <button type="button" className="m-btn m-btn-primary" onClick={() => (end.current(), openSettings(c.openPage, "conn", after))}>
          <BrandLogo brand={after} size={20} named /> Connect {app}
        </button>
        <div className="sl-qs">{q("Not now", () => end.current())}</div>
      </>,
      <div className="sl-chat">
        <figure className="sl-talk">
          <figcaption>Example</figcaption>
          <p>Which companies looked at me this week?</p>
          <div>
            <BrandLogo brand={after} size={24} named />
            <span><b>Birchwell Software fits your ideal client.</b> Birchwell looked at your pricing page today.</span>
          </div>
        </figure>
        <ExampleList />
      </div>,
    );
  }
  if (heard)
    return screen(
      "verified",
      <>
        <Dots n={guide?.length ?? 4} of={guide?.length ?? 4} done />
        {h("Your website is connected.")}
        <p className="l2-p">Merlin now looks for companies on every page.</p>
        <span className="m-btn sl-ok" role="status">
          <Tick /> Verified
        </span>
      </>,
      own(true),
      true,
    );
  if (testing)
    return screen(
      "testing",
      <>
        {at.on === "guide" && guide ? <Dots n={at.n} of={guide.length} /> : <Chip />}
        {h("Merlin is testing your website.")}
        <p className="l2-p" role="status">Nothing has come yet. This takes a few seconds.</p>
        {testBtn()}
        <div className="sl-qs">{q("Stop the test", () => setTest(null))}</div>
      </>,
      own(false),
      true,
    );
  const last = guide?.at(-1);
  if (test?.said)
    return screen(
      "not-found",
      <>
        <Chip />
        {h(test.said === "off" ? `Merlin's code isn't on ${host} yet.` : `Merlin hasn't heard from ${host} yet.`)}
        <p className="l2-p">{helper ? `Check that ${helper === "claude" ? "Claude" : "ChatGPT"} published the change.` : test.said === "no" ? OPEN_LONG : last ? `${last.h.replace(/\.$/, "")} before you test again.` : "Publish your website before you test again."}</p>
        {testBtn("Test again")}
        <div className="sl-qs">
          {guide ? q("Show me the steps", () => go({ on: "guide", n: 0 })) : null}
          {mail("Ask my web person")}
        </div>
        <HowThis label="Code still not working?">
          <p>Use the plain line if your website blocks scripts written in its pages.</p>
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy("plain line", place.plain!)}>
            Copy the plain line
          </button>
        </HowThis>
      </>,
      last ? <StepPic step={last} k={built} name={name ?? "Your website"} code={place.line!} /> : own(false),
      true,
    );
  if (at.on === "asked") {
    const app = at.app === "claude" ? "Claude" : "ChatGPT";
    return screen(
      "asked",
      <>
        <Chip />
        {h(`Press send in ${app}.`)}
        <p className="l2-p">Paste your request there if the box is empty.</p>
        {testBtn(`${app} is done`)}
        <div className="sl-qs">
          <a className="sl-q" href={askLink(at.app, built ? request : askWhat(words))} target="_blank" rel="noopener noreferrer" onClick={() => void copyText(built ? request : askWhat(words))}>{`Open ${app} again`}</a>
          {q("Do it myself", () => go(built ? { on: guide ? "guide" : "found", n: 0 } as At : { on: "pick" }))}
        </div>
      </>,
    );
  }
  if (at.on === "guide" && guide) {
    const n = Math.min(at.n, guide.length - 1);
    const s = guide[n];
    const next = () => go({ on: "guide", n: n + 1 });
    const what = builder?.group === "chat" ? "request" : "code";
    return screen(
      `guide-${n + 1}`,
      <>
        <Dots n={n} of={guide.length} />
        {h(s.h)}
        {s.p ? <p className="l2-p">{s.p}</p> : null}
        {s.is === "copy" ? <textarea className="sl-code" readOnly rows={3} aria-label={`Your ${what}`} value={code} onFocus={(e) => e.target.select()} /> : null}
        {s.is === "test" ? (
          testBtn(s.go)
        ) : (
          <button type="button" className="m-btn m-btn-primary" onClick={() => (s.is === "copy" ? void copy(what, code).then((ok) => ok && next()) : next())}>
            {s.go}
          </button>
        )}
        <div className="sl-qs">
          {q("Back", () => go(n ? { on: "guide", n: n - 1 } : { on: "found" }))}
          {s.is === "copy" ? q("I copied it", next) : null}
          {s.is === "paste" ? q(`Copy ${what} again`, () => void copy(what, code)) : null}
          {s.is === "do" ? q(s.go === "I found it" ? "I can't find it" : "I can't add it", () => go({ on: "help" })) : null}
        </div>
        {s.is === "copy" ? (
          <HowThis label="Privacy recommendation">
            <p>Add this statement to your privacy page.</p>
            <p className="l2-notice">{noticeWords(true)}</p>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy("statement", noticeWords(true))}>
              Copy the statement
            </button>
          </HowThis>
        ) : null}
        {s.is === "do" && builder?.plan ? <p className="sl-small">{builder.plan}</p> : null}
      </>,
      s.is === "copy" ? undefined : <StepPic step={s} k={built} name={name ?? "Your website"} code={place.line!} />,
      s.is !== "copy",
    );
  }
  if (at.on === "help")
    return screen(
      "help",
      <>
        <Chip />
        {h(built ? "Claude or ChatGPT can do it with you." : "Claude or ChatGPT can help you find out.")}
        <p className="l2-p">Merlin writes the request for you.</p>
        <Asks main what={built ? request : askWhat(words)} />
        <p className="sl-or">Does someone look after your website?</p>
        {mail("Write them a message", "m-btn m-btn-secondary")}
        <div className="sl-qs">{q("Back", () => go(built ? { on: "found" } : { on: "pick" }))}</div>
      </>,
    );
  if (at.on === "pick" || !built) {
    const list = all ? CARD_BUILDERS.filter((b) => b.key !== "else").map((b) => b.key) : FIRST;
    const more = BUILDERS.filter((b) => !b.steps && !b.cant && !list.includes(b.key)).map((b) => b.key);
    return screen(
      "pick",
      <>
        <Chip />
        {h("What is your website built with?")}
        <div className="sl-grid" role="group" aria-label="What your website is built with">
          {(all ? [...list, ...more] : list).map((k) => (
            <button key={k} type="button" aria-pressed={k === built} onClick={() => void pick(k)}>
              <BuilderLogo k={k} s={30} />
              {BUILDERS.find((b) => b.key === k)!.name}
            </button>
          ))}
          <button type="button" onClick={() => (all ? void pick("else") : setAll(true))}>
            <i aria-hidden>…</i>
            {all ? "Something else" : "Another one"}
          </button>
        </div>
        <button type="button" className="m-btn sl-dark" onClick={() => (void pick(null), go({ on: "help" }))}>
          I don&apos;t know
        </button>
        <div className="sl-qs">{q("Change the website", change)}</div>
      </>,
    );
  }
  const not = q(name ? `Not ${name}?` : "Pick another builder", () => go({ on: "pick" }));
  if (!guide)
    return screen(
      "cant",
      <>
        <Chip />
        {h(`Your website is built with ${name}.`)}
        <p className="l2-p">{builder!.cant}</p>
        <button type="button" className="m-btn m-btn-primary" onClick={change}>
          Use another website
        </button>
        <div className="sl-qs">{not}</div>
      </>,
    );
  const coded = built === "code";
  return screen(
    "found",
    <>
      <Chip />
      {h(coded ? "Your website is custom built." : name ? `Your website is built with ${name}.` : "One line of code puts Merlin on your website.")}
      <p className="l2-p">{coded ? "The app that built your website can add Merlin." : "You add Merlin with one copy and paste."}</p>
      {coded ? (
        <Asks main />
      ) : (
        <>
          <button type="button" className="m-btn m-btn-primary" onClick={() => go({ on: "guide", n: 0 })}>
            Show me how
          </button>
          <p className="sl-or">Your own app may be able to do it.</p>
          <Asks />
        </>
      )}
      <div className="sl-qs">
        {coded ? q("Do it myself", () => go({ on: "guide", n: 0 })) : null}
        {mail("Someone else runs it")}
        {not}
        {q("Change the website", change)}
      </div>
    </>,
  );
}
const Dots = ({ n, of, done }: { n: number; of: number; done?: boolean }) => (
  <ol className="sl-dots" aria-label={done ? "Every step is done" : `Step ${n + 1} of ${of}`}>
    {Array.from({ length: of }, (_, i) => (
      <li key={i} aria-hidden className={i < n || done ? "on" : i === n ? "now" : ""}>
        {i < n || done ? <Tick /> : i + 1}
      </li>
    ))}
  </ol>
);
