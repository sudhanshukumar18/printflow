import { roundCurrency } from "./setu-logic";
import type {
  SetuAnalyticsReport,
  SetuApplication,
  SetuApplicationStatus,
  SetuCustomer,
  SetuExpense,
  SetuReceipt,
  SetuReportRange,
  SetuToken,
  SetuTokenStatus,
} from "./types/setu";

export const ALLOWED_TOKEN_TRANSITIONS: Record<
  SetuTokenStatus,
  readonly SetuTokenStatus[]
> = {
  WAITING: ["CALLING", "SERVING", "COMPLETED", "CANCELLED"],
  CALLING: ["SERVING", "WAITING", "COMPLETED", "CANCELLED"],
  SERVING: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function isValidTokenTransition(
  from: SetuTokenStatus,
  to: SetuTokenStatus
): boolean {
  if (from === to) return false;
  return ALLOWED_TOKEN_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Computes YYYY-MM-DD in Asia/Kolkata (+05:30) so Indian Setu counter tokens reset at midnight IST.
 */
export function getIstDateKey(date: Date = new Date()): string {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
  const istDate = new Date(utcMs + 5.5 * 3600000);
  const y = istDate.getFullYear();
  const m = String(istDate.getMonth() + 1).padStart(2, "0");
  const d = String(istDate.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatTokenDisplayCode(tokenNumber: number, priority = false): string {
  const prefix = priority ? "P" : "T";
  return `${prefix}-${String(Math.max(1, tokenNumber)).padStart(2, "0")}`;
}

function getRangeCutoffMs(range: SetuReportRange, nowMs: number): number | null {
  if (range === "ALL") return null;
  if (range === "TODAY") {
    const todayIst = getIstDateKey(new Date(nowMs));
    return new Date(`${todayIst}T00:00:00+05:30`).getTime();
  }
  const days = range === "7D" ? 7 : 30;
  return nowMs - days * 24 * 60 * 60 * 1000;
}

function toIstDayKey(isoOrDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) return isoOrDate.trim();
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return getIstDateKey();
  return getIstDateKey(d);
}

/**
 * Pure aggregator building all KPIs, daily charts, service popularity, and P&L metrics.
 */
export function computeSetuAnalyticsReport(params: {
  customers: SetuCustomer[];
  applications: SetuApplication[];
  receipts: SetuReceipt[];
  expenses: SetuExpense[];
  todayTokens?: SetuToken[];
  range: SetuReportRange;
  nowMs?: number;
}): SetuAnalyticsReport {
  const nowMs = params.nowMs ?? Date.now();
  const cutoffMs = getRangeCutoffMs(params.range, nowMs);

  const inRangeIso = (iso?: string | null): boolean => {
    if (!cutoffMs) return true;
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) && t >= cutoffMs;
  };

  const inRangeDateStr = (dateStr: string): boolean => {
    if (!cutoffMs) return true;
    const dKey = toIstDayKey(dateStr);
    const t = new Date(`${dKey}T12:00:00+05:30`).getTime();
    return Number.isFinite(t) && t >= cutoffMs;
  };

  const activeCustomers = params.customers.filter((c) => !c.isDeleted);
  const newCustomers = activeCustomers.filter((c) => inRangeIso(c.createdAt));

  const appsInRange = params.applications.filter((a) => inRangeIso(a.createdAt));
  const pendingApplications = params.applications.filter((a) =>
    ["DRAFT", "DOCUMENTS_PENDING", "READY_TO_SUBMIT", "SUBMITTED", "UNDER_PROCESSING", "APPROVED"].includes(a.status)
  ).length;
  const completedAppsInRange = appsInRange.filter((a) => a.status === "COMPLETED").length;
  const denomApps = appsInRange.filter((a) => a.status !== "CANCELLED").length;
  const completionRatePercent =
    denomApps > 0 ? Math.round((completedAppsInRange / denomApps) * 100) : 0;

  const receiptsInRange = params.receipts.filter((r) => inRangeIso(r.createdAt));
  let serviceRevenue = 0;
  let printingRevenue = 0;
  let govFeePassThrough = 0;
  let collectedCashAndUpi = 0;
  let outstandingBalance = 0;

  for (const r of receiptsInRange) {
    serviceRevenue += r.feeBreakdown.serviceCharge || 0;
    printingRevenue +=
      (r.feeBreakdown.printingCharge || 0) +
      (r.feeBreakdown.scanningCharge || 0) +
      (r.feeBreakdown.otherCharge || 0);
    govFeePassThrough += r.feeBreakdown.govFee || 0;
    collectedCashAndUpi += Math.max(0, (r.paidAmount || 0) - (r.refundedAmount || 0));
    outstandingBalance += r.balanceDue || 0;
  }

  const expensesInRange = params.expenses.filter((e) => inRangeDateStr(e.date));
  const totalExpenses = roundCurrency(
    expensesInRange.reduce((acc, e) => acc + (e.amount || 0), 0)
  );
  const shopNetRevenue = roundCurrency(serviceRevenue + printingRevenue);
  const estimatedNetProfit = roundCurrency(shopNetRevenue - totalExpenses);

  // Daily series (7 days window or 14 days for 30D)
  const chartDaysCount = params.range === "TODAY" ? 1 : params.range === "7D" ? 7 : 14;
  const dailyMap = new Map<
    string,
    {
      date: string;
      label: string;
      shopRevenue: number;
      govPassThrough: number;
      expenses: number;
      applicationsCount: number;
    }
  >();

  for (let i = chartDaysCount - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
    const key = getIstDateKey(d);
    const label = key.slice(5);
    dailyMap.set(key, {
      date: key,
      label,
      shopRevenue: 0,
      govPassThrough: 0,
      expenses: 0,
      applicationsCount: 0,
    });
  }

  for (const r of receiptsInRange) {
    const dayKey = toIstDayKey(r.createdAt);
    const bucket = dailyMap.get(dayKey);
    if (bucket) {
      const shopPart =
        (r.feeBreakdown.serviceCharge || 0) +
        (r.feeBreakdown.printingCharge || 0) +
        (r.feeBreakdown.scanningCharge || 0) +
        (r.feeBreakdown.otherCharge || 0);
      bucket.shopRevenue = roundCurrency(bucket.shopRevenue + shopPart);
      bucket.govPassThrough = roundCurrency(
        bucket.govPassThrough + (r.feeBreakdown.govFee || 0)
      );
    }
  }

  for (const e of expensesInRange) {
    const dayKey = toIstDayKey(e.date);
    const bucket = dailyMap.get(dayKey);
    if (bucket) {
      bucket.expenses = roundCurrency(bucket.expenses + (e.amount || 0));
    }
  }

  for (const a of appsInRange) {
    const dayKey = toIstDayKey(a.createdAt);
    const bucket = dailyMap.get(dayKey);
    if (bucket) bucket.applicationsCount += 1;
  }

  // Service Popularity
  const serviceMap = new Map<
    string,
    { serviceName: string; category: SetuApplication["serviceCategory"]; count: number; shopRevenue: number }
  >();
  for (const a of appsInRange) {
    const cur = serviceMap.get(a.serviceName) || {
      serviceName: a.serviceName,
      category: a.serviceCategory,
      count: 0,
      shopRevenue: 0,
    };
    cur.count += 1;
    cur.shopRevenue = roundCurrency(
      cur.shopRevenue + Math.max(0, (a.totalAmount || 0) - (a.govFee || 0))
    );
    serviceMap.set(a.serviceName, cur);
  }
  const servicePopularity = Array.from(serviceMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Status Breakdown
  const statusMap = new Map<SetuApplicationStatus, number>();
  for (const a of appsInRange) {
    statusMap.set(a.status, (statusMap.get(a.status) || 0) + 1);
  }
  const statusBreakdown = Array.from(statusMap.entries()).map(([status, count]) => ({
    status,
    count,
  }));

  // Expense by Category
  const expMap = new Map<SetuExpense["category"], number>();
  for (const e of expensesInRange) {
    expMap.set(e.category, roundCurrency((expMap.get(e.category) || 0) + (e.amount || 0)));
  }
  const expenseByCategory = Array.from(expMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const waitingTokensToday = (params.todayTokens || []).filter(
    (t) => t.status === "WAITING" || t.status === "CALLING"
  ).length;

  return {
    range: params.range,
    generatedAt: new Date(nowMs).toISOString(),
    kpis: {
      totalCustomers: activeCustomers.length,
      newCustomersInRange: newCustomers.length,
      totalApplications: appsInRange.length,
      pendingApplications,
      completedApplications: completedAppsInRange,
      completionRatePercent,
      shopNetRevenue,
      serviceRevenue: roundCurrency(serviceRevenue),
      printingRevenue: roundCurrency(printingRevenue),
      govFeePassThrough: roundCurrency(govFeePassThrough),
      collectedCashAndUpi: roundCurrency(collectedCashAndUpi),
      outstandingBalance: roundCurrency(outstandingBalance),
      totalExpenses,
      estimatedNetProfit,
      waitingTokensToday,
    },
    dailySeries: Array.from(dailyMap.values()),
    servicePopularity,
    statusBreakdown,
    expenseByCategory,
  };
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) and quotes CSV fields properly.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvFromRows(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const lines = [headers.map((h) => escapeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }
  return lines.join("\r\n");
}

/**
 * Generates an executive Setu Business Summary PDF report using pdf-lib.
 */
export async function generateSetuBusinessSummaryPdf(params: {
  shopName: string;
  report: SetuAnalyticsReport;
}): Promise<Uint8Array> {
  const { PDFDocument, PageSizes, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const [w, h] = PageSizes.A4;
  const page = doc.addPage([w, h]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);

  const { kpis } = params.report;

  page.drawText(`${params.shopName} — Setu Business & Financial Report`, {
    x: 42,
    y: h - 52,
    size: 15,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText(
    `Range: ${params.report.range}   |   Generated: ${new Date(params.report.generatedAt).toLocaleString()}`,
    { x: 42, y: h - 74, size: 10, font: reg, color: rgb(0.35, 0.4, 0.5) }
  );

  let y = h - 110;
  const drawRow = (label: string, val: string, isBold = false) => {
    page.drawText(label, { x: 44, y, size: 10.5, font: isBold ? bold : reg, color: rgb(0.12, 0.16, 0.24) });
    page.drawText(val, { x: 350, y, size: 10.5, font: bold, color: rgb(0.06, 0.09, 0.16) });
    y -= 19;
  };

  drawRow("KEY FINANCIAL METRICS", "", true);
  drawRow("Shop Net Billed (Service + Print + Scan)", `Rs. ${kpis.shopNetRevenue.toFixed(2)}`);
  drawRow("Government Fees Pass-Through", `Rs. ${kpis.govFeePassThrough.toFixed(2)}`);
  drawRow("Collected Cash / UPI", `Rs. ${kpis.collectedCashAndUpi.toFixed(2)}`);
  drawRow("Outstanding Customer Balance", `Rs. ${kpis.outstandingBalance.toFixed(2)}`);
  drawRow("Recorded Shop Expenses", `Rs. ${kpis.totalExpenses.toFixed(2)}`);
  drawRow("Net Profit Estimate (Shop Net - Expenses)", `Rs. ${kpis.estimatedNetProfit.toFixed(2)}`, true);

  y -= 12;
  drawRow("APPLICATIONS & CITIZENS", "", true);
  drawRow("Active Citizen Directory", String(kpis.totalCustomers));
  drawRow("Applications in Selected Range", String(kpis.totalApplications));
  drawRow("Currently Pending Applications", String(kpis.pendingApplications));
  drawRow("Completed Applications (Range)", `${kpis.completedApplications} (${kpis.completionRatePercent}%)`);

  y -= 14;
  drawRow("TOP SERVICES", "APPLICATIONS / NET REV", true);
  for (const svc of params.report.servicePopularity.slice(0, 8)) {
    if (y < 70) break;
    drawRow(svc.serviceName.slice(0, 42), `${svc.count} apps  |  Rs. ${svc.shopRevenue.toFixed(0)}`);
  }

  return doc.save();
}
