"use client";

import React from "react";
import { FileText, X, CheckCircle, Copy, Printer } from "lucide-react";
import type { SubscriptionPayment } from "@/lib/types";

interface PaymentReceiptModalProps {
  payment: SubscriptionPayment | null;
  onClose: () => void;
  showToast: (msg: string) => void;
}

export function PaymentReceiptModal({
  payment,
  onClose,
  showToast,
}: PaymentReceiptModalProps) {
  if (!payment) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.4)",
        backdropFilter: "blur(10px)",
        zIndex: 110,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#ffffff",
          borderRadius: "20px",
          maxWidth: 480,
          width: "100%",
          boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(15, 23, 42, 0.05)",
          overflow: "hidden",
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid #f1f5f9",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                color: "#0f172a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <FileText size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Payment Receipt
              </h3>
              <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "#64748b" }}>
                Verified Xerox activation transaction
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "#f8fafc",
              border: "none",
              borderRadius: "50%",
              width: 30,
              height: 30,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#64748b",
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Receipt Summary Card */}
        <div style={{ padding: "24px" }}>
          <div
            style={{
              background: "#f8fafc",
              borderRadius: 14,
              padding: "18px 20px",
              textAlign: "center",
              marginBottom: 20,
              border: "1px solid #f1f5f9",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "3px 10px",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
                background: "#f0fdf4",
                color: "#16a34a",
                marginBottom: 8,
              }}
            >
              <CheckCircle size={12} />
              <span>Verified & Paid</span>
            </span>
            <div
              style={{
                fontSize: 32,
                fontWeight: 800,
                color: "#0f172a",
                letterSpacing: "-0.02em",
              }}
            >
              ₹{payment.amount.toLocaleString("en-IN")}
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
              {payment.planName} · {payment.billingCycle.toLowerCase()} cycle
            </div>
          </div>

          {/* Transaction Key Details */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
              fontSize: 13,
              marginBottom: 20,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Shop Name</span>
              <span style={{ fontWeight: 600, color: "#0f172a" }}>{payment.shopName}</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Shop ID</span>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#475569", fontSize: 12 }}>
                {payment.shopId}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Owner / User</span>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 600, color: "#0f172a" }}>{payment.userName}</div>
                <div style={{ fontSize: 11, color: "#64748b" }}>{payment.userEmail}</div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Payment Method</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: 6,
                  background: payment.paymentMethod === "UPI" ? "#eef2ff" : "#fef3c7",
                  color: payment.paymentMethod === "UPI" ? "#4338ca" : "#92400e",
                }}
              >
                {payment.paymentMethod}
              </span>
            </div>

            {payment.referenceId && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#64748b" }}>UPI / Reference ID</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(payment.referenceId || "");
                    showToast(`Copied Ref: ${payment.referenceId}`);
                  }}
                  style={{
                    fontFamily: "ui-monospace, monospace",
                    color: "#0f172a",
                    fontWeight: 600,
                    fontSize: 12,
                    background: "#f1f5f9",
                    border: "none",
                    padding: "3px 8px",
                    borderRadius: 6,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span>{payment.referenceId}</span>
                  <Copy size={11} color="#64748b" />
                </button>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Payment Date</span>
              <span style={{ fontWeight: 500, color: "#0f172a" }}>{payment.paymentDate}</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "#64748b" }}>Transaction ID</span>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#94a3b8", fontSize: 11 }}>
                {payment.id}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
            <button
              type="button"
              onClick={() => {
                const text = `PrintFlow Payment Receipt\nShop: ${payment.shopName} (${payment.shopId})\nOwner: ${payment.userName} (${payment.userEmail})\nAmount: ₹${payment.amount}\nPlan: ${payment.planName} (${payment.billingCycle})\nMethod: ${payment.paymentMethod}${payment.referenceId ? `\nRef: ${payment.referenceId}` : ""}\nDate: ${payment.paymentDate}\nTxID: ${payment.id}`;
                navigator.clipboard?.writeText(text);
                showToast("Receipt copied to clipboard!");
              }}
              style={{
                flex: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "10px 14px",
                borderRadius: 10,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                color: "#475569",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Copy size={13} />
              <span>Copy Receipt</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "10px 14px",
                borderRadius: 10,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                color: "#475569",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Printer size={13} />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "10px 20px",
                borderRadius: 10,
                background: "#0f172a",
                border: "none",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
