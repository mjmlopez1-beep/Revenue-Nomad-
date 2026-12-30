import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * What the server's own answers come from, as two short hashes made when the app is built (lib/codeKey.ts reads them):
 * `radar`, the files that shape Crystal Ball's whole-table passes, and `lib`, every server file, the plain TypeScript the
 * server shares with the pages, the packages and the sealed data files. What a server worked out is kept across a restart only under them, so a deploy that
 * changes only pages starts with it, and one that changes the server's code does not take an answer the new code would not make.
 */
function codeHashes(): { RN_CODE_LIB: string; RN_CODE_RADAR: string } {
  const had = process.env.RN_CODE_HASHES?.split(".");
  if (had?.length === 2) return { RN_CODE_LIB: had[0], RN_CODE_RADAR: had[1] };
  if (process.argv.includes("start")) return { RN_CODE_LIB: "", RN_CODE_RADAR: "" };
  const files = (dir: string, take: RegExp): string[] =>
    existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => take.test(f)).map((f) => path.join(dir, f)).sort() : [];
  const hash = (list: string[]) => {
    const h = createHash("sha256");
    for (const f of list) h.update(f).update("\0").update(readFileSync(f)).update("\0");
    return h.digest("hex").slice(0, 20);
  };
  const radar = hash(files("lib/radar", /\.ts$/));
  const lib = hash([...files("lib", /\.(ts|json)$/), ...files("app", /\.ts$/), ...files("data", /\.enc$/), "package-lock.json"].filter((f) => existsSync(f)));
  // The build's own worker processes read this file again: the same answer for all of them.
  process.env.RN_CODE_HASHES = `${lib}.${radar}`;
  return { RN_CODE_LIB: lib, RN_CODE_RADAR: radar };
}

/**
 * The Content-Security-Policy (owner QA audit 2026-12-10, SEC-3). Everything the pages load is Merlin's own: scripts,
 * styles, the fonts (bundled), logos through /api/logo, pictures as data: or blob: (signatures, a proposal's logo, a
 * file being uploaded) and pdf.js's worker. So nothing but 'self' is allowed, no page may be framed, no plugin runs,
 * no <base> can move the links, and a form or a fetch can only go to Merlin. Stripe, Google, Slack, Clay and the
 * connector's apps are reached by a plain navigation, which this policy leaves alone.
 *
 * script-src keeps 'unsafe-inline' for now: the pages are built ahead of time and Next writes their data as inline
 * scripts, which a static page can't give a per-request nonce (a nonce needs every page rendered on each request).
 * There is no 'unsafe-eval' and no outside host, so a script can only come from Merlin's own files or the page itself.
 * style-src keeps 'unsafe-inline' for the style attributes React writes.
 */
// `next dev` only: its hot reload evaluates code and holds a socket open. A built server gets neither.
const DEV = process.env.NODE_ENV === "development";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${DEV ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${DEV ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "media-src 'self' data: blob:",
  "frame-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * The one page that holds something of another company's: Google's file picker (app/api/integrations/google/drive/page, RN_GDRIVE).
 * It is a page of its own so that no other page of Merlin's has to allow Google's script or frame. No inline script runs on it.
 */
const PICKER_CSP = [
  "default-src 'none'",
  "script-src 'self' https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://www.gstatic.com https://ssl.gstatic.com",
  "img-src 'self' data: https://ssl.gstatic.com https://www.gstatic.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https://apis.google.com",
  "frame-src https://docs.google.com https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const PICKER_PAGE = "/api/integrations/google/drive/page";

/**
 * Sent with every page and API answer. HSTS only takes effect over https, so localhost is unchanged.
 * Permissions-Policy: Merlin uses no camera, microphone or location (nor payment, USB and the rest), so they are off
 * for the page and anything in it.
 */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: CSP },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), browsing-topics=()" },
];

/**
 * Cross-Origin-Opener-Policy: same-origin, so a page that opened Merlin (or one Merlin opened on another site) holds
 * no handle on its window. Every sign-in and connect flow Merlin starts (Google, Slack, Clay, Granola, Stripe) leaves
 * and comes back by a full-page redirect, and the windows Merlin opens itself are its own pages or opened with
 * noopener, so none of them needs an opener. The one exception is the connector's own OAuth pages (/oauth/consent and
 * /api/oauth/*): Claude or ChatGPT opens those in a window of its own and may wait on it, so they keep the default.
 */
const COOP = [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }];

