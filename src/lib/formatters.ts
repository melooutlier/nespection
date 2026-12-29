/**
 * Centralized PT-PT formatting, pluralization, date labels, and idempotency helpers.
 */

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

const WEEKDAY_NAMES_PT = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

const MONTH_SHORT_PT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export function formatCurrencyMT(value: number | null | undefined): string {
  const numeric = Number(value ?? 0);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const fixed = Math.abs(safe).toFixed(2);
  const [integerPart = "0", decimalPart = "00"] = fixed.split(".");
  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const sign = safe < 0 ? "-" : "";
  return `${sign}${groupedInteger},${decimalPart} MT`;
}

export function pluralizePt(count: number, singular: string, plural?: string): string {
  const resolvedPlural = plural ?? `${singular}s`;
  return `${count} ${count === 1 ? singular : resolvedPlural}`;
}

export function formatMonthYearPt(date: Date): string {
  const month = MONTH_NAMES_PT[date.getMonth()] ?? "";
  return `${month} de ${date.getFullYear()}`;
}

export function formatWeekRangePt(start: Date, end: Date): string {
  const sDay = String(start.getDate()).padStart(2, "0");
  const eDay = String(end.getDate()).padStart(2, "0");
  const sMonth = MONTH_SHORT_PT[start.getMonth()] ?? "";
  const eMonth = MONTH_SHORT_PT[end.getMonth()] ?? "";
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${sDay}–${eDay} de ${eMonth} de ${end.getFullYear()}`;
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${sDay} de ${sMonth} — ${eDay} de ${eMonth} de ${end.getFullYear()}`;
  }
  return `${sDay} de ${sMonth} de ${start.getFullYear()} — ${eDay} de ${eMonth} de ${end.getFullYear()}`;
}

export function formatDayHeaderPt(date: Date): string {
  const weekday = WEEKDAY_NAMES_PT[date.getDay()] ?? "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = (MONTH_NAMES_PT[date.getMonth()] ?? "").toLocaleLowerCase("pt-MZ");
  return `${weekday}, ${day} de ${month} de ${date.getFullYear()}`;
}

export function getInitials(name: string | null | undefined, fallback = "CL"): string {
  const cleaned = (name ?? "").trim();
  if (!cleaned) return fallback;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toLocaleUpperCase("pt-MZ");
  }
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toLocaleUpperCase("pt-MZ");
}

const AVATAR_TONES = [
  "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  "bg-sky-50 text-sky-700 border-sky-200/70",
  "bg-amber-50 text-amber-700 border-amber-200/70",
  "bg-violet-50 text-violet-700 border-violet-200/70",
  "bg-rose-50 text-rose-700 border-rose-200/70",
  "bg-teal-50 text-teal-700 border-teal-200/70",
] as const;

export function getAvatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]!;
}

export function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
