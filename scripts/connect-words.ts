/**
 * Every button that reads Connect, read from the source, and what its tap reaches in the same file (owner, Dec 23, 2026:
 * Connect asks to connect, Message opens a chat, Invite emails someone who isn't on Merlin). scripts/test-connect.mts fails
 * when a Connect opens a chat or sends an email.
 *
 * The label is every text the button can show: words, both sides of a choice, a default ("label = ..."), CONNECT_WORDS.
 * The tap is followed through the functions it calls and the state it sets, to what that state puts on the page.
 */
import ts from "typescript";
import { CONNECT_WORDS } from "../lib/connectCore";

/** A chat, or an email. */
const CHAT = /message\.(connect|start|send)\b|\bopenConversation\b|\bstartSeatMessage\b|<Compose\b/;
const EMAIL = /\bsendInvites?\b|["']grow\.invite|type: ["']invite["']|mailto:|<(ConnectSheet|InviteOneSheet|DraftSheet|MoveNote)\b/;
/** Buttons other files draw that open a chat or send an email: their label can't read Connect. */
const PARTS: Record<string, string> = { ConnectButton: "a chat", MessageButton: "a chat", ConnectInvite: "an email", InviteConnect: "an email" };
const READS = /^Connect(?: with(?: .*)?)?$/;

export interface ConnectTap {
  line: number;
  does: string | null;
  /** It asks to connect on Merlin (growStore.ts connectMember). */
  asks: boolean;
}

export function connectTaps(file: string, text: string): ConnectTap[] {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const decls = new Map<string, ts.Node[]>();
  const defaults = new Map<string, ts.Expression[]>();
  const states = new Map<string, { name: string; at: ts.Node }[]>();
  const shownBy: { when: ts.Expression; what: ts.Node }[] = [];
  const add = <T,>(m: Map<string, T[]>, k: string, v: T) => void m.set(k, [...(m.get(k) ?? []), v]);
  const walk = (n: ts.Node, f: (n: ts.Node) => void): void => (f(n), ts.forEachChild(n, (c) => walk(c, f)));
  walk(src, (n) => {
    if (ts.isFunctionDeclaration(n) && n.name) add(decls, n.name.text, n);
    if (ts.isVariableDeclaration(n) && n.initializer) {
      if (ts.isIdentifier(n.name)) add(decls, n.name.text, n.initializer);
      else if (ts.isArrayBindingPattern(n.name) && n.name.elements.length === 2) {
        const [a, b] = n.name.elements;
        if (ts.isBindingElement(a) && ts.isBindingElement(b) && ts.isIdentifier(a.name) && ts.isIdentifier(b.name)) add(states, b.name.text, { name: a.name.text, at: n });
      }
    }
    if (ts.isBindingElement(n) && n.initializer && ts.isIdentifier(n.name)) add(defaults, n.name.text, n.initializer);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) shownBy.push({ when: n.left, what: n.right });
    if (ts.isConditionalExpression(n)) shownBy.push({ when: n.condition, what: n.whenTrue }, { when: n.condition, what: n.whenFalse });
    if (ts.isIfStatement(n)) shownBy.push({ when: n.expression, what: n.thenStatement });
  });
  /** The function (or the file) something is declared in: only code inside it means that one by its name. */
  const home = (n: ts.Node): ts.Node => {
    let p = n.parent;
    while (p && !ts.isFunctionLike(p) && !ts.isSourceFile(p)) p = p.parent;
    return p ?? src;
  };
  const inside = (n: ts.Node, of: ts.Node) => n.pos >= of.pos && n.end <= of.end;
  const names = (n: ts.Node) => {
    const out = new Set<string>();
    walk(n, (x) => void (ts.isIdentifier(x) && !(ts.isPropertyAccessExpression(x.parent) && x.parent.name === x) && out.add(x.text)));
    return out;
  };

  /** Every text an expression can be. */
  const says = (e: ts.Expression, deep = 0): string[] => {
    if (ts.isStringLiteralLike(e)) return [e.text];
    if (ts.isTemplateExpression(e)) return [e.head.text + e.templateSpans.map((s) => `X${s.literal.text}`).join(""), e.head.text];
    if (ts.isParenthesizedExpression(e)) return says(e.expression, deep);
    if (ts.isConditionalExpression(e)) return [...says(e.whenTrue, deep), ...says(e.whenFalse, deep)];
    if (ts.isBinaryExpression(e)) return [...says(e.left, deep), ...says(e.right, deep)];
    if (ts.isPropertyAccessExpression(e) && e.expression.getText(src) === "CONNECT_WORDS") return [String((CONNECT_WORDS as Record<string, string>)[e.name.text] ?? "")];
    if (ts.isIdentifier(e) && deep < 3) return [...(defaults.get(e.text) ?? []), ...(decls.get(e.text) ?? []).filter(ts.isExpression)].flatMap((x) => says(x, deep + 1));
    if (ts.isJsxElement(e) || ts.isJsxFragment(e)) return label(e);
    return [];
  };
  /** The words of an element: one line for its plain text ("Connect with X"), and each thing it can say in place. */
  const label = (el: ts.JsxElement | ts.JsxFragment): string[] => {
    let plain = "";
    const each: string[] = [];
    for (const c of el.children) {
      if (ts.isJsxText(c)) plain += c.text;
      else if (ts.isJsxExpression(c) && c.expression) {
        const s = says(c.expression);
        each.push(...s);
        plain += s.length ? "" : "X";
      } else if (ts.isJsxElement(c) || ts.isJsxFragment(c)) each.push(...label(c));
    }
    return [plain, ...each].map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  };
  const attr = (o: ts.JsxOpeningLikeElement, name: string) => o.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(src) === name)?.initializer;

  /** All the source a tap reaches. */
  const reach = (from: ts.Node): string => {
    const seen = new Set<ts.Node>();
    const todo: ts.Node[] = [from];
    let out = "";
    while (todo.length) {
      const n = todo.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      out += `\n${n.getText(src)}`;
      for (const w of names(n)) {
        for (const st of states.get(w) ?? []) if (inside(n, home(st.at))) for (const s of shownBy) if (inside(s.what, home(st.at)) && names(s.when).has(st.name) && /<[A-Z]/.test(s.what.getText(src))) todo.push(s.what);
        // A small helper or handler, not the whole component the button sits in.
        for (const d of decls.get(w) ?? []) if (!inside(from, d) && inside(n, home(d))) todo.push(d);
      }
    }
    return out;
  };

  const out: ConnectTap[] = [];
  walk(src, (n) => {
    if (!ts.isJsxElement(n) && !ts.isJsxSelfClosingElement(n)) return;
    const o = ts.isJsxElement(n) ? n.openingElement : n;
    const tag = o.tagName.getText(src);
    const l = attr(o, "label");
    const prop = !l ? [] : ts.isStringLiteral(l) ? [l.text] : ts.isJsxExpression(l) && l.expression ? says(l.expression) : [];
    const words = [...prop, ...(ts.isJsxElement(n) && (tag === "button" || tag === "a" || PARTS[tag]) ? label(n) : [])];
    if (!words.some((w) => READS.test(w))) return;
    const line = src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1;
    if (PARTS[tag]) return void out.push({ line, does: PARTS[tag], asks: false });
    const go = [attr(o, "onClick"), attr(o, "href")].filter((x): x is NonNullable<typeof x> => !!x).map(reach).join("\n");
    out.push({ line, does: CHAT.test(go) ? "a chat" : EMAIL.test(go) ? "an email" : null, asks: /\bconnectMember\b/.test(go) });
  });
  return out;
}
