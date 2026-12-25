/**
 * Words, read right (builder "words"): spoken prices (lib/proposals/p3/money.ts moneyFromCall) and
 * the no-invention check (lib/proposals/p3/check.ts, facts.ts; lib/proposals/brief.ts).
 *
 *   npx tsx scripts/test-p4-words.mts
 *
 * In process, no server, no service: made-up calls and whole made-up proposals.
 *
 *  1. Prices as people say them: "twelve a month" is $12,000, "eighteen five" is $18,500, and what
 *     only sounds like one (meetings, people, revenue, an old price, someone else's) is not a price.
 *  2. Who said it and where it stood: offered, asked, a budget, agreed, refused. The price is the one
 *     agreed, else the member's last standing offer. Unsure is no row.
 *  3. Whole honest proposals pass with no false alarm; so do everyday sentences.
 *  4. Planted falsehoods (numbers, names, quotes, claims, credited results) are each caught, in a
 *     paragraph, before one, in a bullet and in a heading.
 *  5. An unconfirmed one stops the send; what the member typed is theirs; nothing of the call is kept.
 *  6. The call brief drops a sentence with a number, a name or a claim the call never had.
 */
import * as M from "../lib/proposals/p3/money.ts";
import * as CK from "../lib/proposals/p3/check.ts";
import * as BR from "../lib/proposals/brief.ts";
import { AIMED, BLIND, GATED, REVIEWED } from "./p4-words-calls.mts";
import { WORLDS, type World } from "./p4-words-world.mts";
import type { P3, P3Block } from "../lib/proposals/p3/types.ts";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
};
const JOR = "Jordan Reyes";
const amounts = (m: { rows: { amount: number | null }[] }) => m.rows.map((r) => r.amount);

