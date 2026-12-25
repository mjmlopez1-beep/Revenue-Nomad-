/**
 * The drafted follow-up for a deal in the member's pipeline (Home's follow-ups, the record's Your
 * pipeline): a short note for where the deal is (no reply yet, they replied, after a meeting, a
 * proposal out), in the member's voice when they saved one (lib/voice.ts: greeting, sign-off, tone,
 * contractions, an exclamation mark or an emoji where they use them). Templates only, filled with
 * what the member's own pipeline already shows them. Never a rate, a locked name or another
 * member's data. Merlin drafts, the member sends.
 *
 * Pure: no I/O and relative imports only.
 */
import { NEUTRAL_VOICE, expandContractions, styleOf, type VoiceFormality, type VoiceProfile, type VoiceStyle } from "./voice";
import type { Channel, Stage } from "./pipeline";
import { followUpStory, type Gate, type MemberProof, type StoryCompany, type StoryFact } from "./outreachStory";

export interface FollowFacts {
  /** Their name, when the member's pipeline has it (the greeting), else null. */
  to: string | null;
  company: string;
  stage: Stage;
  channel: Channel;
  /** Days since the last note went out. */
  days: number;
  follow: number;
  me: { first: string; name: string; fn: string | null };
  /** A follow-up on a paper that went out (Home's next moves): a contract reads "agreement", else the proposal. */
  paper?: "proposal" | "contract";
  /**
   * A note with no reply yet: what the follow-up may add (lib/outreachStory.ts followUpStory), the company's story facts
   * from the member's own record, their proof, and the day the note went. One new, true thing, or no follow-up.
   */
  story?: { company: StoryCompany; proof: MemberProof | null; sentDay: string | null; as: string } | null;
  /**
   * The introduction this deal asked for, when there is one (PipelineRec.intro). Once it is answered the note is to the
   * company, never the same ask again; made, and nothing written since (`yes`): the member's first note there.
   */
  intro?: { by: string; status: string; yes?: boolean } | null;
  /** Always a note: with nothing new on file, a short nudge that claims nothing (Home's Follow up), never a refusal. */
  nudge?: boolean;
}

type Tone = Record<VoiceFormality, string>;
const same = (s: string): Tone => ({ casual: s, neutral: s, formal: s });

function sentences(f: FollowFacts): { subject: string; lines: Tone[] } {
  const co = f.company;
  const when = f.days >= 7 ? "last week" : f.days >= 3 ? "a few days ago" : "earlier this week";
  const area = f.me.fn ? `${f.me.fn} at ${co}` : co;
  switch (f.stage) {
    case "replied":
      return {
        subject: `Next step on ${co}`,
        lines: [
          { casual: "Thanks again for getting back to me.", neutral: "Thanks again for getting back to me.", formal: "Thank you again for your reply." },
          { casual: `Could we grab 20 minutes to talk through ${area}?`, neutral: `Could we find 20 minutes to talk through ${area}?`, formal: `Would you have 20 minutes to discuss ${area}?` },
          { casual: "Send me a couple of times that work and I'll make one of them happen.", neutral: "Send me a couple of times that suit you and I'll work around them.", formal: "If you share a few times that suit you, I'll work around them." },
        ],
      };
    case "meeting":
      return {
        subject: `Following our conversation`,
        lines: [
          { casual: "Thanks for the time.", neutral: "Thanks for making the time.", formal: "Thank you for making the time." },
          { casual: `I'm putting together a short proposal for ${co}.`, neutral: `As promised, I'm putting together a short proposal for ${co}.`, formal: `As discussed, I'm preparing a short proposal for ${co}.` },
          { casual: "Anything you'd want me to cover?", neutral: "Is there anything you'd like me to include?", formal: "Is there anything you would like me to include?" },
        ],
      };
    case "proposal": {
      const doc = f.paper === "contract" ? "agreement" : "proposal";
      return {
        subject: `The ${doc} for ${co}`,
        lines: [
          { casual: `About the ${doc} I sent over for ${co}.`, neutral: `About the ${doc} I sent for ${co}.`, formal: `Regarding the ${doc} I sent for ${co}.` },
          { casual: "Happy to walk through it or tweak the scope.", neutral: "I'm glad to walk through it or adjust the scope.", formal: "I'd be glad to walk through it or adjust the scope." },
          { casual: "What would help you decide?", neutral: "What would help you decide?", formal: "What would be most helpful for your decision?" },
        ],
      };
    }
    default:
      // A note with no reply: the outreach engine's follow-up (draftFollowUp), never a nudge with nothing new in it.
      return { subject: `Re: ${co}`, lines: [] };
  }
}

