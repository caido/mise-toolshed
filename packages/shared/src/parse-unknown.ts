import { z } from "zod";

const recordOfUnknown = z.record(z.string(), z.unknown());
const finiteNumber = z.number().finite();
const stringList = z.array(z.string());

export function parseRecord(value: unknown): Record<string, unknown> | undefined {
  const parsed = recordOfUnknown.safeParse(value);
  if (!parsed.success) return undefined;
  return parsed.data;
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
