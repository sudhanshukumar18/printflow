"use client";

import React, { useState } from "react";
import {
  BarChart3,
  Download,
  FileText,
  IndianRupee,
  TrendingUp,
  Users,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useSetuReportQuery } from "@/hooks/setu/use-setu-data";
import {
  buildCsvFromRows,
  generateSetuBusinessSummaryPdf,
} from "@/lib/setu-analytics";
import { APPLICATION_STATUS_META } from "@/lib/setu-logic";
import { formatCurrency } from "@/lib/utils";
import type { SetuReportRange } from "@/lib/types/setu";
import { SetuErrorBanner } from "./setu-ui-primitives";

function downloadTextOrBytes(content: string | Uint8Array, fileName: string, mime: string) {
  const blob =
    typeof content === "string"
      ? new Blob([content], { type: mime })
      : new Blob([content.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SetuReportsPanel({
  shopId,
  shopName,
}: {
  shopId: string;
  shopName: string;
}) {
  const [range, setRange] = useState<SetuReportRange>("30D");
  const { data, isLoading, error } = useSetuReportQuery(shopId, range);

  const report = data?.report;
  const exportRows = data?.exportRows;

  const handleExportApplicationsCsv = () => {
    if (!exportRows) return;
    const csv = buildCsvFromRows(
      ["App #", "Customer", "Phone", "Service", "Status", "Portal Ref", "Gov Fee", "Shop Revenue", "Total", "Paid", "Due", "Created At"],
      exportRows.applications.map((a) => [
        a.applicationNumber,
        a.customerName,
        a.customerPhone,
        a.serviceName,
        a.status,
        a.portalReferenceNumber || "",
        a.govFee,
        a.totalAmount - a.govFee,
        a.totalAmount,
        a.paidAmount,
        a.balanceDue,
        a.createdAt,
      ])
    );
    downloadTextOrBytes(csv, `Setu_Applications_${range}.csv`, "text/csv;charset=utf-8;");
  };

  const handleExportReceiptsCsv = () => {
    if (!exportRows) return;
    const csv = buildCsvFromRows(
      ["Receipt #", "Customer", "App #", "Gov Fee", "Service Charge", "Printing", "Scanning", "Other", "Total", "Paid", "Refunded", "Balance Due", "Status", "Date"],
      exportRows.receipts.map((r) => [
        r.receiptNumber,
        r.customerName,
        r.applicationNumber || "",
        r.feeBreakdown.govFee,
        r.feeBreakdown.serviceCharge,
        r.feeBreakdown.printingCharge,
        r.feeBreakdown.scanningCharge,
        r.feeBreakdown.otherCharge,
        r.totalAmount,
        r.paidAmount,
        r.refundedAmount,
        r.balanceDue,
        r.status,
        r.createdAt,
      ])
    );
    downloadTextOrBytes(csv, `Setu_Financial_Receipts_${range}.csv`, "text/csv;charset=utf-8;");
  };

  const handleExportExpensesCsv = () => {
    if (!exportRows) return;
    const csv = buildCsvFromRows(
      ["Date", "Category", "Description", "Amount", "Created At"],
      exportRows.expenses.map((e) => [e.date, e.category, e.description, e.amount, e.createdAt])
    );
    downloadTextOrBytes(csv, `Setu_Expenses_${range}.csv`, "text/csv;charset=utf-8;");
  };

  const handleExportPdfSummary = async () => {
    if (!report) return;
    const bytes = await generateSetuBusinessSummaryPdf({ shopName, report });
    downloadTextOrBytes(bytes, `Setu_Business_Report_${range}.pdf`, "application/pdf");
  };

  const maxChartRev = Math.max(
    1,
    ...(report?.dailySeries.map((d) => Math.max(d.shopRevenue, d.expenses)) || [1])
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Setu Business Analytics &amp; Reports
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Track net shop earnings (excluding government pass-through), completion rates, service demand, and export CSV/PDF reports.
          </p>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(["TODAY", "7D", "30D", "ALL"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`pf-btn pf-btn-sm ${range === r ? "pf-btn-primary" : "pf-btn-secondary"}`}
            >
              {r === "TODAY" ? "Today" : r === "ALL" ? "All Time" : `Last ${r}`}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <SetuErrorBanner message={error instanceof Error ? error.message : "Failed to load reports"} />
      )}

      {isLoading ? (
        <div className="pf-card" style={{ padding: 36, textAlign: "center", color: "#64748b" }}>
          Computing Setu financial &amp; operational analytics...
        </div>
      ) : report ? (
        <>
          {/* Export Bar */}
          <div className="pf-card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>
              Export Accounting &amp; Application Reports
            </span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={handleExportApplicationsCsv} className="pf-btn pf-btn-secondary pf-btn-sm">
                <Download size={13} /> Applications CSV
              </button>
              <button type="button" onClick={handleExportReceiptsCsv} className="pf-btn pf-btn-secondary pf-btn-sm">
                <Download size={13} /> Receipts CSV
              </button>
              <button type="button" onClick={handleExportExpensesCsv} className="pf-btn pf-btn-secondary pf-btn-sm">
                <Download size={13} /> Expenses CSV
              </button>
              <button type="button" onClick={() => void handleExportPdfSummary()} className="pf-btn pf-btn-primary pf-btn-sm">
                <FileText size={13} /> Download PDF Summary
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <div className="pf-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <IndianRupee size={13} /> Shop Net Billed
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
                {formatCurrency(report.kpis.shopNetRevenue)}
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                Service {formatCurrency(report.kpis.serviceRevenue)} + Print {formatCurrency(report.kpis.printingRevenue)}
              </div>
            </div>

            <div className="pf-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <TrendingUp size={13} /> Net Profit Estimate
              </div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: report.kpis.estimatedNetProfit >= 0 ? "#047857" : "#b91c1c",
                  marginTop: 4,
                }}
              >
                {formatCurrency(report.kpis.estimatedNetProfit)}
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                Expenses: {formatCurrency(report.kpis.totalExpenses)} • Gov Pass: {formatCurrency(report.kpis.govFeePassThrough)}
              </div>
            </div>

            <div className="pf-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <CheckCircle2 size={13} /> Completion Rate
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#4338ca", marginTop: 4 }}>
                {report.kpis.completionRatePercent}%
              </div>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                {report.kpis.completedApplications} done / {report.kpis.pendingApplications} pending
              </div>
            </div>

            <div className="pf-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                <Users size={13} /> Citizens &amp; Tokens
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
                {report.kpis.totalCustomers}
              </div>
              <div style={{ fontSize: 11, color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                <Clock size={11} /> +{report.kpis.newCustomersInRange} new • {report.kpis.waitingTokensToday} waiting now
              </div>
            </div>
          </div>

          {/* Charts Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16, alignItems: "start" }}>
            {/* Daily Trend */}
            <div className="pf-card" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 800, color: "#0f172a", marginBottom: 14 }}>
                <BarChart3 size={16} color="#4f46e5" /> Daily Shop Revenue vs Expenses
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 180, paddingTop: 12 }}>
                {report.dailySeries.map((day) => {
                  const revH = Math.max(4, Math.round((day.shopRevenue / maxChartRev) * 130));
                  const expH = Math.max(0, Math.round((day.expenses / maxChartRev) * 130));
                  return (
                    <div
                      key={day.date}
                      style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}
                      title={`${day.date}: Rev ${formatCurrency(day.shopRevenue)}, Exp ${formatCurrency(day.expenses)} (${day.applicationsCount} apps)`}
                    >
                      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 135 }}>
                        <div style={{ width: 12, height: revH, borderRadius: "4px 4px 0 0", background: "#4f46e5" }} />
                        {expH > 0 && (
                          <div style={{ width: 10, height: expH, borderRadius: "4px 4px 0 0", background: "#f87171" }} />
                        )}
                      </div>
                      <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 600 }}>{day.label}</span>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 14, fontSize: 11.5, color: "#64748b", marginTop: 10 }}>
                <span>● <strong style={{ color: "#4f46e5" }}>Indigo:</strong> Shop Net Revenue</span>
                <span>● <strong style={{ color: "#f87171" }}>Coral:</strong> Shop Expenses</span>
              </div>
            </div>

            {/* Service Popularity & Status */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="pf-card" style={{ padding: 20 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", marginBottom: 12 }}>
                  Most Popular Services
                </div>
                {report.servicePopularity.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "#94a3b8" }}>No applications recorded in this period.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {report.servicePopularity.map((s) => (
                      <div key={s.serviceName} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                        <span style={{ fontWeight: 700, color: "#0f172a" }}>{s.serviceName}</span>
                        <span style={{ color: "#475569", fontWeight: 600 }}>
                          {s.count} apps • {formatCurrency(s.shopRevenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pf-card" style={{ padding: 20 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", marginBottom: 12 }}>
                  Application Stage Breakdown
                </div>
                {report.statusBreakdown.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "#94a3b8" }}>No status data yet.</div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {report.statusBreakdown.map((item) => {
                      const meta = APPLICATION_STATUS_META[item.status];
                      return (
                        <span
                          key={item.status}
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: "4px 10px",
                            borderRadius: 999,
                            background: meta.bg,
                            color: meta.color,
                            border: `1px solid ${meta.border}`,
                          }}
                        >
                          {meta.label}: {item.count}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
