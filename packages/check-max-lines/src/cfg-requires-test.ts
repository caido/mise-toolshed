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
  return isCfgEnabledByTest(predicate);
}

function parseCfgAttribute(attribute: Node): CfgPredicate | undefined {
  const name = attribute.namedChild(0);
  const tree = attribute.namedChild(1);
  if (name?.type !== "identifier" || name.text !== "cfg") return undefined;
  if (tree?.type !== "token_tree") return undefined;
  return parseTokenTree(tree);
}

function parseTokenTree(tree: Node): CfgPredicate | undefined {
  const inner = getNamedChildren(tree);
  const [head, ...rest] = inner;
  if (head === undefined) return undefined;
  if (head.type === "identifier" && rest.length === 0) return { kind: "atom", name: head.text };
  if (head.type !== "identifier") return undefined;
  if (head.text === "all" || head.text === "any") {
    const group = rest[0];
    if (group?.type !== "token_tree" || rest.length !== 1) return undefined;
    const items = parsePredicateList(group);
    if (items === undefined) return undefined;
    return { kind: head.text, items };
  }
  if (head.text === "not") {
    const group = rest[0];
    if (group?.type !== "token_tree" || rest.length !== 1) return undefined;
    const item = parseTokenTree(group);
    if (item === undefined) return undefined;
    return { kind: "not", item };
  }
  return undefined;
}

function isCfgEnabledByTest(predicate: CfgPredicate): boolean {
  return getCfgValue(predicate, false) === "false" && getCfgValue(predicate, true) !== "false";
}

function parsePredicateList(tree: Node): readonly CfgPredicate[] | undefined {
  const items: CfgPredicate[] = [];
  for (const child of getNamedChildren(tree)) {
    if (child.type === "token_tree") {
      const nested = parseTokenTree(child);
      if (nested === undefined) return undefined;
      items.push(nested);
      continue;
    }
    if (child.type === "identifier") items.push({ kind: "atom", name: child.text });
  }
  return items;
}

function getCfgValue(predicate: CfgPredicate, test: boolean): CfgValue {
  switch (predicate.kind) {
    case "atom":
      return predicate.name === "test" ? (test ? "true" : "false") : "unknown";
    case "all":
      return getAllValue(predicate.items, test);
    case "any":
      return getAnyValue(predicate.items, test);
    case "not":
      return getInvertedValue(getCfgValue(predicate.item, test));
    default: {
      const unreachable: never = predicate;
      return unreachable;
    }
  }
}

function getAllValue(items: readonly CfgPredicate[], test: boolean): CfgValue {
  let unknown = false;
  for (const item of items) {
    const value = getCfgValue(item, test);
    if (value === "false") return "false";
    if (value === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "true";
}

function getAnyValue(items: readonly CfgPredicate[], test: boolean): CfgValue {
  let unknown = false;
  for (const item of items) {
    const value = getCfgValue(item, test);
    if (value === "true") return "true";
    if (value === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "false";
}

function getInvertedValue(value: CfgValue): CfgValue {
  if (value === "true") return "false";
  if (value === "false") return "true";
  return "unknown";
}

function getNamedChildren(node: Node): Node[] {
  const children: Node[] = [];
  for (let index = 0; index < node.namedChildCount; index += 1) {
    const child = node.namedChild(index);
    if (child !== null) children.push(child);
  }
  return children;
}