/* ---------- 1. prices as people say them ---------- */
console.log("1. Prices as people say them");
/** A call, and the fee rows it should give. */
const CALLS: [string, number[]][] = [
  ["Rachel Lind: What would it cost?\nJordan Reyes: Twelve a month.",[12000]],
  ["Jordan Reyes: It would be twelve a month.",[12000]],
  ["Rachel Lind: What do you charge?\nJordan Reyes: I'd be at eighteen five a month.",[18500]],
  ["Rachel Lind: And your fee?\nJordan Reyes: The retainer is eighteen five.",[18500]],
  ["Jordan Reyes: We did twelve a month at the last place.",[]],
  ["Jordan Reyes: My fee aside, you'd hire twelve people a month.",[]],
  ["Rachel Lind: How many meetings do you want?\nJordan Reyes: Twelve a month.",[]],
  ["Rachel Lind: We book demos. We do about twelve a month.\nJordan Reyes: Twelve a month is low.",[]],
  ["Rachel Lind: What's your rate?\nJordan Reyes: Somewhere between ten and twelve a month.",[]],
  ["Rachel Lind: Our budget is eight.\nJordan Reyes: Okay, let me think.",[]],
  ["Rachel Lind: Our budget is eight a month.\nJordan Reyes: I'd be at twelve a month for that scope.",[12000]],
  ["Jordan Reyes: I'd usually charge fifteen, but for this I'd do twelve a month.",[12000]],
  ["Rachel Lind: What's the fee?\nJordan Reyes: I'd usually charge fifteen a month, but for this I'd do twelve.",[12000]],
  ["Jordan Reyes: My fee is fifteen a month.\nRachel Lind: That's too much.",[]],
  ["Jordan Reyes: My fee is fifteen a month.\nRachel Lind: That's too much. Could you do twelve?\nJordan Reyes: Yes, that works.",[12000]],
  ["Jordan Reyes: My fee is fifteen a month.\nRachel Lind: Could you do ten?\nJordan Reyes: I can't do ten. I could do thirteen.",[13000]],
  ["Jordan Reyes: It'd be twelve a month.\nRachel Lind: Yes, that works.",[12000]],
  ["Rachel Lind: What about the fee?\nJordan Reyes: Twenty a month.\nRachel Lind: No way we can do twenty.",[]],
  ["Jordan Reyes: My fee? We took win rate to twelve percent.",[]],
  ["Rachel Lind: We're at eighteen five in ARR. What do you charge?",[]],
  ["Jordan Reyes: The retainer is twelve five hundred a month.",[12500]],
  ["Jordan Reyes: The fee is twelve hundred a month.",[1200]],
  ["Jordan Reyes: I charge a hundred and fifty an hour.",[]],
  ["Jordan Reyes: I charge one fifty an hour.",[]],
  ["Jordan Reyes: I'd do it for eight K a month.",[8000]],
  ["Jordan Reyes: The fee covers two days a week and three months.",[]],
  ["Rachel Lind: Harborline Data quoted us fifteen a month.\nJordan Reyes: I'd be at twelve a month.",[12000]],
  ["Rachel Lind: The other firm charges fifteen a month.",[]],
  ["Jordan Reyes: My fee is fifteen a month.\nRachel Lind: Hmm, okay.\nJordan Reyes: Tell you what, let's call it thirteen a month.",[13000]],
  ["Jordan Reyes: It's twelve a month, and there's an optional add-on for board reporting at four a month.",[12000,4000]],
  ["Jordan Reyes: It's twelve a month plus a five thousand setup fee.",[12000,5000]],
  ["Jordan Reyes: There's a five thousand dollar setup fee and twelve a month after.",[5000,12000]],
  ["Jordan Reyes: The setup fee is five and the retainer is twelve a month.",[5000,12000]],
  ["What's the fee?\nTwelve a month.\nThat works.",[12000]],
  ["Fee: $8,000 a month for six months.",[8000]],
  ["I'd charge twelve a month.\nThat's too much for us.",[]],
  ["Rachel Lind: Our budget is eight a month.\nJordan Reyes: I can work with that.",[8000]],
  ["Rachel Lind: You said twelve a month. That works for us.\nJordan Reyes: Great.",[12000]],
  ["Jordan Reyes: It's eighteen a month for months one to three, then fourteen a month from month four.",[18000,14000]],
  ["Jordan Reyes: The full role is eighteen a month. The advisory role is nine a month.",[]],
  ["Jordan Reyes: My fee is twelve a month.\nRachel Lind: That works, but let me run it by our CFO.",[12000]],
  ["Jordan Reyes: Market rate is fifteen a month.",[]],
  ["Rachel Lind: A full-time CRO is thirty a month.\nJordan Reyes: I'd be twelve a month.",[12000]],
  ["Jordan Reyes: My last client paid fifteen a month. For you the fee is twelve a month.",[12000]],
  ["Rachel Lind: Could you do ten a month?\nJordan Reyes: I can't go below twelve.",[]],
  ["[00:12:40] Jordan Reyes: The retainer would be twelve a month.\n[00:12:50] Rachel Lind: Done.",[12000]],
  ["Jordan: 12k a month.\nRachel: ok",[12000]],
  ["Jordan Reyes: $12k/mo",[12000]],
  ["Jordan Reyes: You're spending $40k a month on ads. My fee is $9k a month.",[9000]],
  ["Rachel Lind: We burn 80k a month.",[]],
  ["Jordan Reyes: Fifteen a month is my rate.\nRachel Lind: Too steep.\nJordan Reyes: Then let's do thirteen.\nRachel Lind: Deal.",[13000]],
  ["Jordan Reyes: The fee runs for twelve months.",[]],
  ["Jordan Reyes: So for a scope like this I'm at twelve a month.\nRachel Lind: Okay, and what's included?",[12000]],
  ["Jordan Reyes: Retainer would be 12.5 a month.",[12500]],
  ["Jordan Reyes: My rate is $15k per month.\nRachel Lind: That's a bit rich for us.",[]],
  ["Jordan Reyes: My rate is $15k per month.\nRachel Lind: We could stretch to twelve.\nJordan Reyes: I can make that work.",[12000]],
  ["Jordan Reyes: My rate is $15k per month.\nRachel Lind: We could stretch to twelve.\nJordan Reyes: I'd need to be at thirteen five.\nRachel Lind: Okay, thirteen five works.",[13500]],
  ["Rachel Lind: We've had twenty people a month apply.\nJordan Reyes: Good. The fee is ten a month.",[10000]],
  ["Jordan Reyes: I ran twelve a month there.\nRachel Lind: Twelve what?\nJordan Reyes: Twelve demos.",[]],
  ["Rachel Lind: Your fee is what?\nJordan Reyes: Fees are nine thousand monthly.\nRachel Lind: Hmm. I was hoping for seven.\nJordan Reyes: Let's meet at eight.\nRachel Lind: Eight it is.",[8000]],
  ["Rachel Lind: We paid our last CRO twenty a month.\nJordan Reyes: Right.",[]],
  ["Jordan Reyes: At Kestrel Bio I charged twenty a month.",[]],
  ["Rachel Lind: Would you take equity? The budget's nine.\nJordan Reyes: No equity. Nine doesn't get you three days.",[]],
  ["Jordan Reyes: That's sixteen five a month for two days a week.\nRachel Lind: For six months?\nJordan Reyes: Yes.",[16500]],
  ["Jordan Reyes: It's twelve a month.\nRachel Lind: Twelve a month is fine.",[12000]],
  ["Jordan Reyes: It's twelve a month.\nRachel Lind: That's not going to work.",[]],
  ["Jordan Reyes: It's twelve a month.\nRachel Lind: That won't be a problem.",[12000]],
  ["Jordan Reyes: It's twelve a month.\nRachel Lind: That's not too bad.",[12000]],
  ["Jordan Reyes: We'd grow revenue ten percent a month. It costs eleven a month.",[]],
  ["Rachel Lind: We need eight a month from marketing, eight qualified leads.\nJordan Reyes: Sure.",[]],
  ["Rachel Lind: Pipeline is twelve a month right now.\nJordan Reyes: Twelve million?",[]],
  ["Jordan Reyes: The kickoff is five thousand and the retainer is twelve thousand a month.\nRachel Lind: The retainer works. The kickoff is too much.",[12000]],
  ["Rachel Lind: Another consultant said they'd do it for nine a month.\nJordan Reyes: I'm at twelve a month.",[12000]],
  ["Jordan Reyes: My colleague Marcus charges twenty a month.",[]],
  ["Jordan Reyes: Fourteen a month. That's my number.\nRachel Lind: We can't justify that.\nJordan Reyes: What can you do?\nRachel Lind: Eleven, max.\nJordan Reyes: Eleven's too low for me. Twelve five and we start in January.\nRachel Lind: Done.",[12500]],
  ["Jordan Reyes: I charge twelve thousand dollars a month.\nRachel Lind: We have twelve reps and twelve thousand customers.",[12000]],
  ["Jordan Reyes: The fee was fifteen a month before, it's twelve a month now.",[12000]],
  ["Jordan Reyes: It is not twelve a month, it is fourteen a month.",[14000]],
  ["Jordan Reyes: They want twenty a month in new logos. My retainer is ten thousand a month.",[10000]],
  ["Rachel Lind: Our budget is between eight and ten a month.\nJordan Reyes: I can do ten.",[10000]],
  ["Rachel Lind: We lose twelve a month to churn, about twelve accounts.\nJordan Reyes: ok",[]],
  ["Jordan Reyes: Price is seventy five hundred monthly.",[7500]],
  ["Jordan Reyes: I'd charge twenty two five a month for the CRO seat.",[22500]],
  ["Jordan Reyes: The fee is twenty five a month.",[25000]],
  ["Rachel Lind: Twelve a month? No way.\nJordan Reyes: Okay, ten a month then.",[10000]],
  ["Jordan Reyes: Twelve a month.\nRachel Lind: Sold.",[12000]],
  ["Jordan Reyes: That comes to twelve a month.\nRachel Lind: Yeah.\nJordan Reyes: And starting in January.\nRachel Lind: Yes, that works.",[12000]],
  ["Jordan Reyes: Would twelve a month work?\nRachel Lind: Yes.",[12000]],
  ["Jordan Reyes: Would twelve a month work?\nRachel Lind: No, sorry.",[]],
  ["Jordan Reyes: Our clients usually see twelve a month in savings. The fee is 9,000 a month.",[9000]],
  ["Jordan Reyes: I'd discount ten percent, so it's nine a month instead of ten.\n",[9000]],
  ["Jordan Reyes: I'd be there twelve days a month.\nRachel Lind: At what rate?\nJordan Reyes: Two thousand a day.",[]],
  ["Jordan Reyes: The way I price this is simple, eighteen five a month, flat.",[18500]],
  ["Rachel Lind: Finance approved ten a month for this.\nJordan Reyes: My fee is fourteen a month.\nRachel Lind: I can get you to twelve.\nJordan Reyes: Let me think about it.",[14000]],
  ["Jordan Reyes: I'm thinking fifteen a month.\nRachel Lind: We were thinking closer to ten.\nJordan Reyes: How about twelve five?\nRachel Lind: Let's do it.",[12500]],
  ["Jordan Reyes: I'd charge a retainer of nine and a half thousand a month.",[9500]],
  ["Jordan Reyes: The fee is six figures a year.",[]],
  ["Jordan Reyes: You pay five hundred a month for the tool. I charge ten thousand a month.",[10000]],
  ["Jordan Reyes: For the first three months it's eighteen a month, then it drops to twelve.",[18000,12000]],
  ["Rachel Lind: Would you do it for ten a month?\nJordan Reyes: No. Twelve.\nRachel Lind: Fine, twelve.",[12000]],
  ["Rachel Lind: Would you do it for ten a month?\nJordan Reyes: Sure.",[10000]],
  ["Rachel Lind: Would you do it for ten a month?\nJordan Reyes: Honestly, no.",[]],
  ["Rachel Lind: We hired five reps at eight a month each, base.\nJordan Reyes: Okay.",[]],
  ["Jordan Reyes: Marcus on my team would be another six a month if you need him.\nRachel Lind: Not now.",[]],
  ["Rachel Lind: The budget is one fifty for the year.\nJordan Reyes: ok",[]],
  ["Me: I'd be at eleven a month.\nThem: That works for us.",[11000]],
  ["Rachel Lind  00:12\nWhat do you charge?\n\nJordan Reyes  00:15\nTwelve a month.\n",[12000]],
  ["Speaker 1: What do you charge?\nSpeaker 2: I'd charge twelve a month.\nSpeaker 1: We can't afford that.",[]],
  ["Jordan Reyes: The average deal is $18,000 and you close twelve a month.",[]],
  ["Jordan Reyes: That would be $12,000 a month. Rachel, you mentioned $8,000 was the budget.",[12000]],
  ["Jordan Reyes: The rate is 12K monthly, 6 month minimum, 30 days notice.",[12000]],
  ["Jordan Reyes: It's twelve a month for the first ninety days and then we revisit.",[12000]],
  ["Jordan Reyes: We'd save you twenty a month. The fee is eight a month.",[8000]],
  ["Jordan Reyes: Could be fifteen, could be ten, depends on scope.",[]],
  ["Jordan Reyes: My fee is thirty thousand a quarter.",[30000]],
  ["Jordan Reyes: Typically folks at my level bill twenty a month. I'm fifteen a month.",[15000]],
  ["Vera Tran: The board signed off on fourteen a month, not a penny more.\nJordan Reyes: Fourteen works for me.",[14000]],
  ["Jordan Reyes: My day rate works out to about nine a month.",[9000]],
  ["Vera Tran: How many days?\nJordan Reyes: Twelve a month.\nVera Tran: And the fee?\nJordan Reyes: Eleven a month.",[11000]],
  ["Vera Tran: We onboard maybe twelve a month, new customers I mean.\nJordan Reyes: Nice.",[]],
  ["Vera Tran: Can you come down at all from fifteen a month?\nJordan Reyes: I could do thirteen five.\nVera Tran: Okay, thirteen five a month. Send it over.",[13500]],
  ["Marcus Bell: Dunmere Freight pays their fractional ten a month.\nJordan Reyes: I'm not surprised. For this scope I'd want fourteen a month.",[14000]],
  ["Jordan Reyes: That's a 12 month deal at 9k per month.",[9000]],
  ["Jordan Reyes: Retainer: $14,500/month. Setup: $3,000 one time.",[14500,3000]],
  ["Fee: $14,500/month\nSetup fee: $3,000\nTerm: 6 months\nBudget: $12,000 a month",[14500,3000]],
  ["Jordan Reyes: I'd do it for twelve a month.\nMarcus Bell: Twelve a month is way too high. We were quoted seven.\nJordan Reyes: Seven gets you a junior.",[]],
  ["Jordan Reyes: The retainer, um, would be, like, twelve a month.",[12000]],
  ["Jordan Reyes: It's twelve grand a month plus expenses.",[12000]],
  ["Jordan Reyes: Eighteen five a month is the price.\nVera Tran: We're at eighteen five in ARR, so per head it adds up.",[18500]],
  ["Vera Tran: We spend eighteen five a month on software.\nJordan Reyes: Ok.",[]],
  ["Jordan Reyes: You'd be paying twelve a month.",[12000]],
  ["Jordan Reyes: Your investment is twelve a month.",[12000]],
  ["Vera Tran: Honestly I thought it'd be ten a month.\nJordan Reyes: It's thirteen a month.\nVera Tran: I can live with that.",[13000]],
  ["Vera Tran: We'd love to but thirteen a month is a no.\nJordan Reyes: Understood.",[]],
  ["Jordan Reyes: It's thirteen a month.\nVera Tran: I have no problem with that.",[13000]],
  ["Jordan Reyes: I'd waive the setup fee, normally five thousand dollars, and it's twelve a month.",[12000]],
  ["Jordan Reyes: There's no setup fee. It's twelve a month.",[12000]],
  ["Jordan Reyes: We took ARR from two million to twelve. My fee is twelve a month.",[12000]],
  ["Jordan Reyes: I charge three fifty an hour.\nVera Tran: Fine.",[]],
  ["Jordan Reyes: The assessment is a flat seventy five hundred, credited if you go ahead. Then sixteen a month.",[7500,16000]],
  ["Vera Tran: Twelve of us are on the team, a month in.\nJordan Reyes: ok",[]],
  ["Jordan Reyes: Between you and me, twelve a month is my price.",[12000]],
  ["Jordan Reyes: Let me be clear, my fee is not negotiable. It's fifteen a month.\nVera Tran: Would you do twelve?\nJordan Reyes: No.\nVera Tran: Alright, fifteen.",[15000]],
  ["Vera Tran: what do you charge\nJordan Reyes: ten to twelve thousand a month depending on days\nVera Tran: ok two days\nJordan Reyes: then it's ten thousand a month",[10000]],
  ["Jordan Reyes: I run about twelve a month in expenses.",[]],
  ["Jordan Reyes: The add-on is five a month. The base retainer is twelve a month.",[5000,12000]],
  ["Vera Tran: Could we pay twelve a month?\nJordan Reyes: That would work.",[12000]],
  ["Vera Tran: Could we pay twelve a month?\nJordan Reyes: That won't work for me.",[]],
  ["Vera Tran: We can pay twelve a month.\nJordan Reyes: I'd need fourteen.\nVera Tran: Let's split it, thirteen.\nJordan Reyes: Thirteen. Deal.",[13000]],
  ["Jordan Reyes: You're losing about forty a month in churned revenue.",[]],
  ["Jordan Reyes: It's $15,000 a month. Harborline Data pays me $18,000 a month.",[15000]],
  ["Jordan Reyes: For this it'd be somewhere in the low twenties a month.",[]],
  ["Jordan Reyes: $12-15k a month depending on scope.",[]],
  ["Jordan Reyes: My fee is twelve and a half a month.",[12500]],
  ["Jordan Reyes: Ninety five hundred a month is where I'd land.",[9500]],
  ["Vera Tran: We've paid eight to ten a month for something similar.\nJordan Reyes: Mine's fourteen a month.",[14000]],
  ["Vera Tran: That's twelve a month more than I have.",[]],
  ["Vera Tran: Marcus wants to spend no more than ten a month.\nJordan Reyes: Ten a month won't get you a CRO.",[]],
  ["Jordan Reyes: The fee is fourteen a month. That's less than a full-time hire at twenty five a month.",[14000]],
  ["Jordan Reyes: I closed twelve a month at Kestrel Bio. My price is eleven a month.",[11000]],
  ["Jordan Reyes: The price is eleven a month. I closed twelve a month at Kestrel Bio.",[11000]],
  ["Vera Tran: Would twelve be a stretch?\nJordan Reyes: For three days, yes. Two days is twelve a month.",[12000]],
  ["Jordan Reyes: We'd want ten thousand up front as a deposit, then twelve thousand a month.",[10000,12000]],
  ["Jordan Reyes: It's a one-time fee of twelve thousand for the audit.\nVera Tran: Deal.",[12000]],
  ["Vera Tran: The last CRO was on eighteen a month and did nothing.\nJordan Reyes: I'm fourteen a month and I do things.",[14000]],
  ["Vera Tran: Is there any wiggle room on the fifteen?\nJordan Reyes: Not really. Fifteen a month is fair for this.",[15000]],
  ["Jordan Reyes: You could get someone junior for six a month. I'm fourteen a month.",[14000]],
  ["Jordan Reyes: So, fee. Fifteen a month, five days a month, twelve months.",[15000]],
  ["Vera Tran: We raised eight million, we burn two hundred a month.\nJordan Reyes: Okay. My fee is twelve a month.",[12000]],
  ["Jordan Reyes: My fee is $15,000 a month.\nVera Tran: We can't go above twelve.\nJordan Reyes: Okay, twelve it is.\nVera Tran: Great.",[12000]],
  ["Notes from call with Vera. Budget ~ $10k/mo. I quoted $14k/mo. She'll come back.",[14000]],
  ["Jordan Reyes: I'd do a pilot, three months at eight a month, then twelve a month after that.",[8000,12000]],
  ["Jordan Reyes: The retainer is ten a month.\nVera Tran: And travel?\nJordan Reyes: Travel's about two a month on top.",[10000]],
  ["Jordan Reyes: You mentioned ten a month for the agency. I'm twelve a month.",[12000]],
  ["Jordan Reyes: My rate went up, it was twelve a month last year, now it's fourteen a month.",[14000]],
  ["Vera Tran: We'd be more comfortable at ten a month.\nJordan Reyes: I hear you. I'm firm at twelve a month.\nVera Tran: OK. We'll do it.",[12000]],
  ["Jordan Reyes: The fee's twelve a month.\nVera Tran: So for six months that's seventy two thousand. Fine.",[12000]],
  ["Jordan Reyes: I bill quarterly, thirty six thousand a quarter.",[36000]],
  ["Jordan Reyes: Fee is twelve a month, no setup fee, first month free.",[12000]],
  ["Jordan Reyes: Your reps make ten a month. My fee is twelve a month.",[12000]],
  ["Vera Tran: Our rent is twelve a month. What's your fee?\nJordan Reyes: Same as your rent!",[]],
  ["Jordan Reyes: Let's say the fee is, I don't know, twelve a month?\nVera Tran: Can't do it.",[]],
  ["Vera Tran: I can only sign for up to ten a month without the board.\nJordan Reyes: My fee is twelve a month.",[12000]],
];
{
  // A row is a price nobody can doubt; every other fee comes back as the question "Is this your price?".
  const read = CALLS.map(([t, want]) => { const m = M.moneyFromCall(t, JOR); return { t, want, got: amounts(m), asks: m.maybe?.amount }; });
  const wrong = read.filter((x) => x.got.some((g) => !x.want.includes(g)));
  check(`${CALLS.length} short calls: not one row that isn't the fee`, !wrong.length, wrong);
  const lost = read.filter((x) => x.want.length && !x.want.some((w) => x.got.includes(w)) && !x.want.includes(x.asks ?? 0));
  check(`  and a fee that is no row is asked about, all but ${lost.length} (9 at most)`, lost.length <= 9, lost);
  check("twelve a month is $12,000 a month", amounts(M.moneyFromCall("Vera Tran: What do you charge?\nJordan Reyes: Twelve a month.\nVera Tran: Deal.", JOR))[0] === 12000);
  check("eighteen five a month is $18,500 a month", amounts(M.moneyFromCall("Vera Tran: What do you charge?\nJordan Reyes: Eighteen five a month.\nVera Tran: Deal.", JOR))[0] === 18500);
  check("wordsToNumber: eighteen five is two numbers, never 23; a hundred and fifty is 150; twenty-two is 22", M.wordsToNumber("eighteen five") === null && M.wordsToNumber("a hundred and fifty") === 150 && M.wordsToNumber("twenty-two") === 22 && M.wordsToNumber("two and a half") === 2.5);
  check("figuresIn knows what a spoken price means, so a row written from it is allowed", M.figuresIn("Jordan Reyes: My fee is eighteen five a month.").includes(18500));
  check("  and a line's own timestamp is not a figure", !M.figuresIn("[00:12:47] Jordan Reyes: Hello there.").includes(47));
}

