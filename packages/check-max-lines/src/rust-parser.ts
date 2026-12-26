import { Language, Parser, type Tree } from "web-tree-sitter";
import runtimeWasm from "web-tree-sitter/web-tree-sitter.wasm";
import rustWasm from "tree-sitter-rust/tree-sitter-rust.wasm";

let parser: Parser | undefined;
let setup: Promise<void> | undefined;

export async function setupRustParser(): Promise<void> {
  if (setup === undefined) setup = setupParser();
  await setup;
}

export function parseRust(source: string): Tree | undefined {
  if (parser === undefined) return undefined;
  const tree = parser.parse(source);
  if (tree === null || tree.rootNode.hasError) return undefined;
  return tree;
}

async function setupParser(): Promise<void> {
  try {
    await Parser.init({ wasmBinary: runtimeWasm });
    const language = await Language.load(rustWasm);
    const next = new Parser();
    next.setLanguage(language);
    parser = next;
  } catch {
    parser = undefined;
  }
}
