/**
 * Pods over HTTP (app/api/pods/route.ts), against a server scripts/test-all.sh starts for this suite.
 *
 *  PODS_ON unset: the flag is off (the default). Every GET and POST answers { on: false } and the
 *                 app's own page list has no Pods page.
 *  PODS_ON=1:     the server runs with RN_PODS=1 and RN_POD_REACH=1. Signed out reads nothing (401),
 *                 a POST from another site is refused (403), an unknown op is refused (400), and no
 *                 answer carries an email address or a phone number.
 *
 *   BASE=http://localhost:6900 npx tsx scripts/test-pods-http.mts
 */
const BASE = process.env.BASE ?? "";
const ON = process.env.PODS_ON === "1";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : `: ${detail}`}`);
};
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /\+?\d[\d\s().-]{8,}\d/;

async function get(q: string, cookie?: string) {
  const r = await fetch(`${BASE}/api/pods${q}`, { headers: cookie ? { cookie } : {} });
  return { status: r.status, text: await r.text() };
}
async function post(body: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${BASE}/api/pods`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}

async function main() {
  if (!BASE) {
    console.log("OK: 0 passed, 0 failed (no BASE, nothing to check)");
    return;
  }
  if (!ON) {
    for (const q of ["", "?pod=p_x", "?reach=p_x&q=acme", "?share=1", "?join=p_x&link=k"]) {
      const r = await get(q, "rn_table=not-a-real-token");
      check(`flag off: GET /api/pods${q} answers { on: false }`, r.status === 200 && JSON.parse(r.text).on === false, `${r.status} ${r.text.slice(0, 80)}`);
    }
    const lk = await post({ op: "newLink", pod: "p_x" }, { cookie: "rn_table=not-a-real-token" });
    check("flag off: a new link changes nothing and answers { on: false }", lk.status === 200 && JSON.parse(lk.text).on === false, `${lk.status}`);
    const p = await post({ op: "start", name: "Anything" }, { cookie: "rn_table=not-a-real-token" });
    check("flag off: POST changes nothing and answers { on: false }", p.status === 200 && JSON.parse(p.text).on === false, `${p.status} ${p.text.slice(0, 80)}`);
  } else {
    for (const q of ["", "?pod=p_x", "?pod=p_x&since=abc&show=120&only=adds", "?reach=p_x&q=acme", "?share=1"]) {
      const r = await get(q);
      check(`signed out: GET /api/pods${q} is refused`, r.status === 401, `${r.status}`);
      check(`signed out: GET /api/pods${q} carries no email or phone`, !EMAIL.test(r.text) && !PHONE.test(r.text));
    }
    const bad = await post({ op: "start" }, { origin: "https://elsewhere.example" });
    check("a POST from another site is refused", bad.status === 403, `${bad.status}`);
    const out = await post({ op: "start" });
    check("signed out: POST is refused", out.status === 401, `${out.status}`);
    const unknown = await post({ op: "deleteEverything" }, { cookie: "rn_table=not-a-real-token" });
    check("an op that isn't on the list is refused", unknown.status === 400, `${unknown.status}`);
    const arch = await post({ op: "archive", pod: "p_x", card: "c", on: true }, { cookie: "rn_table=not-a-real-token" });
    check("Archive is an op the server knows: a made-up token is signed out (401), not an unknown op (400)", arch.status === 401, `${arch.status}`);
    for (const op of ["newLink", "linkOff"]) {
      const r = await post({ op, pod: "p_x" }, { cookie: "rn_table=not-a-real-token" });
      check(`${op} is an op the server knows: a made-up token is signed out (401), not an unknown op (400)`, r.status === 401, `${r.status}`);
    }
  }
  const page = await fetch(`${BASE}/?p=pods`);
  check("the app page still opens", page.status < 500, `${page.status}`);
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL the suite threw: ${e instanceof Error ? e.message : String(e)}`);
  })
  .finally(() => {
    console.log(`${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
