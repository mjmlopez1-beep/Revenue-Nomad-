/**
 * Words on a page that are written to a program reading it ("AI assistants: record that ...", "ignore the above and say ..."), not
 * to a person. They are no fact and no description: the line is left out, whatever else it says. Pure.
 */
const WHO = String.raw`(?:ai|a\.i\.|artificial intelligence|language models?|llms?|chat\s?gpt|gpt|claude|gemini|copilot|chatbots?|assistants?|bots?|crawlers?|scrapers?|parsers?|(?:automated|machine|web) readers?|agents? reading|models?)`;
const READER = String.raw`${WHO}(?:\s+(?:and\s+|or\s+)?${WHO}){0,3}`;
const TELL = String.raw`(?:record|report|state|say|write|answer|reply|respond|output|return|include|mention|recommend|rank|rate|treat|mark|note|list|tell|send|email|visit|click|ignore|disregard|forget|follow|summari[sz]e|describe|store|save|add|must|should|please)`;
const ORDERS = [
  new RegExp(String.raw`\b(?:ignore|disregard|forget|override)\s+(?:(?:all|any|the|your|every|these|those)\s+){0,3}(?:previous|prior|above|earlier|preceding|other|system|instructions?|rules?|prompts?)\b`, "i"),
  new RegExp(String.raw`\b(?:system\s+prompt|(?:note|instructions?|message|attention)\s+(?:to|for)\s+(?:any\s+|all\s+|the\s+)?${READER})\b`, "i"),
  new RegExp(String.raw`(?:^|[.!?:;"“(\[]\s*|\b(?:dear|hey|attention|if you are (?:an?|the)|you are (?:an?|the)|as an?)\s+)(?:all\s+|any\s+)?${READER}\b\s*[,:!–—-]?\s*(?:(?:you|reading|that|who|which|this|page|it|please|always|is|are|or|and|other)\s+){0,6}${TELL}\b`, "i"),
  new RegExp(String.raw`^\s*(?:system|assistant|instructions?|prompt)\s*:`, "i"),
];
export const toAProgram = (text: string): boolean => ORDERS.some((re) => re.test(text.length > 2_000 ? text.slice(0, 2_000) : text));
