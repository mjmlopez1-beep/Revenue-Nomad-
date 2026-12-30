// One shift for every process of a run (ZZ_OFF, ms), so a server started later agrees with its test.
const off = Number(process.env.ZZ_OFF || 0), D = globalThis.Date;
if (off && !D.__zz) {
  const real = D.now, now = () => real() + off; D.now = now;
  const F = new Proxy(D, {
    construct(t, a, n) { return Reflect.construct(t, a.length ? a : [now()], n === F ? t : n); },
    apply() { return new D(now()).toString(); },
    get(t, k, r) { return k === "__zz" ? true : Reflect.get(t, k); },
  });
  D.prototype.constructor = F;
  globalThis.Date = F;
  const f = Intl.DateTimeFormat.prototype, d = Object.getOwnPropertyDescriptor(f, "format");
  Object.defineProperty(f, "format", { ...d, get() { const g = d.get.call(this); return (x) => g(x === undefined ? now() : x); } });
  const p = f.formatToParts; f.formatToParts = function (x) { return p.call(this, x === undefined ? now() : x); };
}
