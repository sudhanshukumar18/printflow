"use client";

import React from "react";
import { ArrowLeft, Check, Loader2, Circle, ShieldCheck, Clock, CheckCircle2 } from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  ORDER_STATUS_LABELS,
  PAPER_SIZE_LABELS,
  COLOR_MODE_LABELS,
  SIDES_LABELS,
  ORIENTATION_LABELS,
} from "@/lib/types";
import type { OrderStatus } from "@/lib/types";

interface OrderDetailViewProps {
  orderId: string;
  onBack: () => void;
}

const TIMELINE_STEPS: { status: OrderStatus; label: string }[] = [
  { status: "ORDER_RECEIVED", label: "Order Received" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "PRINTING", label: "Printing" },
  { status: "QUALITY_CHECK", label: "Quality Check" },
  { status: "READY", label: "Ready for Pickup" },
  { status: "COMPLETED", label: "Completed" },
];

const STATUS_ORDER: OrderStatus[] = [
  "ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK", "READY", "COMPLETED"
];

export function OrderDetailView({ orderId, onBack }: OrderDetailViewProps) {
  const { getOrderById, getOrderItems } = useOrderStore();

  const order = getOrderById(orderId);
  const items = getOrderItems(orderId);

  if (!order) {
    return (
      <div style={{ paddingTop: 8, textAlign: "center" }}>
        <p>Order not found</p>
        <button className="pf-btn pf-btn-secondary" onClick={onBack}>Go Back</button>
      </div>
    );
  }

  const currentStatusIdx = STATUS_ORDER.indexOf(order.status);
  const isCancelled = order.status === "CANCELLED";

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Order #{order.orderNumber}</h1>
          <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
            {formatDate(order.createdAt)}
          </p>
        </div>
      </div>

      {/* Status Timeline */}
      <div className="pf-glass pf-animate-in" style={{ padding: 20, marginBottom: 16 }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 16 }}>
          Order Status
        </h3>

        {isCancelled ? (
          <div style={{ textAlign: "center", padding: "16px 0" }}>
            <div className="pf-badge pf-badge-red" style={{ fontSize: 14, padding: "8px 16px" }}>
              Order Cancelled
            </div>
          </div>
        ) : (
          <div className="pf-timeline">
            {TIMELINE_STEPS.map((step, idx) => {
              const isDone = idx < currentStatusIdx;
              const isCurrent = idx === currentStatusIdx;
              const isPending = idx > currentStatusIdx;
              const isLast = idx === TIMELINE_STEPS.length - 1;

              return (
                <div key={step.status} className="pf-timeline-item">
                  <div>
                    <div
                      className={`pf-timeline-dot ${
                        isDone ? "pf-timeline-dot-done" : isCurrent ? "pf-timeline-dot-active" : "pf-timeline-dot-pending"
                      }`}
                    >
                      {isDone ? (
                        <Check size={14} />
                      ) : isCurrent ? (
                        <Loader2 size={14} style={{ animation: "spin 2s linear infinite" }} />
                      ) : (
                        <Circle size={8} />
                      )}
                    </div>
                    {!isLast && (
                      <div className={`pf-timeline-line ${isDone ? "pf-timeline-line-done" : ""}`} />
                    )}
                  </div>
                  <div style={{ paddingTop: 3 }}>
                    <p style={{
                      fontSize: 14,
                      fontWeight: isCurrent ? 700 : 500,
                      color: isPending ? "var(--pf-text-tertiary)" : "var(--pf-text-primary)",
                    }}>
                      {step.label}
                    </p>
                    {isDone && (
                      <p style={{ fontSize: 11, color: "var(--pf-text-tertiary)", marginTop: 2 }}>
                        {step.status === "ORDER_RECEIVED" && order.createdAt && formatDate(order.createdAt)}
                        {step.status === "ACCEPTED" && order.acceptedAt && formatDate(order.acceptedAt)}
                        {step.status === "PRINTING" && order.printingStartedAt && formatDate(order.printingStartedAt)}
                        {step.status === "QUALITY_CHECK" && order.qualityCheckedAt && formatDate(order.qualityCheckedAt)}
                        {step.status === "READY" && order.readyAt && formatDate(order.readyAt)}
                        {step.status === "COMPLETED" && order.completedAt && formatDate(order.completedAt)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Order Items */}
      {items.length > 0 && (
        <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 20, marginBottom: 16 }}>
          <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 14 }}>
            Documents
          </h3>

          {items.map((item) => (
            <div key={item.id} style={{ marginBottom: 12 }}>
              <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{item.documentName}</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 16px", fontSize: 13 }}>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Paper Size</span>
                <span style={{ fontWeight: 500 }}>{PAPER_SIZE_LABELS[item.paperSize]}</span>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Color</span>
                <span style={{ fontWeight: 500 }}>{COLOR_MODE_LABELS[item.colorMode]}</span>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Sides</span>
                <span style={{ fontWeight: 500 }}>{SIDES_LABELS[item.sides]}</span>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Orientation</span>
                <span style={{ fontWeight: 500 }}>{ORIENTATION_LABELS[item.orientation]}</span>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Pages</span>
                <span style={{ fontWeight: 500 }}>{item.selectedPages} ({item.pageCount} pages)</span>
                <span style={{ color: "var(--pf-text-tertiary)" }}>Copies</span>
                <span style={{ fontWeight: 500 }}>{item.copies}</span>
              </div>
              {item.services.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>Services: </span>
                  {item.services.map((s) => (
                    <span key={s.serviceType} className="pf-badge pf-badge-blue" style={{ marginRight: 4 }}>
                      {s.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Payment */}
      <div className="pf-glass pf-animate-in pf-animate-in-delay-2" style={{ padding: 20 }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 14 }}>
          Payment & Verification
        </h3>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 6 }}>
          <span style={{ color: "var(--pf-text-secondary)" }}>Printing</span>
          <span style={{ fontWeight: 600 }}>{formatCurrency(order.subtotal)}</span>
        </div>
        {order.serviceTotal > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 6 }}>
            <span style={{ color: "var(--pf-text-secondary)" }}>Services</span>
            <span style={{ fontWeight: 600 }}>{formatCurrency(order.serviceTotal)}</span>
          </div>
        )}
        <div className="pf-divider" style={{ margin: "10px 0" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>Total</span>
          <span className="pf-price-total">{formatCurrency(order.totalAmount)}</span>
        </div>

        {/* UPI Payment Status Card */}
        <div style={{ marginTop: 14 }}>
          {order.paymentStatus === "PAID" ? (
            <div
              style={{
                background: "#f0fdf4",
                border: "1.5px solid #86efac",
                borderRadius: "12px",
                padding: "12px 14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ color: "#15803d", fontWeight: 800, fontSize: 13, display: "flex", alignItems: "center", gap: 5 }}>
                  <CheckCircle2 size={15} /> Paid via UPI
                </span>
                <span style={{ fontSize: 11, color: "#166534" }}>
                  {order.paymentVerifiedAt ? new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(order.paymentVerifiedAt)) : "Verified"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#166534" }}>
                <span>Method: {order.upiApp || "Direct UPI"}</span>
                {order.upiRefNumber && (
                  <span>
                    UTR: <code>{order.upiRefNumber.length > 6 ? `${order.upiRefNumber.slice(0, 6)}••••` : order.upiRefNumber}</code>
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                background: "#fffbeb",
                border: "1.5px solid #fde68a",
                borderRadius: "12px",
                padding: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#b45309", fontWeight: 800, fontSize: 13, marginBottom: 4 }}>
                <Clock size={15} />
                <span>PAYMENT PENDING</span>
              </div>
              <p style={{ fontSize: 13, color: "#78350f", margin: "0 0 8px 0" }}>
                Your order has been received. We&apos;re checking your payment with the print counter...
              </p>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#92400e", background: "#fef3c7", padding: "6px 10px", borderRadius: 8, display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={14} color="#b45309" />
                <span>⚠️ Don&apos;t pay again unless we ask you to.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