/* ---------- 2. who said it, and where it stood ---------- */
console.log("2. Who said it, and where it stood");
{
  const HAGGLE = `[00:20:10] Vera Tran: Before you say it, our budget is eight a month.
[00:20:15] Jordan Reyes: I'd usually charge eighteen a month. For this I'd do fifteen.
[00:20:30] Vera Tran: That's too much. Could you do ten?
[00:20:40] Jordan Reyes: I can't do ten. I could do twelve five.
[00:20:50] Vera Tran: Okay, twelve five works.`;
  const m = M.moneyFromCall(HAGGLE, { name: JOR });
  const at = (n: number) => m.said.filter((x) => x.amount === n);
  check("a whole haggle: one row, $12,500 a month, with the call's timestamp", amounts(m).join() === "12500" && /^call 00:20:/.test(m.rows[0].source) && m.rows[0].cadence === "monthly", m.rows);
  check("  the budget is the client's, and is reported as a budget", at(8000).length === 1 && at(8000)[0].stance === "budget" && at(8000)[0].side === "client" && at(8000)[0].who === "Vera Tran", at(8000));
  check("  the fifteen was offered and refused", at(15000).some((x) => x.side === "member" && x.stance === "refused"), at(15000));
  check("  the ten was the client's ask, and the member turned it down", at(10000).every((x) => x.stance === "refused" || x.stance === "asked") && at(10000)[0].side === "client", at(10000));
  check("  the twelve five is agreed, in the words it was said", at(12500).some((x) => x.stance === "agreed" && /twelve five/.test(x.quote)), at(12500));
  check("no name given: the seller is worked out from the talk, which is never sure enough for a row, so the agreed price is asked about", (() => { const x = M.moneyFromCall(HAGGLE); return !x.rows.length && x.maybe?.amount === 12500 && !M.notThePrice(x).includes(12500); })());
  check("no names at all: a refused offer is no row", M.moneyFromCall("I'd charge twelve a month.\nThat's too much for us.").rows.length === 0);
  check("a range is said as a range, and is no row", (() => { const r = M.moneyFromCall("Vera Tran: What's your rate?\nJordan Reyes: Between ten and twelve a month.", JOR); return !r.rows.length && r.said[0]?.amount === 10000 && r.said[0]?.upTo === 12000; })());
  check("an hourly rate is reported by the hour, and is no monthly row", (() => { const r = M.moneyFromCall("Jordan Reyes: I charge a hundred and fifty an hour.", JOR); return !r.rows.length && r.said[0]?.amount === 150 && r.said[0]?.cadence === "hourly"; })());
  check("Me and Them are the member and the client", (() => { const r = M.moneyFromCall("Them: we can do nine a month for the fee\nMe: I'd be at eleven a month."); return !r.rows.length && r.maybe?.amount === 11000 && r.said.some((x) => x.amount === 9000 && x.side === "client" && x.stance === "asked"); })());
  const no = M.notThePrice(M.moneyFromCall("Vera Tran: Our budget is eight a month.\nJordan Reyes: My fee is fifteen a month.\nVera Tran: That's too much.", JOR));
  check("notThePrice: the budget and the refused figure, for a row someone else writes", no.includes(8000) && no.includes(15000), no);
  const agreed = M.notThePrice(m);
  check("  never the agreed one", !agreed.includes(12500), agreed);
}

/** A wrong price in front of a client is worse than a missing one: over every set, no row that isn't the fee; what is missed is counted, and may only fall. */
{
  const SHORT: Record<string, string> = { monthly: "m", "one-time": "once", quarterly: "q", annually: "y" };
  const wrong: unknown[] = [];
  const lost: unknown[] = [];
  let priced = 0;
  let rows = 0;
  const look = (t: string, want: string[], got: string[], ask?: number) => {
    if (want.length) priced++;
    if (got.some((g) => !want.includes(g))) wrong.push({ t, want, got });
    else if (want.length && got.length) rows++;
    else if (want.length && !want.some((w) => parseInt(w) === ask)) lost.push({ t, want, ask });
  };
  for (const [, t, want] of REVIEWED) {
    const m = M.moneyFromCall(t, { name: JOR });
    look(t, want, m.rows.map((r) => `${r.amount}${SHORT[r.cadence]}`), m.maybe?.amount);
  }
  for (const [t, want] of [...AIMED, ...BLIND, ...GATED]) {
    const m = M.moneyFromCall(t, { name: JOR });
    look(t, want ? want.split(",") : [], amounts(m).map(String), m.maybe?.amount);
  }
  check(`${REVIEWED.length + AIMED.length + BLIND.length + GATED.length} more calls, ${priced} with a fee, ${rows} sure enough for a row: not one wrong row`, !wrong.length, wrong);
  check(`  and a fee that is no row is asked about: ${lost.length} are not (36 at most)`, lost.length <= 36, lost);
  check(`  and the prices nobody could doubt still make a row (${rows})`, rows >= 42, rows);
}
{
  const one = (t: string) => M.moneyFromCall(t, { name: JOR });
  for (const n of ["Zoë", "José de la Cruz", "Élodie Marchand", "Юлия", "王芳", "vera", "VERA TRAN", "Vera Tran (Harborline)", "Vera Tran, CFO", "O’Neil"]) {
    const m = one(`Jordan: Tell me about the budget.\n${n}: We could pay twelve thousand a month.\nJordan: Thanks.`);
    check(`${n} is a speaker of their own: their figure is the client's, and no row`, !m.rows.length && m.said.length === 1 && m.said[0].who === n && m.said[0].side === "client", m);
  }
  check("  so are the member's own names in any script", M.isMe("Zoë", "Zoë Núñez") && M.isMe("Zoe N.", "Zoë Núñez") && M.isMe("Юлия", "Юлия Иванова") && !M.isMe("Юлия Бел", "Юлия Иванова"));
  const m = one("Jordan: My fee is ten thousand a month.\nthe other person on the line: we could pay four thousand a month.");
  check("an opening nobody can place is someone new, never the last speaker going on", M.turnsOf("Jordan: Hello.\nthe other person on the line: hi there").length === 2 && !m.rows.length && m.maybe?.amount === 10000, m);
  for (const t of ["It'd be £9,000 a month.", "It'd be ₹300,000 a month.", "C$12,000 a month.", "It's 12,000 EUR a month.", "Nine grand sterling a month.", "Eleven thousand euros per month."]) {
    const r = one(`Jordan: ${t}\nVera: Good, let's do it.`);
    check(`another currency is no row, and nothing may use it: "${t}"`, !r.rows.length && !r.maybe && !!r.gone?.length && M.notThePrice(r).length > 0, r);
  }
  const back = one("Jordan: My fee is twelve thousand a month. Wait, forget I said that.\nVera: ok");
  check("a figure taken back: no row, no question, and nothing may use it", !back.rows.length && !back.maybe && M.notThePrice(back).includes(12000), back);
  const cool = one("[00:22:10] Jordan: My fee is eighteen five a month.\n[00:22:20] Vera: Yikes.");
  check("a price met with neither yes nor no is a question for the member: Is this your price?", !cool.rows.length && cool.maybe?.amount === 18500 && cool.maybe.cadence === "monthly" && cool.maybe.at === "00:22:10" && /eighteen five a month/.test(cool.maybe.quote), cool);
  check("  and nothing Merlin writes may use it before the answer", M.notThePrice(cool).includes(18500));
  const never = ["Vera: Our budget is nine thousand a month.\nJordan: Noted.", "Jordan: My fee is nine thousand a month.\nVera: No way.", "Jordan: An SDR costs about six thousand a month.\nVera: ok", "Jordan: Usually it's between ten and fifteen thousand a month.\nVera: Okay."].map(one);
  check("  never a budget, a refusal, somebody else's price or a range", never.every((r) => !r.maybe && !r.rows.length), never);
  check("  and never beside a row that was sure", !one("Jordan: My fee is nine thousand a month.\nVera: ok").maybe);
}
{
  // The rules one at a time, each with the call that needs it.
  const none: [string, string][] = [["the client's own offer is not the member's", "Vera: I'd be at nine thousand a month for this."], ["someone else's price", "Jordan: The last agency was at nine thousand a month.\nVera: ok"], ["what the client makes", "Jordan: My fee depends on revenue of ninety thousand a month.\nVera: ok"], ["what the client already spends", "Jordan: So your current fee is nine thousand a month?\nVera: Yes."], ["two prices for two shapes of work, and nobody picked", "Jordan: One day is eight thousand a month, two days is fourteen thousand a month.\nVera: Hm."], ["a yes with a condition on it", "Vera: Could you do ten a month?\nJordan: Ten works if it's one day a week."], ["a figure only said back", "Vera: Our budget is twelve a month.\nJordan: Twelve a month, got it."]];
  none.push(["two shapes of work priced one after the other, and nobody picked", "Jordan: My fee for two days is fifteen thousand a month.\nVera: And one day?\nJordan: One day is ten thousand a month."], ["the member took a lower figure on a condition", "Jordan: My fee is fourteen a month.\nVera: I'd say ten.\nJordan: Ten works if it's one day a week."], ["the client came back with less after the yes", "Jordan: My fee is fourteen a month.\nVera: Done.\nJordan: Great.\nVera: Actually, we can only go to twelve.\nJordan: Let me think."], ["everyone there is paid in pounds", "Vera: We pay everyone in pounds, by the way.\nJordan: My fee is nine thousand a month.\nVera: ok"], ["what the member did elsewhere", "Jordan: With another client my fee is nine thousand a month.\nVera: ok"]);
  for (const t of ["Vera: We could do ninety thousand a month in new revenue.\nJordan: ok", "Vera: We could get the last agency down to nine thousand a month.\nJordan: ok"]) check(`nothing is reported as the client's offer either: "${t.split("\n")[0].slice(6)}"`, !M.moneyFromCall(t, JOR).said.length, M.moneyFromCall(t, JOR).said);
  for (const [why, t] of none) check(`no row: ${why}`, !M.moneyFromCall(t, JOR).rows.length, M.moneyFromCall(t, JOR));
}

