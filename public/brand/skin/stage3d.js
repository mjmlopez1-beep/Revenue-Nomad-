// Merlin story, version 2. A 3D line-drawn terraced tower rendered on canvas, driven by scroll.
// Timeline: anime.js v4 (MIT). Renderer: painter's algorithm with hidden-line fills, orthographic camera.
// Ported verbatim from merlin-home stage3d.js (v=1796057622). Changed only: asset paths (illustrated
// portraits and a drawn company mark shipped under /brand/skin/) and the sample company's name
// (a real company before, now Larkspur, which is made up).
// Added for the owner (2026-12-02): the five rings that become the tower turn on their own, on a clock and
// not on scroll, for as long as they are apart (RING below); the scroll story is otherwise as built.
(function () {
  var A = window.anime, root = document.querySelector(".story-pin"), wrap = document.querySelector(".story-wrap");
  if (!A || !root) return;
  var cv = root.querySelector("canvas.stage"), ctx = cv.getContext("2d");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var stacked = window.innerWidth < 900;
  if (stacked) document.documentElement.classList.add("story-stacked");
  var TAU = Math.PI * 2, D = Math.PI / 180;
  function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  var rr = rnd(11);
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  function mix(c1, c2, t) { return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]; }
  function rgba(c, a) { return "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + a + ")"; }
  var BONE = [243, 239, 230], EVER = [11, 29, 24], GOLD = [242, 182, 58], LIME = [201, 242, 77], SAGE = [147, 171, 159];

  // ---------- state the timeline animates
  var S = { scatter: 1, explode: 1, yaw: 20, pitch: 26, roll: -38, zoom: 0.8, bg: 0, twist: 1, labels: 0, dots: 0, you: 0, path: 0, who: 0, ticks: 0, arcs: 0, gauge: 0, price: 0, seat: 0, spin: 0, co: 0, card: 0, net: 0, wf: 0 };

  // ---------- model: five terraces, a tholos and a dome
  var NT = 5, RAD = [300, 244, 190, 138, 90], TH = 68, SEG = 48;
  var TWIST = [0, 74, 151, 218, 292];
  var tiers = [];
  // ---------- the rings turn on their own: each ring about its own axis, alternate rings the other way, a turn
  // in about 24 to 30 seconds. Time drives it, never scroll. It shows in full while the rings are apart
  // (S.scatter 1) and eases out as they close into the tower; the angle is only folded back to one turn
  // when that cannot show (rings fully apart, or fully closed), so nothing ever jumps. Off under reduced motion.
  var RING = { a: [0, 0, 0, 0, 0], w: [15, -13, 14, -12, 13], last: 0, on: true };
  function ringStep(now, k) {
    var dt = RING.last ? Math.min(0.1, (now - RING.last) / 1000) : 0; RING.last = now;
    for (var i = 0; i < NT; i++) {
      RING.a[i] += RING.w[i] * D * dt;
      if (k >= 0.999 || k <= 0.001) RING.a[i] = ((RING.a[i] + Math.PI) % TAU + TAU) % TAU - Math.PI;
    }
  }
  function Mesh() { this.v = []; this.faces = []; this.lines = []; this.dots = []; }
  Mesh.prototype.p = function (x, y, z) { this.v.push([x, y, z]); return this.v.length - 1; };
  Mesh.prototype.face = function (idx, ref, edges, kind) {
    var a = this.v[idx[0]], b = this.v[idx[1]], c = this.v[idx[2]];
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var cx = 0, cy = 0, cz = 0, self = this; idx.forEach(function (i) { cx += self.v[i][0]; cy += self.v[i][1]; cz += self.v[i][2]; });
    cx /= idx.length; cy /= idx.length; cz /= idx.length;
    if (nx * (cx - ref[0]) + ny * (cy - ref[1]) + nz * (cz - ref[2]) < 0) { idx = idx.slice().reverse(); if (edges) { var e = edges.slice(0, -1).reverse(); e.push(edges[edges.length - 1]); edges = e; } }
    this.faces.push({ i: idx, e: edges || null, k: kind || 0 });
  };
  Mesh.prototype.line = function (a, b, n, col, w) { this.lines.push({ a: a, b: b, n: n || null, c: col || 0, w: w || 1 }); };
  function ring(m, r, y, n) { var o = []; for (var k = 0; k < n; k++) { var a = k / n * TAU; o.push(m.p(r * Math.cos(a), y, r * Math.sin(a))); } return o; }
  function cylinder(m, r, y0, y1, n, vEvery, kind) {
    var b = ring(m, r, y0, n), t = ring(m, r, y1, n);
    for (var k = 0; k < n; k++) { var k2 = (k + 1) % n; m.face([b[k], b[k2], t[k2], t[k]], [0, (y0 + y1) / 2, 0], [true, !!vEvery && (k2 % vEvery === 0), true, !!vEvery && (k % vEvery === 0)], kind); }
  }
  function annulus(m, r0, r1, y, n, kind) {
    var o = ring(m, r0, y, n), i = ring(m, r1, y, n);
    for (var k = 0; k < n; k++) { var k2 = (k + 1) % n; m.face([o[k], o[k2], i[k2], i[k]], [0, y - 10, 0], [true, false, true, false], kind); }
  }
  function box(m, cx, cy, cz, sx, sy, sz, ang, kind) {
    var c = Math.cos(ang), s = Math.sin(ang), P = [];
    [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].forEach(function (q) {
      var x = q[0] * sx / 2, z = q[2] * sz / 2; P.push(m.p(cx + x * c - z * s, cy + q[1] * sy / 2, cz + x * s + z * c));
    });
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]].forEach(function (f) { m.face(f.map(function (i) { return P[i]; }), [cx, cy, cz], null, kind); });
  }
  function near0(a, lim) { return Math.abs(((a + Math.PI) % TAU) - Math.PI) < lim; }
  function buildTier(i) {
    var m = new Mesh(), R = RAD[i], Rn = i < NT - 1 ? RAD[i + 1] : 46, k, a, n, s;
    cylinder(m, R, 0, TH, SEG, 4, 0);
    annulus(m, R, Rn, TH, SEG, 1);
    if (i === 0) { cylinder(m, R + 14, -12, 0, SEG, 0, 0); annulus(m, R + 14, R, 0, SEG, 1); for (k = 0; k < SEG; k += 2) { a = (k + 0.5) / SEG * TAU; if (near0(a, 0.2)) continue; box(m, (R + 20) * Math.cos(a), -2, (R + 20) * Math.sin(a), 14, 20, 22, a, 0); } }
    var na = Math.max(6, Math.round(R / 22)), half = TAU / na * 0.3;
    for (k = 0; k < na; k++) {
      var mid = (k + 0.5) / na * TAU; if (near0(mid, 0.32)) continue;
      n = [Math.cos(mid), 0, Math.sin(mid)]; var pts = [], RR = R + 0.6;
      var P = function (ang, y) { return m.p(RR * Math.cos(ang), y, RR * Math.sin(ang)); };
      pts.push(P(mid - half, 4)); pts.push(P(mid - half, TH * 0.5));
      for (var t = 1; t < 8; t++) { var an = Math.PI * t / 8; pts.push(P(mid - half * Math.cos(an), TH * 0.5 + TH * 0.28 * Math.sin(an))); }
      pts.push(P(mid + half, TH * 0.5)); pts.push(P(mid + half, 4));
      for (var q = 0; q < pts.length - 1; q++) m.line(pts[q], pts[q + 1], n, 0, 1);
      var k0 = P(mid - half * 0.25, TH * 0.78), k1 = P(mid + half * 0.25, TH * 0.78), k2 = P(mid + half * 0.3, TH * 0.9), k3 = P(mid - half * 0.3, TH * 0.9);
      m.line(k0, k1, n); m.line(k1, k2, n); m.line(k2, k3, n); m.line(k3, k0, n);
    }
    var nb = SEG * 2, prev = null;
    for (k = 0; k <= nb; k++) {
      a = k / nb * TAU; n = [Math.cos(a), 0, Math.sin(a)];
      if (near0(a, 0.16)) { prev = null; continue; }
      var top = m.p((R - 1) * Math.cos(a), TH + 11, (R - 1) * Math.sin(a)), bot = m.p((R - 1) * Math.cos(a), TH, (R - 1) * Math.sin(a));
      m.line(bot, top, n); if (prev != null) m.line(prev, top, n); prev = top;
    }
    var steps = 6;
    if (i < NT - 1) { var r0 = Rn + (R - Rn) * 0.94; for (s = 0; s < steps; s++) { var rm = lerp(r0, Rn, (s + 0.5) / steps), hh = TH * (s + 1) / steps; box(m, rm, TH + hh / 2, 0, (r0 - Rn) / steps, hh, 30, 0, 2); } }
    if (i === 0) for (s = 0; s < steps; s++) { var rm2 = lerp(R + 74, R + 14, (s + 0.5) / steps), h2 = TH * (s + 1) / steps; box(m, rm2, h2 / 2 - 6, 0, 60 / steps, h2 + 12, 34, 0, 2); }
    var nd = [34, 26, 18, 10, 0][i];
    for (k = 0; k < nd; k++) { a = rr() * TAU; var rad = lerp(Rn + 12, R - 12, Math.sqrt(rr())), g = rr() < 0.2, sd = rr(); if (near0(a, 0.3)) continue; m.dots.push({ i: m.p(rad * Math.cos(a), TH + 1, rad * Math.sin(a)), g: g, s: sd }); }
    if (i === NT - 1) {
      cylinder(m, 46, TH, TH + 52, 16, 2, 0);
      annulus(m, 52, 46, TH + 52, 16, 1);
      var nl = 5, nlon = 16, prevRing = ring(m, 46, TH + 56, nlon);
      for (var l = 1; l <= nl; l++) {
        var ph = l / nl * Math.PI / 2, rad2 = 46 * Math.cos(ph), yy = TH + 56 + 44 * Math.sin(ph), cur = l < nl ? ring(m, rad2, yy, nlon) : null, apex = l === nl ? m.p(0, yy, 0) : -1;
        for (k = 0; k < nlon; k++) { var kk = (k + 1) % nlon; if (cur) m.face([prevRing[k], prevRing[kk], cur[kk], cur[k]], [0, TH + 56, 0], null, 3); else m.face([prevRing[k], prevRing[kk], apex], [0, TH + 56, 0], null, 3); }
        prevRing = cur;
      }
      m.line(m.p(0, TH + 100, 0), m.p(0, TH + 124, 0), null, 0, 1.5);
    }
    m.sc = { ox: (rr() - 0.5) * 760, oy: (rr() - 0.5) * 420, oz: (rr() - 0.5) * 300, rx: (rr() - 0.5) * 2.2, rz: (rr() - 0.5) * 2.2, ry: (rr() - 0.5) * 3 };
    m.V = m.v.map(function () { return [0, 0, 0]; });
    return m;
  }
  for (var ti = 0; ti < NT; ti++) tiers.push(buildTier(ti));

  var dial = new Mesh();
  (function () {
    var k, a;
    for (k = 0; k < 240; k++) { a = k / 240 * TAU; var long = k % 10 === 0, r0 = 352, r1 = long ? 378 : k % 5 === 0 ? 370 : 364; dial.line(dial.p(r0 * Math.cos(a), -12, r0 * Math.sin(a)), dial.p(r1 * Math.cos(a), -12, r1 * Math.sin(a)), null, 0, long ? 1.4 : 1); }
    for (k = 0; k < 96; k++) { a = k / 96 * TAU; dial.line(dial.p(404 * Math.cos(a), -12, 404 * Math.sin(a)), dial.p(404 * Math.cos(a + TAU / 96), -12, 404 * Math.sin(a + TAU / 96)), null, 0, 1); }
    dial.V = dial.v.map(function () { return [0, 0, 0]; });
  })();

  // ---------- camera and transforms
  var W = 0, H = 0, DPR = 1, CX = 0, CY = 0, SC = 1, CY0 = 0, SC0 = 1, narrow = false, dirty = true;
  function resize() {
    if (stacked) { targets.forEach(sizeTarget); return; }
    DPR = Math.min(window.devicePixelRatio || 1, 3); W = root.clientWidth; H = root.clientHeight; narrow = W < 900;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cv.style.width = W + "px"; cv.style.height = H + "px";
    CX = narrow ? W * 0.5 : W * 0.63; CY0 = narrow ? H * 0.3 : H * 0.46; CY = CY0; SC0 = (narrow ? Math.min(W * 1.0, H * 0.56) : Math.min(W * 0.6, H * 1.0)) / 900; SC = SC0;
    dirty = true;
  }
  var targets = [];
  function sizeTarget(tg) {
    var w = tg.cv.parentNode.clientWidth, h = Math.round(w * tg.k), dpr = Math.min(window.devicePixelRatio || 1, 3);
    tg.cv.width = Math.round(w * dpr); tg.cv.height = Math.round(h * dpr); tg.cv.style.width = w + "px"; tg.cv.style.height = h + "px";
    tg.W = w; tg.H = h; tg.DPR = dpr;
  }
  function useTarget(tg) {
    cv = tg.cv; ctx = tg.ctx; W = tg.W; H = tg.H; DPR = tg.DPR; narrow = true;
    CX = W * 0.5; CY0 = H * tg.cy; CY = CY0; SC0 = Math.min(W * 0.96, H * 0.9) / 900 * tg.s; SC = SC0;
  }
  var G = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  function rot3(ry, rx, rz) {
    var cy = Math.cos(ry), sy = Math.sin(ry), ce = Math.cos(rx), se = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    var a = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
    var b = [a[0], a[1], a[2], ce * a[3] - se * a[6], ce * a[4] - se * a[7], ce * a[5] - se * a[8], se * a[3] + ce * a[6], se * a[4] + ce * a[7], se * a[5] + ce * a[8]];
    return [cz * b[0] - sz * b[3], cz * b[1] - sz * b[4], cz * b[2] - sz * b[5], sz * b[0] + cz * b[3], sz * b[1] + cz * b[4], sz * b[2] + cz * b[5], b[6], b[7], b[8]];
  }
  var YC = 215;
  function tierPose(i) {
    var m = tiers[i], k = S.scatter, rot = (TWIST[i] * S.twist) * D + S.spin * (i % 2 ? -1 : 1) * TAU + S.wf * (i % 2 ? -1 : 1) * (0.5 + i * 0.22) + m.sc.ry * k + (RING.on ? RING.a[i] * k : 0);
    return { L: rot3(rot, m.sc.rx * k, m.sc.rz * k), t: [m.sc.ox * k, i * TH + (i - 2) * 96 * S.explode - YC + m.sc.oy * k, m.sc.oz * k], rot: rot };
  }
  function xf(L, t, p, out) {
    var x = L[0] * p[0] + L[1] * p[1] + L[2] * p[2] + t[0], y = L[3] * p[0] + L[4] * p[1] + L[5] * p[2] + t[1], z = L[6] * p[0] + L[7] * p[1] + L[8] * p[2] + t[2], s = SC * S.zoom;
    out[0] = CX + s * (G[0] * x + G[1] * y + G[2] * z);
    out[1] = CY - s * (G[3] * x + G[4] * y + G[5] * z);
    out[2] = G[6] * x + G[7] * y + G[8] * z;
    return out;
  }
  var ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  function wrapPi(a) { a = ((a % TAU) + TAU) % TAU; return a > Math.PI ? a - TAU : a; }

  // ---------- the path: from you, up each stair and around each terrace, to the top
  var pathPts = [], pathLen = 0, whoPt = [0, 0, 0], youPt = [0, 0, 0], topPt = [0, 0, 0];
  function buildPath(poses) {
    // One clean route: straight to the first stair, then on each terrace a single arc at the radius
    // where its stair begins, a square turn onto the stair, and a straight climb.
    var raw = [];
    function add(i, x, y, z) { raw.push(xf(poses[i].L, poses[i].t, [x, y, z], [0, 0, 0])); }
    add(0, RAD[0] + 112, -8, 0);
    add(0, RAD[0] + 74, -8, 0);
    add(0, RAD[0] + 14, TH + 1.5, 0);
    var whoIdx = 0;
    for (var i = 0; i < NT - 1; i++) {
      var R = RAD[i], Rn = RAD[i + 1], rw = Rn + (R - Rn) * 0.9;
      var from = i === 0 ? 0 : wrapPi(poses[i - 1].rot - poses[i].rot);
      if (i > 0) add(i, rw * Math.cos(from), TH + 1.5, rw * Math.sin(from));
      var n = Math.max(2, Math.ceil(Math.abs(from) / 0.035));
      for (var s = 1; s <= n; s++) { var an = from * (1 - s / n); add(i, rw * Math.cos(an), TH + 1.5, rw * Math.sin(an)); if (i === 2 && s === Math.floor(n / 2)) whoIdx = raw.length - 1; }
      add(i, Rn + (R - Rn) * 0.86, TH + 1.5, 0);
      add(i, Rn + 4, TH * 2 + 1.5, 0);
    }
    var fromT = wrapPi(poses[NT - 2].rot - poses[NT - 1].rot), rT = 70;
    add(NT - 1, rT * Math.cos(fromT), TH + 1.5, rT * Math.sin(fromT));
    add(NT - 1, 52 * Math.cos(fromT), TH + 1.5, 52 * Math.sin(fromT));
    whoPt = raw[Math.max(whoIdx, 1)];
    youPt = raw[0];
    topPt = xf(poses[NT - 1].L, poses[NT - 1].t, [0, TH + 100, 0], [0, 0, 0]);
    // drop points that sit on top of each other, then round every real corner with a fixed radius
    var pts = [raw[0]];
    for (var k = 1; k < raw.length; k++) { var p = pts[pts.length - 1]; if (Math.hypot(raw[k][0] - p[0], raw[k][1] - p[1]) > 0.6) pts.push(raw[k]); }
    var out = [pts[0]], RADF = 14 * Math.max(0.6, SC * S.zoom * 1.6);
    for (k = 1; k < pts.length - 1; k++) {
      var A0 = pts[k - 1], B0 = pts[k], C0 = pts[k + 1];
      var ux = B0[0] - A0[0], uy = B0[1] - A0[1], vx = C0[0] - B0[0], vy = C0[1] - B0[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      var cosT = (ux * vx + uy * vy) / ((lu * lv) || 1);
      if (cosT > 0.995) { out.push(B0); continue; }
      var d = Math.min(RADF, lu * 0.45, lv * 0.45), P0 = [B0[0] - ux / lu * d, B0[1] - uy / lu * d, lerp(B0[2], A0[2], d / lu)], P1 = [B0[0] + vx / lv * d, B0[1] + vy / lv * d, lerp(B0[2], C0[2], d / lv)];
      for (var q = 0; q <= 8; q++) { var t = q / 8, mt = 1 - t; out.push([mt * mt * P0[0] + 2 * mt * t * B0[0] + t * t * P1[0], mt * mt * P0[1] + 2 * mt * t * B0[1] + t * t * P1[1], mt * mt * P0[2] + 2 * mt * t * B0[2] + t * t * P1[2]]); }
    }
    out.push(pts[pts.length - 1]);
    var len = 0; out[0].l = 0; for (k = 1; k < out.length; k++) { len += Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]); out[k].l = len; }
    pathPts = out; pathLen = len;
  }

  // ---------- draw
  var items = [], tessImg = new Image(), logoImg = new Image(); tessImg.src = "/brand/skin/people/tess.svg"; logoImg.src = "/brand/skin/larkspur.svg"; var leeImg = new Image(), jamImg = new Image(); leeImg.src = "/brand/skin/people/lee.svg"; jamImg.src = "/brand/skin/people/jamie.svg";
  var LABELS = ["WHO IS HIRING", "WHY THEY HIRED", "WHO HELD THE SEAT", "WHAT IT PAID", "WHO DECIDES"];
  var MONO = "'Geist Mono', ui-monospace, monospace", SANS = "'Plus Jakarta Sans', system-ui, sans-serif";
  function render() {
    var bgc = mix(BONE, EVER, S.bg), ink = mix(EVER, BONE, S.bg), i, k, q;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = rgba(bgc, 1); ctx.fillRect(0, 0, W, H);
    if (narrow && !stacked) { CY = CY0 - H * 0.085 * S.card; SC = SC0 * (1 - 0.26 * S.card); }
    G = rot3(S.yaw * D, S.pitch * D, S.roll * D);
    var poses = [];
    for (i = 0; i < NT; i++) { var ps = tierPose(i), m = tiers[i]; poses.push(ps); for (k = 0; k < m.v.length; k++) xf(ps.L, ps.t, m.v[k], m.V[k]); }
    var seatFill = mix(bgc, GOLD, S.seat), topFill = mix(bgc, ink, 0.04), stairFill = mix(bgc, ink, 0.08);
    items.length = 0;
    for (i = 0; i < NT; i++) {
      var mm = tiers[i], V = mm.V, L = poses[i].L;
      for (k = 0; k < mm.faces.length; k++) {
        var f = mm.faces[k], a = V[f.i[0]], b = V[f.i[1]], c = V[f.i[2]];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) continue;
        var z = 0; for (q = 0; q < f.i.length; q++) z += V[f.i[q]][2];
        items.push({ t: 0, z: z / f.i.length, f: f, V: V });
      }
      for (k = 0; k < mm.lines.length; k++) {
        var ln = mm.lines[k];
        if (ln.n) { var lx = L[0] * ln.n[0] + L[2] * ln.n[2], ly = L[3] * ln.n[0] + L[5] * ln.n[2], lz = L[6] * ln.n[0] + L[8] * ln.n[2]; if (G[6] * lx + G[7] * ly + G[8] * lz <= 0.03) continue; }
        items.push({ t: 1, z: (V[ln.a][2] + V[ln.b][2]) / 2 + 3, a: V[ln.a], b: V[ln.b], w: ln.w, c: null, al: 1 });
      }
      if (S.dots > 0.01) for (k = 0; k < mm.dots.length; k++) { var d = mm.dots[k], on = clamp(S.dots * 1.6 - d.s * 0.6, 0, 1); if (on > 0) items.push({ t: 2, z: V[d.i][2] + 4, p: V[d.i], g: d.g, on: on }); }
    }
    buildPath(poses);
    if (S.path > 0.001) {
      var want = S.path * pathLen;
      var run = [pathPts[0]], runZ = pathPts[0][2];
      for (k = 1; k < pathPts.length; k++) {
        var p = pathPts[k - 1], q2 = pathPts[k]; if (p.l >= want) break;
        var e = q2; if (q2.l > want) { var tt = (want - p.l) / (q2.l - p.l); e = [lerp(p[0], q2[0], tt), lerp(p[1], q2[1], tt), lerp(p[2], q2[2], tt)]; }
        run.push(e); runZ = Math.max(runZ, e[2]);
        // break the stroke into runs of about 40px so the tower can still pass in front of it
        if (run.length > 1 && (e.l === undefined || run.length > 6 || q2.l > want)) { items.push({ t: 3, z: (run[0][2] + e[2]) / 2 + 14, pts: run, w: 4.4 + S.seat * 1.8 }); run = [e]; }
      }
      if (run.length > 1) items.push({ t: 3, z: (run[0][2] + run[run.length - 1][2]) / 2 + 14, pts: run, w: 4.4 + S.seat * 1.8 });
    }
    (function drawDial() {
    var gt = poses[0].t.slice(); gt[0] = 0; gt[2] = 0; gt[1] = -YC - 2 * 96 * S.explode;
    if (S.ticks > 0.01) {
      var RL = rot3(S.spin * Math.PI, 0, 0);
      for (k = 0; k < dial.v.length; k++) xf(RL, gt, dial.v[k], dial.V[k]);
      ctx.lineCap = "butt";
      for (k = 0; k < dial.lines.length; k++) { var dl = dial.lines[k]; ctx.beginPath(); ctx.moveTo(dial.V[dl.a][0], dial.V[dl.a][1]); ctx.lineTo(dial.V[dl.b][0], dial.V[dl.b][1]); ctx.strokeStyle = rgba(ink, (k >= 240 ? 0.3 : 0.55) * S.ticks); ctx.lineWidth = dl.w; ctx.stroke(); }
    }
    var o = [0, 0, 0];
    function arc(r, a0, a1, col, w, al) { ctx.beginPath(); var n2 = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 0.05)); for (var s = 0; s <= n2; s++) { var an = lerp(a0, a1, s / n2); xf(ID, gt, [r * Math.cos(an), -12, r * Math.sin(an)], o); if (s) ctx.lineTo(o[0], o[1]); else ctx.moveTo(o[0], o[1]); } ctx.strokeStyle = rgba(col, al); ctx.lineWidth = w; ctx.lineCap = "round"; ctx.stroke(); }
    function lab(an, r, txt, col) { xf(ID, gt, [r * Math.cos(an), -12, r * Math.sin(an)], o); o[0] = clamp(o[0], 62, W - 62); o[1] = Math.max(o[1], 16); ctx.font = "500 " + (narrow ? 10.5 : 12) + "px " + MONO; ctx.fillStyle = col; ctx.textAlign = "center"; ctx.fillText(txt, o[0], o[1]); }
    if (S.arcs > 0.01) { var A2 = S.arcs, sp = S.spin * 3; arc(424, -2.6 + sp, -2.6 + sp + 1.2 * A2, SAGE, 3, 0.8 * A2); arc(424, 2.2 - sp, 2.2 - sp + 0.8 * A2, LIME, 3, 0.9 * A2); arc(424, 0.6 + sp, 0.6 + sp + 0.5 * A2, GOLD, 3, 0.9 * A2); arc(440, 0.9, 0.9 + 4.6 * A2, ink, 1, 0.25 * A2); }
    if (S.gauge > 0.01) {
      var g0 = 1.75, g1 = 3.35, Gg = S.gauge; arc(458, g0, lerp(g0, g1, Gg), ink, 9, 0.2 * Gg); arc(458, lerp(g0, g1, 0.22), lerp(g0, g1, 0.22 + 0.36 * Gg), ink, 9, 0.95 * Gg);
      ctx.globalAlpha = Gg; lab(lerp(g0, g1, 0.36), 494, "MEDIAN $7,500", rgba(ink, 0.9)); ctx.globalAlpha = 1;
      if (S.price > 0.01) { var pa = lerp(g1 + 0.6, lerp(g0, g1, 0.52), S.price); xf(ID, gt, [458 * Math.cos(pa), -12, 458 * Math.sin(pa)], o); ctx.beginPath(); ctx.arc(o[0], o[1], 10, 0, TAU); ctx.fillStyle = rgba(LIME, S.price); ctx.fill(); ctx.strokeStyle = rgba(EVER, S.price); ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = S.price; lab(pa, narrow ? 410 : 498, "YOUR PRICE", rgba(LIME, 1)); ctx.globalAlpha = 1; }
    }
    })();
    items.sort(function (x, y) { return x.z - y.z; });
    ctx.lineJoin = "round";
    var lineC = mix(bgc, ink, 0.6), inkA = rgba(lineC, 1), LW = narrow ? 0.75 : 0.9, ds = Math.max(0.8, SC * S.zoom * 1.3);
    for (k = 0; k < items.length; k++) {
      var it = items[k];
      if (it.t === 0) {
        var ff = it.f, VV = it.V, idx = ff.i;
        ctx.beginPath(); ctx.moveTo(VV[idx[0]][0], VV[idx[0]][1]); for (q = 1; q < idx.length; q++) ctx.lineTo(VV[idx[q]][0], VV[idx[q]][1]); ctx.closePath();
        ctx.fillStyle = rgba(ff.k === 3 ? seatFill : ff.k === 1 ? topFill : ff.k === 2 ? stairFill : bgc, 1); ctx.fill();
        ctx.strokeStyle = ff.k === 3 && S.seat > 0.5 ? rgba(mix(GOLD, EVER, 0.5), 1) : inkA; ctx.lineWidth = LW; ctx.lineCap = "round";
        if (!ff.e) ctx.stroke();
        else { ctx.beginPath(); for (q = 0; q < idx.length; q++) if (ff.e[q]) { var p0 = VV[idx[q]], p1 = VV[idx[(q + 1) % idx.length]]; ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); } ctx.stroke(); }
      } else if (it.t === 3) {
        ctx.beginPath(); ctx.moveTo(it.pts[0][0], it.pts[0][1]); for (q = 1; q < it.pts.length; q++) ctx.lineTo(it.pts[q][0], it.pts[q][1]);
        ctx.strokeStyle = rgba(GOLD, 1); ctx.lineWidth = it.w; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
      } else if (it.t === 1) {
        ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(it.b[0], it.b[1]); ctx.strokeStyle = it.c ? rgba(it.c, it.al) : inkA; ctx.lineWidth = it.c ? it.w : it.w * LW; ctx.lineCap = "round"; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(it.p[0], it.p[1], (it.g ? 3.4 : 2.3) * it.on * ds, 0, TAU); ctx.fillStyle = it.g ? rgba(GOLD, 1) : rgba(ink, 0.9); ctx.fill();
      }
    }
    // the part of the path that runs behind the tower shows through faintly
    if (S.path > 0.001) { var w2 = S.path * pathLen; ctx.beginPath(); ctx.moveTo(pathPts[0][0], pathPts[0][1]); for (k = 1; k < pathPts.length; k++) { var pp = pathPts[k - 1], qq = pathPts[k]; if (pp.l >= w2) break; if (qq.l > w2) { var t3 = (w2 - pp.l) / (qq.l - pp.l); ctx.lineTo(lerp(pp[0], qq[0], t3), lerp(pp[1], qq[1], t3)); } else ctx.lineTo(qq[0], qq[1]); } ctx.strokeStyle = rgba(GOLD, 0.26); ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.setLineDash([2, 7]); ctx.stroke(); ctx.setLineDash([]); }
    // dial rings on the ground plane
    // callouts to each terrace
    if (S.labels > 0.01) {
      ctx.font = "500 " + (narrow ? 10.5 : 12) + "px " + MONO; ctx.textBaseline = "middle";
      for (i = 0; i < NT; i++) {
        var pz = poses[i], c2 = xf(pz.L, pz.t, [0, TH / 2, 0], [0, 0, 0]), rz = S.roll * D, ex = RAD[i] * SC * S.zoom;
        var ax = c2[0] + Math.cos(rz) * ex, ay = c2[1] - Math.sin(rz) * ex, lx2 = narrow ? W - 14 : W - 56, ly2 = narrow ? ay - 18 - (NT - 1 - i) * 3 : H * 0.17 + (NT - 1 - i) * 34, al = clamp(S.labels * 1.8 - i * 0.16, 0, 1);
        var tw = ctx.measureText(LABELS[i]).width;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(lx2 - tw - (narrow ? 26 : 64), ly2); ctx.lineTo(lx2 - tw - 10, ly2); ctx.strokeStyle = rgba(ink, 0.5 * al); ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = rgba(ink, 0.85 * al); ctx.textAlign = "right"; ctx.fillText(LABELS[i], lx2, ly2);
        ctx.beginPath(); ctx.arc(ax, ay, 2.5, 0, TAU); ctx.fillStyle = rgba(GOLD, al); ctx.fill();
      }
      ctx.textBaseline = "alphabetic";
    }
    if (S.you > 0.01) { ctx.beginPath(); ctx.arc(youPt[0], youPt[1], 8 * S.you, 0, TAU); ctx.fillStyle = rgba(LIME, 1); ctx.fill(); ctx.beginPath(); ctx.arc(youPt[0], youPt[1], 17 * S.you, 0, TAU); ctx.strokeStyle = rgba(LIME, 0.9); ctx.lineWidth = 1; ctx.stroke(); ctx.font = "500 12px " + MONO; ctx.fillStyle = rgba(LIME, clamp(S.you, 0, 1));
      // phones: under the dot (beside it the word sat on the staircase), above it where there is no room below
      if (stacked) { ctx.textAlign = "center"; ctx.fillText("YOU", youPt[0], youPt[1] + 36 < H - 4 ? youPt[1] + 36 : youPt[1] - 24); }
      else { var yl = youPt[0] + 26 + 30 > W; ctx.textAlign = yl ? "right" : "left"; ctx.fillText("YOU", youPt[0] + (yl ? -26 : 26), youPt[1] + 4); } }
    if (S.net > 0.01) {
      var NP = [[1, 2.35, leeImg], [0, 4.2, jamImg], [3, 0.9, null], [2, 5.3, null]], na2 = clamp(S.net, 0, 1), pts2 = [];
      for (i = 0; i < NP.length; i++) { var q3 = NP[i], rm3 = (RAD[q3[0]] + RAD[q3[0] + 1]) / 2; pts2.push(xf(poses[q3[0]].L, poses[q3[0]].t, [rm3 * Math.cos(q3[1]), TH + 1.5, rm3 * Math.sin(q3[1])], [0, 0, 0])); }
      pts2.push(whoPt);
      // phones: the drawing is small, so the avatars are nudged apart, off the dome and off Tess (who stays on the path)
      if (stacked) {
        pts2 = pts2.map(function (p) { return [p[0], p[1]]; });
        var ra = 17 * na2 + 2.5, whoBig = S.who >= 0.05;
        var fixed = [[topPt[0], topPt[1] + 14, 22], [whoPt[0], whoPt[1] - (whoBig ? 30 : 22), whoBig ? 27 * S.who + 4 : ra]];
        for (var it2 = 0; it2 < 8; it2++) {
          for (i = 0; i < NP.length; i++) {
            var cx = pts2[i][0], cy = pts2[i][1] - 22;
            for (var f = 0; f < fixed.length; f++) {
              var fx = cx - fixed[f][0], fy = cy - fixed[f][1], fd = Math.hypot(fx, fy) || 1, fmin = ra + fixed[f][2] + 4;
              if (fd < fmin) { pts2[i][0] += (fx / fd) * (fmin - fd); pts2[i][1] += (fy / fd) * (fmin - fd); cx = pts2[i][0]; cy = pts2[i][1] - 22; }
            }
            for (var j = i + 1; j < NP.length; j++) {
              var dx = pts2[j][0] - pts2[i][0], dy = pts2[j][1] - pts2[i][1], d = Math.hypot(dx, dy) || 1, gap = 2 * ra + 6;
              if (d < gap) { var push = (gap - d) / 2, ux = dx / d, uy = dy / d; pts2[i][0] -= ux * push; pts2[i][1] -= uy * push; pts2[j][0] += ux * push; pts2[j][1] += uy * push; }
            }
          }
        }
      }
      ctx.setLineDash([3, 6]); ctx.lineWidth = 1; ctx.strokeStyle = rgba(SAGE, 0.55 * na2);
      for (i = 0; i < pts2.length; i++) { ctx.beginPath(); ctx.moveTo(youPt[0], youPt[1]); ctx.lineTo(lerp(youPt[0], pts2[i][0], na2), lerp(youPt[1], pts2[i][1], na2) - 22 * na2); ctx.stroke(); }
      ctx.setLineDash([]);
      for (i = 0; i < pts2.length; i++) { var im = i < NP.length ? NP[i][2] : (S.who < 0.05 ? tessImg : null), px2 = pts2[i][0], py2 = pts2[i][1] - 22, r3 = 17 * na2; if (i === NP.length && S.who >= 0.05) continue;
        ctx.beginPath(); ctx.arc(px2, py2, r3 + 2.5, 0, TAU); ctx.fillStyle = rgba(EVER, 1); ctx.fill(); ctx.strokeStyle = rgba(SAGE, na2); ctx.lineWidth = 1.2; ctx.stroke();
        if (im && im.complete && im.naturalWidth) { ctx.save(); ctx.beginPath(); ctx.arc(px2, py2, r3, 0, TAU); ctx.clip(); ctx.drawImage(im, px2 - r3, py2 - r3, r3 * 2, r3 * 2); ctx.restore(); } else { ctx.beginPath(); ctx.arc(px2, py2, r3 * 0.42, 0, TAU); ctx.fillStyle = rgba(SAGE, na2); ctx.fill(); } }
    }
    if (S.who > 0.01) {
      var r2 = 27 * S.who, wx = whoPt[0], wy = whoPt[1] - 30; ctx.beginPath(); ctx.arc(wx, wy, r2 + 4, 0, TAU); ctx.fillStyle = rgba(EVER, 1); ctx.fill(); ctx.strokeStyle = rgba(GOLD, 1); ctx.lineWidth = 2; ctx.stroke();
      if (tessImg.complete && tessImg.naturalWidth) { ctx.save(); ctx.beginPath(); ctx.arc(wx, wy, r2, 0, TAU); ctx.clip(); ctx.drawImage(tessImg, wx - r2, wy - r2, r2 * 2, r2 * 2); ctx.restore(); }
      var wa = stacked ? 0 : clamp(S.who, 0, 1) * (narrow ? 1 - clamp(S.card * 2, 0, 1) : 1), flip = wx + 42 + 200 > W, tx = wx + (flip ? -42 : 42); ctx.font = "800 17px " + SANS; ctx.textAlign = flip ? "right" : "left"; ctx.fillStyle = rgba(BONE, wa); ctx.fillText("Tess", tx, wy - 4); ctx.font = "500 " + (narrow ? 10 : 11.5) + "px " + MONO; ctx.fillStyle = rgba(SAGE, wa); ctx.fillText(narrow ? "HOLDS THEIR SEAT" : "HOLDS THEIR MARKETING SEAT", tx, wy + 15);
    }
    if (S.co > 0.01) {
      var x0 = topPt[0], y0 = topPt[1], bx = Math.min(x0 + 70, W - 214 - 14), by = Math.max(y0 - 78, 34); if (narrow && bx < x0 + 30) { by = Math.max(y0 - 112, 30); } var coA = clamp(S.co, 0, 1) * (1 - clamp(Math.max(S.gauge, S.wf), 0, 1)); ctx.globalAlpha = coA; ctx.beginPath(); ctx.moveTo(x0, y0 - 4); if (narrow && bx < x0 + 30) { ctx.lineTo(x0, by + 60); } else { ctx.lineTo(bx - 14, by + 30); ctx.lineTo(bx, by + 30); } ctx.strokeStyle = rgba(ink, 0.6); ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, 214, 60, 12); else ctx.rect(bx, by, 214, 60); ctx.fillStyle = "#FBF9F4"; ctx.fill();
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx + 10, by + 10, 40, 40, 9); else ctx.rect(bx + 10, by + 10, 40, 40); ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#DFD9CA"; ctx.stroke();
      if (logoImg.complete && logoImg.naturalWidth) ctx.drawImage(logoImg, bx + 14, by + 14, 32, 32);
      ctx.textAlign = "left"; ctx.font = "800 17px " + SANS; ctx.fillStyle = "#0B1D18"; ctx.fillText("Larkspur", bx + 62, by + 27); ctx.font = "400 12.5px " + SANS; ctx.fillStyle = "#55655C"; ctx.fillText("SaaS · 51 to 200 people", bx + 62, by + 45);
      if (S.seat > 0.01) { ctx.globalAlpha = clamp(S.seat, 0, 1) * coA; ctx.font = "500 13px " + MONO; ctx.fillStyle = rgba(GOLD, 1); ctx.fillText("YOUR SEAT", bx, by - 12); for (q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(x0, y0 + 30, (30 + q * 24) * S.seat, 0, TAU); ctx.strokeStyle = rgba(GOLD, 0.55 - q * 0.14); ctx.lineWidth = 1; ctx.stroke(); } }
      ctx.globalAlpha = 1;
    }
    if (stacked && curTarget) { curTarget.art.style.background = rgba(bgc, 1); curTarget.art.classList.toggle("lit", S.bg < 0.5); }
    else root.classList.toggle("lit", S.bg < 0.5);
  }
  var curTarget = null;

  // ---------- chapters and timeline (1000ms each)
  var chapters = [].slice.call(root.querySelectorAll(".chapter")), N = chapters.length, CH = 1000, TOTAL = CH * N;
  if (!stacked) chapters.forEach(function (c, n) { if (n) { c.style.opacity = 0; c.style.transform = "translateY(28px)"; } });
  var note = root.querySelector(".card-note"), doc = root.querySelector(".card-doc"), intro = root.querySelector(".tag-intro");
  var tl = A.createTimeline({ autoplay: false, defaults: { ease: "inOutQuad" } });
  function dom(t, p, at) { if (!stacked) tl.add(t, p, at); }
  chapters.forEach(function (c, n) {
    if (n) dom(c, { opacity: [0, 1], translateY: [28, 0], duration: 280, ease: "outQuad" }, n * CH + 60);
    if (n < N - 1) dom(c, { opacity: 0, translateY: -28, duration: 220, ease: "inQuad" }, (n + 1) * CH - 200);
  });
  tl.add(S, { yaw: 62, duration: 1000, ease: "linear" }, 0);
  tl.add(S, { scatter: 0, duration: 620, ease: "inOutCubic" }, CH + 30);
  tl.add(S, { yaw: 118, roll: -24, pitch: 22, zoom: 0.84, duration: 1000 }, CH);
  tl.add(S, { labels: 1, duration: 320 }, CH + 620);
  // 3 your network: night falls, the tower closes, the operators you know appear
  tl.add(S, { labels: 0, duration: 160 }, 2 * CH);
  tl.add(S, { bg: 1, duration: 380 }, 2 * CH + 40);
  tl.add(S, { explode: 0, roll: 0, pitch: 30, yaw: 170, zoom: 1.04, duration: 640, ease: "inOutCubic" }, 2 * CH + 40);
  tl.add(S, { dots: 1, duration: 360 }, 2 * CH + 380);
  tl.add(S, { you: 1, duration: 200, ease: "outBack" }, 2 * CH + 460);
  tl.add(S, { net: 1, duration: 340, ease: "outCubic" }, 2 * CH + 580);
  // 4 the way in: the path climbs to the operator who holds the seat, the note goes out
  tl.add(S, { yaw: 196, duration: 1000 }, 3 * CH);
  tl.add(S, { path: 0.6, duration: 380, ease: "inOutSine" }, 3 * CH + 60);
  tl.add(S, { who: 1, duration: 220, ease: "outBack" }, 3 * CH + 380);
  tl.add(S, { card: 1, duration: 300, ease: "inOutCubic" }, 3 * CH + 380);
  dom(note, { opacity: [0, 1], translateY: [24, 0], duration: 240, ease: "outQuad" }, 3 * CH + 460);
  dom(note.querySelectorAll("p span"), { opacity: [0, 1], duration: 100, delay: A.stagger(40) }, 3 * CH + 540);
  tl.add(S, { path: 1, duration: 240, ease: "inOutSine" }, 3 * CH + 720);
  tl.add(S, { co: 1, duration: 160 }, 3 * CH + 860);
  dom(intro, { opacity: [0, 1], translateY: [8, 0], duration: 140 }, 3 * CH + 900);
  // 5 workflows: seen from above the terraces are the rings of a clock, and they turn
  var wf = root.querySelector(".card-wf");
  dom(note, { opacity: 0, translateY: -20, duration: 200 }, 4 * CH + 10);
  dom(intro, { opacity: 0, duration: 140 }, 4 * CH + 10);
  tl.add(S, { who: 0, net: 0, duration: 160 }, 4 * CH + 10);
  tl.add(S, { pitch: 90, yaw: 232, zoom: 0.8, duration: 620, ease: "inOutCubic" }, 4 * CH + 40);
  tl.add(S, { ticks: 1, duration: 300 }, 4 * CH + 300);
  tl.add(S, { arcs: 1, duration: 420, ease: "outQuad" }, 4 * CH + 420);
  tl.add(S, { wf: 1, duration: 760, ease: "inOutCubic" }, 4 * CH + 200);
  dom(wf, { opacity: [0, 1], translateY: [24, 0], duration: 260, ease: "outQuad" }, 4 * CH + 380);
  dom(wf.querySelectorAll("li"), { opacity: [0.2, 1], duration: 140, delay: A.stagger(130) }, 4 * CH + 520);
  // 6 propose: proof, a recommended price, and where it sits on the dial
  dom(wf, { opacity: 0, translateY: -20, duration: 200 }, 5 * CH + 10);
  tl.add(S, { gauge: 1, duration: 300, ease: "outQuad" }, 5 * CH + 200);
  tl.add(S, { price: 1, duration: 320, ease: "outCubic" }, 5 * CH + 380);
  dom(doc, { opacity: [0, 1], translateY: [24, 0], duration: 260, ease: "outQuad" }, 5 * CH + 160);
  dom(doc.querySelectorAll("li"), { opacity: [0.25, 1], duration: 120, delay: A.stagger(90) }, 5 * CH + 360);
  // 7 sign and learn: signed, read, and every stair lines up to your seat
  var sig = stacked ? null : A.svg.createDrawable(doc.querySelector(".sig path"))[0]; if (sig) sig.setAttribute("draw", "0 0");
  dom(sig, { draw: ["0 0", "0 1"], duration: 280, ease: "inOutSine" }, 6 * CH + 60);
  dom(doc.querySelector(".signed"), { opacity: [0, 1], duration: 120 }, 6 * CH + 320);
  dom(doc.querySelector(".insight"), { opacity: [0, 1], translateY: [6, 0], duration: 160 }, 6 * CH + 400);
  dom(doc, { opacity: 0, translateY: -24, duration: 200 }, 6 * CH + 680);
  tl.add(S, { card: 0, duration: 300, ease: "inOutCubic" }, 6 * CH + 680);
  tl.add(S, { spin: 1, duration: 760, ease: "inOutCubic" }, 6 * CH + 100);
  tl.add(S, { twist: 0, wf: 0, duration: 560, ease: "inOutCubic" }, 6 * CH + 200);
  tl.add(S, { gauge: 0, price: 0, arcs: 0.5, duration: 220 }, 6 * CH + 560);
  tl.add(S, { pitch: 34, yaw: 300, zoom: 0.98, duration: 380, ease: "inOutCubic" }, 6 * CH + 600);
  tl.add(S, { seat: 1, duration: 220, ease: "outQuad" }, 6 * CH + 780);
  tl.add({}, { duration: 1 }, TOTAL - 1);

  // ---------- phones: stacked chapters, each with its own drawing
  if (stacked) {
    var FRAMES = [[1.12, 0.5, 0.92], [1.3, 0.5, 0.9], [1.0, 0.5, 1.0], [1.0, 0.52, 1.0], [1.08, 0.5, 0.9], [1.08, 0.48, 0.9], [1.12, 0.5, 1.0]];
    var DESC = ["Pieces of a terraced tower drift apart.", "The pieces form a tower whose five terraces are labelled who is hiring, why they hired, who held the seat, what it paid and who decides.", "At night the tower closes and the operators you know appear on its terraces, linked to you.", "A gold path climbs the stairs from you to Tess, who holds the marketing seat at Larkspur.", "Seen from above the terraces are the rings of a clock, and they turn.", "On the outer ring your price sits on the rate gauge against a median of $7,500 a month.", "The stairs line up into one staircase from you to the top, which turns gold: your seat."];
    var cards = { 3: root.querySelector(".card-note"), 4: root.querySelector(".card-wf"), 5: root.querySelector(".card-doc") };
    var signedDoc = cards[5].cloneNode(true); signedDoc.classList.add("is-signed"); cards[6] = signedDoc;
    chapters.forEach(function (c, n) {
      var art = document.createElement("div"); art.className = "art"; c.insertBefore(art, c.firstChild);
      var cnv = document.createElement("canvas"); cnv.setAttribute("role", "img"); cnv.setAttribute("aria-label", DESC[n] || ""); art.appendChild(cnv);
      if (cards[n]) { cards[n].removeAttribute("aria-hidden"); c.appendChild(cards[n]); }
      var tg = { cv: cnv, ctx: cnv.getContext("2d"), k: FRAMES[n][0], cy: FRAMES[n][1], s: FRAMES[n][2], art: art, n: n, t: n * CH + 1, playing: false };
      targets.push(tg);
    });
    var tagIntro = root.querySelector(".tag-intro"); if (tagIntro) tagIntro.remove();
    resize();
    var draw = function (tg, t) { useTarget(tg); curTarget = tg; tg.t = t; tl.seek(t); RING.on = tg.n === 0; render(); };
    var play = function (tg) {
      if (tg.playing) return; tg.playing = true;
      var t0 = performance.now(), from = tg.n * CH + 1, to = (tg.n + 1) * CH - 2, dur = 1900;
      (function step(now) { var f = clamp((now - t0) / dur, 0, 1); draw(tg, lerp(from, to, f)); if (f < 1) requestAnimationFrame(step); })(t0);
    };
    targets.forEach(function (tg) { draw(tg, reduce ? (tg.n + 1) * CH - 2 : tg.n * CH + 1); });
    if (!reduce && "IntersectionObserver" in window) {
      var io3 = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { play(targets[+e.target.getAttribute("data-n")]); io3.unobserve(e.target); } }); }, { threshold: 0.4 });
      targets.forEach(function (tg) { tg.art.setAttribute("data-n", tg.n); io3.observe(tg.art); });
    } else targets.forEach(function (tg) { draw(tg, (tg.n + 1) * CH - 2); });
    var redrawAll = function () { targets.forEach(function (tg) { draw(tg, tg.t); }); };
    // chapter 1's drawing: the rings keep turning while it is on screen (its rings are always apart)
    if (!reduce && "IntersectionObserver" in window) {
      var ring0 = targets[0], ringVis = false, ringRaf = null;
      var ringLoop = function (now) {
        ringRaf = null;
        if (!ringVis) { RING.last = 0; return; }
        ringStep(now, 1); if (!ring0.playing || ring0.t >= CH - 2) draw(ring0, ring0.t);
        ringRaf = requestAnimationFrame(ringLoop);
      };
      new IntersectionObserver(function (es) { ringVis = es[es.length - 1].isIntersecting; if (ringVis && !ringRaf) ringRaf = requestAnimationFrame(ringLoop); }).observe(ring0.art);
    }
    tessImg.onload = logoImg.onload = leeImg.onload = jamImg.onload = redrawAll;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);
    var rw = window.innerWidth;
    window.addEventListener("resize", function () { if (Math.abs(window.innerWidth - rw) > 40) { rw = window.innerWidth; resize(); redrawAll(); } });
    root.classList.add("ready");
    window.__story = { S: S, stacked: true };
    return;
  }

  // ---------- desktop: screen readers get each sample card inside its chapter
  [[3, ".card-note"], [4, ".card-wf"], [5, ".card-doc"]].forEach(function (q) {
    var card = root.querySelector(q[1]); if (!card || !chapters[q[0]]) return;
    // each piece's words with a space between its parts (a step's When and its line), one stop between pieces, never two
    var said = function (e) { return [].map.call(e.childNodes, function (n) { return n.textContent; }).join(" ").replace(/\s+/g, " ").trim(); };
    var p = document.createElement("p"); p.className = "sr"; p.textContent = [].map.call(card.querySelectorAll(".label, p, li, .pricerow b, .pricerow span:last-child"), said).filter(Boolean).map(function (t) { return /[.!?:]$/.test(t) ? t : t + "."; }).join(" ");
    chapters[q[0]].appendChild(p);
  });

  // ---------- scroll drives time
  var rail = root.querySelector(".rail-fill"), marks = [].slice.call(root.querySelectorAll(".rail li")), count = root.querySelector(".count b");
  var cur = 0, goal = 0, raf = null;
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  function measure() {
    var rect = wrap.getBoundingClientRect(), span = rect.height - window.innerHeight;
    goal = clamp(-rect.top / (span || 1), 0, 1);
    if (reduce) goal = Math.min(N - 0.001, Math.floor(goal * N) + 0.999) / N;
    kick();
  }
  // the rings turn while they are apart and the stage is on screen; scrolling back to them starts it again
  function turning() {
    if (reduce || S.scatter <= 0.001) return false;
    var r = wrap.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight;
  }
  // a sample card left part way through its fade when the scroll stops: the way it was going, all the way (coming in,
  // rising: opaque; going, lifting away: gone; else opaque in its own chapter), so the rings never show through its
  // words (the timeline writes it again on the next scroll)
  var CARDS = [[note, 3, 3], [intro, 3, 3], [root.querySelector(".card-wf"), 4, 4], [doc, 5, 6]];
  function settle(idx) {
    CARDS.forEach(function (q) {
      var el = q[0]; if (!el) return;
      var o = parseFloat(el.style.opacity); if (!(o > 0 && o < 1)) return;
      var m = /translateY\((-?[\d.]+)px\)/.exec(el.style.transform || ""), ty = m ? parseFloat(m[1]) : 0;
      var mine = ty > 0.5 ? true : ty < -0.5 ? false : idx >= q[1] && idx <= q[2];
      el.style.opacity = mine ? "1" : "0"; if (mine) el.style.transform = "translateY(0px)";
    });
  }
  function tick(now) {
    raf = null;
    var before = cur; cur += (goal - cur) * (reduce ? 1 : 0.13); if (Math.abs(goal - cur) < 0.0003) cur = goal;
    var turn = turning(); if (turn) ringStep(now || performance.now(), S.scatter); else RING.last = 0;
    if (cur !== before || dirty || turn) {
      if (cur !== before || dirty) tl.seek(cur * (TOTAL - 1));
      render(); dirty = false;
      if (rail) rail.style.transform = "scaleX(" + cur.toFixed(4) + ")";
      var idx = Math.min(N - 1, Math.floor(cur * N));
      marks.forEach(function (m, n) { m.classList.toggle("on", n === idx); m.classList.toggle("done", n < idx); });
      if (count) count.textContent = String(idx + 1).padStart(2, "0");
      if (cur === goal) settle(idx);
    }
    if (cur !== goal || turning()) kick();
  }
  tessImg.onload = logoImg.onload = leeImg.onload = jamImg.onload = function () { dirty = true; kick(); };
  window.addEventListener("scroll", measure, { passive: true });
  window.addEventListener("resize", function () { resize(); measure(); });
  marks.forEach(function (m, n) { m.addEventListener("click", function () { var rect = wrap.getBoundingClientRect(), span = rect.height - window.innerHeight; window.scrollTo({ top: window.scrollY + rect.top + span * ((n + 0.74) / N), behavior: reduce ? "auto" : "smooth" }); }); });
  resize(); tl.seek(0); measure();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { dirty = true; kick(); });
  root.classList.add("ready");
  window.__story = { S: S, items: function () { return items.length; }, rings: function () { return RING.a.slice(); } };
})();
