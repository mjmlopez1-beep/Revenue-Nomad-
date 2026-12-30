/** The code the owner pastes once into Merlin's app at Wix (lib/site/wix.ts): npx tsx scripts/wix-code.mts https://merlin.revenuenomad.com */
import { wixCode } from "../lib/site/wix";

const origin = process.argv[2] ?? "";
if (!/^https:\/\/[a-z0-9.-]+$/.test(origin)) throw new Error("Say Merlin's own address, like https://merlin.revenuenomad.com");
console.log(wixCode(origin));
