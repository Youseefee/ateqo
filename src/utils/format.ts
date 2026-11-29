import type { CSSProperties } from "react";
import type { RecurringCadence, TransactionType } from "@shared/types";

const numberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const shortDateFormatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  day: "numeric",
  month: "short",
});

const fullDateFormatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  hour: "numeric",
  minute: "2-digit",
});

const monthFormatter = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  month: "long",
  year: "numeric",
});

export interface FormatCurrencyOptions {
  showSign?: boolean;
  compact?: boolean;
  withCurrency?: boolean;
}

export function formatCurrency(
  amount: number,
  options: FormatCurrencyOptions = {}
): string {
  const { showSign = false, compact = false, withCurrency = true } = options;
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = compact && abs >= 10_000
    ? compactFormatter.format(abs)
    : numberFormatter.format(abs);

  let prefix = "";
  if (safe < 0) {
    prefix = "-";
  } else if (showSign && safe > 0) {
    prefix = "+";
  }

  return withCurrency ? `${prefix}${formatted} ج.م` : `${prefix}${formatted}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "";
  const d = parseISODate(iso);
  if (!d) return iso;
  return shortDateFormatter.format(d);
}

export function formatFullDate(iso: string): string {
  if (!iso) return "";
  const d = parseISODate(iso);
  if (!d) return iso;
  return fullDateFormatter.format(d);
}

export function formatTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return timeFormatter.format(d);
}

export function formatRelativeDate(iso: string, now: Date = new Date()): string {
  if (!iso) return "";
  const d = parseISODate(iso);
  if (!d) return iso;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);

  if (diffDays === 0) return "النهارده";
  if (diffDays === 1) return "امبارح";
  if (diffDays === 2) return "أول امبارح";
  if (diffDays > 2 && diffDays <= 6) return `من ${diffDays} أيام`;
  if (diffDays === -1) return "بكرة";
  if (diffDays < -1 && diffDays >= -6) return `بعد ${Math.abs(diffDays)} أيام`;

  if (d.getFullYear() === now.getFullYear()) {
    return shortDateFormatter.format(d);
  }
  return fullDateFormatter.format(d);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return monthFormatter.format(new Date(y, m - 1, 1));
}

function parseISODate(iso: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface TransactionTypeMeta {
  label: string;
  shortLabel: string;
  sign: "+" | "-" | "";
  colorClass: string;
  bgClass: string;
  borderClass: string;
  dotColor: string;
}

export function getTransactionTypeMeta(type: TransactionType): TransactionTypeMeta {
  switch (type) {
    case "income":
      return {
        label: "إيراد",
        shortLabel: "إيراد",
        sign: "+",
        colorClass: "text-income",
        bgClass: "bg-income-soft",
        borderClass: "border-income/25",
        dotColor: "#157A4B",
      };
    case "expense":
      return {
        label: "مصروف",
        shortLabel: "مصروف",
        sign: "-",
        colorClass: "text-expense",
        bgClass: "bg-expense-soft",
        borderClass: "border-expense/25",
        dotColor: "#C23B48",
      };
    case "transfer":
      return {
        label: "تحويل بين المحافظ",
        shortLabel: "تحويل",
        sign: "",
        colorClass: "text-transfer",
        bgClass: "bg-transfer-soft",
        borderClass: "border-transfer/25",
        dotColor: "#1D648A",
      };
    case "debt_receivable":
      return {
        label: "آجل (ليك بره)",
        shortLabel: "ليك بره",
        sign: "",
        colorClass: "text-accent",
        bgClass: "bg-accent-soft",
        borderClass: "border-accent/25",
        dotColor: "#B87D28",
      };
    case "debt_payable":
      return {
        label: "آجل (عليك لغيرك)",
        shortLabel: "عليك",
        sign: "",
        colorClass: "text-warning",
        bgClass: "bg-warning-soft",
        borderClass: "border-warning/25",
        dotColor: "#B45309",
      };
    case "debt_settlement_in":
      return {
        label: "تحصيل دين",
        shortLabel: "تحصيل",
        sign: "+",
        colorClass: "text-income",
        bgClass: "bg-income-soft",
        borderClass: "border-income/30",
        dotColor: "#157A4B",
      };
    case "debt_settlement_out":
      return {
        label: "سداد دين",
        shortLabel: "سداد",
        sign: "-",
        colorClass: "text-expense",
        bgClass: "bg-expense-soft",
        borderClass: "border-expense/30",
        dotColor: "#C23B48",
      };
  }
}

export function getWorkspaceBadgeStyle(color = "#16423C"): CSSProperties {
  return {
    backgroundColor: `${color}16`,
    color,
    borderColor: `${color}33`,
  };
}

export function getCadenceLabel(cadence: RecurringCadence): string {
  switch (cadence) {
    case "weekly":
      return "أسبوعي";
    case "yearly":
      return "سنوي";
    case "monthly":
    default:
      return "شهري";
  }
}
