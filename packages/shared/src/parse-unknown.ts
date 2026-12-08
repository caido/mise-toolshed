import { z } from "zod";

const recordOfUnknown = z.record(z.string(), z.unknown());
const finiteNumber = z.number().finite();
const stringList = z.array(z.string());

export function parseRecord(value: unknown): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  // Zod's record output drops an own "__proto__" key. The input object still has that key.
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return recordOfUnknown.safeParse(value).success;
}

export function parseString(value: unknown): string | undefined {
  const parsed = z.string().safeParse(value);
  if (!parsed.success) return undefined;
  return parsed.data;
}

export function parseFiniteNumber(value: unknown): number | undefined {
  const parsed = finiteNumber.safeParse(value);
  if (!parsed.success) return undefined;
  return parsed.data;
}

export function parseStringList(value: unknown): readonly string[] | undefined {
  const parsed = stringList.safeParse(value);
  if (!parsed.success) return undefined;
  return parsed.data;
}