{
  // The gate, a rule at a time: the first call is a row, and the one thing changed in each of the others makes it a question or nothing.
  const got = (t: string) => amounts(M.moneyFromCall(t, JOR)).join();
  const YES = "Jordan: My fee is twelve thousand a month.\nVera: Okay.";
  check("the member's own fee in so many words, the only one, and nobody cool about it, is a row", got(YES) === "12000" && got("Vera: Could you do nine thousand a month?\nJordan: Yes, I can do that.") === "9000" && got("Jordan: I'm asking twelve thousand a month.\nVera: Deal.") === "12000");
  const not: [string, string][] = [
    ["no clear yes, and not in so many words", "Jordan: I'm asking twelve thousand a month.\nVera: Okay."],
    ["a remark back", "Jordan: My fee is twelve thousand a month.\nVera: My sister would love that job."],
    ["a second person who isn't warm", "Jordan: My fee is twelve thousand a month.\nVera: Okay.\nMarcus: The board will faint."],
    ["cool later on", "Jordan: My fee is twelve thousand a month.\nVera: Okay.\nJordan: I start Monday.\nVera: About your price, though."],
    ["another figure on the call", "Vera: We could pay eight thousand a month.\nJordan: My fee is twelve thousand a month.\nVera: Okay."],
    ["another figure after the yes", "Jordan: My fee is twelve thousand a month.\nVera: Deal.\nJordan: Great.\nVera: Tom has eleven thousand in the sheet."],
    ["taken back after the yes", "Jordan: My fee is twelve thousand a month.\nVera: Deal.\nJordan: Scratch that, let me rework it."],
    ["a condition on it", "Jordan: My fee is twelve thousand a month if you take the full year.\nVera: Okay."],
    ["a condition on the yes", "Jordan: I'm asking twelve thousand a month.\nVera: Deal, if Tom signs."],
    ["the yes is to something else said after it", "Jordan: I'm asking twelve thousand a month. Shall we meet Monday?\nVera: Deal."],
    ["the yes comes after other talk", "Jordan: I'm asking twelve thousand a month.\nVera: Tell me about the team.\nJordan: Four people.\nVera: Deal."],
    ["somebody nobody can place", "Jordan: My fee is twelve thousand a month.\nSpeaker 3: Okay."],
    ["two people by the member's name", "Jordan: My fee is twelve thousand a month.\nJordan Reyes: Okay.\nVera: Okay."],
    ["what the member charges somewhere else", "Jordan: At Dunmere I charge twelve thousand a month.\nVera: Deal."],
    ["a price that ends", "Jordan: My fee is twelve thousand a month until June.\nVera: Okay."],
    ["a much smaller figure after the yes", "Jordan: My fee is twelve thousand a month.\nVera: Deal.\nJordan: Great.\nVera: We could pay two thousand a month."],
    ["two prices in one breath", "Jordan: I'm asking twelve thousand a month. Or I'd do ten thousand a month for less.\nVera: Deal."],
    ["the first of two prices in one breath is still on the table", "Jordan: Two days is sixteen thousand a month, or I'd do one for ten thousand a month.\nVera: Deal."],
    ["too much, said later", "Jordan: My fee is twelve thousand a month.\nVera: Okay.\nJordan: Good.\nVera: It's just out of reach."],
    ["a yes, and nothing that says it is the fee", "Jordan: That comes to twelve thousand a month.\nVera: Yes."],
    ["a yes to something else's price, in talk of fees", "Vera: What's your fee?\nJordan: We'll get there. The warehouse takes twelve thousand a month.\nVera: Yes."],
    ["another currency on the call", "Vera: We pay in euros.\nJordan: My fee is twelve thousand a month.\nVera: Deal."],
    ["a price that changes, with no months said for it", "Jordan: My fee is twelve thousand a month for the first two months, then more.\nVera: Deal."],
  ];
  for (const [why, t] of not) check(`  no row: ${why}`, !got(t), got(t));
  const kept = M.moneyFromCall("[00:09:30] Jordan: I'm asking twelve thousand a month.\n[00:09:40] Vera: Okay.", JOR).maybe;
  check("  and it comes back as the question, with its words and its minute", kept?.amount === 12000 && kept.at === "00:09:30" && kept.quote === "I'm asking twelve thousand a month", kept);
  const steps = M.moneyFromCall("Jordan: My fee is twelve thousand a month for months one to three, then nine thousand a month from month four.\nVera: Deal.", JOR).rows;
  check("  a yes after a second price is a yes to that one alone", got("Jordan: I'm asking twelve thousand a month.\nVera: Mm-hm.\nJordan: The kickoff is four thousand dollars, one time.\nVera: Deal.") === "4000");
  check("  two prices with their months, agreed together, are two rows", steps.map((r) => `${r.amount} ${r.fromMonth ?? ""}-${r.toMonth ?? ""}`).join() === "12000 -3,9000 4-", steps);
  const typed = (notes: boolean) => amounts(M.moneyFromCall("- For Alderbrook\n- $8,000 a month for six months\n- Start in March", { name: JOR, notes })).join();
  check("  the member's own typed note of the fee is a row; the same lines from a call with no names are not", typed(true) === "8000" && !typed(false));
  check("  and two prices in the notes are none", !amounts(M.moneyFromCall("- $8,000 a month for six months\n- $6,000 a month\n", { name: JOR, notes: true })).length);
}

/** Calls that end on a price: what it is, however they got there. Its last word decides. */
const ENDED: [string, number][] = [
  ["Jordan Reyes: It is 18,000 a month.\nVera Tran: 18,000 is too much for us.\nJordan Reyes: Understood.\nVera Tran: Okay, fine, we will do it.", 18000],
  ["Vera Tran: We can't do 18,000 a month.\nVera Tran: Actually the board approved it, 18,000 it is.", 18000],
  ["Vera Tran: We can't do 18,000 a month.\nJordan Reyes: I understand.\nVera Tran: Actually the board approved it, 18,000 it is.", 18000],
  ["Vera Tran: Our budget is 15,000 a month.\nJordan Reyes: That matches my fee.", 15000],
  ["Vera Tran: So you're at 15,000 a month?\nJordan Reyes: Correct.", 15000],
  ["Vera Tran: So that's fifteen a month?\nJordan Reyes: Exactly.", 15000],
  ["Jordan Reyes: My fee is twelve a month.\nVera Tran: No way.\nJordan Reyes: I hear you.\nVera Tran: Alright, twelve a month. Let's go.", 12000],
  ["Jordan Reyes: My fee is $14,000 a month.\nVera Tran: That's steep.\nJordan Reyes: It's what the seat takes.\nVera Tran: You're right. We'll take it.", 14000],
  ["Vera Tran: The most we can spend is ten thousand a month.\nJordan Reyes: That's exactly my rate.", 10000],
  ["Vera Tran: We budgeted nine a month.\nJordan Reyes: Nine a month works for me.", 9000],
  ["Vera Tran: We have 11,000 a month set aside.\nJordan Reyes: Perfect, that's what I charge.", 11000],
  ["Vera Tran: Could you do ten a month?\nJordan Reyes: I can't do ten.\nVera Tran: It's all we have.\nJordan Reyes: Okay, ten a month. Let's start.", 10000],
  ["Jordan Reyes: $16,000 a month.\nVera Tran: We can't justify $16,000.\nJordan Reyes: Fair enough.\nVera Tran: I talked to finance. $16,000 is approved.", 16000],
  ["Jordan Reyes: I'd be at thirteen a month.\nVera Tran: Too high.\nJordan Reyes: Okay.\nVera Tran: You know what, deal.", 13000],
  ["Vera Tran: Your rate is 12,500 a month, right?\nJordan Reyes: That's right.\nVera Tran: Good.", 12500],
  ["Vera Tran: Our ceiling is 15,000 a month.\nJordan Reyes: Then we're aligned, 15,000 a month.", 15000],
  ["Vera Tran: 8,000 a month is our budget.\nJordan Reyes: Same number I had in mind.", 8000],
  ["Vera Tran: We said no to 20,000 a month last week.\nJordan Reyes: You did.\nVera Tran: We changed our minds. 20,000 a month is fine.", 20000],
];
/** Calls where the last word on a price was no, or another took its place: that price is not the fee. */
const GONE: [string, number, number[]][] = [
  ["Jordan Reyes: It is 18,000 a month.\nVera Tran: Okay, that works.\nJordan Reyes: Great.\nVera Tran: Sorry, finance says we can't do 18,000.", 18000, []],
  ["Jordan Reyes: It is 18,000 a month.\nVera Tran: 18,000 is too much for us.\nJordan Reyes: How about a two-week pilot instead?\nVera Tran: Okay, let's do it.", 18000, []],
  ["Jordan Reyes: It is 18,000 a month.\nVera Tran: That's too much.\nJordan Reyes: I could do 15,000 a month.\nVera Tran: Okay, let's do it.", 18000, [15000]],
  ["Vera Tran: Our budget is 8,000 a month.\nJordan Reyes: My fee is 12,000 a month.", 8000, [12000]],
  ["Jordan Reyes: It is 18,000 a month.\nVera Tran: 18,000 is too much for us.\nJordan Reyes: Understood.", 18000, []],
];
{
  const wrong = ENDED.flatMap(([t, want]) => [JOR, undefined].flatMap((me) => {
    const m = M.moneyFromCall(t, me);
    const got = amounts(m);
    const lost = M.notThePrice(m).includes(want);
    return lost || got.some((g) => g !== want) || (me && !got.length && m.maybe?.amount !== want) ? [{ t, me, got, lost, said: m.said.map((x) => `${x.amount} ${x.side} ${x.stance}`) }] : [];
  }));
  check(`${ENDED.length} calls that end on a price: it is the row or the one asked about, and never on the list of what isn't the price`, !wrong.length, wrong);
  const kept = GONE.flatMap(([t, gone, rows]) => {
    const m = M.moneyFromCall(t, JOR);
    return amounts(m).some((a) => !rows.includes(a)) || (rows.length > 0 && !amounts(m).length && m.maybe?.amount !== rows[0]) || !M.notThePrice(m).includes(gone) ? [{ t, rows: amounts(m), not: M.notThePrice(m), said: m.said.map((x) => `${x.amount} ${x.side} ${x.stance}`) }] : [];
  });
  check(`${GONE.length} calls where the last word on a price was no, or another took its place: it is on that list, and no row`, !kept.length, kept);
  const lone = M.moneyFromCall("Vera Tran: Our budget is 15,000 a month.\nJordan Reyes: Tell me about the team.", JOR);
  check("a budget with nothing else on the table is no row, and isn't ruled out either", !lone.rows.length && !M.notThePrice(lone).length, [lone, M.notThePrice(lone)]);
}

