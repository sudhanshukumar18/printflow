"use client";

import React, { useState } from "react";
import {
  X, Printer, FileText, CheckCircle2,
  Clock, AlertCircle, Copy, Share2, ArrowRight,
  HardDrive, ShieldCheck, Trash2
} from "lucide-react";
import type { PrintOrder, OrderItem, OrderStatus } from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import { ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from "@/lib/types";
import { useOrderStore } from "@/contexts/order-store-context";

interface OrderInspectModalProps {
  order: PrintOrder;
  items: OrderItem[];
  onClose: () => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  isReadOnly?: boolean;
}

export function OrderInspectModal({
  order,
  items,
  onClose,
  onUpdateStatus,
  isReadOnly = false,
}: OrderInspectModalProps) {
  const { purgeOrderDocuments, updatePaymentStatus } = useOrderStore();
  const [copied, setCopied] = useState(false);
  const [isPurged, setIsPurged] = useState(Boolean(order.documentPurged));
  const nextStatuses = ORDER_STATUS_TRANSITIONS[order.status] || [];

  const handleCopyJobTicket = () => {
    const ticket = `PrintFlow Job Ticket #${order.orderNumber}
Customer: ${order.customerName || "Customer"}
Status: ${order.status}
Total Amount: ₹${order.totalAmount}
Items:
${items
  .map(
    (i) =>
      `- ${i.documentName}: ${i.pageCount} pages, ${i.copies} copies, ${i.paperSize} ${i.colorMode}, ${i.sides} sided. Services: ${i.services.map((s) => s.name).join(", ") || "None"}`
  )
  .join("\n")}`;

    navigator.clipboard?.writeText(ticket);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.5)",
        backdropFilter: "blur(6px)",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 620,
          maxHeight: "90vh",
          backgroundColor: "white",
          borderRadius: "var(--pf-radius-xl)",
          boxShadow: "var(--pf-shadow-xl)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(to right, #ffffff, #f8fafc)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "var(--pf-radius-md)",
                background: "rgba(59, 130, 246, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-blue-600)",
              }}
            >
              <Printer size={22} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                  Job Ticket #{order.orderNumber}
                </h3>
                <span
                  className={`pf-badge ${
                    order.status === "READY" || order.status === "COMPLETED"
                      ? "pf-badge-green"
                      : order.status === "PRINTING"
                      ? "pf-badge-orange"
                      : order.status === "CANCELLED"
                      ? "pf-badge-red"
                      : "pf-badge-blue"
                  }`}
                >
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
              </div>
              <div style={{ fontSize: 13, color: "var(--pf-text-tertiary)", marginTop: 2 }}>
                Customer: <strong>{order.customerName || "Customer"}</strong> • {formatDate(order.createdAt)}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="pf-btn pf-btn-ghost pf-btn-icon"
            style={{ minHeight: 36, minWidth: 36, padding: 6 }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1 }}>
          {/* Virtual Print Spec Sheet */}
          <div
            style={{
              borderRadius: "var(--pf-radius-lg)",
              border: "1.5px dashed var(--pf-blue-300)",
              backgroundColor: "rgba(59, 130, 246, 0.03)",
              padding: 20,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-blue-600)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Print Machine Instructions
              </span>
              <button
                onClick={handleCopyJobTicket}
                className="pf-btn pf-btn-ghost pf-btn-sm"
                style={{ fontSize: 12, gap: 4 }}
              >
                {copied ? <CheckCircle2 size={13} color="var(--pf-success)" /> : <Copy size={13} />}
                {copied ? "Ticket Copied" : "Copy Ticket"}
              </button>
            </div>

            {items.map((item, idx) => (
              <div
                key={item.id || idx}
                style={{
                  background: "white",
                  borderRadius: "var(--pf-radius-md)",
                  padding: 16,
                  border: "1px solid var(--pf-border-subtle)",
                  marginBottom: idx < items.length - 1 ? 12 : 0,
                  boxShadow: "var(--pf-shadow-sm)",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <div style={{ padding: 6, borderRadius: 8, background: "rgba(59, 130, 246, 0.08)", marginTop: 2 }}>
                      <FileText size={18} color="var(--pf-blue-600)" />
                    </div>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{item.documentName}</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
                        {isPurged || item.documentPurged ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: "#059669", background: "#ecfdf5", padding: "2px 8px", borderRadius: 100 }}>
                            <ShieldCheck size={12} /> File Cleaned (Storage Freed)
                          </span>
                        ) : (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 600, color: "#64748b" }}>
                            <HardDrive size={11} /> {(item.fileSize ? (item.fileSize / (1024 * 1024)).toFixed(1) : "1.8")} MB stored
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)" }}>
                    {item.pageCount} pages × {item.copies} {item.copies > 1 ? "copies" : "copy"}
                  </span>
                </div>

                {/* Print Specs Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <div style={{ padding: "8px 12px", background: "#f8fafc", borderRadius: "var(--pf-radius-sm)" }}>
                    <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>Paper Size</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-primary)" }}>{item.paperSize}</div>
                  </div>

                  <div style={{ padding: "8px 12px", background: "#f8fafc", borderRadius: "var(--pf-radius-sm)" }}>
                    <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>Color Mode</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: item.colorMode === "COLOR" ? "#0284c7" : "var(--pf-text-primary)" }}>
                      {item.colorMode === "COLOR" ? "Full Color" : "Black & White"}
                    </div>
                  </div>

                  <div style={{ padding: "8px 12px", background: "#f8fafc", borderRadius: "var(--pf-radius-sm)" }}>
                    <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>Sides</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-primary)" }}>
                      {item.sides === "DOUBLE" ? "Double Sided (Duplex)" : "Single Sided"}
                    </div>
                  </div>

                  <div style={{ padding: "8px 12px", background: "#f8fafc", borderRadius: "var(--pf-radius-sm)" }}>
                    <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>Orientation</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-primary)" }}>{item.orientation}</div>
                  </div>
                </div>

                {/* Additional services badge list */}
                {item.services && item.services.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px dashed #e2e8f0" }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)" }}>Finishing:</span>
                    {item.services.map((svc, sIdx) => (
                      <span key={sIdx} className="pf-badge pf-badge-blue" style={{ fontSize: 12 }}>
                        {svc.name} (+{formatCurrency(svc.price)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Customer notes if any */}
          {order.customerNotes && (
            <div
              style={{
                padding: "12px 16px",
                background: "rgba(245, 158, 11, 0.08)",
                borderRadius: "var(--pf-radius-md)",
                border: "1px solid rgba(245, 158, 11, 0.2)",
                marginBottom: 20,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-warning)", marginBottom: 2 }}>
                Special Customer Request:
              </div>
              <div style={{ fontSize: 13, color: "var(--pf-text-secondary)" }}>
                "{order.customerNotes}"
              </div>
            </div>
          )}

          {/* Payment Verification Card */}
          {order.paymentStatus === "PAID" ? (
            <div
              style={{
                padding: 16,
                background: "#f0fdf4",
                border: "1.5px solid #86efac",
                borderRadius: "var(--pf-radius-md)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#15803d", fontWeight: 800, fontSize: 13, letterSpacing: "0.03em" }}>
                  <CheckCircle2 size={16} />
                  <span>✓ PAYMENT VERIFIED</span>
                </div>
                <span style={{ fontSize: 12, color: "#166534", fontWeight: 600 }}>
                  {order.paymentVerifiedAt ? new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(order.paymentVerifiedAt)) : "Recorded"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#14532d" }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                  <div style={{ fontSize: 12, color: "#166534", fontWeight: 600 }}>
                    Direct UPI {order.upiApp ? `• ${order.upiApp}` : ""}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 11, color: "#166534", fontWeight: 600 }}>
                    UTR: <code style={{ fontFamily: "monospace", fontWeight: 700 }}>{order.upiRefNumber ? (order.upiRefNumber.length > 6 ? `${order.upiRefNumber.slice(0, 6)}••••` : order.upiRefNumber) : "Counter Verified"}</code>
                  </div>
                  <div style={{ fontSize: 11, color: "#15803d", marginTop: 2 }}>
                    Order #{order.orderNumber}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: 16,
                background: "#fffbeb",
                border: "1.5px solid #fde68a",
                borderRadius: "var(--pf-radius-md)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#b45309", fontWeight: 800, fontSize: 13, letterSpacing: "0.03em" }}>
                  <Clock size={16} />
                  <span>⏳ PAYMENT PENDING VERIFICATION</span>
                </div>
                <span style={{ fontSize: 12, color: "#92400e", fontWeight: 600 }}>
                  {new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(order.createdAt))}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#78350f" }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                  <div style={{ fontSize: 12, color: "#92400e", fontWeight: 600 }}>
                    Customer claims paid via {order.upiApp || "UPI"}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 11, color: "#92400e", fontWeight: 600 }}>
                    Customer UTR: <code style={{ fontFamily: "monospace", fontWeight: 700 }}>{order.upiRefNumber ? (order.upiRefNumber.length > 6 ? `${order.upiRefNumber.slice(0, 6)}••••` : order.upiRefNumber) : "Not entered"}</code>
                  </div>
                  <div style={{ fontSize: 11, color: "#b45309", marginTop: 2 }}>
                    Supporting evidence only
                  </div>
                </div>
              </div>

              <div style={{ fontSize: 12, color: "#78350f", background: "#fef3c7", padding: "8px 12px", borderRadius: 8, marginBottom: 12 }}>
                💡 Check your shop UPI app, bank SMS, or counter soundbox before accepting.
              </div>

              {!isReadOnly && (
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => {
                      updatePaymentStatus(order.id, "PAID", {
                        verifiedBy: "OWNER",
                        advanceToStatus: order.status === "ORDER_RECEIVED" ? "ACCEPTED" : undefined,
                      });
                      onClose();
                    }}
                    className="pf-btn pf-btn-success"
                    style={{ flex: 1, fontWeight: 800, fontSize: 13 }}
                  >
                    <CheckCircle2 size={16} /> Confirm {formatCurrency(order.totalAmount)} & Accept
                  </button>
                  <button
                    onClick={() => {
                      updatePaymentStatus(order.id, "FAILED", {
                        verifiedBy: "OWNER",
                      });
                      onClose();
                    }}
                    className="pf-btn pf-btn-ghost pf-btn-sm"
                    style={{ color: "#dc2626", fontSize: 12 }}
                  >
                    Mark Unpaid
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: "white",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button onClick={onClose} className="pf-btn pf-btn-secondary">
              Close
            </button>
            {!isPurged && (
              <button
                type="button"
                onClick={() => {
                  purgeOrderDocuments(order.id);
                  setIsPurged(true);
                }}
                className="pf-btn pf-btn-ghost pf-btn-sm"
                style={{ fontSize: 12, gap: 5, color: "#dc2626" }}
                title="Immediately delete customer PDF from storage to save space"
              >
                <Trash2 size={13} />
                <span>Purge PDF</span>
              </button>
            )}
          </div>

          {/* Quick status progress actions or read-only badge */}
          {isReadOnly ? (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: "8px",
                background: "#fee2e2",
                color: "#991b1b",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <AlertCircle size={14} />
              <span>Order actions locked (Trial Expired)</span>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8 }}>
              {nextStatuses.map((st) => (
                <button
                  key={st}
                  onClick={() => {
                    onUpdateStatus(order.id, st);
                    onClose();
                  }}
                  className={`pf-btn ${
                    st === "READY"
                      ? "pf-btn-success"
                      : st === "CANCELLED"
                      ? "pf-btn-danger"
                      : "pf-btn-primary"
                  }`}
                >
                  Advance to {ORDER_STATUS_LABELS[st]}
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
