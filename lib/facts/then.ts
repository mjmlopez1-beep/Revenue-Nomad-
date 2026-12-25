/**
 * What a page tells of other years: a history told by years ("2012", and under it "We open our office in Denver"), a press
 * item with its date over it, and a sentence that says itself when it was so ("Until 2019 ...", "In 2016 we are ..."). A
 * place or a number of people that was so then is not what is so today. Pure.
 */
import type { Line } from "./html";

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const Y = "((?:19|20)\\d\\d)";
/** "2012", "March 2016", "Nov 12, 2023", "2012 - 2018", "Spring 2020". */
const YEAR_LINE = new RegExp(`^(?:(?:early|late|mid|spring|summer|fall|autumn|winter|q[1-4]|(?:\\d{1,2}\\s+)?${MONTH})[\\s-]+(?:of\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+)?|\\d{1,2}[/.]\\d{1,2}[/.])?${Y}(?:\\s*[-–—]\\s*(${"(?:19|20)\\d\\d"}|present|today|now))?\\s*[:.]?$`, "i");
/** "2012: We open our first office". */
const YEAR_FIRST = new RegExp(`^${Y}\\s*[:–—|-]\\s*\\p{L}`, "u");
/** Beside a year alone, a word that makes it a fact of its own: "Founded", "Year established". */
const OF_A_START = /found|establish|since|\best\b|start|launch|open|born|incorporat|\byear\b/i;

/** The year of today, less one: what is dated then may still stand. */
const recent = (now: string) => Number(now.slice(0, 4)) - 1;

/** The lines that stand under a year gone by. A new year, or the next heading once there was a text, ends it. */
export function thenLines(lines: readonly Line[], now: string): Set<Line> {
  const out = new Set<Line>();
  const old = recent(now);
  let past = false, level = 0, left = 0, told = false;
  lines.forEach((l, i) => {
    const t = l.text;
    if (l.zone === "footer" || l.zone === "nav") {
      past = false;
      return;
    }
    const m = t.length <= 30 ? YEAR_LINE.exec(t) : null;
    if (m) {
      const beside = [lines[i - 1], lines[i + 1]].some((x) => x && x.text.length < 40 && OF_A_START.test(x.text) && !YEAR_FIRST.test(x.text));
      past = !beside && (m[2] ? /^\d/.test(m[2]) && Number(m[2]) < old : Number(m[1]) < old);
      [level, left, told] = [l.level ?? 0, 10, false];
      return;
    }
    const first = YEAR_FIRST.exec(t);
    if (first && Number(first[1]) < old) out.add(l);
    if (!past) return;
    if (left-- <= 0 || (l.level && told) || (l.level && level && l.level < level)) {
      past = false;
      return;
    }
    if (t.length >= 25) told = true;
    out.add(l);
  });
  return out;
}

const WAS = /\b(?:until|till|prior\s+to|formerly|previously|originally|back\s+then|at\s+the\s+time|used\s+to|no\s+longer|at\s+first|initially|in\s+the\s+early\s+days|as\s+of\s+(?:19|20)\d\d)\b/i;
const NOW = /\b(?:now|today|currently|these\s+days)\b/i;
const OPENS = new RegExp(`^(?:back\\s+)?(?:in|by|during|at\\s+the\\s+end\\s+of|as\\s+of)\\s+(?:early\\s+|late\\s+|mid-?\\s?)?(?:the\\s+(?:spring|summer|fall|autumn|winter)\\s+of\\s+)?(?:${MONTH}\\s+)?${Y}(?!\\d)`, "i");
/** What was done then and lasts: "In 2015 we opened our headquarters in Denver". */
const LASTS = /\b(?:open(?:s|ed)?|mov(?:es?|ed)|relocat(?:es?|ed)|set\s+up|establish(?:es|ed)|found(?:s|ed)|started|launched)\b/i;
/** A sentence of another day: it says so itself, and says nothing of today. */
export function saidThen(sentence: string, now: string): boolean {
  if (NOW.test(sentence)) return false;
  if (WAS.test(sentence)) return true;
  const m = OPENS.exec(sentence);
  return !!m && Number(m[1]) < recent(now) && !LASTS.test(sentence);
}
