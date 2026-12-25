/** What the Remove my name form takes as a name. No imports: the browser asks it too. */

/** A letter of a script other than a to z ("Марк", "佐藤"). "Ø" and "ł" are Latin. */
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u;
/** A first and a last name, or, in a script that may write a whole name as one word, two letters of it. */
export const removableName = (name: string): boolean => /\p{L}.*\s+.*\p{L}/u.test(name) || (OTHER_SCRIPT.test(name) && (name.match(/\p{L}/gu) ?? []).length >= 2);