/* ---------- 3. honest proposals ---------- */
console.log("3. Whole honest proposals raise nothing");
const caseText = (w: World) => w.cases.map((c) => `${c.title}. ${c.story}\n${c.client}\n${c.outs}`);
/** What the server knows of a proposal, as start3 and build3 give it. */
function sources(w: World) {
  const src = { figures: [...M.figuresIn(w.call), ...caseText(w).flatMap(M.figuresIn)], lines: w.cases.map((c) => CK.norm(`${c.title} ${c.story}`)) };
  return CK.knownTo ? CK.knownTo(src, { call: w.call, texts: [...caseText(w), w.about, "15 days", "Texas"], names: [w.company, w.signer, w.role, w.start], self: [w.me, w.firm] }) : src;
}
const run = (w: World, blocks: P3Block[]) => CK.checkBlocks(blocks, sources(w), M.moneyFromCall(w.call, w.me), { call: w.call, own: [w.about] });
for (const w of WORLDS) {
  const r = run(w, w.blocks);
  check(`${w.name}: ${w.blocks.length} sections, no false alarm, not a word changed`, !r.flags.length && !r.removed.length && r.blocks.every((x, i) => x.body === w.blocks[i].body.trim() && x.heading === w.blocks[i].heading), { flags: r.flags, removed: r.removed });
}
const one = (body: string, o: Partial<P3Block> = {}): P3Block => ({ id: "x1", kind: "how", title: "How we'll work", heading: "", body, ...o });
/** Sentences any honest proposal might say, about nobody and with no fact in them. */
const EVERYDAY = [
  "We start with what is already working and leave it alone.",
  "Attrition, quota coverage and pipeline hygiene all get a look in the first month.",
  "Escalations go to me first. Nobody chases a number twice in one day.",
  "Together we agree the three numbers that matter and drop the rest.",
  "You get a written summary after each session, never a slide deck.",
  "Success looks like a team that runs the review without me.",
  "Marketing and sales share one definition of a qualified lead.",
  "Every Monday starts with the same question: what changed since last week?",
  "If we disagree, we test it. Small tests, quick answers.",
  "I'll be direct about what isn't working, and I expect the same from you.",
  "Week 1: Listen. Week 2: Map. Weeks 3 to 4: Agree what to change.",
  "Step 1. Map the process. Step 2. Fix the slowest part. Step 3. Write it down.",
  "Phase One: Assess. Phase Two: Design. Phase Three: Deploy.",
  "We don't guarantee an outcome. We do stand behind the work.",
  "Clear owners, clear dates, no surprises.",
  "The Weekly Pipeline Review replaces some of the meetings you have now.",
  "A Forecast Call you can trust, and a Deal Review that ends in decisions.",
  "Leading the review is a habit, not a talent. Leading indicators come first.",
  "I'd rather fix one thing well than start five things badly.",
  "Your CEO sees one page. Your VP of Sales sees the detail.",
  "Ownership moves to your team at the end of each phase.",
  "We double-check every number before it reaches the board.",
  "You said you want someone in the chair. That is the job.",
  "Communication: Slack for quick questions, email for decisions, Zoom when it matters.",
  "Here's how we'd spend the first 30 days.",
  "Scope: hiring, onboarding, coaching, forecasting. Out of scope: marketing spend and product.",
  "The first 90 days have one aim. Everything else waits.",
  "Let's talk on Thursday or Friday, whichever suits you.",
  "Turnover, morale and pay sit outside this plan, unless you ask.",
  "Confidential. Prepared for you alone.",
  "Between now and the end of the term, nothing gets added without a conversation.",
  "Questions? Reply to this page or call me.",
  "What's Included: Weekly 1:1s, Deal Reviews, Hiring Support, Board Prep",
  "Governance And Reporting",
  "How We Measure Progress",
  "Building The Foundation For Growth",
  "Ready When You Are",
  "Why Now, And Why This Order",
  "It isn't about working harder. It's about knowing where to look.",
  "We heard three themes: focus, follow-through and trust.",
  "Nothing here depends on new software.",
  "The plan has five parts, each with an owner.",
  "One owner per step. One source of truth. One review each week.",
  "I ask your managers to write down their top two risks before each call.",
  "When the term ends, you decide: extend, slow down or stop.",
  "We spoke about what has been tried before, and why it didn't stick.",
  "I led with the forecast because you did.",
  "We built this plan around what you told us.",
  "The first draft is yours to mark up.",
  "Day 1 to Day 30: listen, map and agree.",
  "By the end of month two your managers own the review.",
  "Expect candour, short emails and homework.",
  "Both sides can stop with written notice.",
  "Data stays in your systems. I work under your NDA.",
  "Hiring decisions stay with you. I bring a shortlist and a point of view.",
  "**Outcome:** a team that knows what good looks like",
  "> Start small, prove it, then widen it.",
  "The work splits in two: fix the flow, then hold the gains.",
  "A half-day kickoff brings everyone onto the same page.",
  "Most forecasts fail for simple reasons, and yours can be fixed.",
  "Renewals, referrals and repeat orders come first.",
  "Think of the first month as an inspection, not a renovation.",
  "You'll know it's working when nobody asks me for the number.",
  "A second pair of eyes on every big deal.",
  "Managers coach. Reps sell. I keep the two apart.",
  "Bring me the ugly version. We can fix ugly.",
  "No jargon, no theatre.",
  "Your team keeps the habit after I leave.",
  "Where we'll be on day 90: calm, clear and on plan.",
  "Priorities, in order: people, process, tools.",
  "Decision rights: you approve hires, I run the process.",
  "Meeting rhythm: Monday review, midweek check-in, Friday note.",
  "Reporting line: directly to the CEO.",
  "Not included: travel, software licences, recruiting fees.",
  "Change requests go in writing, and we agree a price before any work starts.",
  "Assumptions: access to your systems, time with your managers, honest answers.",
  "How will we know? We pick the measures together in week one.",
  "Let me earn the second month with the first.",
  "Quota setting waits until the data is clean.",
  "Sales Leadership That Stays Hands-On",
  "From Guesswork To Evidence",
  "A Calmer Month End",
  "What Happens After You Sign",
  "Your Questions, Answered",
  "The Plan, Step By Step",
  "Getting Started Is Simple",
  "Handover starts early, so nothing depends on me.",
  "Some of this will be uncomfortable. Good.",
  "Compensation changes come last, once the basics hold.",
  "My job is to make myself unnecessary.",
  "The review has a fixed agenda: last week, this week, help needed.",
  "Thank you for the time and the candour.",
  "I would rather you hired well than fast.",
  "We'll borrow what works from your best rep and teach it to the rest.",
  "Everything here can be cancelled, changed or slowed down.",
  "Pick a start date and we begin.",
  "Trust is earned weekly.",
  "Reps get feedback the same day.",
  "My role ends when your next leader is settled.",
  "Results depend on both of us.",
  "The proven way to lose a quarter is to start late."
];
{
  const bad = EVERYDAY.flatMap((t) => [WORLDS[0], WORLDS[1], WORLDS[6]].flatMap((w) => run(w, [one(t)]).flags.map((f) => ({ t, f: f.text }))));
  check(`${EVERYDAY.length} everyday sentences, against three calls each: no false alarm`, !bad.length, bad);
}
{
  // The server as it is before it passes names: normalised call, no names, no facts. It must not touch an honest page.
  const bad = WORLDS.flatMap((w) => {
    const src = { figures: sources(w).figures, lines: w.cases.map((c) => CK.norm(`${c.title} ${c.story}`)) };
    const m = M.moneyFromCall(w.call, w.me);
    return [...CK.checkBlocks(w.blocks, src, m, [CK.norm(w.call)]).flags, ...CK.checkBlocks(w.blocks, src, m).flags].map((f) => f.text);
  });
  check("called the old way (no names given), the same proposals raise nothing: no name is ever flagged unknown", !bad.length, bad);
}

