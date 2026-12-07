const naira = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

const nairaExact = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(value: number | null | undefined): string {
  return naira.format(Math.round(value ?? 0));
}

export function moneyExact(value: number): string {
  return nairaExact.format(value);
}

export function moneyCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const v = value / 1_000_000;
    return `₦${v.toFixed(v >= 10 ? 1 : 2).replace(/\.0$/, "")}m`;
  }
  if (abs >= 10_000) {
    const v = value / 1_000;
    return `₦${Math.round(v)}k`;
  }
  return money(value);
}

export function liters(value: number | null | undefined, digits = 1): string {
  return `${(value ?? 0).toFixed(digits)} L`;
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

const dateFmt = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Lagos",
});

const dayMonthFmt = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Lagos",
});

const weekdayFmt = new Intl.DateTimeFormat("en-NG", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Africa/Lagos",
});

const timeFmt = new Intl.DateTimeFormat("en-NG", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Lagos",
});

const stampFmt = new Intl.DateTimeFormat("en-NG", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Lagos",
});

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return dateFmt.format(new Date(iso));
}

export function formatDayMonth(iso: string | null | undefined): string {
  if (!iso) return "—";
  return dayMonthFmt.format(new Date(iso));
}

export function formatWeekday(iso: string | null | undefined): string {
  if (!iso) return "—";
  return weekdayFmt.format(new Date(iso));
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return timeFmt.format(new Date(iso));
}

export function formatStamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  return stampFmt.format(new Date(iso));
}

export function formatShiftRange(start: string, stop: string): string {
  return `${formatTime(start)}–${formatTime(stop)}`;
}

/** Whole days between a due date and today, in WAT. Positive = overdue. */
export function daysOverdue(dueDate: string | null | undefined, now = new Date()): number {
  if (!dueDate) return 0;
  const due = Date.parse(`${dueDate}T23:59:59+01:00`);
  if (Number.isNaN(due)) return 0;
  return Math.max(0, Math.floor((now.getTime() - due) / 86_400_000));
}

export function daysUntil(dateISO: string | null | undefined, now = new Date()): number {
  if (!dateISO) return 0;
  const due = Date.parse(`${dateISO}T23:59:59+01:00`);
  if (Number.isNaN(due)) return 0;
  return Math.ceil((due - now.getTime()) / 86_400_000);
}

export function todayWAT(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return "—";
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function firstName(name: string): string {
  return name.split(" ")[0] ?? name;
}

export function toWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return `234${digits.slice(1)}`;
  return digits;
}

export function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]): void {
  const content = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
