export type Part =
  | "years"
  | "months"
  | "weeks"
  | "days"
  | "hours"
  | "minutes"
  | "seconds"
  | "milliseconds";

type UnitInfo = {
  readonly part: Part;
  readonly rank: number;
  readonly fraction: boolean;
  readonly divide: number;
};

function unit(part: Part, rank: number, fraction: boolean, divide = 1): UnitInfo {
  return { part, rank, fraction, divide };
}

export const UNIT: Record<string, UnitInfo> = {
  y: unit("years", 0, false),
  yr: unit("years", 0, false),
  yrs: unit("years", 0, false),
  year: unit("years", 0, false),
  years: unit("years", 0, false),
  mo: unit("months", 1, false),
  mos: unit("months", 1, false),
  month: unit("months", 1, false),
  months: unit("months", 1, false),
  w: unit("weeks", 2, false),
  wk: unit("weeks", 2, false),
  wks: unit("weeks", 2, false),
  week: unit("weeks", 2, false),
  weeks: unit("weeks", 2, false),
  d: unit("days", 3, false),
  day: unit("days", 3, false),
  days: unit("days", 3, false),
  h: unit("hours", 4, true),
  hr: unit("hours", 4, true),
  hrs: unit("hours", 4, true),
  hour: unit("hours", 4, true),
  hours: unit("hours", 4, true),
  m: unit("minutes", 5, true),
  min: unit("minutes", 5, true),
  mins: unit("minutes", 5, true),
  minute: unit("minutes", 5, true),
  minutes: unit("minutes", 5, true),
  s: unit("seconds", 6, true),
  sec: unit("seconds", 6, true),
  secs: unit("seconds", 6, true),
  second: unit("seconds", 6, true),
  seconds: unit("seconds", 6, true),
  ms: unit("milliseconds", 7, true),
  msec: unit("milliseconds", 7, true),
  msecs: unit("milliseconds", 7, true),
  milli: unit("milliseconds", 7, true),
  millis: unit("milliseconds", 7, true),
  millisecond: unit("milliseconds", 7, true),
  milliseconds: unit("milliseconds", 7, true),
  us: unit("milliseconds", 8, true, 1000),
  usec: unit("milliseconds", 8, true, 1000),
  usecs: unit("milliseconds", 8, true, 1000),
  µs: unit("milliseconds", 8, true, 1000),
  µsec: unit("milliseconds", 8, true, 1000),
  µsecs: unit("milliseconds", 8, true, 1000),
  micro: unit("milliseconds", 8, true, 1000),
  micros: unit("milliseconds", 8, true, 1000),
  microsecond: unit("milliseconds", 8, true, 1000),
  microseconds: unit("milliseconds", 8, true, 1000),
  ns: unit("milliseconds", 9, true, 1_000_000),
  nsec: unit("milliseconds", 9, true, 1_000_000),
  nsecs: unit("milliseconds", 9, true, 1_000_000),
  nano: unit("milliseconds", 9, true, 1_000_000),
  nanos: unit("milliseconds", 9, true, 1_000_000),
  nanosecond: unit("milliseconds", 9, true, 1_000_000),
  nanoseconds: unit("milliseconds", 9, true, 1_000_000),
};
