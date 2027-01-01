/** What is typed into a draft's boxes waits in a Map until Keep. The chart over the table draws the drafts too, so it hears of a change. */
let at = 0;
const heard = new Set<() => void>();
const say = () => (at++, heard.forEach((f) => f()));
export const editsAt = () => at;
export const onEdits = (f: () => void) => (heard.add(f), () => void heard.delete(f));
/** The same Map, and a change to it is said. */
export function redrawn<K, V>(m: Map<K, V>): Map<K, V> {
  const [set, del] = [m.set.bind(m), m.delete.bind(m)];
  m.set = (k, v) => (set(k, v), say(), m);
  m.delete = (k) => {
    const had = del(k);
    if (had) say();
    return had;
  };
  return m;
}
