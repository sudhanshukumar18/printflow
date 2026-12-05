"use client";

import React, { useState } from "react";
import {
  CreditCard,
  RefreshCw,
  Plus,
  Search,
  Filter,
  Copy,
  FileText,
  CheckCircle,
  Smartphone,
  IndianRupee,
} from "lucide-react";
import type { SubscriptionPayment } from "@/lib/types";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";

interface AdminPaymentsTabProps {
  subPaymentsList: SubscriptionPayment[];
  onReload: () => void;
  onOpenAssignModal: () => void;
  onSelectPaymentForReceipt: (payment: SubscriptionPayment) => void;
  showToast: (msg: string) => void;
}

export function AdminPaymentsTab({
  subPaymentsList,
  onReload,
  onOpenAssignModal,
  onSelectPaymentForReceipt,
  showToast,
}: AdminPaymentsTabProps) {
  const [paymentSearchQuery, setPaymentSearchQuery] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<"ALL" | "UPI" | "CASH">("ALL");
  const [paymentCycleFilter, setPaymentCycleFilter] = useState<"ALL" | "MONTHLY" | "YEARLY">("ALL");

  const filteredPayments = subPaymentsList.filter((p) => {
    const q = paymentSearchQuery.toLowerCase().trim();
    const matchesQuery =
      !q ||
      p.shopName?.toLowerCase().includes(q) ||
      p.shopId?.toLowerCase().includes(q) ||
      p.userEmail?.toLowerCase().includes(q) ||
      p.userName?.toLowerCase().includes(q) ||
      p.planName?.toLowerCase().includes(q) ||
      p.referenceId?.toLowerCase().includes(q);

    const matchesMethod =
      paymentMethodFilter === "ALL" || p.paymentMethod === paymentMethodFilter;

    const matchesCycle =
      paymentCycleFilter === "ALL" || p.billingCycle === paymentCycleFilter;

    return matchesQuery && matchesMethod && matchesCycle;
  });

  const totalRevenue = subPaymentsList.reduce((sum, p) => sum + (p.amount || 0), 0);
  const upiPayments = subPaymentsList.filter((p) => p.paymentMethod === "UPI");
  const upiRevenue = upiPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const cashPayments = subPaymentsList.filter((p) => p.paymentMethod === "CASH");
  const cashRevenue = cashPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Top Banner / Header (Apple / Soft Modern Style) */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          border: "1px solid #f1f5f9",
          padding: "18px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              color: "#334155",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CreditCard size={18} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "#0f172a", margin: 0, letterSpacing: "-0.01em" }}>
                Subscription Payments
              </h2>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#475569",
                  background: "#f1f5f9",
                  padding: "2px 8px",
                  borderRadius: 6,
                }}
              >
                Ledger
              </span>
            </div>
            <p style={{ fontSize: 13, color: "#64748b", margin: "2px 0 0" }}>
              Verified activations, plan renewals, counter cash receipts & UPI references.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={() => {
              onReload();
              showToast("Synchronized payments from Firestore!");
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 10,
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              fontSize: 13,
              fontWeight: 600,
              color: "#475569",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <RefreshCw size={13} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={onOpenAssignModal}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 16px",
              borderRadius: 10,
              background: "#0f172a",
              border: "1px solid #0f172a",
              fontSize: 13,
              fontWeight: 600,
              color: "#ffffff",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <Plus size={14} />
            <span>Assign & Collect New</span>
          </button>
        </div>
      </div>

      {/* 4 Compact Stat Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        {/* Total Volume */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 14,
            border: "1px solid #f1f5f9",
            padding: "16px 18px",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
            Total Collected
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
            ₹{totalRevenue.toLocaleString("en-IN")}
          </div>
          <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 500, marginTop: 4, display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e" }} />
            <span>{subPaymentsList.length} total payments</span>
          </div>
        </div>

        {/* UPI Volume */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 14,
            border: "1px solid #f1f5f9",
            padding: "16px 18px",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
            Direct UPI Online
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
            ₹{upiRevenue.toLocaleString("en-IN")}
          </div>
          <div style={{ fontSize: 12, color: "#6366f1", fontWeight: 500, marginTop: 4 }}>
            {upiPayments.length} UPI transfers
          </div>
        </div>

        {/* Counter Cash Volume */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 14,
            border: "1px solid #f1f5f9",
            padding: "16px 18px",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
            Counter Cash Receipts
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
            ₹{cashRevenue.toLocaleString("en-IN")}
          </div>
          <div style={{ fontSize: 12, color: "#d97706", fontWeight: 500, marginTop: 4 }}>
            {cashPayments.length} cash receipts
          </div>
        </div>

        {/* Average Transaction */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 14,
            border: "1px solid #f1f5f9",
            padding: "16px 18px",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>
            Avg Ticket
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#0f172a", marginTop: 4, letterSpacing: "-0.02em" }}>
            ₹{subPaymentsList.length > 0 ? Math.round(totalRevenue / subPaymentsList.length).toLocaleString("en-IN") : "0"}
          </div>
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
            Per activation
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: 14,
          border: "1px solid #f1f5f9",
          padding: "12px 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 260 }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Search by shop, owner, email, plan, or reference ID..."
            value={paymentSearchQuery}
            onChange={(e) => setPaymentSearchQuery(e.target.value)}
            style={{
              border: "none",
              outline: "none",
              fontSize: 13,
              width: "100%",
              color: "#0f172a",
              background: "transparent",
            }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select
            value={paymentMethodFilter}
            onChange={(e) => setPaymentMethodFilter(e.target.value as any)}
            style={{
              border: "1px solid #e2e8f0",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 12,
              fontWeight: 600,
              color: "#475569",
              background: "#ffffff",
              cursor: "pointer",
            }}
          >
            <option value="ALL">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
          </select>

          <select
            value={paymentCycleFilter}
            onChange={(e) => setPaymentCycleFilter(e.target.value as any)}
            style={{
              border: "1px solid #e2e8f0",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 12,
              fontWeight: 600,
              color: "#475569",
              background: "#ffffff",
              cursor: "pointer",
            }}
          >
            <option value="ALL">All Cycles</option>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
          </select>
        </div>
      </div>

      {/* Payments Table */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          border: "1px solid #f1f5f9",
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
        }}
      >
        {filteredPayments.length === 0 ? (
          <div style={{ padding: "48px 24px", textAlign: "center", color: "#64748b" }}>
            <CreditCard size={36} color="#cbd5e1" style={{ margin: "0 auto 12px" }} />
            <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>No payments found</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Try adjusting your search query or filters.
            </div>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1px solid #f1f5f9", color: "#64748b", fontSize: 12, fontWeight: 600 }}>
                  <th style={{ padding: "12px 18px" }}>Shop & Owner</th>
                  <th style={{ padding: "12px 18px" }}>Plan Details</th>
                  <th style={{ padding: "12px 18px" }}>Method & Ref</th>
                  <th style={{ padding: "12px 18px" }}>Amount</th>
                  <th style={{ padding: "12px 18px" }}>Date</th>
                  <th style={{ padding: "12px 18px", textAlign: "right" }}>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map((p) => (
                  <tr
                    key={p.id}
                    style={{
                      borderBottom: "1px solid #f8fafc",
                      transition: "background 0.15s ease",
                    }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "#fbfcfe")}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "transparent")}
                  >
                    <td style={{ padding: "14px 18px" }}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{p.shopName || p.shopId}</div>
                      <div style={{ fontSize: 12, color: "#64748b" }}>{p.userName || p.userEmail}</div>
                    </td>
                    <td style={{ padding: "14px 18px" }}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{p.planName}</div>
                      <div style={{ fontSize: 11, color: "#64748b", textTransform: "capitalize" }}>
                        {p.billingCycle.toLowerCase()} cycle
                      </div>
                    </td>
                    <td style={{ padding: "14px 18px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: p.paymentMethod === "UPI" ? "#eef2ff" : "#fef3c7",
                            color: p.paymentMethod === "UPI" ? "#4338ca" : "#92400e",
                          }}
                        >
                          {p.paymentMethod}
                        </span>
                        {p.referenceId && (
                          <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#64748b" }}>
                            {p.referenceId.slice(0, 14)}...
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: "14px 18px", fontWeight: 700, color: "#0f172a" }}>
                      ₹{p.amount.toLocaleString("en-IN")}
                    </td>
                    <td style={{ padding: "14px 18px", color: "#64748b", fontSize: 12 }}>
                      {p.paymentDate}
                    </td>
                    <td style={{ padding: "14px 18px", textAlign: "right" }}>
                      <button
                        type="button"
                        onClick={() => onSelectPaymentForReceipt(p)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "6px 12px",
                          borderRadius: 8,
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#334155",
                          cursor: "pointer",
                        }}
                      >
                        <FileText size={12} />
                        <span>Receipt</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