/**
 * Merlin's own pictures, fonts and scripts in public/ (no hash in their names): kept by the browser for a day and served
 * from its cache for a week while it checks again, instead of max-age=0 (every page asked for each one again, and under
 * load the server's thread answered them behind the tables, 2026-12-20). Next already marks its hashed /_next/static files
 * immutable for a year. A changed file here reaches everyone within a day.
 */
const STATIC_CACHE = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
const STATIC_DIRS = ["brand", "brands", "integrations", "fonts", "vendor", "email"];

/**
 * What a page or an answer says about the page before it (Referrer-Policy). A route's own header loses to the line for every
 * address, so the addresses that need more are said here and nowhere else (scripts/test-headers.mts, on the served header).
 * `strict-origin`: Merlin's name and never the rest of the address, for a page opened by a personal link. Not `no-referrer` there:
 * a browser then sends no Origin with a form. `no-referrer`: the addresses that only answer or send on.
 */
const ORIGIN_ONLY = [{ key: "Referrer-Policy", value: "strict-origin" }];
const NO_REFERRER = [{ key: "Referrer-Policy", value: "no-referrer" }];
const LINK_PAGES = ["/c/:x", "/claim/:x", "/i/:x", "/l/:x", "/s/:x", "/sign/:x", "/signed/:x", "/oauth/:path*", "/api/pulse/stop", "/api/grow/stop", "/api/claim-mail/stop", "/api/table/unsubscribe"];
const SENDS_ON = ["/api/go", "/api/radar/go", "/api/account/restore", "/api/oauth/:path*", "/api/integrations/:path*"];

const nextConfig: NextConfig = {
  // DOCKER_BUILD=1 produces the self-contained .next/standalone server used
  // by the Dockerfile; plain `next build` + `next start` works everywhere else.
  output: process.env.DOCKER_BUILD ? "standalone" : undefined,
  poweredByHeader: false,
  // On GitHub the type check is a job of its own beside the builds (.github/workflows), so a build there leaves it out.
  // Unset everywhere else: `npm run build` and the Dockerfile check the types as they always did.
  typescript: { ignoreBuildErrors: process.env.RN_BUILD_SKIP_TYPES === "1" },
  env: codeHashes(),
  // An SOW's PDF is read in a thread that loads pdf.js by its path (lib/proposals/reader/pdfPages.ts): the self-contained
  // server has those files only when they are named here. Without them the PDF is read in the server's own thread.
  // So is the process it is read in (the file below).
  outputFileTracingIncludes: Object.fromEntries(["/api/money/sow", "/api/integrations/google/drive"].map((r) => [r, ["./.next/server/fileprocess.js", "./node_modules/zod/**/*.{js,cjs,json}", "./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"]])),
  // The process a member's file is read in (lib/apart/child.ts), as one file beside the server's own: `.next/server/fileprocess.js`.
  webpack(config, { isServer, nextRuntime }) {
    if (isServer && nextRuntime === "nodejs") {
      const entry = config.entry;
      config.entry = async () => ({ ...(typeof entry === "function" ? await entry() : entry), fileprocess: { import: "./lib/apart/child.ts", runtime: false } });
      const split = config.optimization?.splitChunks;
      if (split?.chunks === "all") split.chunks = (chunk: { name?: string }) => chunk.name !== "fileprocess";
    }
    return config;
  },
  // Next builds in processes of its own unless the line above is there; it still does.
  experimental: { webpackBuildWorker: true },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // After the line above, so each takes the place of that line here.
      ...LINK_PAGES.map((source) => ({ source, headers: ORIGIN_ONLY })),
      { source: "/:path*", has: [{ type: "query", key: "k" }], headers: ORIGIN_ONLY },
      { source: "/:path*", has: [{ type: "query", key: "link" }], headers: ORIGIN_ONLY },
      ...SENDS_ON.map((source) => ({ source, headers: NO_REFERRER })),
      // Google's picker is told which site opened it, and its key works for that site alone.
      { source: PICKER_PAGE, headers: ORIGIN_ONLY },
      { source: PICKER_PAGE, headers: [{ key: "Content-Security-Policy", value: PICKER_CSP }] },
      // Where a website builder sends the member back, with a key in the address (WordPress: the password made for Merlin). A route's
      // own Referrer-Policy loses to the line above, so it is said here: no browser passes that address on.
      { source: "/api/integrations/:builder(webflow|wordpress|lovable|wix)/callback", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      { source: "/((?!oauth/|api/oauth/).*)", headers: COOP },
      ...STATIC_DIRS.map((d) => ({ source: `/${d}/:path*`, headers: STATIC_CACHE })),
    ];
  },
};

export default nextConfig;
