import { parse } from "smol-toml";
import { isTomlTable, parseTomlKeys, type TomlKeys } from "./toml-keys.js";
import type { ParsedFile, PinSite, PluginSite, ToolSite } from "./types.js";
import { unreadable } from "./unreadable-file.js";

export function parseMise(relativePath: string, text: string): ParsedFile {
  let document: unknown;
  try {
    document = parse(text);
  } catch {
    return unreadable(relativePath, "mise");
  }
  const keys = parseTomlKeys(text);
  if (!isTomlTable(document) || keys?.kind !== "table") return unreadable(relativePath, "mise");
  const sites: PinSite[] = [];
  if (!pushTools(sites, document.tools, keys.entries.get("tools"), relativePath)) {
    return unreadable(relativePath, "mise");
  }
  if (!pushPlugins(sites, document.plugins, keys.entries.get("plugins"), relativePath)) {
    return unreadable(relativePath, "mise");
  }
  const env = document.env;
  const locked = isTomlTable(env) && (env.UV_LOCKED === "1" || env.UV_LOCKED === 1);
  return { sites, miseUvLocked: locked, npmrcFrozen: false };
}

function pushTools(
  sites: PinSite[],
  value: unknown,
  spot: TomlKeys | undefined,
  relativePath: string,
): boolean {
  if (value === undefined && spot === undefined) return true;
  if (!isTomlTable(value) || spot?.kind !== "table") return false;
  for (const name of Object.keys(value)) {
    const tool = toolSites(name, value[name], spot.entries.get(name), relativePath);
    if (tool === undefined) return false;
    sites.push(...tool);
  }
  return true;
}

function toolSites(
  name: string,
  value: unknown,
  spot: TomlKeys | undefined,
  relativePath: string,
): readonly ToolSite[] | undefined {
  if (spot === undefined) return undefined;
  if (typeof value === "string" && spot.kind === "scalar") {
    return [toolSite(name, value, relativePath, spot.line)];
  }
  if (isTomlTable(value) && spot.kind === "table")
    return tableTool(name, value, spot, relativePath);
  if (Array.isArray(value) && spot.kind === "array" && value.length === spot.items.length) {
    const sites: ToolSite[] = [];
    for (let index = 0; index < value.length; index += 1) {
      const row = toolSites(name, value[index], spot.items[index], relativePath);
      if (row === undefined) return undefined;
      sites.push(...row);
    }
    return sites;
  }
  return [toolSite(name, toolText(value), relativePath, spot.line)];
}

function tableTool(
  name: string,
  value: Record<string, unknown>,
  spot: Extract<TomlKeys, { kind: "table" }>,
  relativePath: string,
): readonly ToolSite[] | undefined {
  if (!Object.hasOwn(value, "version")) return [toolSite(name, "", relativePath, spot.line)];
  const version = value.version;
  const versionSpot = spot.entries.get("version");
  if (versionSpot === undefined) return undefined;
  return [toolSite(name, toolText(version), relativePath, versionSpot.line)];
}

function pushPlugins(
  sites: PinSite[],
  value: unknown,
  spot: TomlKeys | undefined,
  relativePath: string,
): boolean {
  if (value === undefined && spot === undefined) return true;
  if (!isTomlTable(value) || spot?.kind !== "table") return false;
  for (const name of Object.keys(value)) {
    const plugin = value[name];
    const pluginSpot = spot.entries.get(name);
    if (pluginSpot === undefined) return false;
    if (typeof plugin === "string" && pluginSpot.kind === "scalar") {
      sites.push(pluginSite(name, plugin, relativePath, pluginSpot.line));
      continue;
    }
    if (isTomlTable(plugin) && pluginSpot.kind === "table") {
      sites.push({
        kind: "plugin",
        name,
        value: { shape: "table" },
        path: relativePath,
        line: pluginSpot.line,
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
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return "";
}
