import type { Transaction, Wallet, Workspace } from "@shared/types";
import type {
  ChartSeriesBundle,
  DebtOverview,
  RecurringStatusView,
  WalletBalanceView,
  WorkspaceSummary,
} from "@/db/calculations";
import { formatCurrency, formatShortDate, getTransactionTypeMeta } from "@/utils/format";
import {
  buildSafeReportFilename,
  saveBlobToDevice,
  type SaveFileOutcome,
} from "@/utils/exportFiles";

export interface PdfReportPayload {
  periodLabel: string;
  workspaceLabel: string;
  summary: WorkspaceSummary;
  totalWalletsBalance: number;
  walletBalances: WalletBalanceView[];
  workspaces: Workspace[];
  charts: ChartSeriesBundle;
  debtOverview: DebtOverview;
  recurringStatuses: RecurringStatusView[];
  transactions: Transaction[];
  wallets: Wallet[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildFinancialReportHtml(payload: PdfReportPayload): string {
  const {
    periodLabel,
    workspaceLabel,
    summary,
    totalWalletsBalance,
    walletBalances,
    workspaces,
    charts,
    debtOverview,
    recurringStatuses,
    transactions,
    wallets,
  } = payload;

  const walMap = new Map(wallets.map((w) => [w.id, w.name]));
  const wsMap = new Map(workspaces.map((w) => [w.id, w.name]));
  const generatedAt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());

  const trendText = summary.net >= 0 ? "طالع ↑ (فائض إيجابي)" : "نازل ↓ (عجز في الفترة)";
  const trendColor = summary.net >= 0 ? "#147A5E" : "#BD3C4B";

  const capitalProjects = workspaces.filter(
    (w) => !w.archived && (w.isCapitalProject || w.slug === "shop" || w.slug === "car" || !w.isDefault)
  );
  const totalCapital = capitalProjects.reduce((sum, w) => sum + (Number(w.capitalAmount) || 0), 0);

  const gameyat = recurringStatuses.filter(
    (r) => r.item.isActive && (r.item.kind === "gameya" || /جمعي[ةه]/i.test(r.item.title))
  );

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>تقرير عتيقو المالي - ${escapeHtml(periodLabel)}</title>
  <style>
    @font-face {
      font-family: 'Alexandria';
      font-style: normal;
      font-weight: 100 900;
      src: url('${origin}/fonts/alexandria-100-900-normal-arabic-fbc8a2cf.woff2') format('woff2');
    }
    @font-face {
      font-family: 'Satoshi';
      font-style: normal;
      font-weight: 300 900;
      src: url('${origin}/fonts/satoshi-300-900-normal-2d34d398.woff2') format('woff2');
    }
    @page {
      size: A4;
      margin: 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Alexandria', system-ui, -apple-system, sans-serif;
      color: #1A1916;
      background: #FFFFFF;
      line-height: 1.55;
      font-size: 12px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .num {
      font-family: 'Satoshi', 'Alexandria', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
      font-weight: 800;
    }
    .header {
      background: #16423C;
      color: #FAF9F5;
      padding: 18px 22px;
      border-radius: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }
    .header h1 { margin: 0 0 4px; font-size: 20px; }
    .header p { margin: 0; opacity: 0.85; font-size: 12px; }
    .trend-badge {
      background: #FAF9F5;
      color: ${trendColor};
      padding: 6px 14px;
      border-radius: 999px;
      font-weight: 800;
      font-size: 12px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #E6E1D6;
      border-radius: 12px;
      padding: 12px;
      background: #FAF9F5;
    }
    .kpi-label { font-size: 11px; color: #5E5A52; margin-bottom: 4px; }
    .kpi-val { font-size: 17px; }
    .green { color: #147A5E; }
    .red { color: #BD3C4B; }
    .gold { color: #B87D28; }
    h2 {
      font-size: 14px;
      margin: 16px 0 8px;
      padding-bottom: 5px;
      border-bottom: 2px solid #16423C;
      color: #16423C;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: 11.5px;
    }
    th {
      background: #EFECE5;
      color: #1A1916;
      text-align: right;
      padding: 7px 9px;
      border-bottom: 1px solid #D5CEC0;
      font-weight: 700;
    }
    td {
      padding: 7px 9px;
      border-bottom: 1px solid #EFECE5;
    }
    tr:nth-child(even) td { background: #FCFBFA; }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .footer {
      margin-top: 20px;
      padding-top: 10px;
      border-top: 1px solid #E6E1D6;
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: #7A756B;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>تقرير عتيقو المالي — ${escapeHtml(periodLabel)}</h1>
      <p>النطاق: ${escapeHtml(workspaceLabel)} · تاريخ الإصدار: ${escapeHtml(generatedAt)}</p>
    </div>
    <div class="trend-badge">${escapeHtml(trendText)}</div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">إجمالي الإيرادات</div>
      <div class="kpi-val num green">${escapeHtml(formatCurrency(summary.totalIncome))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">إجمالي المصاريف</div>
      <div class="kpi-val num red">${escapeHtml(formatCurrency(summary.totalExpense))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">الصافي</div>
      <div class="kpi-val num ${summary.net >= 0 ? "green" : "red"}">${escapeHtml(formatCurrency(summary.net, { showSign: true }))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">إجمالي المحافظ</div>
      <div class="kpi-val num gold">${escapeHtml(formatCurrency(totalWalletsBalance))}</div>
    </div>
  </div>

  <div class="two-col">
    <div>
      <h2>توزيع المصاريف حسب القسم</h2>
      ${
        charts.byCategory.length === 0
          ? "<p>لا توجد مصاريف مسجلة في هذه الفترة.</p>"
          : `<table>
              <thead><tr><th>القسم</th><th>المبلغ</th><th>النسبة</th></tr></thead>
              <tbody>
                ${charts.byCategory
                  .map(
                    (c) =>
                      `<tr><td>${escapeHtml(c.name)}</td><td class="num red">${escapeHtml(formatCurrency(c.amount))}</td><td class="num">${Math.round(c.percent)}%</td></tr>`
                  )
                  .join("")}
              </tbody>
            </table>`
      }
    </div>

    <div>
      <h2>المحافظ ومصادر رأس المال</h2>
      <table>
        <thead><tr><th>المحفظة</th><th>الرصيد الحالي</th></tr></thead>
        <tbody>
          ${walletBalances
            .map(
              (wb) =>
                `<tr><td>${escapeHtml(wb.wallet.name)}</td><td class="num">${escapeHtml(formatCurrency(wb.balance))}</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
      ${
        capitalProjects.length > 0
          ? `<table>
              <thead><tr><th>المشروع / رأس المال</th><th>قيمة رأس المال</th></tr></thead>
              <tbody>
                ${capitalProjects
                  .map(
                    (p) =>
                      `<tr><td>${escapeHtml(p.name)}</td><td class="num gold">${escapeHtml(formatCurrency(p.capitalAmount ?? 0))}</td></tr>`
                  )
                  .join("")}
                <tr><td><strong>الإجمالي</strong></td><td class="num gold">${escapeHtml(formatCurrency(totalCapital))}</td></tr>
              </tbody>
            </table>`
          : ""
      }
    </div>
  </div>

  <h2>الديون والجمعيات</h2>
  <p>
    <strong>ليك بره:</strong> <span class="num green">${escapeHtml(formatCurrency(debtOverview.totalReceivable))}</span>
    &nbsp;·&nbsp;
    <strong>عليك لغيرك:</strong> <span class="num red">${escapeHtml(formatCurrency(debtOverview.totalPayable))}</span>
    &nbsp;·&nbsp;
    <strong>صافي الديون:</strong> <span class="num">${escapeHtml(formatCurrency(debtOverview.netPosition, { showSign: true }))}</span>
  </p>

  ${
    debtOverview.byCounterparty.length > 0
      ? `<table>
          <thead><tr><th>الاسم</th><th>ليك عنده</th><th>عليك ليه</th><th>الصافي</th></tr></thead>
          <tbody>
            ${debtOverview.byCounterparty
              .map(
                (cp) =>
                  `<tr>
                    <td>${escapeHtml(cp.counterparty.name)}</td>
                    <td class="num green">${escapeHtml(formatCurrency(cp.receivableRemaining))}</td>
                    <td class="num red">${escapeHtml(formatCurrency(cp.payableRemaining))}</td>
                    <td class="num">${escapeHtml(formatCurrency(cp.netBalance, { showSign: true }))}</td>
                  </tr>`
              )
              .join("")}
          </tbody>
        </table>`
      : ""
  }

  ${
    gameyat.length > 0
      ? `<table>
          <thead><tr><th>الجمعية</th><th>القسط الشهري</th><th>الميعاد القادم</th><th>المدفوع</th></tr></thead>
          <tbody>
            ${gameyat
              .map(
                (g) =>
                  `<tr>
                    <td>${escapeHtml(g.item.title)}</td>
                    <td class="num red">${escapeHtml(formatCurrency(g.item.amount))}</td>
                    <td class="num">${escapeHtml(formatShortDate(g.item.nextDueDate))}</td>
                    <td class="num">${g.item.paidInstallments ?? 0}${g.item.totalInstallments ? ` / ${g.item.totalInstallments}` : ""}</td>
                  </tr>`
              )
              .join("")}
          </tbody>
        </table>`
      : ""
  }

  <h2>سجل المعاملات (${transactions.length} حركة)</h2>
  ${
    transactions.length === 0
      ? "<p>لا توجد معاملات مسجلة في هذه الفترة.</p>"
      : `<table>
          <thead><tr><th>التاريخ</th><th>النوع</th><th>الوصف / الشجرة</th><th>المشروع / المحفظة</th><th>المبلغ</th></tr></thead>
          <tbody>
            ${transactions
              .slice(0, 100)
              .map((tx) => {
                const meta = getTransactionTypeMeta(tx.type);
                const desc = [tx.note, tx.categoryPath || tx.categoryName]
                  .filter(Boolean)
                  .join(" — ");
                const scope = [wsMap.get(tx.workspaceId), walMap.get(tx.walletId)]
                  .filter(Boolean)
                  .join(" · ");
                return `<tr>
                  <td class="num">${escapeHtml(formatShortDate(tx.occurredAt))}</td>
                  <td>${escapeHtml(meta.shortLabel)}</td>
                  <td>${escapeHtml(desc || meta.label)}</td>
                  <td>${escapeHtml(scope)}</td>
                  <td class="num ${tx.type === "income" || tx.type === "debt_settlement_in" ? "green" : tx.type === "expense" || tx.type === "debt_settlement_out" ? "red" : ""}">${escapeHtml(meta.sign + formatCurrency(tx.amount))}</td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>`
  }

  <div class="footer">
    <span>تم التصدير بواسطة تطبيق عتيقو (Ateqo)</span>
    <span>عدد الحركات في الفترة: ${summary.txCount}</span>
  </div>
</body>
</html>`;
}

/**
 * Generates a real multi-page A4 PDF file (with full Arabic RTL layout) and downloads it directly to the device.
 */
export async function downloadFinancialReportPdf(
  payload: PdfReportPayload
): Promise<SaveFileOutcome> {
  const html = buildFinancialReportHtml(payload);
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-99999px";
  iframe.style.top = "0";
  iframe.style.width = "794px";
  iframe.style.height = "1123px";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      throw new Error("تعذر تجهيز مستند PDF");
    }

    doc.open();
    doc.write(html);
    doc.close();

    if (doc.fonts && typeof doc.fonts.ready?.then === "function") {
      await doc.fonts.ready.catch(() => {});
    }
    await new Promise((r) => window.setTimeout(r, 180));

    // Add comfortable padding for PDF capture since @page margins don't apply in html2canvas
    doc.body.style.padding = "28px";
    doc.body.style.width = "794px";
    iframe.style.height = `${Math.max(doc.body.scrollHeight + 60, 1123)}px`;

    const canvas = await html2canvas(doc.body, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#FFFFFF",
      width: 794,
      windowWidth: 794,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const imgWidthMm = pageWidthMm;
    const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;
    const imgData = canvas.toDataURL("image/jpeg", 0.92);

    let heightLeft = imgHeightMm;
    let positionY = 0;

    pdf.addImage(imgData, "JPEG", 0, positionY, imgWidthMm, imgHeightMm);
    heightLeft -= pageHeightMm;

    while (heightLeft > 1) {
      positionY -= pageHeightMm;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, positionY, imgWidthMm, imgHeightMm);
      heightLeft -= pageHeightMm;
    }

    const blob = pdf.output("blob");
    const filename = buildSafeReportFilename(payload.periodLabel, "pdf");
    return await saveBlobToDevice(blob, filename, "application/pdf");
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export function exportFinancialReportToPdf(payload: PdfReportPayload): void {
  const html = buildFinancialReportHtml(payload);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  if (doc.fonts && typeof doc.fonts.ready?.then === "function") {
    doc.fonts.ready.then(() => window.setTimeout(triggerPrint, 200)).catch(triggerPrint);
  } else {
    window.setTimeout(triggerPrint, 350);
  }
}
