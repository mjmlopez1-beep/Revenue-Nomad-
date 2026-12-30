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
import { NEUTRAL_VOICE, PART, VOICE_SENTENCES, expandContractions, fitParts, namesIn, styleOf, type VoiceFormality, type VoiceProfile, type VoiceStyle } from "./voice";
import type { Channel, Stage } from "./pipeline";
import type { NextFacts, NextKey } from "./dealNext";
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
  /** The deal's next step (lib/dealNext.ts), where it says more than the stage: another call, a yes to sign, a start month that passed. */
  step?: NextKey | null;
  /** How the last call went ("nocall": it didn't happen). */
  how?: NextFacts["how"];
  /** Nothing was ever sent to this person: it is a first note, not a follow-up. */
  fresh?: boolean;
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

/** The note for a step the stage alone doesn't say. Null: the stage's own note is right. */
function stepNote(f: FollowFacts): ReturnType<typeof sentences> | null {
  const co = f.company;
  const area = f.me.fn ? `${f.me.fn} at ${co}` : co;
  if (f.fresh)
    return {
      subject: f.me.fn ? `${f.me.fn} at ${co}` : `About ${co}`,
      lines: [
        { casual: `I've been in touch with the team at ${co} and wanted to include you.`, neutral: `I've been in touch with the team at ${co}, and I'd like to include you.`, formal: `I have been in touch with the team at ${co}, and I would like to include you.` },
        { casual: `Got 15 minutes to talk about ${area}?`, neutral: `Would you have 15 minutes to talk about ${area}?`, formal: `Would you have 15 minutes to discuss ${area}?` },
        { casual: "If someone else is the right person, just point me to them.", neutral: "If someone else is the right person, please point me to them.", formal: "If someone else is the right person, please direct me to them." },
      ],
    };
  if (f.step === "again") {
    const missed = f.how === "nocall";
    return {
      subject: missed ? "A new time for our call" : "Our next call",
      lines: [
        missed ? { casual: "Sorry we missed each other.", neutral: "I'm sorry we missed each other.", formal: "I am sorry we missed each other." } : { casual: "Thanks for the call.", neutral: "Thanks for making the time to talk.", formal: "Thank you for making the time to talk." },
        missed ? { casual: `Can we find a new time to talk about ${area}?`, neutral: `Could we find a new time to talk about ${area}?`, formal: `Would you have another time to discuss ${area}?` } : { casual: "Can we set up the next one?", neutral: "Could we set up our next call?", formal: "Could we arrange our next call?" },
        { casual: "Send me a couple of times that work for you.", neutral: "Send me a couple of times that suit you and I'll work around them.", formal: "If you share a few times that suit you, I'll work around them." },
      ],
    };
  }
  if (f.step === "signed")
    return {
      subject: `Next steps with ${co}`,
      lines: [
        { casual: `Thanks for saying yes, I'm looking forward to working with ${co}.`, neutral: `Thank you for saying yes. I'm looking forward to working with ${co}.`, formal: `Thank you for your decision. I look forward to working with ${co}.` },
        { casual: "What do you need from me to get it signed?", neutral: "Is there anything you need from me to get it signed?", formal: "Is there anything you need from me before it can be signed?" },
        { casual: "Once it's signed I'll set up our first week.", neutral: "Once it's signed I'll plan our first week.", formal: "Once it is signed, I will plan our first week." },
      ],
    };
  if (f.step === "moved")
    return {
      subject: `Your start date at ${co}`,
      lines: [
        { casual: `The start month we talked about for ${co} has passed.`, neutral: `The start month we discussed for ${co} has passed.`, formal: `The start month we discussed for ${co} has passed.` },
        { casual: "When would you like me to begin?", neutral: "When would you like the work to begin?", formal: "When would you like the work to begin?" },
        { casual: "If plans have changed, just let me know.", neutral: "If your plans have changed, please let me know.", formal: "If your plans have changed, please let me know." },
      ],
    };
  return null;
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
  const own = stepNote(f);
  let t = own ?? sentences(f);
  let facts: StoryFact[] | undefined;
  if (f.stage === "sent" && f.intro?.yes && (!own || f.fresh)) t = introduced(f, f.intro.by);
  else if (!own && (f.stage === "sent" || !["replied", "meeting", "proposal"].includes(f.stage))) {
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
  // The length they chose: the first line and the ask stay, and what only adds to them goes first.
  const paras = fitParts(said.map((text, k) => ({ text, para: k ? 1 : 0, worth: k === said.length - 1 ? PART.ask : PART.core })), voice ? VOICE_SENTENCES[v.length] : null, namesIn(f)).map((p) => p.text);
  if (v.emoji) paras[paras.length - 1] += " 🙂";
  out.push(...paras);
  let signoff: string = v.signoff === "none" ? "" : v.signoff;
  if (v.exclamations === "sometimes" && signoff === "Thanks,") signoff = "Thanks!";
  const name = v.name === "none" ? "" : v.name === "full" ? f.me.name : f.me.first;
  const sign = [signoff, name].filter(Boolean).join("\n");
  if (sign) out.push(sign);
  return { subject: t.subject, body: out.join("\n\n"), gate: null, ...(facts ? { facts } : {}) };
}
