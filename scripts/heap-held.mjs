/** Bench only: from a heap snapshot, how many versions of the state are alive, what holds each old one, and what goes with them. Kinds, field names and sizes only: no value is printed. */
import { openSync, readSync, closeSync } from "node:fs";
const fd = openSync(process.argv[2], "r"), B = Buffer.allocUnsafe(1 << 26);
let n = 0, i = 0;
const byte = () => { if (i >= n) { n = readSync(fd, B, 0, B.length, null); i = 0; if (!n) return -1; } return B[i++]; };
const until = (word) => { let k = 0, c, s = []; while ((c = byte()) >= 0) { s.push(c); k = c === word.charCodeAt(k) ? k + 1 : c === word.charCodeAt(0) ? 1 : 0; if (k === word.length) return Buffer.from(s).toString(); if (s.length > 1e6) s = []; } throw new Error(`no ${word}`); };
const head = until('"nodes":[');
const N = Number(/"node_count":(\d+)/.exec(head)[1]), E = Number(/"edge_count":(\d+)/.exec(head)[1]);
const meta = JSON.parse(head.slice(head.indexOf('"meta":') + 7, head.indexOf(',"node_count"')));
const NF = meta.node_fields, EF = meta.edge_fields, NT = meta.node_types[0], ET = meta.edge_types[0];
const nums = (count, put) => { let v = 0, any = false, k = 0, c; while ((c = byte()) >= 0) { if (c >= 48 && c <= 57) { v = v * 10 + c - 48; any = true; } else if (c === 44 || c === 93) { if (any) put(k++, v); v = 0; any = false; if (c === 93) return; } } };
const type = new Uint8Array(N), name = new Uint32Array(N), id = new Uint32Array(N), size = new Uint32Array(N), first = new Uint32Array(N + 1);
const at = (f) => NF.indexOf(f), [a, b, c, d, e] = [at("type"), at("name"), at("id"), at("self_size"), at("edge_count")], nf = NF.length;
nums(N * nf, (k, v) => { const f = k % nf, x = (k - f) / nf; if (f === a) type[x] = v; else if (f === b) name[x] = v; else if (f === c) id[x] = v; else if (f === d) size[x] = v; else if (f === e) first[x + 1] = v; });
for (let x = 0; x < N; x++) first[x + 1] += first[x];
until('"edges":[');
const et = new Uint8Array(E), en = new Uint32Array(E), to = new Uint32Array(E);
nums(E * 3, (k, v) => { const f = k % 3, x = (k - f) / 3; if (f === 0) et[x] = v; else if (f === 1) en[x] = v; else to[x] = v / nf; });
until('"strings":[');
const S = []; { let s = [], q = false, esc = false, ch; while ((ch = byte()) >= 0) { if (!q) { if (ch === 34) { q = true; s = []; } else if (ch === 93) break; continue; } if (esc) { esc = false; s.push(ch); } else if (ch === 92) esc = true; else if (ch === 34) { q = false; S.push(Buffer.from(s.length > 300 ? s.slice(0, 300) : s).toString()); } else s.push(ch); } }
closeSync(fd);
const WEAK = ET.indexOf("weak"), INDEX = new Set(["element", "hidden"].map((x) => ET.indexOf(x)));
// A weak map's own table holds no value: the key does.
const strong = (x, k) => { if (et[k] === WEAK) return false; if (!INDEX.has(et[k])) { const m = / pair in WeakMap \(table @(\d+)\)/.exec(S[en[k]] ?? ""); if (m && Number(m[1]) === id[x]) return false; } return true; };
const label = (k) => (INDEX.has(et[k]) ? "[]" : (S[en[k]] ?? "").includes("pair in WeakMap") ? "(weak map entry of it)" : `.${S[en[k]].slice(0, 40)}`);
const OBJ = NT.indexOf("object"), CLO = NT.indexOf("closure");
const kind = (x) => (type[x] === CLO ? `function ${S[name[x]] || "(no name)"}` : type[x] === OBJ || NT[type[x]] === "hidden" || NT[type[x]] === "native" || NT[type[x]] === "code" ? S[name[x]].split(/[\s/]/)[0].slice(0, 30) : NT[type[x]]);
const want = ["ledger", "values", "unlocks"].map((w) => S.indexOf(w)), states = [];
for (let x = 0; x < N; x++) { if (type[x] !== OBJ || first[x + 1] - first[x] < 4) continue; const has = new Set(); for (let k = first[x]; k < first[x + 1]; k++) if (S[en[k]] && ET[et[k]] === "property" && want.includes(en[k])) has.add(en[k]); if (has.size === want.length) states.push(x); }
const ver = new Map(); // which version each is, by the meter's weak notes
for (let k = 0, x = 0; k < E; k++) { while (first[x + 1] <= k) x++; const w = /^__v_(\d+)$/.exec(S[en[k]] ?? ""); if (!w || INDEX.has(et[k])) continue; const r = to[k]; for (let j = first[r]; j < first[r + 1]; j++) if (et[j] === WEAK) ver.set(to[j], Number(w[1])); }
const V = (x) => ver.get(x) ?? -1;
states.sort((p, q) => V(p) - V(q));
const walk = (without) => { const seen = new Uint8Array(N), via = new Uint32Array(N), from = new Uint32Array(N); for (const x of without) seen[x] = 2; const q = new Uint32Array(N); let h = 0, t = 0, all = 0; q[t++] = 0; seen[0] = 1; while (h < t) { const x = q[h++]; all += size[x]; for (let k = first[x]; k < first[x + 1]; k++) { const y = to[k]; if (!seen[y] && strong(x, k)) { seen[y] = 1; via[y] = k; from[y] = x; q[t++] = y; } } } return { seen, via, from, all }; };
const MB = (v) => `${(v / 1048576).toFixed(0)} MB`;
const whole = walk([]);
const live = states.filter((x) => whole.seen[x] === 1), old = live.slice(0, -1);
console.log(`HELD ${N} objects, ${MB(whole.all)} reachable; ${states.length} states in the snapshot, ${live.length} reachable`);
const without = walk(old);
console.log(`HELD ${MB(whole.all - without.all)} would go with the ${old.length} older ones`);
for (const x of live) { const p = []; let y = x; while (y && p.length < 40) { p.push(`${label(whole.via[y])} < ${kind(whole.from[y])}`); y = whole.from[y]; } console.log(`HELD ${x === live.at(-1) ? "newest" : "older"} state, version ${V(x)}: ${p.slice(0, 26).join(" ")}`); if (x !== live.at(-1)) { const one = walk([x]); console.log(`HELD   alone it holds ${MB(whole.all - one.all)}`); } }
/* what the memory is, by the module's own keepers: each strong child of the biggest maps */
