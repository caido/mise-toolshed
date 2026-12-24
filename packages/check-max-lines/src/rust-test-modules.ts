import type { Node, Tree } from "web-tree-sitter";
import { isCfgRequiresTest } from "./cfg-requires-test.js";

export type IndexRange = {
  readonly start: number;
  readonly end: number;
};

export function getTestModuleRanges(tree: Tree): readonly IndexRange[] {
  return getMergedRanges(getRanges(tree.rootNode));
}

function getRanges(node: Node): IndexRange[] {
  if (node.type === "source_file" || node.type === "declaration_list" || node.type === "block") {
    return getItemRanges(node);
  }
  return getChildren(node).flatMap((child) => getRanges(child));
}

function getItemRanges(node: Node): IndexRange[] {
  const ranges: IndexRange[] = [];
  let pending: Node[] = [];
  for (const child of getChildren(node)) {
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
    ranges.push(...getRanges(child));
  }
  return ranges;
}

function isInlineModule(node: Node): boolean {
  return node.childForFieldName("body") !== null;
}

function isTestModule(moduleNode: Node, pending: readonly Node[]): boolean {
  const predicates = [
    ...pending.flatMap((attribute) => getCfgAttributes(attribute)),
    ...getInnerCfgAttributes(moduleNode),
  ];
  return predicates.some((attribute) => isCfgRequiresTest(attribute));
}

function getCfgAttributes(attributeItem: Node): Node[] {
  const attribute = attributeItem.namedChild(0);
  if (attribute?.type !== "attribute") return [];
  const name = attribute.namedChild(0);
  if (name?.type !== "identifier" || name.text !== "cfg") return [];
  return [attribute];
}

function getInnerCfgAttributes(moduleNode: Node): Node[] {
  const body = moduleNode.childForFieldName("body");
  if (body === null) return [];
  const attributes: Node[] = [];
  for (const child of getChildren(body)) {
    if (child.type !== "inner_attribute_item") continue;
    attributes.push(...getCfgAttributes(child));
  }
  return attributes;
}

function getMergedRanges(ranges: readonly IndexRange[]): IndexRange[] {
  const sorted = ranges.toSorted((left, right) => left.start - right.start);
  const merged: IndexRange[] = [];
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

function getChildren(node: Node): Node[] {
  const list: Node[] = [];
  for (let index = 0; index < node.childCount; index += 1) {
    const child = node.child(index);
    if (child !== null) list.push(child);
  }
  return list;
}
