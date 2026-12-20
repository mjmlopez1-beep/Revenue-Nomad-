/**
 * Cache headers for Merlin's own files and logos that are never a server error (next.config.ts, lib/logo.ts,
 * lib/serviceIcon.ts). In process, made-up ids only; nothing is fetched.
 *
 *   npx tsx scripts/test-static-cache.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A data folder of its own: the logo cache never touches a real volume.
const DIR = mkdtempSync(path.join(tmpdir(), "rn-static-"));
process.env.RN_DATA_DIR = DIR;
process.once("exit", () => rmSync(DIR, { recursive: true, force: true }));

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
};

const cfg = (await import("../next.config")).default;
const rules = (await cfg.headers!()) as { source: string; headers: { key: string; value: string }[] }[];
const cacheOf = (source: string) => rules.find((r) => r.source === source)?.headers.find((h) => h.key === "Cache-Control")?.value;
for (const d of ["brand", "brands", "integrations", "fonts", "vendor"]) {
  const v = cacheOf(`/${d}/:path*`);
  check(`/${d}/ files are kept a day and served stale for a week`, v === "public, max-age=86400, stale-while-revalidate=604800", v);
}
check("security headers still on every path", !!rules.find((r) => r.source === "/:path*"));
check("no rule touches /_next (Next marks hashed files immutable itself) or /api", !rules.some((r) => r.source.startsWith("/_next") || (r.source.startsWith("/api") && r.headers.some((h) => h.key === "Cache-Control"))));

const logo = readFileSync("lib/logo.ts", "utf8");
check("a logo busy or still looking asks again with 429, never a 5xx", /const askAgain = [^\n]*status: 429/.test(logo) && !/status: 50\d/.test(logo));
check("any failure finding a logo answers no logo (the tile), never a server error", /return await logoAnswer\(req, publicId\);\s*\} catch \{\s*return noLogoFor\(req, false\);/.test(logo));
check("the page asks again on 429 as on 503", /r\.status === 503 \|\| r\.status === 429/.test(readFileSync("app/ui/shared.tsx", "utf8")));
check("a service icon that fails is no logo, never a server error", /img = await serviceIcon\(key\);\s*\} catch \{\s*return noLogoFor\(req, false\);/.test(readFileSync("lib/serviceIcon.ts", "utf8")));

const { logoResponse } = await import("../lib/logo");
for (const id of ["not-a-company", "c_made_up_0000", "%00", ""]) {
  const r = await logoResponse(new Request("http://127.0.0.1/api/logo/x", { headers: { "sec-fetch-dest": "image" } }), id);
  check(`a logo for an unknown id (${JSON.stringify(id)}) is no logo, not an error`, r.status < 500, r.status);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
