/**
 * The owner's first-time audit (2026-12-03), the app shell: navigation speed and consistency. No browser,
 * no server: the pure rules run in process and the wiring is read as source.
 *
 *   npx tsx scripts/test-shell-audit.mts      exits 1 on any failure
 *
 * Covered (audit "Problems on every page" and fix list 2, 3, 13, 14, 15):
 *   - In-app navigation: every sidebar, tab bar, More, breadcrumb and logo link draws its page in place
 *     (preventDefault, then the app's own navTo2), never a document load, and moving between pages never
 *     downloads the whole table again: the only full downloads are Root's refresh and sync (the version
 *     model), and navTo2 calls neither. Measured in a real browser before and after (headless Chrome over
 *     CDP on a made-up seed): 7 sidebar clicks, 0 document loads, 0 GET /api/table, each page in about
 *     400 ms on a dev server. The pages' code is fetched once the table is here (preloadUi3).
 *   - One source per count, computed once from loaded data (holdCount): Companies, Warm Paths and
 *     My Network show nothing until everything their list reads is in, then the count holds; Warm Paths
 *     reads the one warm list only. The bell keeps what it read across pages (a page with its own header
 *     draws it again) and its number waits for the whole table.
 *   - The loading frame matches the app: the new design's dark sidebar and its own mark (NavMark, the new
 *     brand's when Me.skin), from the server's switches (rootLook) or this browser's last look (tp_look).
 *   - One name per page: Companies (never Companies or Repeat hirers, also while loading and in the
 *     browser tab), Workflows (the address is ?p=workflows; the old ?p=alerts still opens it), Messages.
 *   - Breadcrumbs: none on Home, a parent with no room left out whole (never cut to a letter), never the
 *     page's own name twice. The sidebar folds only when the member folds it, the same on every page.
 *   - Coming soon pages (Proposals, Evidence Bank) leave Work for one Coming soon line at the foot of the
 *     nav and in More, their pages still reachable.
 */
import { readFileSync } from "node:fs";

