/**
 * What an answer says to ChatGPT, where it differs from every other app (OpenAI's plugin guidelines, 5.1). There an answer
 * may say that a feature is not on the member's plan or that a fact is locked, and offers no plan, credit pack, price or
 * upgrade, and no link that starts one.
 *
 * The words are chosen where Merlin writes them (`say`, `lockSay`), never taken out of a finished answer: so a note, a case
 * study, a company fact or a deal comes back exactly as the member or the company wrote it, whatever it says.
 *
 * Opening locked facts from ChatGPT waits behind RN_MCP_OPENAI_UNLOCK. Unless it is 1, `unlock` is not offered there, no
 * answer points to it, and a locked fact says the member opens it in the Merlin app. Every other app has it as before.
 */
import { AsyncLocalStorage } from "node:async_hooks";

const calling = new AsyncLocalStorage<{ openai: boolean }>();

/** RN_MCP_OPENAI_UNLOCK is 1: ChatGPT may open locked facts, after the member's yes. Anything else is off. */
export const openaiUnlock = (): boolean => process.env.RN_MCP_OPENAI_UNLOCK?.trim() === "1";
/** Whether an app has the unlock tool. */
export const opensFor = (openai: boolean): boolean => !openai || openaiUnlock();

/** Run work for one app, so the words below know which it is. */
export const forApp = <X>(openai: boolean, work: () => X): X => calling.run({ openai }, work);
/** The call running now is ChatGPT's. Outside a call (the app itself, a test) it is not. */
export const isPlain = (): boolean => !!calling.getStore()?.openai;

/** Words that sell, and what ChatGPT gets in their place. */
export const say = <A, B>(words: A, plain: B): A | B => (isPlain() ? plain : words);
/** Words that point to unlock or its price, and what an app without it gets in their place. */
export const lockSay = <A, B>(words: A, plain: B): A | B => (opensFor(isPlain()) ? words : plain);

/** A locked fact, where the app can't open it. */
export const IN_THE_APP = "locked. The member opens it in the Merlin app";
/** A locked company, where the app can't open it. */
export const COMPANY_IN_THE_APP = "Opening it is done by the member in the Merlin app.";

/** One of Merlin's own plan lines ("Evidence Bank is on Ultra: $99 a month. …") down to which plan has it. Only ever given such a line. */
export const planOnly = (line: string): string =>
  line.replace(/ Add \d+ more for \$\d+(?:, or more open on ([^.]+))?\.$/, (_, day?: string) => (day ? ` More open on ${day}.` : "")).replace(/: \$[\s\S]*$/, ".");
/** A plan gate's error: its line and the plans link, or the plan alone. `upgrade` is there only on a plan gate. */
export const gateSay = (line: string, upgrade?: string | null): string => (upgrade ? say(`${line} ${upgrade}`, planOnly(line)) : line);
