/** Makes the world once and keeps it on disk (made-up data only): mkworld.mts <folder> --companies N [--heavy k] [--li n] */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { arg, connWorld, has } from "./world.mts";
const to = process.argv[2];
if (existsSync(to)) throw new Error("there already");
const W = await connWorld({ companies: arg("--companies", 12000), ...(has("--heavy") ? { heavy: arg("--heavy", 5), li: arg("--li", 30000) } : {}), net: has("--net") });
mkdirSync(to, { recursive: true });
cpSync(W.dataDir, path.join(to, "data"), { recursive: true });
cpSync(W.seedFile, path.join(to, "seed.json"));
writeFileSync(path.join(to, "meta.json"), JSON.stringify({ at: Date.now(), env: W.env, members: W.members, ACTIVE: W.ACTIVE, ADMIN: W.ADMIN, WRITER: W.WRITER, companies: W.companies.map((c: any) => ({ id: c.id })), size: W.size, seats: W.seats, people: W.people, N: arg("--companies", 12000) }));
rmSync(W.dir, { recursive: true, force: true });
console.log(`${to}: ${W.size.toFixed(1)} MB, ${W.seats} seats, ${W.people} people`);
