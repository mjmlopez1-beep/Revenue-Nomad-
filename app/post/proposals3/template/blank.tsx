/** A blank in someone's words, drawn as a blank: "a call each Friday with [who you work with]". */
export const BLANK: Record<string, string> = { "[client]": "client", "[client contact]": "their contact", "[contact]": "contact", "[date]": "date", "[amount]": "amount", "[name]": "name", "[number]": "number", "[your tool]": "your tool", "[place]": "place", "[detail]": "detail" };
/** The same in a label nobody sees, only hears. */
export const spoken = (t: string) => t.replace(/\[[^\]]+\]/g, (m) => BLANK[m] ?? m);
export const Say = ({ t }: { t: string }) => <>{t.split(/(\[(?:client contact|client|contact|date|amount|name|number|your tool|place|detail)\])/).map((x, i) => (BLANK[x] ? <i key={i} className="tpl-blank">{BLANK[x]}</i> : x))}</>;
