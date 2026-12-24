import type { Node } from "web-tree-sitter";

type CfgValue = "false" | "true" | "unknown";

type CfgPredicate =
  | { readonly kind: "atom"; readonly name: string }
  | { readonly kind: "all"; readonly items: readonly CfgPredicate[] }
  | { readonly kind: "any"; readonly items: readonly CfgPredicate[] }
  | { readonly kind: "not"; readonly item: CfgPredicate };

export function isCfgRequiresTest(attribute: Node): boolean {
  const predicate = parseCfgAttribute(attribute);
  if (predicate === undefined) return false;
  return evaluateWithoutTest(predicate) === "false";
}

function parseCfgAttribute(attribute: Node): CfgPredicate | undefined {
  const name = attribute.namedChild(0);
  const tree = attribute.namedChild(1);
  if (name?.type !== "identifier" || name.text !== "cfg") return undefined;
  if (tree?.type !== "token_tree") return undefined;
  return parseTokenTree(tree);
}

function parseTokenTree(tree: Node): CfgPredicate | undefined {
  const inner = namedChildren(tree);
  const [head, ...rest] = inner;
  if (head === undefined) return undefined;
  if (head.type === "identifier" && rest.length === 0) return { kind: "atom", name: head.text };
  if (head.type !== "identifier") return undefined;
  if (head.text === "all" || head.text === "any") {
    const group = rest[0];
    if (group?.type !== "token_tree" || rest.length !== 1) return undefined;
    return { kind: head.text, items: parsePredicateList(group) };
  }
  if (head.text === "not") {
    const group = rest[0];
    if (group?.type !== "token_tree" || rest.length !== 1) return undefined;
    const item = parseTokenTree(group);
    if (item === undefined) return undefined;
    return { kind: "not", item };
  }
  return { kind: "atom", name: head.text };
}

function parsePredicateList(tree: Node): readonly CfgPredicate[] {
  const items: CfgPredicate[] = [];
  for (const child of namedChildren(tree)) {
    if (child.type === "token_tree") {
      const nested = parseTokenTree(child);
      if (nested !== undefined) items.push(nested);
      continue;
    }
    if (child.type === "identifier") items.push({ kind: "atom", name: child.text });
  }
  return items;
}

function evaluateWithoutTest(predicate: CfgPredicate): CfgValue {
  switch (predicate.kind) {
    case "atom":
      return predicate.name === "test" ? "false" : "unknown";
    case "all":
      return evaluateAll(predicate.items);
    case "any":
      return evaluateAny(predicate.items);
    case "not":
      return invert(evaluateWithoutTest(predicate.item));
    default: {
      const unreachable: never = predicate;
      return unreachable;
    }
  }
}

function evaluateAll(items: readonly CfgPredicate[]): CfgValue {
  let unknown = false;
  for (const item of items) {
    const value = evaluateWithoutTest(item);
    if (value === "false") return "false";
    if (value === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "true";
}

function evaluateAny(items: readonly CfgPredicate[]): CfgValue {
  let unknown = false;
  for (const item of items) {
    const value = evaluateWithoutTest(item);
    if (value === "true") return "true";
    if (value === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "false";
}

function invert(value: CfgValue): CfgValue {
  if (value === "true") return "false";
  if (value === "false") return "true";
  return "unknown";
}

function namedChildren(node: Node): Node[] {
  const children: Node[] = [];
  for (let index = 0; index < node.namedChildCount; index += 1) {
    const child = node.namedChild(index);
    if (child !== null) children.push(child);
  }
  return children;
}