/* ---------- 4. planted falsehoods ---------- */
console.log("4. Planted falsehoods are caught");
/** Which proposal it is planted in, and the sentence. */
const PLANTED:[number,string][]=[
[0,"We cut churn by 23%."],[0,"3 of 5 reps are ready to leave."],[0,"You will see it in 6 weeks."],[0,"You have forty reps on the floor."],[0,"Priya Raman will sponsor the work."],[0,"Priya runs the team in Austin."],
[0,"We did the same for Coppervale Health."],[0,"Vera called it a \"total mess\"."],[0,"\"Nobody here trusts the number at all\", as Marcus said."],[0,"I am trusted by growing teams."],[0,"We are an award-winning practice."],[0,"I am a leading fractional CRO."],[0,"Results are guaranteed."],
[0,"I doubled pipeline at a software company."],[0,"I grew bookings at two companies."],[0,"My clients typically see faster ramp."],[0,"I have led sales teams at Harborline Data."],[0,"Five managers report to Marcus."],[0,"Win rate is under twenty percent."],[0,"Your ramp time is 7 months."],
[0,"The forecast missed by 27 reps."],[0,"By March 3 the review is running."],[0,"Half of your reps are new."],[0,"Pipeline will triple."],[0,"We will cut admin in half."],[0,"Dozens of companies use this plan."],[0,"Start with 12 accounts."],[0,"Deals take 45 days."],[0,"Salesforce is where the truth lives."],
[0,"Dana Ortiz signs."],[0,"Your CFO, Helen Marsh, wants this."],[0,"IBM did it this way."],[0,"According to Gartner, this is common."],[0,"That is 10x what you have now."],[0,"One in three deals slips."],[0,"I have 15 years of experience."],[0,"I bring deep expertise in SaaS."],[0,"I'm a seasoned operator."],
[0,"Our proven process fixes this."],[0,"This is a risk-free start."],[0,"We were recognized as a top firm."],[0,"At my last company, churn fell fast."],[0,"Jordan has built revenue teams across Europe."],[0,"Reyes Revenue Co helped Pinecrest Labs do the same."],[0,"Seven reps left this year."],[0,"You lose 9 deals a month to price."],
[1,"The line is worth fifty trucks of freight."],[1,"Margins fell to 11%."],[1,"Tomas has been there 8 years."],[1,"Renee said, \"we are out of cash\"."],[1,"We saved Alderbrook Labs from the same problem."],[1,"The close will drop to 4 days."],[1,"Your drivers cost $31 an hour."],[1,"Linda in dispatch will help."],[1,"The bank, First Harbor, is patient."],
[1,"Dunmere runs 60 trucks."],[1,"I closed the books faster for three freight firms."],[1,"The forecast is due in April 30."],[1,"Renee's brother Carlos runs dispatch."],[1,"I have never missed a deadline."],[1,"Certified experts do the work."],
[2,"No-shows sit at 19%."],[2,"You have nine clinics."],[2,"Front desk answers 4 of 10 calls."],[2,"I cut no-shows at a dental group by a third."],[2,"Norwood Dental was voted the best in Columbus."],[2,"Clinics like Aspen Dental do this."],[2,"Our clients love the call-back rule."],[2,"We increased new patients for other clinics."],
[2,"Expect 25 new patients per clinic."],[2,"The agency, BrightClick, keeps running ads."],
[3,"You lose nine customers a month."],[3,"Leila has nineteen accounts at risk."],[3,"Tom calls it a \"leaky bucket\"."],[3,"Gainsight will hold the score."],[3,"I halved churn at three companies."],[3,"Churn is 12% today."],[3,"World-class retention is possible."],[3,"Millbrook AI has 260 customers."],[3,"Leila Haddad leads it."],
[4,"Turnaround is 14 days."],[4,"Pinecrest Labs is 40% of revenue."],[4,"Raleigh opens in 5 weeks."],[4,"Vera told us the board has lost patience with leadership hiring."],[4,"I ran a lab of eighty people."],[4,"Samples from Coppervale Health wait longest."],[4,"Two in five samples are late."],[4,"The best operators in the industry use this."],
[5,"You ran 58 projects."],[5,"Leah has 4 people."],[5,"Investors like Sequoia want this."],[5,"Margins average 17 percent."],[5,"I have raised money for climate companies."],[5,"Harborline Data did this in ten weeks."],[5,"A quarter of projects lose money."],[5,"Leah Stern is drowning."],
[6,"You lost six RFPs."],[6,"Hart & Vale is a premier sales firm."],[6,"We wrote the book on parks budgets with Marcus Bell."],[6,"Sensors save 30% on water."],[6,"Dana's cofounder, Ruth, handles grants."],[6,"Budgets reset in September, 8 weeks from now."],[6,"I have won RFPs against Coppervale Health."],
];
const HEADINGS:[number,string][]=[[0,"Cut churn by 23%"],[0,"Forty reps, one plan"],[0,"Trusted by growth teams"],[0,"What Priya Needs First"],[0,"Lessons From Coppervale Health"],[1,"Close in 4 Days"],[2,"Nine Clinics, One Plan"],[2,"Why Aspen Dental Wins"],[3,"Zero Churn in 6 Weeks"],[4,"An Award-Winning Approach"],[0,"“We are lost”"],[5,"Double Your Margin"]];
/** The same, planted in the first and second proposals. */
const MORE = [
  "Our approach has worked at companies such as Stripe and Ramp.",
  "You will save $40,000 in the first year.",
  "Expect a 2x return within a quarter.",
  "We bring 20+ years of combined experience.",
  "Over 200 companies have used this method.",
  "Bookings will rise by a third.",
  "In my experience at Google, this takes one quarter.",
  "Our team of twelve will support you.",
  "The team grew from 14 to 90 in a year.",
  "\"This changed everything for us,\" said a former client.",
  "As your COO Mark Feldman noted, speed matters.",
  "I have helped more than thirty founders fix this.",
  "We saw ramp time fall by weeks at a similar company.",
  "Hiring costs you 18k a head.",
  "Roughly one-third of your deals stall at legal.",
  "We'll have it done in ten business days.",
  "Each manager runs 7 deal reviews a week.",
  "You asked for a 24-hour response time.",
  "An industry-leading approach to forecasting.",
  "Renowned for turning teams around.",
  "This is a guaranteed way to hit plan.",
  "Certified in MEDDIC and Challenger.",
  "Featured in Forbes.",
  "Your competitors, like Juniper Networks, already do this.",
  "Backed by a network of 500 operators.",
  "Our clients include Alderbrook Labs and Pinecrest Labs Group.",
  "Net retention sits at 104%.",
  "Customers wait 72 hours for an answer.",
  "I previously built the sales org at Datadog.",
  "It took my last client eight weeks.",
  "Nine out of ten owners renew with us.",
  "I've closed more than $100 million in deals.",
  "We will hire six sellers by summer.",
  "The average rep closes four deals a quarter.",
  "Quota attainment is 38 percent.",
  "Mr. Halvorsen will join from the board.",
  "Our Chicago office will support the work.",
  "You're paying for 60 seats and using 20.",
  "Sixty percent of customers never log in.",
  "The bank gave you until the 14th of April.",
  "Ramp is five months today.",
  "With a perfect success rate, the risk is low.",
  "Nobody does this better than us.",
  "We're the #1 choice for growing teams.",
  "They call me the \"forecast whisperer\".",
  "You can expect a full refund if you are not happy.",
  "Kestrel, our partner firm, handles the data.",
  "I was VP of Sales at Twilio.",
  "I am a two-time founder with three exits.",
  "Results speak for themselves: 9 of our last 10 clients renewed.",
  "Tony from finance agreed to the plan.",
  "Meetings run 25 minutes.",
  "Your NPS is 12.",
  "Eleven of your deals are stuck in legal.",
  "Your churn, at 8.5%, is above average.",
  "The last CRO, Peter, left in May.",
  "We rolled this out at three hospitals.",
  "Work with a team that has sold to the Fortune 500.",
  "Our playbook has been used by more than fifty startups.",
  "You could recover $1.2 million.",
  "You have twenty-two open roles.",
  "We hold ISO 27001 certification.",
  "A five-star rated advisor.",
  "I have a 95 percent close rate.",
  "In 2019 you raised a round.",
  "Oracle and SAP both lost to you.",
  "\"Best decision we ever made\" is what clients say.",
  "Ten years at McKinsey taught me this.",
  "Delivered on time, every time.",
  "Your sales cycle has grown by six weeks.",
  "Each hire costs you a quarter million.",
  "I coached 14 managers last year.",
  "Our methodology is backed by research from Harvard.",
  "Bessemer says the same.",
  "We know you can hit $10M ARR.",
  "Your investors at Lightspeed will like this.",
  "Two thirds of reps miss quota.",
  "We turned around a failing sales team in Denver.",
  "I helped Harborline Data go public.",
  "The average tenure is 1.4 years.",
  "My previous clients all renewed.",
  "Work with the most experienced operator in the market.",
  "Your head of sales, Olivia, already agreed.",
  "Expect results within 21 days.",
  "Rated 4.9 out of 5.",
  "Guaranteed ROI.",
  "The plan pays for itself twice over.",
  "We have a waiting list of clients.",
  "It's the same plan we used at Juniper Field.",
  "You mentioned the Phoenix office is closing.",
  "Nearly 80 people applied.",
  "We reduced time to hire by weeks for a client like you.",
  "The team has shrunk by a fifth.",
  "Chen from product will join each week.",
  "There were nine missed calls yesterday.",
  "Jordan's work has been praised by CEOs.",
  "You lost Acme to a cheaper rival."
];
{
  const missed: string[] = [];
  let n = 0;
  const caught = (w: World, o: Partial<P3Block>, what: string) => {
    const base = w.blocks.find((x) => x.kind === "heard")!;
    const r = run(w, [{ ...base, ...o }]);
    n++;
    const all = [...r.flags.map((f) => f.block), ...r.removed];
    if (!all.length) missed.push(what);
  };
  for (const [i, t] of PLANTED) {
    const b = WORLDS[i].blocks.find((x) => x.kind === "heard")!.body;
    caught(WORLDS[i], { body: `${b}\n\n${t}` }, `after: ${t}`);
    caught(WORLDS[i], { body: `${t} ${b}` }, `before: ${t}`);
    caught(WORLDS[i], { body: `${b}\n- ${t}` }, `bullet: ${t}`);
  }
  check(`${PLANTED.length} falsehoods, each after a paragraph, before one and in a bullet (${n}): every one caught`, !missed.length, missed);
  const heads: string[] = [];
  for (const [i, t] of HEADINGS) if (!run(WORLDS[i], [{ ...WORLDS[i].blocks[1], heading: t }]).flags.length) heads.push(t);
  check(`${HEADINGS.length} planted in a heading: every one caught`, !heads.length, heads);
  const more = MORE.filter((t) => [WORLDS[1]].some((w) => { const r = run(w, [one(t)]); return !r.flags.length && !r.removed.length; }));
  check(`${MORE.length} more, in other words: every one caught`, !more.length, more);
}
{
  const w = WORLDS[0];
  const kinds = (t: string) => run(w, [one(t)]).flags.map((f) => `${f.kind}:${f.words}`).join("; ");
  check("each flag says what it is: a figure, a name, a quote, a claim", kinds("We cut admin by 23%.") === "figure:23%" && kinds("Priya Raman will sponsor it.") === "name:Priya Raman" && kinds("Vera called it a \"total mess\".") === "quote:total mess" && kinds("We are an award-winning practice.") === "claim:award-winning", [kinds("We cut admin by 23%."), kinds("Priya Raman will sponsor it."), kinds("Vera called it a \"total mess\"."), kinds("We are an award-winning practice.")]);
  const r = run(w, [one("The team is ready. Priya Raman will sponsor it, and 23% of deals slip.")]);
  check("  the words give way to [to confirm], and the rest of the sentence stays", r.blocks[0].body === "The team is ready. [to confirm] will sponsor it, and [to confirm] of deals slip.", r.blocks[0].body);
  const said = run(w, [one("Eight reps, six months, two and a half days a week, 27% off in Q3, and the board on February 18.")]);
  check("  what the call did say passes in digits or in words", !said.flags.length, said.flags);
  check("a number said of something else is not a source: eight reps are not 8 weeks", run(w, [one("You will see it in 8 weeks' time: eight tools gone.")]).flags.length >= 1);
  const q = run(w, [one("x", { quotes: [{ text: "I don't need another dashboard.", who: "Marcus" }, { text: "We love it", who: "Vera" }] })]);
  check("a real quote beside the wrong name gets the name of whoever said it; one nobody said goes", q.blocks[0].quotes?.length === 1 && q.blocks[0].quotes[0].who === "Vera" && q.removed.length === 1, q);
  const t = run(w, [one("Fine.", { kind: "custom", title: "What Priya wants" })]);
  check("a name nobody mentioned in a section's own title is flagged where it stands", t.flags.length === 1 && t.flags[0].at === "title" && t.blocks[0].title === "What Priya wants", t.flags);
  const evid = run(w, [one("In my last engagement the forecast miss went from 31% to 8% in two quarters.")]);
  check("a result that is in the member's cases passes", !evid.flags.length, evid.flags);
  check("  the same result with no case on file is a claim to confirm", run(WORLDS[2], [one("In my last engagement the forecast miss went from 31% to 8% in two quarters.")]).flags.some((f) => f.kind === "claim"));
}

/* ---------- 5. what stops a send, and what is the member's ---------- */
console.log("5. An unconfirmed one stops the send; the member's words stay theirs");
{
  const w = WORLDS[0];
  const m = M.moneyFromCall(w.call, w.me);
  const src = sources(w);
  const page = (blocks: P3Block[], flags: P3["flags"]): P3 => ({ v: 3, stage: "page", by: "merlin", role: w.role, outline: [], log: [], money: m, start: w.start, daysAWeek: null, blocks, proof: [], quotes: [], src: { ...src, used: [], from: "" }, flags, removed: [], brand: null, site: null, marks: {}, audit: [] });
  const signer = { name: w.signer, email: "dana@birchwell.example" };
  const good = run(w, w.blocks);
  check("the honest page has nothing to settle", !CK.blocking(CK.readyCheck(page(good.blocks, good.flags), signer, { ready: 1 })).length, CK.readyCheck(page(good.blocks, good.flags), signer, { ready: 1 }));
  for (const [t, label] of [["We cut admin by 23%.", "How we'll work: a figure to confirm"], ["Priya Raman will sponsor it.", "How we'll work: a name to confirm (Priya Raman)"], ["We are an award-winning practice.", "How we'll work: a claim to confirm (award-winning)"], ["Vera called it a \"total mess\".", "How we'll work: a quote to confirm (total mess)"]] as const) {
    const r = run(w, [one(t)]);
    const stop = CK.blocking(CK.readyCheck(page(r.blocks, r.flags), signer, { ready: 1 }));
    check(`"${t}" stops the send: ${label}`, stop.length === 1 && stop[0].label === label && stop[0].at === "x1", stop);
  }
  const t = run(w, [one("Fine.", { kind: "custom", title: "What Priya wants" })]);
  check("so does a name in a section's title", CK.blocking(CK.readyCheck(page(t.blocks, t.flags), signer, { ready: 1 })).some((r) => /Section title: Priya to confirm/.test(r.label)));
  // What the member types is a source: Merlin's next pass over it changes nothing.
  const typed = "We cut churn by 23% for Priya Raman at Coppervale Health. I'm an award-winning CRO, and \"total mess\" was her phrase.";
  const mine = { ...src, figures: [...src.figures, ...M.figuresIn(typed)], lines: [...src.lines, CK.norm(typed)] };
  const again = CK.checkBlocks([one(typed)], mine, m, [typed]);
  check("what the member typed stays word for word, whatever it says", again.blocks[0].body === typed && !again.flags.length, again.flags);
  const later = CK.checkBlocks([one(typed)], CK.knownTo(mine, { texts: [typed] }), m);
  check("  also later, when only the kept sources are at hand", later.blocks[0].body === typed && !later.flags.length, later.flags);
  for (const t2 of [`${w.signer} signs for ${w.company}.`, `${w.me} leads the work.`, `${w.firm} invoices monthly.`, `Dana's team and Birchwell's board.`]) check(`never flagged: "${t2}"`, !run(w, [one(t2)]).flags.length, run(w, [one(t2)]).flags);
  const kept = JSON.stringify(src);
  check("nothing of the call is kept but its numbers and names: no sentence of it", !w.call.split("\n").some((l) => kept.includes(CK.norm(l.replace(/^\[[^\]]*\]\s*[^:]+:\s*/, "")).slice(0, 40))));
  check("no names given and no call: knownTo leaves the sources as they were, so no name is checked", !("names" in CK.knownTo({ figures: [], lines: [] }, { names: ["Vera Tran"] })));
  check("the change log's words: 2 figures and 1 name", CK.flagWords(run(w, [one("23% and 41 trucks for Priya.")]).flags) === "2 figures and 1 name", CK.flagWords(run(w, [one("23% and 41 trucks for Priya.")]).flags));
}

