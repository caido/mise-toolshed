import { parseFiniteNumber, parseString } from "./parse-unknown.js";
import { getTomlKeyLine, isTomlTable, parseToml } from "./parsers/toml.js";
import type { ParsedFile, PinSite, PluginSite, ToolSite } from "./types.js";
import { unreadable } from "./unreadable-file.js";

export function parseMise(relativePath: string, text: string): ParsedFile {
  let document: unknown;
  try {
    document = parseToml(text);
  } catch {
    return unreadable(relativePath, "mise");
  }
  if (!isTomlTable(document)) return unreadable(relativePath, "mise");
  const sites: PinSite[] = [];
  if (!pushTools(sites, document.tools, text, relativePath))
    return unreadable(relativePath, "mise");
  if (!pushPlugins(sites, document.plugins, text, relativePath)) {
    return unreadable(relativePath, "mise");
  }
  const env = document.env;
  const locked = isTomlTable(env) && (env.UV_LOCKED === "1" || env.UV_LOCKED === 1);
  return { sites, miseUvLocked: locked, npmrcFrozen: false };
}

function pushTools(sites: PinSite[], value: unknown, text: string, relativePath: string): boolean {
  if (value === undefined) return true;
  if (!isTomlTable(value)) return false;
  for (const name of Object.keys(value)) {
    const tool = toolSites(name, value[name], text, relativePath);
    if (tool === undefined) return false;
    sites.push(...tool);
  }
  return true;
}

function toolSites(
  name: string,
  value: unknown,
  text: string,
  relativePath: string,
): readonly ToolSite[] | undefined {
  const version = parseString(value);
  if (version !== undefined) return [namedTool(name, version, text, relativePath)];
  if (isTomlTable(value)) return tableTool(name, value, text, relativePath);
  if (Array.isArray(value)) {
    const sites: ToolSite[] = [];
    for (const item of value) {
      const row = toolSites(name, item, text, relativePath);
      if (row === undefined) return undefined;
      sites.push(...row);
    }
    return sites;
  }
  return [namedTool(name, toolText(value), text, relativePath)];
}

function tableTool(
  name: string,
  value: Record<string, unknown>,
  text: string,
  relativePath: string,
): readonly ToolSite[] {
  if (!Object.hasOwn(value, "version")) return [namedTool(name, "", text, relativePath)];
  return [
    toolSite(
      name,
      toolText(value.version),
      relativePath,
      getTomlKeyLine(text, "version", `[tools.${name}]`),
    ),
  ];
}

function namedTool(name: string, version: string, source: string, relativePath: string): ToolSite {
  return toolSite(name, version, relativePath, getTomlKeyLine(source, name, "[tools]"));
}

function pushPlugins(
  sites: PinSite[],
  value: unknown,
  text: string,
  relativePath: string,
): boolean {
  if (value === undefined) return true;
  if (!isTomlTable(value)) return false;
  for (const name of Object.keys(value)) {
    const plugin = value[name];
    const pluginText = parseString(plugin);
    if (pluginText !== undefined) {
      sites.push(
        pluginSite(name, pluginText, relativePath, getTomlKeyLine(text, name, "[plugins]")),
      );
      continue;
    }
    if (isTomlTable(plugin)) {
      sites.push({
        kind: "plugin",
        name,
        value: { shape: "table" },
        path: relativePath,
        line: getTomlKeyLine(text, name, "[plugins]"),
      });
      continue;
    }
    return false;
  }
  return true;
}

function toolSite(name: string, text: string, relativePath: string, line: number): ToolSite {
  return { kind: "tool", name, value: { shape: "string", text }, path: relativePath, line };
}

function pluginSite(name: string, text: string, relativePath: string, line: number): PluginSite {
  return { kind: "plugin", name, value: { shape: "string", text }, path: relativePath, line };
}

function toolText(value: unknown): string {
  const text = parseString(value);
  if (text !== undefined) return text;
  const number = parseFiniteNumber(value);
  if (number !== undefined) return String(number);
  return "";
}