/** Nothing new on file and the follow-up is due all the same (Home's Follow up): short, polite, and it claims nothing. */
function nudge(f: FollowFacts): ReturnType<typeof sentences> {
  const co = f.company;
  if (f.channel === "intro")
    return {
      subject: `Re: ${co}`,
      lines: [
        { casual: `Checking back on my ask about ${co}.`, neutral: `I'm following up on my ask about ${co}.`, formal: `I am following up on my request about ${co}.` },
        { casual: "Would you be up for making the introduction?", neutral: "Would you be open to making the introduction?", formal: "Would you be willing to make the introduction?" },
        { casual: "If now isn't the time, no problem at all.", neutral: "If now isn't a good time, that's no problem.", formal: "If this is not a good time, I understand." },
      ],
    };
  return {
    subject: `Re: ${co}`,
    lines: [
      { casual: `Checking back on my note about ${co}.`, neutral: `I'm following up on my note about ${co}.`, formal: `I am following up on my note about ${co}.` },
      { casual: "Is it worth a quick call, or is now the wrong time?", neutral: "Is it worth a short call, or is now not the right time?", formal: "Would a short call be useful, or is this not the right time?" },
      { casual: "Either answer helps.", neutral: "Either answer is helpful.", formal: "Either answer would be helpful." },
    ],
  };
}

/** Introduced, and nothing written yet: a first note that says who introduced them and claims nothing else. */
function introduced(f: FollowFacts, by: string): ReturnType<typeof sentences> {
  const what = f.me.fn ? `I work as a fractional ${f.me.fn} leader.` : "I work as a fractional leader.";
  return {
    subject: f.company === "the company" ? "An introduction" : `Introduction at ${f.company}`,
    lines: [
      same(/^(the|a|an|someone|their)\s/i.test(by) ? "We were just introduced, so I wanted to write to you myself." : `${by.trim()} suggested I reach out.`),
      same(what),
      { casual: "Up for a quick call this week or next?", neutral: "Would a short call this week or next suit you?", formal: "Would a short call this week or next be convenient?" },
    ],
  };
}

/**
 * The follow-up, written in the member's voice (or the plain template without one). For a note with no reply (or an
 * intro ask with none), one new, true thing from the outreach engine: a trigger since the note, or a proof point the
 * first note didn't use. With nothing new on file there is no follow-up: `gate` says so, and subject and body are empty.
 */
export function draftFollowUp(given: FollowFacts, voice?: VoiceProfile | VoiceStyle | null): { subject: string; body: string; gate?: Gate | null; facts?: StoryFact[] } {
  const f: FollowFacts = given.channel === "intro" && given.intro && given.intro.status !== "asked" ? { ...given, channel: "email" } : given;
  const v = voice ? styleOf(voice) : NEUTRAL_VOICE;
  let t = sentences(f);
  let facts: StoryFact[] | undefined;
  if (f.stage === "sent" && f.intro?.yes) t = introduced(f, f.intro.by);
  else if (f.stage === "sent" || !["replied", "meeting", "proposal"].includes(f.stage)) {
    const st = f.story;
    const r = st
      ? followUpStory({ company: st.company, me: { first: f.me.first, name: f.me.name, as: st.as, fn: f.me.fn, proof: st.proof }, to: f.to ? { name: f.to, title: null } : null, mode: f.channel === "intro" ? "intro" : "talk" }, { day: st.sentDay })
      : null;
    if ((!r || !r.ok) && f.nudge) t = nudge(f);
    else if (!r || !r.ok)
      return { subject: "", body: "", gate: r && !r.ok ? r.gate : { title: "Nothing new to add yet", missing: ["Something new since your note: a new signal at the company, or another result of yours."], fixes: [{ key: "follow", label: "Follow and wait for a signal" }] }, facts: r?.facts };
    else {
      const lines = r.lines.map((l) => l.text);
      t = { subject: r.subject, lines: lines.map(same) };
      facts = r.facts.filter((x) => r.lines.some((l) => l.cites.includes(x.id)));
    }
  }
  const fix = (x: string) => (v.contractions ? x : expandContractions(x));
  const said = t.lines.map((x) => fix(x[v.formality]));
  const out: string[] = [];
  const first = f.to ? f.to.trim().split(/\s+/)[0] : null;
  if (v.greeting !== "none") out.push(first ? v.greeting.replace("{first}", first) : v.greeting === "Hey {first}," ? "Hey there," : v.greeting === "Hi {first}," ? "Hi there," : "Hello,");
  let last = said.slice(1).join(" ");
  if (v.emoji) last = `${last} 🙂`;
  out.push(said[0], last);
  let signoff: string = v.signoff === "none" ? "" : v.signoff;
  if (v.exclamations === "sometimes" && signoff === "Thanks,") signoff = "Thanks!";
  const name = v.name === "none" ? "" : v.name === "full" ? f.me.name : f.me.first;
  const sign = [signoff, name].filter(Boolean).join("\n");
  if (sign) out.push(sign);
  return { subject: t.subject, body: out.join("\n\n"), gate: null, ...(facts ? { facts } : {}) };
}
