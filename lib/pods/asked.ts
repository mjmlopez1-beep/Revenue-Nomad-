/**
 * Who a pod may still read about: members keeping out of view, and the person an intro ask is about. On its own, so
 * Messages can ask without the rest of Pods (lib/pods/index.ts imports Messages).
 */
import { nameByKeyIn } from "../paths";
import { removalKeys } from "../personName";
import { tableInternals as T, type Seed, type State } from "../table";

type Graph = ReturnType<typeof T.graph>;

/** Members out of view, as name keys: out of the directory or closed (T.privateMemberKeys), and those who hide their name on their seats. */
export function keptBack(seed: Seed, s: State): Set<string> {
  const out = T.privateMemberKeys(seed, s);
  const hide = new Set(s.namesHidden ?? []);
  if (hide.size) for (const m of [...seed.members, ...s.members]) if (hide.has(m.id)) for (const k of removalKeys(m.name)) out.add(k);
  return out;
}

/**
 * Whether the person an intro ask is about may still be read about by the one who asked: they never asked to be taken off since,
 * and aren't a member keeping out of view. Their name is looked up now, in what the pod-mate brought in: none is kept with an ask.
 */
export function askedShows(seed: Seed, s: State, g: Graph): (owner: string, key: string, companyId: string) => boolean {
  let priv: Set<string> | null = null;
  return (owner, key, companyId) => {
    const name = nameByKeyIn(s, owner, key);
    return !!name && !T.nameKeptOff(g, s, companyId, name) && !T.keepsOut((priv ??= keptBack(seed, s)), name);
  };
}