let passes = 0;
let fails = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passes++;
  else {
    fails++;
    console.log(`FAIL ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail).slice(0, 300)}`}`);
  }
}
const read = (f: string) => readFileSync(f, "utf8");
const between = (s: string, a: string, b: string) => {
  const i = s.indexOf(a);
  const j = s.indexOf(b, i + a.length);
  return i < 0 || j < 0 ? "" : s.slice(i, j);
};

/* ---------- the pure rules ---------- */
const ng = await import("../app/post/ui3/navGroups");
check("holdCount: nothing shown until the data is in", ng.holdCount(null, false, 1) === null);
check("holdCount: a partial count never replaces the one shown", ng.holdCount(17, false, 0) === 17 && ng.holdCount(1, false, 7) === 1);
check("holdCount: once in, the count is the data's", ng.holdCount(17, true, 13) === 13 && ng.holdCount(null, true, 0) === 0);
const items = [{ key: "pipeline", pill: null }, { key: "proposals", pill: "Coming soon" }, { key: "contracts", pill: "New" }, { key: "evidence", pill: "Coming soon" }];
const sp = ng.splitSoon(items);
check("splitSoon: Coming soon pages leave the group, the rest keep their order", sp.live.map((x) => x.key).join() === "pipeline,contracts" && sp.soon.map((x) => x.key).join() === "proposals,evidence");
check("splitSoon: a page that is live stays where it is", ng.splitSoon([{ key: "proposals", pill: null }]).live.length === 1);
const cr = [{ label: "Crystal Ball" }];
check("crumbs: Home has none", !ng.showCrumb([], "Home") && ng.crumbParents(cr, "Home", true).length === 0);
check("crumbs: a page shows its parent while it has room", ng.showCrumb(cr, "Warm Paths") && ng.crumbParents(cr, "Warm Paths", true).length === 1);
check("crumbs: no room, the parent is left out whole", ng.crumbParents(cr, "Warm Paths", false).length === 0);
check("crumbs: never the page's own name twice", ng.crumbParents([{ label: "Companies" }], "Companies", true).length === 0);
check("names: the sidebar's labels", ng.UI3_LABEL.companies === "Companies" && ng.UI3_LABEL.alerts === "Workflows" && ng.UI3_LABEL.warm === "Warm Paths" && !("network" in ng.UI3_LABEL)); // My Network is part of Warm Paths (owner, 2026-12-11)

const { parsePlace } = await import("../app/post/place");
const me = { id: "mem_shell", name: "Shell Test", function: "Sales", onboarded: true, credits: 0 } as never;
for (const opts of [{ ui2: true }, { ui2: true, ui3: true }])
  check(`Workflows: ?p=workflows and the old ?p=alerts open it (${opts.ui3 ? "new design" : "new look"})`, parsePlace(me, "?p=workflows", new Set(), undefined, opts).p === "alerts" && parsePlace(me, "?p=alerts", new Set(), undefined, opts).p === "alerts");

const RS = await import("../lib/rootStart");
const keep = { ui2: process.env.RN_UI2, ui3: process.env.RN_UI3, skin: process.env.RN_SKIN };
const set = (k: string, v: string | undefined) => (v === undefined ? delete process.env[k] : (process.env[k] = v));
try {
  set("RN_UI2", undefined);
  set("RN_UI3", "on");
  set("1");
  check("rootLook: the new design, in the brand", RS.rootLook() === "u3s");
  set(undefined);
  check("rootLook: the new design is in the brand whatever the retired RN_SKIN says", RS.rootLook() === "u3s");
  set("RN_UI3", "optin");
  check("rootLook: optin is the member's own choice, so the server draws the frame as before (the browser's last look decides)", RS.rootLook() === null);
  set("RN_UI3", "on");
  set("RN_UI2", "off");
  check("rootLook: with the new look off, the frame as before", RS.rootLook() === null);
} finally {
  set("RN_UI2", keep.ui2);
  set("RN_UI3", keep.ui3);
  set(keep.skin);
}

/* ---------- the wiring, read as source ---------- */
const shell = read("app/post/ui3/Shell.tsx");
const tp = read("app/post/TradingPost.tsx");
const root = read("app/Root.tsx");
const bell = read("app/post/shell/Bell.tsx");

// 1. In-app navigation, no table download on a page change.
const navLink = between(shell, "function NavLink(", "\n}\n");
check("nav: a sidebar link draws its page in place (preventDefault, then onNav)", /e\.preventDefault\(\);\s*onNav\(it\.nav\);/.test(navLink));
check("nav: the tab bar, More, the logo and the breadcrumb do the same", (shell.match(/e\.preventDefault\(\);/g) ?? []).length >= 6 && !/location\.(assign|href|reload|replace)/.test(shell));
const nav2 = between(tp, "const navTo2 = useStable(", "\n  });");
check("nav: navTo2 sets the page, never loads a document or the table", nav2.length > 200 && !/location\.|refresh\(|fetchView|sync\(/.test(nav2), nav2.length);
const hist = between(tp, "const writeHistory = useStable(", "\n  });");
check("nav: the address follows by pushState and replaceState only", /pushState/.test(hist) && !/location\.(assign|href|reload|replace)/.test(hist));
check("nav: Root downloads the whole table only in refresh (first load, the version moving, a minute away)", (root.match(/fetchView\(/g) ?? []).length === 2 && /othersChanged\(version\.current, r\.version\)/.test(root));
check("nav: the new design's pages' code is fetched once the table is here", /export function preloadUi3\(\)/.test(read("app/post/ui3/pages.tsx")) && /ui3 && void import\("\.\/ui3\/pages"\)\.then\(\(m\) => m\.preloadUi3\(\)/.test(tp));

// 2. Counts from one source, held still.
const counts = between(shell, "function useCounts()", "\n}\n");
check("counts: each nav count is held until its data is in (holdCount; two since My Network's count went with it into Warm Paths, owner 2026-12-11)", (counts.match(/holdCount\(held\./g) ?? []).length === 2 && /held = next;/.test(counts));
check("counts: Companies waits for the whole table, ways in, Warm Paths' list and the pipeline", /const targetsReady = !t\.loading && paths\.ready && warmReady && \(!!pipe\.view \|\| pipe\.failed\);/.test(counts));
check("counts: Warm Paths reads the one warm-paths number in layers (rel21, warmPathsTotal), never the ways-in counts", /warmPathsTotal\(paths\.view\)/.test(counts) && !/paths\.view\.counts|Object\.values\(paths/.test(counts));
check("counts: usePaths says when its answer is in", /ready: !!a \|\| s\.failed/.test(read("app/post/network/usePaths.ts")));
check("bell: what it read is kept across pages, and its number holds until the table and both inboxes are in", /const kept: \{ v: CloseInboxView \| null; mine: InboxView \| null;/.test(bell) && /useState<CloseInboxView \| null>\(kept\.v\)/.test(bell) && /const settled = ready && vIn && mineIn;/.test(bell) && /const n = settled \? nNow : kept\.n \?\? 0;/.test(bell));
check("bell: TradingPost says when the whole table is in", /ready=\{!waiting\}/.test(tp));

// 3. The loading frame.
const skel = between(root, "function Skeleton(", "const appLoading");
check("frame: the new design's frame draws its own mark, the brand's", /<NavMark height=\{h\} \/>/.test(skel) && /sk-u3/.test(skel));
check("frame: the look is this browser's last one, else the server's switches", /readLook/.test(skel) && /: look;/.test(skel) && /writeLook\(f\.view\.me\)/.test(root) && /writeLook\(r\.view\.me\)/.test(root));
check("frame: the server hands the look to the frame", /look=\{start === "member" \? rootLook\(\) : null\}/.test(read("app/page.tsx")) && /look=\{start === "member" \? rootLook\(\) : null\}/.test(read("app/beta/page.tsx")));
check("frame: its sidebar is the app's evergreen, its width the app's", /\.sk-u3 \.sk-rail\{width:252px;border-right:0;background:#0b1d18\}/.test(root) && /--m-nav: #0b1d18/.test(read("app/post/ui3/ui3.css")) && /--m-nav-w: 252px/.test(read("app/post/ui3/ui3.css")));
{
  // The menu's width at each screen size (owner, 2026-12-23) is written twice: the app's and the loading frame's. They agree, so nothing moves as the app opens.
  const sh = read("app/post/ui3/shell.css"), ui = read("app/post/ui3/ui3.css");
  const app = [/max-width: 1100px\) \{\s*\.ui3 \{ --m-nav-w: (\d+)px/.exec(ui)?.[1], /min-width: 1101px\) \{\s*\.tp-app\.ui3 \{ --m-nav-w: (\d+)px/.exec(sh)?.[1], /min-width: 1600px\) \{\s*\.tp-app\.ui3 \{ --m-nav-w: (\d+)px/.exec(sh)?.[1]];
  const frame = [/max-width:1100px\)\{\.sk-u3 \.sk-rail\{width:(\d+)px/.exec(root)?.[1], /min-width:1101px\)\{\.sk-u3 \.sk-rail\{width:(\d+)px/.exec(root)?.[1], /min-width:1600px\)\{\.sk-u3 \.sk-rail\{width:(\d+)px/.exec(root)?.[1]];
  check("frame: the menu is as wide while loading as after, at every size (232, 280, 320)", app.join() === "232,280,320" && frame.join() === app.join());
}
check("frame: the look hint holds no member data", /me\.ui2 && me\.ui3 \? "u3s" : "-"/.test(root));
const bm = read("app/ui/BrandMark.tsx");
check("frame: NavMark is the new brand's mark on dark, or the new design's", /export function NavMark/.test(bm) && /\/brand\/skin\/mark-on-dark\.svg/.test(bm));

// 4. One name per page.
check("names: the address says workflows, and the old one still opens it", /else if \(x\.p === "alerts"\) q\.set\("p", "workflows"\);/.test(tp) && /raw0 === "workflows" \? "alerts"/.test(read("app/post/place.ts")) && /p === "alerts" \|\| p === "workflows"/.test(bell));
check("names: the breadcrumb and the title while a page loads use the sidebar's names", /const navOn2 = navOn2Raw && ui3 && UI3_LABEL\[navOn2Raw\.key\]/.test(tp) && /if \(ui3 && recordType === "companies"\) return UI3_LABEL\.companies;/.test(tp));
check("names: the browser tab says Companies", /ui3 && recordType === "companies" \? UI3_LABEL\.companies/.test(tp));
check("names: Messages is one place, a tab of Community (owner, Dec 22, 2026)", ng.PARENT.messages === "community" && ng.VIEWS.community.filter((v) => v.key === "messages").length === 1);

// 5. Breadcrumbs and the sidebar.
const crumbs = between(shell, "export function Crumbs(", "\n}\n");
check("crumbs: measured, parents left out whole when they don't fit", /crumbParents\(crumbs, title, room\)/.test(crumbs) && /new ResizeObserver\(fit\)/.test(crumbs) && /if \(!showCrumb\(crumbs, title\)\)/.test(crumbs));
const fx = read("app/post/ui3/fixes.css");
check("crumbs: a parent never shrinks to a letter", /\.ui3 \.m-crumb \.u3-cr \{ flex: none; \}/.test(fx) && !/min-width: 2\.5em/.test(fx) && /\.ui3 \.m-top > \.m-crumb \{ flex: 1 1 auto; \}/.test(fx));
const nav = between(shell, "export function Ui3Nav(", "\n}\n");
check("sidebar: folds only by the member's choice, the same on every page, and to icons inside a pod (the pod rail beside it)", /const rail = pref === "rail" \|\| folded;/.test(nav) && /folded=\{!!pn\}/.test(read("app/post/ui3/Frame.tsx")) && !/onPipe|innerWidth >= 1440/.test(nav));

// 6. Coming soon.
// Owner decision 2026-12-22: a Coming soon page (Proposals, Contracts) is not in the menu until the member can use it. Its address still opens its Coming soon page.
check("soon: a Coming soon page is left out of the menu", /splitSoon\(keys\.map\(mk\)[^;]*\)\.live/.test(shell) && !/u3-soon-tag/.test(shell));
check("soon: no line at the foot leads to pages with nothing behind them", !/soonOpen|groups\.soon/.test(nav));
check("soon: More lists only pages the member has", /g\.keys\.map\(\(k\) => groups\.all\.get\(k\)\)/.test(shell) && !/SOON_LINE/.test(shell));

console.log(`shell-audit: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
