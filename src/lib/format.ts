/** Store timezone used for all customer-facing/admin date displays and day boundaries. */
export const STORE_TIMEZONE = "Africa/Cairo";

/** Formats a price in EGP with latin digits (common in Egyptian e-commerce). */
export function formatPrice(value: number): string {
  const n = new Intl.NumberFormat("ar-EG", {
    numberingSystem: "latn",
    maximumFractionDigits: 2,
  }).format(value);
  return `${n} ج.م`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("ar-EG", {
    numberingSystem: "latn",
  }).format(value);
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      numberingSystem: "latn",
      calendar: "gregory",
      timeZone: STORE_TIMEZONE,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      numberingSystem: "latn",
      calendar: "gregory",
      timeZone: STORE_TIMEZONE,
      dateStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Parses a YYYY-MM-DD date at noon UTC so timezone formatting never shifts the day. */
export function parseDateOnly(day: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return new Date(day);
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
  );
}

const storePartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: STORE_TIMEZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Offset (ms) of the store timezone at a given instant, e.g. +2h in winter / +3h in summer. */
function storeOffsetMs(instant: Date): number {
  const parts = storePartsFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second")
  );
  const truncatedMs = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - truncatedMs;
}

function startOfStoreDay(year: number, month: number, day: number): Date {
  const utcMidnight = Date.UTC(year, month - 1, day);
  let instant = new Date(utcMidnight);
  for (let i = 0; i < 3; i += 1) {
    const next = new Date(utcMidnight - storeOffsetMs(instant));
    if (next.getTime() === instant.getTime()) break;
    instant = next;
  }
  return instant;
}

/**
 * Returns the UTC instants for [start, end) of a YYYY-MM-DD calendar day in the
 * store timezone (DST-aware). Returns null for malformed input.
 */
export function getStoreDayRange(day: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const start = startOfStoreDay(year, month, date);
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  const end = startOfStoreDay(
    next.getUTCFullYear(),
    next.getUTCMonth() + 1,
    next.getUTCDate()
  );
  return { start, end };
}

/** Short Arabic weekday label for chart axes, e.g. "السبت". */
export function formatWeekday(date: Date): string {
  return new Intl.DateTimeFormat("ar-EG", {
    weekday: "short",
    timeZone: STORE_TIMEZONE,
  }).format(date);
}

/** Human visit duration, e.g. "25 ث" / "3 د 25 ث" / "1 س 5 د". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${formatNumber(hours)} س ${formatNumber(minutes)} د`;
  if (minutes > 0) return `${formatNumber(minutes)} د ${formatNumber(secs)} ث`;
  return `${formatNumber(secs)} ث`;
}
