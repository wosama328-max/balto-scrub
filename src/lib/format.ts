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
      dateStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Short Arabic weekday label for chart axes, e.g. "السبت". */
export function formatWeekday(date: Date): string {
  return new Intl.DateTimeFormat("ar-EG", {
    weekday: "short",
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