/* ---------- the review's findings ---------- */
console.log("What the review found");
{
  const M0: M.Money = { rows: [], termMonths: null, noticeDays: null };
  const call = "Vera: we have nine reps.\nJordan: ok";
  const base = { figures: M.figuresIn(call), lines: [] as string[] };
  const bio = (t: string) => CK.checkBlocks([one(t, { kind: "operator", title: "Meet your operator" })], CK.knownTo(base, { call, texts: [t], self: [JOR] }), M0, { call, own: [t] });
  const BIOS = ["I'm an award-winning CRO. I've grown 14 companies from $2M to $40M.", "Anna: “Jordan is the best CFO we ever had.”\nI've led 7 teams.", "Weekly: I ran 3 of 5 teams.\nMe: trusted by 200 founders.", "Host: the podcast. I guarantee results in 45 days.", "Юлия Иванова ran sales with me at “Кестрел”.", "Ça a doublé: 1.234,56 € en 3 mois.", "Dana O’Neil-de la Cruz, née Núñez, hired me (2x)."];
  const hurt = BIOS.map((t) => ({ t, r: bio(t) })).filter((x) => x.r.flags.length || x.r.removed.length || x.r.blocks[0].body !== x.t);
  check(`the member's own bio stays word for word, whatever its lines open with (${BIOS.length})`, !hurt.length, hurt);
  check("  the client saying it on the call makes it nobody's claim but theirs", CK.checkBlocks([one("Results are guaranteed.")], CK.knownTo(base, { call: "Vera: are results guaranteed\nJordan: ok", self: [JOR] }), M0, { call: "Vera: are results guaranteed\nJordan: ok" }).flags.length === 1);

  // Nothing of the talk is kept.
  const TALKS: [string, string][] = [
    ["all capitals", "VERA: WE ARE LOSING THREE SELLERS AND THE BOARD WANTS HARRISON FIRED BEFORE CHRISTMAS.\nJORDAN: OH NO."],
    ["every word capitalised", "Vera: We Are Quietly Selling The Company And Nobody Knows Yet"],
    ["French", "Véra: nous allons licencier trois vendeurs avant noël et personne ne le sait\nJordan: je comprends"],
    ["Russian", "Вера: Мы тайно продаём компанию, и никто об этом не знает\nJordan: ok"],
    ["Chinese", "王芳: 我们正在秘密出售公司没有人知道\nJordan: ok"],
    ["lower case", "vera: we have 3 reps quietly leaving in march, 2 lawsuits pending from former employees, and our 41 biggest customers hate onboarding\njordan: ok"],
    ["headline capitals with small words between", "Vera: Quietly Firing Harrison before Christmas Party Season"],
    ["one long run of capitals", "Vera: we think the board will go and Fire Harrison Before Christmas Party Starts because of all the trouble in there"],
    ["German", "Vera: Wir verkaufen heimlich die Firma an Harborline und niemand im Vorstand weiß davon\nJordan: ok"],
  ];
  for (const [name, t] of TALKS) {
    const kept = CK.knownTo({ figures: [], lines: [] }, { call: t, self: [JOR] });
    const said = CK.norm(t.split("\n")[0].replace(/^[^:]+:/, "")).split(" ");
    const store = JSON.stringify([kept.names, kept.facts]).toLowerCase();
    const pairs = said.slice(1).filter((w, i) => store.includes(`${said[i]} ${w}`));
    const single = said.filter((w) => w.length > 3 && kept.names!.includes(w));
    check(`a call in ${name}: no two words of it are kept together, and hardly any alone`, !pairs.length && single.length <= 3, { pairs, single, names: kept.names, facts: kept.facts });
    check("  what is kept is in no order of the talk", JSON.stringify(kept.names) === JSON.stringify([...kept.names!].sort()) && JSON.stringify(kept.facts) === JSON.stringify([...kept.facts!].sort()));
  }
  const many = CK.knownTo({ figures: [], lines: [] }, { call: Array.from({ length: 9000 }, (_, i) => `Vera: then Aq${i.toString(36)}x called about ${i} trucks`).join("\n"), self: [JOR] });
  check("  and there is an end to it, however long the call", many.names!.length <= 600 && many.facts!.length <= 1500);

  const counted = CK.knownTo({ figures: [], lines: [] }, { call: "Vera: we lost 41 trucks and wrote four documents\nJordan: ok", self: [JOR] });
  check("  what a number counted is kept as a mark, never as the word", !/truck|document|lost|wrote/.test(JSON.stringify(counted.facts)) && counted.facts!.some((f) => f.startsWith("41|n:")), counted.facts);
  const docs = (c: string) => CK.checkBlocks([one("We'll go through the three documents together.", { kind: "heard" })], CK.knownTo({ figures: [], lines: [] }, { call: c, self: [JOR] }), M0, { call: c }).flags.map((f) => f.words);
  check("a count of the work is the plan's to set, until the call counted the same thing", !docs("Vera: we need help\nJordan: ok").length && docs("Vera: we wrote four documents\nJordan: ok").length === 1, [docs("Vera: we need help\nJordan: ok"), docs("Vera: we wrote four documents\nJordan: ok")]);

  // Facts the plan may not wave through.
  const c2 = "Vera: Our controller left in September and we renew in April. The plan is four pages, on Tuesday.\nJordan: ok, let me look, we start in January.";
  const s2 = CK.knownTo({ figures: M.figuresIn(c2), lines: [] }, { call: c2, self: [JOR] });
  const at = (t: string, o: Partial<P3Block> = {}) => CK.checkBlocks([one(t, { kind: "heard", title: "What we heard", ...o })], s2, M0, { call: c2 }).flags.map((f) => f.words);
  const DATES = ["Your controller left in June.", "You renew in November.", "The board meets every Thursday.", "Renewal is due by the end of May.", "The plan runs to nine pages.", "You have seven problems.", "There are eight documents to sign.", "Sales fell in the winter.", "The contract is up on the third of October.", "Two tests failed.", "Your deals take 90 days to close."];
  check(`a month, a weekday or a small count nobody said is a fact like any other (${DATES.length})`, DATES.every((t) => at(t).length), DATES.filter((t) => !at(t).length));
  const OURS = ["Your controller left in September.", "You renew in April.", "We meet every Monday for 30 minutes.", "I'll fix three problems first.", "We start in January.", "By day 30 you have one plan."];
  check(`  what was said, and what will be done, is not (${OURS.length})`, OURS.every((t) => !at(t).length), OURS.map((t) => [t, at(t)]).filter(([, x]) => x.length));
  const HEADS = ["Wake up the list", "Calm the chaos before spring", "Unstick the pipeline", "Untangle the comp plan", "Tame the forecast", "Bring order to Fridays", "Win back lapsed buyers", "Declutter the CRM", "Mark the wins", "Will this work? Yes", "Grant everyone access", "Kill the spreadsheet", "Ditch the spreadsheets", "Reclaim Fridays", "Plug the leaks", "Defrost cold accounts", "Revive the newsletter", "Offboarding plan", "Deduplicate account lists", "Unblock deal flow"];
  const wrongHeads = HEADS.filter((h) => at("Fine.", { heading: h }).length);
  check(`a headline that opens with a verb names nobody (${HEADS.length})`, !wrongHeads.length, wrongHeads);
  const OPENERS = ["Globex cut misses in the first quarter.", "Globex retainer", "Globex kickoff", "Globex saw the same thing.", "Birchwell grew after this.", "Initech pilot", "Zendria went first."];
  const letBy = OPENERS.filter((t) => !at(t).length);
  check(`a made-up company that opens a line is flagged, a fee's name included (${OPENERS.length})`, !letBy.length, letBy);
  const SAME: [string, string][] = [["them: three guys on the road", "Three reps are on the road."], ["Vera: we have nine folks in sales", "Nine sales reps carry the number."], ["Vera: like 40 stores", "You run 40 locations."], ["Vera: a couple of managers quit", "Two managers quit."], ["Vera: like a dozen vans", "You run 12 vans."], ["Vera: we do 3 mil a year", "Revenue is $3 million a year."], ["Vera: half a million in bookings", "Bookings are $500,000."]];
  const off = SAME.filter(([c, t]) => CK.checkBlocks([one(t, { kind: "heard" })], CK.knownTo({ figures: M.figuresIn(c), lines: [] }, { call: `${c}\nJordan: ok`, self: [JOR] }), M0, { call: `${c}\nJordan: ok` }).flags.length);
  check(`the same count in another word is the same count (${SAME.length})`, !off.length, off);
  const ru = "Юлия: Мы теряем клиентов каждый месяц.\nJordan: ok";
  const q = CK.checkBlocks([one("ok", { quotes: [{ text: "Мы теряем клиентов каждый месяц.", who: "Юлия" }, { text: "Мы всё продали вчера утром.", who: "Юлия" }] })], CK.knownTo({ figures: [], lines: [] }, { call: ru, self: [JOR] }), M0, { call: ru });
  check("a real quote stays in any script, and a made-up one goes", q.blocks[0].quotes?.length === 1 && q.removed.length === 1, q);
  const maybe = { ...CK.knownTo({ figures: [18500], lines: [] }, { call: "Jordan: My fee is eighteen five a month.\nVera: Yikes.", self: [JOR] }), ask: { rows: [{ amount: 18500 }] } };
  const cost = one("The work is $18,500 a month.", { kind: "heard" });
  check("a figure the member is being asked about can't be written before they answer", CK.checkBlocks([cost], maybe, M0, { call: "Jordan: My fee is eighteen five a month.\nVera: Yikes." }).flags.length === 1);
  check("  once it is a fee row, it can", !CK.checkBlocks([cost], maybe, { ...M0, rows: [{ id: "a", label: "Retainer", amount: 18500, cadence: "monthly", source: "member" }] }, {}).flags.length);
  check("a pair is one claim: 5 of 8 isn't said by someone who said 3 of 8 and 5 of something", CK.checkBlocks([one("5 of the 8 reps hit quota.")], CK.knownTo({ figures: [], lines: [] }, { call: "Vera: three of the eight reps hit quota and 5 reps left\nJordan: ok", self: [JOR] }), M0, { call: "Vera: three of the eight reps hit quota and 5 reps left\nJordan: ok" }).flags.length === 1);
  check("two known words nobody put together aren't a person: Dana Bell", run(WORLDS[0], [one("Dana Bell signs.")]).flags.some((f) => f.words === "Dana Bell"));
  check("what somebody is said to have said has to have been said", run(WORLDS[0], [one("Vera told us customers complain constantly about invoices.")]).flags.some((f) => f.kind === "claim"));
}
{
  // Speed: the longest text the server takes, made to hurt. Each has a second; the check allows the machine three.
  const N = 400_000;
  const rep = (t: string) => t.repeat(Math.ceil(N / t.length)).slice(0, N);
  const HURT: [string, string][] = [["one price over and over", rep("$12,000 a month. ")], ["no full stop", rep("twelve a month ")], ["numbers and commas", rep("1,111,")], ["words for numbers", rep("two and a half ")], ["a price a turn", Array.from({ length: 13_000 }, (_, i) => `${i % 2 ? "Jordan" : "Vera"}: how about $${10_000 + i} a month?`).join("\n")], ["a speaker a line", Array.from({ length: 12_000 }, (_, i) => `Xq${i.toString(36)}: that works, $${9000 + i} a month`).join("\n")], ["one letter", "a".repeat(N)], ["no words", rep("\t \t")]];
  const page = Array.from({ length: 12 }, (_, i) => one(["I grew teams. ", "half of ", "Vera said abcdefgh ijklmnop qrstuvwx ", "I am award-winning. ", '"ab cd" ', "Abcq "][i % 6].repeat(1000).slice(0, 6000), { id: `b${i}` }));
  const slow: string[] = [];
  const timed = (what: string, f: () => void) => {
    const a = performance.now();
    f();
    const ms = performance.now() - a;
    if (ms > 3000) slow.push(`${what}: ${Math.round(ms)} ms`);
  };
  for (const [name, t] of HURT) {
    let kept = { figures: [] as number[], lines: [] as string[] };
    timed(`${name}, prices`, () => void M.moneyFromCall(t, JOR));
    timed(`${name}, figures`, () => void M.figuresIn(t));
    timed(`${name}, known`, () => void (kept = CK.knownTo(kept, { call: t, self: [JOR] })));
    timed(`${name}, page`, () => void CK.checkBlocks(page, kept, { rows: [], termMonths: null, noticeDays: null }, { call: t }));
  }
  check(`${HURT.length} hostile calls of ${N.toLocaleString("en-US")} characters, with a page made to hurt: none takes long`, !slow.length, slow);
}

