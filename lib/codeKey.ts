/**
 * Which code this server is, for what it keeps across a restart (lib/radar/passFile.ts, lib/views/kinds.ts): two hashes
 * made when the app is built (next.config.ts codeHashes). "" outside a build (the checks, `next dev`). Server side only.
 */
export const codeKey = () => ({ lib: process.env.RN_CODE_LIB || "", radar: process.env.RN_CODE_RADAR || "" });

/** Switches that never change what an answer says, or differ between the two processes. */
const APART = /^RN_(ROLE|WORKER|WEB_|VIEWS|DB_|DATA_DIR|SERVER_CMD|LOOP|SLOW|STRETCH|SLICE|SCHEDULER|PUBLIC_URL|CODE_|WARM_|KEEP_WARM|LIST_)|SECRET|KEY|TOKEN|PASS/;
/** The switches (RN_*) an answer can depend on, as set now. */
export const switches = (): string[] => Object.keys(process.env).filter((k) => /^RN_/.test(k) && !APART.test(k)).sort().map((k) => `${k}=${process.env[k]}`);
