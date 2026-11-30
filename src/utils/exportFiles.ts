import { Capacitor } from "@capacitor/core";
import type { PdfReportPayload } from "./exportPdf";
import { formatShortDate, getTransactionTypeMeta } from "./format";

export type SaveFileOutcome = "downloaded" | "shared" | "cancelled";

/**
 * Saves a generated Blob (PDF or XLSX) directly to the user's device.
 * - On native Android/iOS (Capacitor), prefers the native Share/Save sheet when available
 *   (since Android WebView often blocks `blob:` `<a download>`), then falls back to `<a download>`.
 * - On desktop & mobile web browsers, triggers an immediate direct file download.
 */
export async function saveBlobToDevice(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<SaveFileOutcome> {
  const isNative = Capacitor.isNativePlatform();

  if (isNative && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to standard anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return "downloaded";
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export function buildSafeReportFilename(
  periodLabel: string,
  ext: "pdf" | "xlsx"
): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const cleanPeriod = periodLabel
    .trim()
    .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `ateqo-report-${cleanPeriod || "all"}-${dateStamp}.${ext}`;
}

/**
 * Generates and directly downloads a multi-sheet RTL Excel workbook (.xlsx)
 * with Summary, Transactions, Categories, Wallets, and Debts sheets.
 */
export async function downloadFinancialReportExcel(
  payload: PdfReportPayload
): Promise<SaveFileOutcome> {
  const XLSX = await import("xlsx");

  const {
    periodLabel,
    workspaceLabel,
    summary,
    totalWalletsBalance,
    walletBalances,
    workspaces,
    charts,
    debtOverview,
    transactions,
    wallets,
  } = payload;

  const walMap = new Map(wallets.map((w) => [w.id, w.name]));
  const wsMap = new Map(workspaces.map((w) => [w.id, w.name]));

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };

  const applyRtlSheet = (ws: import("xlsx").WorkSheet, colWidths: number[]) => {
    ws["!cols"] = colWidths.map((wch) => ({ wch }));
    (ws as unknown as { "!views"?: Array<{ RTL: boolean }> })["!views"] = [{ RTL: true }];
  };

  // Sheet 1: الملخص
  const summaryRows = [
    ["تقرير عتيقو المالي", ""],
    ["الفترة", periodLabel],
    ["المساحة", workspaceLabel],
    ["تاريخ التصدير", new Date().toLocaleString("ar-EG")],
    ["", ""],
    ["البند", "القيمة (ج.م)"],
    ["إجمالي الإيرادات", summary.totalIncome],
    ["إجمالي المصروفات", summary.totalExpense],
    ["صافي الفترة", summary.net],
    ["إجمالي أرصدة المحافظ", totalWalletsBalance],
    ["ليك بره (ديون ليك)", debtOverview.totalReceivable],
    ["عليك لغيرك (ديون عليك)", debtOverview.totalPayable],
    ["عدد الحركات في الفترة", summary.txCount],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applyRtlSheet(wsSummary, [28, 22]);
  XLSX.utils.book_append_sheet(wb, wsSummary, "الملخص");

  // Sheet 2: الحركات
  const txRows: Array<Array<string | number>> = [
    ["التاريخ", "النوع", "المبلغ (ج.م)", "القسم", "المساحة", "المحفظة", "الشخص / الجهة", "الوصف"],
    ...transactions.map((tx) => {
      const meta = getTransactionTypeMeta(tx.type);
      const signedAmount =
        tx.type === "expense" || tx.type === "debt_settlement_out"
          ? -Math.abs(tx.amount)
          : tx.amount;
      return [
        formatShortDate(tx.occurredAt),
        meta.shortLabel,
        signedAmount,
        tx.categoryName || "مصاريف أخرى",
        wsMap.get(tx.workspaceId) || "",
        walMap.get(tx.walletId) || "",
        tx.counterpartyName || "",
        tx.note || "",
      ];
    }),
  ];
  const wsTx = XLSX.utils.aoa_to_sheet(txRows);
  applyRtlSheet(wsTx, [16, 14, 15, 24, 14, 16, 20, 34]);
  XLSX.utils.book_append_sheet(wb, wsTx, "الحركات");

  // Sheet 3: الأقسام
  const catRows: Array<Array<string | number>> = [
    ["القسم", "إجمالي المصروف (ج.م)", "النسبة (%)"],
    ...charts.byCategory.map((c) => [
      c.name,
      c.amount,
      Math.round(c.percent),
    ]),
  ];
  const wsCat = XLSX.utils.aoa_to_sheet(catRows);
  applyRtlSheet(wsCat, [28, 20, 14]);
  XLSX.utils.book_append_sheet(wb, wsCat, "الأقسام");

  // Sheet 4: المحافظ
  const walRows: Array<Array<string | number>> = [
    ["المحفظة", "الرصيد الافتتاحي (ج.م)", "الرصيد الحالي (ج.م)"],
    ...walletBalances.map((wbItem) => [
      wbItem.wallet.name,
      wbItem.wallet.openingBalance,
      wbItem.balance,
    ]),
  ];
  const wsWal = XLSX.utils.aoa_to_sheet(walRows);
  applyRtlSheet(wsWal, [22, 22, 22]);
  XLSX.utils.book_append_sheet(wb, wsWal, "المحافظ");

  // Sheet 5: الديون
  const debtRows: Array<Array<string | number>> = [
    ["الاسم", "ليك عنده (ج.م)", "عليه ليك / عليك ليه (ج.م)", "الصافي (ج.م)"],
    ...debtOverview.byCounterparty.map((c) => [
      c.counterparty.name,
      c.receivableRemaining,
      c.payableRemaining,
      c.receivableRemaining - c.payableRemaining,
    ]),
  ];
  const wsDebt = XLSX.utils.aoa_to_sheet(debtRows);
  applyRtlSheet(wsDebt, [24, 18, 22, 18]);
  XLSX.utils.book_append_sheet(wb, wsDebt, "الديون");

  const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const mime =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const blob = new Blob([buffer], { type: mime });
  const filename = buildSafeReportFilename(periodLabel, "xlsx");

  return saveBlobToDevice(blob, filename, mime);
}
