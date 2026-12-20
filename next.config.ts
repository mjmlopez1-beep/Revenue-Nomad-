import type { NextConfig } from "next";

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

const nextConfig: NextConfig = {
  // DOCKER_BUILD=1 produces the self-contained .next/standalone server used
  // by the Dockerfile; plain `next build` + `next start` works everywhere else.
  output: process.env.DOCKER_BUILD ? "standalone" : undefined,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/((?!oauth/|api/oauth/).*)", headers: COOP },
      ...STATIC_DIRS.map((d) => ({ source: `/${d}/:path*`, headers: STATIC_CACHE })),
    ];
  },
};

export default nextConfig;