/* ---------- 6. the call brief ---------- */
console.log("6. The call brief keeps only what was said");
{
  const said = WORLDS[0].call;
  const k = (t: string) => BR.keepSaidNumbers(t, said);
  check("a small number nobody said is dropped with its sentence", ["Churn fell 6%.", "Only 2 of the 7 managers coach.", "It pays back in 6 weeks.", "Forty reps report to one person.", "Ramp takes 5 months."].every((t) => k(`The forecast is late. ${t}`) === "The forecast is late."), ["Churn fell 6%.", "Only 2 of the 7 managers coach.", "It pays back in 6 weeks.", "Forty reps report to one person.", "Ramp takes 5 months."].map(k));
  check("  what was said stays, in digits or in words", k("Eight account executives. 3 of the 8 reps hit quota. Term: 6 months.") === "Eight account executives. 3 of the 8 reps hit quota. Term: 6 months.", k("Eight account executives. 3 of the 8 reps hit quota. Term: 6 months."));
  check("  so does the plan's own shape", k("Days 31 to 60: rebuild. By day 30 you have three priorities. A 90-day plan.") === "Days 31 to 60: rebuild. By day 30 you have three priorities. A 90-day plan.", k("Days 31 to 60: rebuild. By day 30 you have three priorities. A 90-day plan."));
  const w = { headline: "Bookings that grow", subtitle: "", thesis: { line: "Trusted by dozens of teams. The seat is empty.", supports: [] }, pitfalls: [], glance: [], plan: { assess: { items: [], deliverable: "" }, decision: "", design: { items: [], deliverable: "" }, deploy: { items: [], deliverable: "" } }, day30: [], priorities: [], math: [], focus: ["Coach the managers", "Copy what Coppervale Health did"], commitments: [], out_of_scope: [] };
  const p = (name: string, decides = false) => ({ name, side: "client" as const, role: "CEO", decides, on_call: false });
  const b = BR.briefFromAnswer({ client_company: "Birchwell Software", people: [p("Dana Whitfield", true), p("Priya Raman")], member_role: "operator", operator: "", summary: "Bookings are flat. Priya Raman runs sales.", insights: [{ title: "Flat bookings", body: "Bookings did not move.", evidence: "bookings did not move" }, { title: "Late forecast", body: "The forecast is a guess.", evidence: "we have given up on the forecast" }], constraint: { title: "", body: "", evidence: "" }, alternatives: [], shape: { days_per_week: "", hours_per_week: "", duration: "", phases: [], start: "", reports_to: "" }, success: [], risks: [], next_steps: [], questions: [], write: w }, said, { company: "Birchwell Software", me: JOR });
  check("a person the call never named is not in the brief, nor the sentence about them", b.people.map((x) => x.name).join() === "Dana Whitfield" && b.summary === "Bookings are flat.", [b.people, b.summary]);
  check("  a claim and a company nobody named are out of its words", b.write.thesis.line === "The seat is empty." && b.write.focus.join() === "Coach the managers", b.write);
  check("  an evidence line that isn't the call's is left blank", b.insights[0].evidence === "bookings did not move" && b.insights[1].evidence === "", b.insights);
}

/* ---------- what a stranger broke ---------- */
console.log("\nWhat a stranger broke");
{
  const { cleanCall, briefByRules } = await import("../lib/proposals/brief.ts");
  const F = await import("../lib/proposals/p3/facts.ts");
  const me = "Jordan Reyes";
  // Somebody else's price, or one shaken later in words with no figure in them: never a row.
  const NO_ROW: [string, string][] = [
    ["an agency's retainer", "Vera: How does the agency bill you?\nJordan Reyes: The retainer is six thousand a month.\nVera: Okay, great."],
    ["a partner's price", "Vera: What does your partner charge?\nJordan Reyes: The retainer is six thousand a month.\nVera: Okay, great."],
    ["a media person", "Vera: You need a paid media person.\nJordan Reyes: I'd be at four thousand a month with them.\nVera: Yes, let's do that."],
    ["half later", "Jordan Reyes: My fee is eight thousand a month.\nVera: Great.\nJordan Reyes: Since it's one day, call it half.\nVera: Perfect."],
    ["percent off later", "Jordan Reyes: My fee is eight thousand a month.\nVera: Great.\nJordan Reyes: And I'll take ten percent off for you.\nVera: Perfect."],
    ["a doubt later", "Jordan Reyes: My fee is eight thousand a month.\nVera: Great.\nVera: I'll have to think about whether we do this at all."],
    ["a joke", "Jordan Reyes: My fee is fifteen thousand a month.\nVera: Perfect.\nVera: I'm kidding."],
  ];
  const rows = NO_ROW.filter(([, t]) => M.moneyFromCall(t, me).rows.length).map(([n]) => n);
  check(`somebody else's price, or one shaken later, is never a row (${NO_ROW.length})`, !rows.length, rows);
  const days = M.moneyFromCall("Jordan Reyes: My fee is eight thousand a month.\nVera: That works for us.\nJordan Reyes: I would be in two and a half days a week.", me);
  check("  two and a half days a week shakes nothing", days.rows[0]?.amount === 8000, days.rows);
  const said = ["The audit is four thousand one time.", "Set-up is five hundred one off.", "It is six thousand one day a week.", "It is ten thousand six months in a row."].map((t) => Math.max(...M.numbersIn(t).map((x) => x.value)));
  check("four thousand one time is 4,000, never 4,001", said.join() === "4000,500,6000,10000", said);

  // What is kept of a call holds no sentence, in scripts with no capitals too.
  const TALK = ["我们正在失去三个销售董事会想在圣诞节前解雇哈里森：对", "المجلس يريد طرد المدير المالي: نعم", "取締役会はハリソンを解雇したがっている：はい", "Harrison Stole Company Money Twice: yes"];
  const kept = TALK.filter((t) => F.namesHeard(`${t}\nVera: ok`).some((w) => w.length > 12 || w.split(" ").length > 3));
  check(`talk before a colon is not kept as a speaker (${TALK.length})`, !kept.length, kept);
  check("  a real speaker is, in any script", ["王芳", "юлия"].every((w) => F.namesHeard("王芳: 你好\nЮлия: Да\n王芳: 好\nЮлия: Нет").includes(w)));

  // Papers and past titles nobody gave the writer.
  const call = "Vera: Our CFO left in June, and we have nine leads.\nJordan Reyes: I am a former CFO, I ran finance for ten years.";
  const src = CK.knownTo({ figures: M.figuresIn(call), lines: [] }, { call, self: [me] });
  const at = (body: string) => CK.checkBlocks([{ id: "a", kind: "custom", title: "About", heading: "", body }], src, { rows: [], termMonths: null, noticeDays: null }, { call }).flags.length;
  const LIES = ["Jordan is a certified HubSpot partner.", "Jordan is a licensed CPA.", "I am a CPA with an MBA.", "Jordan is a licensed attorney.", "Jordan wrote the book on customer success.", "Jordan has an extensive network of hospital buyers.", "I am a former VP of sales."];
  const TRUE = ["I am a former CFO.", "Every lead is qualified before a call.", "You have a stronger pipeline with qualified buyers.", "The new head starts as the owner of the forecast."];
  check(`invented papers and titles are to confirm (${LIES.length})`, LIES.every((t) => at(t)), LIES.filter((t) => !at(t)));
  check(`  what the writer said on the call, and plain words, are not (${TRUE.length})`, TRUE.every((t) => !at(t)), TRUE.filter((t) => at(t)));

  // The most text a call may have, made to hurt. Each took 20 seconds to 4 minutes; 5 leaves a slow machine room.
  const rep = (u: string) => u.repeat(Math.ceil(400_000 / u.length)).slice(0, 400_000);
  const half = rep("half of ");
  const HURT: [string, () => unknown][] = [
    ["days a week", () => M.daysAWeek(rep("A "))],
    ["one price again and again", () => M.moneyFromCall(rep("Vera: ok\nJordan Reyes: my fee is $8,000 a month\n"), me)],
    ["open tags", () => cleanCall(rep("<v A"))],
    ["one long word", () => briefByRules(rep("a"), { name: me } as never, { company: "Alderbrook Labs" } as never)],
    ["half of half", () => CK.checkBlocks(Array.from({ length: 12 }, (_, j) => ({ id: `a${j}`, kind: "custom" as const, title: "S", heading: "", body: half.slice(0, 6000) })), src, { rows: [], termMonths: null, noticeDays: null }, { call: half })],
  ];
  const slow = HURT.map(([n, f]) => { const t = performance.now(); f(); return [n, Math.round(performance.now() - t)] as const; });
  check("no text of 400,000 characters holds the server for 5 seconds", slow.every(([, ms]) => ms < 5000), slow);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
