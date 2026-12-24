import type { Node, Tree } from "web-tree-sitter";
import { isCfgRequiresTest } from "./cfg-requires-test.js";

export type ByteRange = {
  readonly start: number;
  readonly end: number;
};

export function getTestModuleRanges(tree: Tree): readonly ByteRange[] {
  const ranges: ByteRange[] = [];
  collectRanges(tree.rootNode, ranges);
  return mergeRanges(ranges);
}

function collectRanges(node: Node, ranges: ByteRange[]): void {
  if (node.type === "source_file" || node.type === "declaration_list") {
    collectItemRanges(node, ranges);
    return;
  }
  for (const child of children(node)) collectRanges(child, ranges);
}

function collectItemRanges(node: Node, ranges: ByteRange[]): void {
  let pending: Node[] = [];
  for (const child of children(node)) {
    if (
      child.type === "attribute_item" ||
      child.type === "line_comment" ||
      child.type === "block_comment"
    ) {
      if (child.type === "attribute_item") pending.push(child);
      continue;
    }
    if (child.type === "mod_item" && isInlineModule(child) && isTestModule(child, pending)) {
      for (const attribute of pending)
        ranges.push({ start: attribute.startIndex, end: attribute.endIndex });
      ranges.push({ start: child.startIndex, end: child.endIndex });
      pending = [];
      continue;
    }
    pending = [];
    collectRanges(child, ranges);
  }
}

function isInlineModule(node: Node): boolean {
  return node.childForFieldName("body") !== null;
}

function isTestModule(moduleNode: Node, pending: readonly Node[]): boolean {
  const predicates = [
    ...pending.flatMap((attribute) => cfgAttributes(attribute)),
    ...innerCfgAttributes(moduleNode),
  ];
  return predicates.some((attribute) => isCfgRequiresTest(attribute));
}

function cfgAttributes(attributeItem: Node): Node[] {
  const attribute = attributeItem.namedChild(0);
  if (attribute?.type !== "attribute") return [];
  const name = attribute.namedChild(0);
  if (name?.type !== "identifier" || name.text !== "cfg") return [];
  return [attribute];
}

function innerCfgAttributes(moduleNode: Node): Node[] {
  const body = moduleNode.childForFieldName("body");
  if (body === null) return [];
  const attributes: Node[] = [];
  for (const child of children(body)) {
    if (child.type !== "inner_attribute_item") continue;
    attributes.push(...cfgAttributes(child));
  }
  return attributes;
}

function mergeRanges(ranges: readonly ByteRange[]): ByteRange[] {
  const sorted = ranges.toSorted((left, right) => left.start - right.start);
  const merged: ByteRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, range.end) };
      continue;
    }
    merged.push(range);
  }
  return merged;
}

function children(node: Node): Node[] {
  const list: Node[] = [];
  for (let index = 0; index < node.childCount; index += 1) {
    const child = node.child(index);
    if (child !== null) list.push(child);
  }
  return list;
}
