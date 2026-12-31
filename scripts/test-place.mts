/**
 * Back, Forward and a reload find the page as it was left (app/ui/place.ts), on a small shell (scripts/placeWorld.tsx) in a real
 * browser. The journeys on the real pages are scripts/test-back.mts. No server and no seed: the page is answered here.
 *
 *   npx tsx scripts/test-place.mts
 */
import { build } from "esbuild";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import path from "node:path";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
};
const need = createRequire(import.meta.url);
const { chromium } = need(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
const js = (await build({ entryPoints: ["scripts/placeWorld.tsx"], bundle: true, write: false, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" })).outputFiles[0].text;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } });
await ctx.addInitScript("globalThis.__name = (f) => f");
await ctx.route("http://place.test/**", (r: any) => {
  const u = new URL(r.request().url());
  if (u.pathname === "/w.js") return r.fulfill({ contentType: "text/javascript", body: js });
  if (u.pathname === "/signin") return r.fulfill({ contentType: "text/html", body: "<p id=where>sign in</p>" });
  return r.fulfill({ contentType: "text/html", body: `<!doctype html><div id=root></div><script>window.WHO=sessionStorage.getItem("who")||"m1"</script><script src=/w.js></script>` });
});
const U = "http://place.test/";
const open = async (url = U) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e: Error) => check(`no error on the page: ${e.message}`, false));
  await p.goto(url);
  return p;
};
type P = Awaited<ReturnType<typeof open>>;
const where = async (p: P, want: string) => {
  try {
    await p.waitForFunction((w: string) => document.querySelector("#where")?.textContent === w, want, { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};
const at = (p: P) => p.evaluate(() => document.querySelector("#where")?.textContent);
const until = async (p: P, f: string) => {
  try {
    await p.waitForFunction(f, undefined, { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};
/** Pipeline, changed in every way: the table, a search, two choices, both scrolls. */
const setUp = async (p: P) => {
  await p.click("#nav-pipeline");
  await where(p, "board|||0");
  await p.click("#table");
  await p.fill("#q", "renee");
  await p.click("#pick");
  await p.click("#pick");
  await until(p, "document.documentElement.scrollHeight > 2500");
  await p.evaluate(() => ((document.querySelector("#box") as HTMLElement).scrollTop = 333));
  await p.mouse.move(500, 400);
  await p.evaluate(() => window.scrollTo(0, 1200));
  await until(p, "window.scrollY === 1200");
  await until(p, `(sessionStorage.getItem("tp_place")||"").includes('"y":1200') && (sessionStorage.getItem("tp_place")||"").includes("333")`);
};
const LEFT = "table|renee|late+late|0";
const same = async (p: P) => [await where(p, LEFT), await until(p, "window.scrollY === 1200"), await until(p, `document.querySelector("#box").scrollTop === 333`)];
const all = (x: boolean[]) => x.every(Boolean);

{
  const p = await open();
  await setUp(p);
  await p.evaluate(() => (document.querySelector("#link") as HTMLElement).click());
  check("a page opened by a link is fresh, at its top", (await where(p, "list")) && (await until(p, "window.scrollY === 0")));
  await p.click("#map");
  await p.goBack();
  let s = await same(p);
  check("the browser's Back: view, search, choices, page scroll and box scroll", all(s), [s, await at(p)]);
  await p.goForward();
  check("Forward: the page after it is as it was left too", await where(p, "map"), await at(p));
  await p.click("#back");
  s = await same(p);
  check("the in-app Back button: the same", all(s), [s, await at(p)]);
  await p.reload();
  s = await same(p);
  check("a reload: the same", all(s), [s, await at(p)]);
  await p.goForward();
  check("Forward after a reload", await where(p, "map"));
  await p.click("#nav-pipeline");
  check("a tap on the sidebar opens the page fresh", await where(p, "board|||0"), await at(p));
  await p.goBack();
  check("and Back from it goes to the page before, as it was left", await where(p, "map"));
  // Closing goes to Home by taking entries off; the entry under it is Home's or the shell's to say.
  const other = await open();
  check("a second tab starts fresh", await where(other, "home"));
  await other.goto(`${U}?p=pipeline`);
  check("a page opened from a link in a new tab is fresh", await where(other, "board|||0"));
  await other.close();
  await p.close();
}
{
  // Next.js keeps values of its own in the state, rewrites the entry as it draws, and pushes entries of its own.
  const p = await open();
  await setUp(p);
  await p.evaluate(() => {
    const h = window.history;
    const push = h.pushState.bind(h);
    const rep = h.replaceState.bind(h);
    const more = (d: any) => (d?.__NA ? d : { ...d, __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["t"] });
    h.pushState = (d: any, t: string, u?: any) => push(more(d), t, u);
    h.replaceState = (d: any, t: string, u?: any) => rep(more(d), t, u);
    h.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["t"] }, "", location.href);
  });
  check("Next's rewrite of the entry keeps its id and Next's own values", await p.evaluate(() => typeof history.state.rnk === "string" && history.state.__NA === true));
  await p.evaluate(() => history.pushState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["other"] }, "", "/?p=warm"));
  check("an entry Next pushes gets an id of its own", await p.evaluate(() => typeof history.state.rnk === "string" && history.state.__PRIVATE_NEXTJS_INTERNALS_TREE[0] === "other"));
  await p.evaluate(() => dispatchEvent(new PopStateEvent("popstate")));
  await where(p, "list");
  await p.goBack();
  const s = await same(p);
  check("Back from a page Next itself changed to: as it was left", all(s), [s, await at(p)]);
  check("and Next's own values are still there", await p.evaluate(() => history.state.__NA === true));
  await p.close();
}
{
  const p = await open();
  await p.click("#nav-pipeline");
  await p.click("#open");
  await until(p, "typeof history.state.tpSheet === 'string'");
  await p.click("#route");
  await where(p, "list");
  const len = await p.evaluate(() => history.length);
  await p.click("#back");
  check("Back to a page with a drawer open: the drawer is open again", await until(p, `document.querySelector("#drawer")?.textContent.startsWith("Deal d2")`));
  check("drawn, never opened again: the opening action ran once", (await p.evaluate(() => (window as any).opens)) === 1);
  await until(p, "typeof history.state.tpSheet === 'string'");
  await p.goForward();
  check("Forward still works after the drawer came back", await where(p, "list"));
  check("and no entry was added", (await p.evaluate(() => history.length)) === len);
  await p.goBack();
  await until(p, `!!document.querySelector("#drawer")`);
  await p.reload();
  check("a reload with the drawer open: open again", await until(p, `!!document.querySelector("#drawer")`));
  await p.waitForFunction("typeof history.state.tpSheet === 'string'");
  await p.goBack();
  check("then Back closes the drawer and stays on the page", (await until(p, `!document.querySelector("#drawer")`)) && (await where(p, "board|||0")));
  await p.goBack();
  check("and Back again leaves the page: no press does nothing", await where(p, "home"), await at(p));
  await p.goForward();
  await where(p, "board|||0");
  check("a drawer that was closed stays closed", !(await p.evaluate(() => !!document.querySelector("#drawer"))));
  await p.close();
}
{
  const p = await open(`${U}signin`);
  await p.goto(`${U}?p=warm`);
  await where(p, "list");
  await p.click("#back");
  check("straight from a sign-in page or an email: the fixed page, never out of Merlin", (await where(p, "board|||0")) && p.url().includes("p=pipeline"), p.url());
  await p.click("#nav-warm");
  await where(p, "list");
  await p.goto(`${U}signin`);
  await p.goto(`${U}?p=warm`);
  await where(p, "list");
  await p.click("#back");
  check("back from Google or a payment page: the fixed page too", (await where(p, "board|||0")) && p.url().includes("p=pipeline"), p.url());
  await p.click("#long");
  await where(p, "board|||500");
  check("long text is not kept", await p.evaluate(() => new Promise((ok) => setTimeout(() => ok(!(sessionStorage.getItem("tp_place") || "").includes("xxxxxxxxxx")), 200))));
  await p.close();
}
{
  const p = await open();
  await setUp(p);
  await p.evaluate(() => (window as any).draw("m1:member"));
  check("See what members see: nothing carries over", await where(p, "board|||0"), await at(p));
  await p.click("#table");
  await p.evaluate(() => (window as any).draw("m1"));
  check("and nothing carries back", await where(p, "board|||0"), await at(p));
  await setUp(p);
  await p.evaluate(() => sessionStorage.setItem("who", "m2"));
  await p.reload();
  check("another member on the same tab, same entry: fresh", await where(p, "board|||0"), await at(p));
  check("and the first member's search words are gone from the browser", await p.evaluate(() => new Promise((ok) => setTimeout(() => ok(!(sessionStorage.getItem("tp_place") || "").includes("renee")), 300))));
  await p.close();
}
{
  // Their own scroll wins while the page is still going back to its place.
  const p = await open();
  for (const [how, move] of [
    ["the scrollbar", () => p.evaluate(() => window.scrollTo(0, 700))],
    ["a trackpad", async () => (await p.mouse.move(500, 400), await p.mouse.wheel(0, -300))],
  ] as const) {
    await setUp(p);
    await p.evaluate(() => (document.querySelector("#link") as HTMLElement).click());
    await where(p, "list");
    await p.goBack();
    await until(p, "window.scrollY === 1200");
    await move();
    await until(p, "window.scrollY !== 1200");
    const seen = await p.evaluate(async () => {
      const l: number[] = [];
      for (let i = 0; i < 40; i++) (await new Promise(requestAnimationFrame), l.push(window.scrollY));
      return l;
    });
    check(`their own scroll wins at once (${how})`, !seen.includes(1200), [...new Set(seen)]);
    await p.click("#nav-home");
    await where(p, "home");
  }
  await p.close();
}
for (const refused of [false, true]) {
  const c = refused ? await browser.newContext({ viewport: { width: 1000, height: 600 } }) : ctx;
  if (refused) {
    await c.addInitScript("globalThis.__name = (f) => f; Storage.prototype.setItem = () => { throw new Error('refused') }; Storage.prototype.getItem = () => { throw new Error('refused') };");
    await c.route("http://place.test/**", (r: any) => (r.request().url().endsWith("/w.js") ? r.fulfill({ contentType: "text/javascript", body: js }) : r.fulfill({ contentType: "text/html", body: "<!doctype html><div id=root></div><script src=/w.js></script>" })));
  }
  const p = await c.newPage();
  await p.goto(U);
  // Forty pages, every second one Pipeline with its own search words.
  for (let i = 0; i < 20; i++) {
    await p.click("#nav-pipeline");
    await where(p, "board|||0");
    await p.fill("#q", `n${i}`);
    await p.click("#nav-warm");
    await where(p, "list");
  }
  await p.evaluate(() => { for (let i = 0; i < 39; i++) history.back(); });
  await until(p, `document.querySelector("#q")?.value === "n0"`);
  const first = await at(p);
  await p.evaluate(() => { for (let i = 0; i < 38; i++) history.forward(); });
  await until(p, `document.querySelector("#q")?.value === "n19"`);
  const last = await at(p);
  await p.evaluate(() => history.go(-18));
  await until(p, `document.querySelector("#q")?.value === "n10"`);
  check(`forty entries, back and forth at once: each with its own words${refused ? ", with storage refused by the browser" : ""}`, first === "board|n0||0" && last === "board|n19||0" && (await at(p)) === "board|n10||0", [first, last, await at(p)]);
  await p.close();
  if (refused) await c.close();
}
{
  // A duplicated tab: the same entry id, and a copy of the storage.
  const p = await open();
  await setUp(p);
  const id = await p.evaluate(() => history.state.rnk);
  const [two] = await Promise.all([ctx.waitForEvent("page"), p.evaluate(() => void window.open("/?p=pipeline"))]);
  await where(two, "board|||0");
  await two.evaluate((x: string) => history.replaceState({ ...history.state, tpd: 1, rnk: x }, ""), id);
  // The id is written past place.ts, as the browser does when it copies a tab.
  await two.evaluate((x: string) => History.prototype.replaceState.call(history, { ...history.state, rnk: x }, ""), id);
  await two.reload();
  check("a duplicated tab opens where the first one was", await where(two, LEFT), await at(two));
  await two.fill("#q", "two");
  await p.fill("#q", "one");
  await two.waitForTimeout(300);
  await Promise.all([p.reload(), two.reload()]);
  check("and the two never write over each other", (await where(p, "table|one|late+late|0")) && (await where(two, "table|two|late+late|0")), [await at(p), await at(two)]);
  await two.close();
  await p.close();
}
{
  const p = await open();
  await p.click("#nav-ball");
  await where(p, "signals");
  await p.click("#visitors");
  await where(p, "visitors");
  await p.reload();
  await where(p, "visitors");
  await p.evaluate("again()");
  await p.waitForTimeout(200);
  check("after a reload the page keeps its view, also when the app draws it a second time", (await at(p)) === "visitors", await at(p));
  await p.click("#nav-home");
  await where(p, "home");
  await p.click("#nav-ball");
  check("and a tap on the menu still opens it at its start", await where(p, "signals"), await at(p));
  // Home's "See who": the view is set first, then the page opens, and its code comes after its address.
  await p.click("#nav-home");
  await where(p, "home");
  await p.evaluate("pick('visitors')");
  await p.click("#nav-late");
  await where(p, "visitors");
  await p.reload();
  await p.waitForTimeout(400);
  check("a view another page opened it on is there after a reload too", (await at(p)) === "visitors", await at(p));
  await p.close();
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
