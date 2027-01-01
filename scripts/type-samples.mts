/**
 * Values generated from a TypeScript type, for checks that must hold for every field a type has, the ones added later too
 * (scripts/test-pack.mts, scripts/test-list-index.mts): each object whole, without each optional field, and with each field at each of its
 * other values. What it can't make a value of is listed (Walk.bad). Every value is made up.
 */
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
/* ---------- values from a type ---------- */
export interface Walk {
  /** The fields met, and what can't be held (its path). */
  names: Set<string>;
  bad: string[];
}
export function samples(checker: ts.TypeChecker, type: ts.Type, w: Walk, at: string, depth = 0): unknown[] {
  const F = ts.TypeFlags;
  if (depth > 12) return (w.bad.push(`${at}: too deep`), []);
  if (type.isUnion()) return type.types.flatMap((t) => samples(checker, t, w, at, depth + 1));
  if (type.isStringLiteral() || type.isNumberLiteral()) return [type.value];
  if (type.flags & F.BooleanLiteral) return [checker.typeToString(type) === "true"];
  if (type.flags & F.Null) return [null];
  if (type.flags & F.Undefined) return [undefined];
  if (type.flags & (F.String | F.TemplateLiteral)) return ["a", "", "é \u0001 \"q\" \ud800 \n"];
  if (type.flags & F.Number) return [1, 0, -0, 1.5, 1e21, NaN, Infinity, -Infinity];
  if (type.flags & F.BigInt) return [12n, -(2n ** 80n)];
  if (type.isIntersection() || type.flags & F.Object) {
    const name = type.symbol?.name ?? "";
    const args = () => checker.getTypeArguments(type as ts.TypeReference);
    if (checker.isTupleType(type)) return [args().map((t, i) => samples(checker, t, w, `${at}[${i}]`, depth + 1)[0])];
    if (checker.isArrayType(type)) {
      const s = samples(checker, args()[0], w, `${at}[]`, depth + 1);
      return [s, [], ...s.slice(0, 2).map((x) => [x])];
    }
    if (name === "Map" || name === "ReadonlyMap") {
      const [k, v] = args().map((t, i) => samples(checker, t, w, `${at}{${i}}`, depth + 1));
      return [new Map(v.map((x, i) => [i < k.length ? k[i] : `k${i}`, x])), new Map()];
    }
    if (name === "Set" || name === "ReadonlySet") return [new Set(samples(checker, args()[0], w, `${at}{}`, depth + 1)), new Set()];
    if (name === "Date") return [new Date(1e12), new Date(NaN)];
    if (type.getCallSignatures().length || type.getConstructSignatures().length) return (w.bad.push(`${at}: a function`), []);
    if (type.isClass()) return (w.bad.push(`${at}: class ${name}`), []);
    const props = checker.getPropertiesOfType(type);
    const full: Record<string, unknown> = {};
    const out: Record<string, unknown>[] = [];
    const optional: string[] = [];
    for (const p of props) {
      w.names.add(p.name);
      const t = checker.getTypeOfSymbol(p);
      const s = samples(checker, t, w, `${at}.${p.name}`, depth + 1);
      const real = s.filter((x) => x !== undefined);
      full[p.name] = real[0];
      if (p.flags & ts.SymbolFlags.Optional) optional.push(p.name);
      for (const x of s.slice(s[0] === real[0] ? 1 : 0)) out.push({ [p.name]: x });
    }
    const index = checker.getIndexInfosOfType(type)[0];
    if (index) samples(checker, index.type, w, `${at}[key]`, depth + 1).forEach((x, i) => (full[["Sales", "*", "__proto__x", "c_1"][i] ?? `k${i}`] = x));
    else if (!props.length) w.bad.push(`${at}: an object of any shape`);
    // All of it; each field with each of its other values; without the optional ones, together and one at a time.
    const need = Object.fromEntries(Object.entries(full).filter(([k]) => !optional.includes(k)));
    const less = optional.map((k) => Object.fromEntries(Object.entries(full).filter(([x]) => x !== k)));
    return [full, need, ...less, ...out.map((x) => ({ ...full, ...x }))];
  }
  w.bad.push(`${at}: ${checker.typeToString(type)}`);
  return [];
}
/** The type written out whole, fields and unions in one order: two versions of a type print the same only when they hold the same. */
export function shapePrint(checker: ts.TypeChecker, type: ts.Type, depth = 0): string {
  if (depth > 14) throw new Error("too deep");
  const go = (t: ts.Type) => shapePrint(checker, t, depth + 1);
  if (type.isUnion()) return `(${type.types.map(go).sort().join("|")})`;
  if (!(type.isIntersection() || type.flags & ts.TypeFlags.Object)) return checker.typeToString(type);
  const args = () => checker.getTypeArguments(type as ts.TypeReference).map(go).join(",");
  if (checker.isArrayType(type) || checker.isTupleType(type)) return `[${args()}]`;
  const name = type.symbol?.name ?? "";
  if (["Map", "ReadonlyMap", "Set", "ReadonlySet", "Date"].includes(name)) return `${name.replace("Readonly", "")}<${args()}>`;
  const fields = checker.getPropertiesOfType(type).map((p) => `${p.name}${p.flags & ts.SymbolFlags.Optional ? "?" : ""}:${go(checker.getTypeOfSymbol(p))}`).sort();
  return `{${[...fields, ...checker.getIndexInfosOfType(type).map((i) => `[${checker.typeToString(i.keyType)}]:${go(i.type)}`)].join(";")}}`;
}
const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, skipLibCheck: true, noEmit: true, baseUrl: ROOT, paths: { "@/*": ["./*"] }, jsx: ts.JsxEmit.Preserve, types: [], resolveJsonModule: true, allowJs: false, esModuleInterop: true };
export function typeIn(file: string, name: string): { checker: ts.TypeChecker; type: ts.Type } {
  const program = ts.createProgram([file], options);
  const checker = program.getTypeChecker();
  const src = program.getSourceFile(file)!;
  const sym = checker.getExportsOfModule(checker.getSymbolAtLocation(src)!).find((s) => s.name === name)!;
  return { checker, type: checker.getDeclaredTypeOfSymbol(sym) };
}

