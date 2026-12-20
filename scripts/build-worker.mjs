import { build } from "esbuild";
await build({entryPoints:["scripts/compact-worker.ts"],platform:"node",target:"node22",bundle:true,format:"cjs",outfile:".next/compact-worker.cjs"});
