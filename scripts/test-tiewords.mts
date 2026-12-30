/**
 * The words for how many companies and people a member can reach (lib/paths/tieWords.ts), and that every total counts a
 * person once: run with npx tsx scripts/test-tiewords.mts
 */
import { readFileSync } from "node:fs";
import * as W from "../lib/paths/tieWords.ts";
import { buildMap, type MapCoIn } from "../lib/growCore.ts";
import { warmWords } from "../app/post/hiring/hireList.ts";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) (pass++, console.log("ok   " + name));
  else (fail++, console.log("FAIL " + name + (got === undefined ? "" : " " + JSON.stringify(got))));
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

console.log("1. The words follow the kinds counted");
eq("everyone in touch: people", W.tiesAt({ n: 3, touch: 3 }), "You know people at 3 companies");
eq("one of them: someone", W.tiesAt({ n: 1, touch: 1 }), "You know someone at 1 company");
eq("some never in touch: connections", W.tiesAt({ n: 3, touch: 2 }), "You have connections at 3 companies");
eq("one, never in touch", W.tiesAt({ n: 1, touch: 0 }), "You have a connection at 1 company");
eq("nothing says: connections, never know", W.tiesAt({ n: 1200 }), "You have connections at 1,200 companies");
eq("of the targets", [W.tiesAtTargets({ n: 1 }), W.tiesAtTargets({ n: 4, touch: 4 })], ["You have a connection at 1 of your targets", "You know people at 4 of your targets"]);
eq("a kind of company", W.tiesAt({ n: 2, touch: 2 }, "", "locked "), "You know people at 2 locked companies");
eq("introductions, everyone in touch", W.introsAt({ n: 3, touch: 3 }), "People you know can introduce you at 3 companies");
eq("introductions, a connection never in touch among them: never can introduce you", W.introsAt({ n: 3, touch: 1 }), "Your connections lead to 3 companies");
eq("at one company", [W.peopleThere({ n: 3, touch: 3 }), W.peopleThere({ n: 1, touch: 1 }, "Acme"), W.peopleThere({ n: 3, touch: 2 }), W.peopleThere({ n: 1 }, "Acme")], ["3 people to ask", "1 person to ask at Acme", "3 connections", "1 connection to Acme"]);
eq("in a sentence", [W.introThere({ n: 1, touch: 1 }), W.introThere({ n: 2, touch: 0 })], ["Someone you know can introduce you", "You have 2 connections to this company"]);
eq("someone there", [W.someoneThere(true), W.someoneThere(false)], ["You know someone there", "You're connected with someone there"]);
eq("a named person", [W.personAt("Tom", "Acme", true), W.personAt("Tom", "Acme", false), W.personAt("Tom", null, false)], ["You know Tom at Acme", "You're connected with Tom at Acme", "You're connected with Tom, who works there"]);
eq("Hiring now's row", [warmWords(3, 3), warmWords(3, 1), warmWords(3), warmWords(0)], ["3 people to ask", "3 connections", "3 connections", "No intro yet"]);
check("a number that is not a number says none, never NaN", !/NaN|undefined|-/.test(W.tiesAt({ n: NaN }) + W.peopleThere({ n: -2, touch: 5 })));

console.log("2. Each person counted once on the map");
const co = (over: Partial<MapCoIn>): MapCoIn => ({ id: "c1", name: "Acme", about: "", target: false, layer: 2, via: ["m1"], sight: ["m1", "m2"], know: 1, since: null, ...over });
const one = (c: MapCoIn) => buildMap([], [c], new Set(), 0, Date.parse("2026-12-30T00:00:00Z")).cos[0];
eq("a fractional who opens it and can reach someone there is one person", one(co({ know: 0 })).ways, 2);
eq("a contact who is also that fractional is one person (people, from the server)", one(co({ people: 2 })).ways, 2);
eq("locked: the count alone", one(co({ name: null, via: [], viaN: 1, sight: [], know: 0, people: 1 })).ways, 1);

eq("one person on file at two past clients is one person", W.peopleOnce([[{ id: "p1" }, { id: "p2" }], [{ id: "p2" }], []]), 2);
const route = (id: string, label: string, none = false, locked = false) => ({ id, nodes: [{ label: "You" }, { label, locked }, { label: "Dana" }], links: [{ none }] });
eq("two routes through Noor are one person, in touch when either says so", W.routePeople([route("a", "Noor", true), route("b", "Noor"), route("c", "Tom", true)]), { n: 2, touch: 1 });
eq("people not named are never merged into one", W.routePeople([route("a", "Their fractional CMO", false, true), route("b", "Their fractional CMO", false, true)]).n, 2);

console.log("3. No page keeps a pod's or a map's number that counts one person twice");
const pods = readFileSync(new URL("../app/post/pods/PodsPage.tsx", import.meta.url), "utf8");
check("a pod's page says companies, never a sum of people two pod-mates share", !/map\.(alone|together)\.ways/.test(pods));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
