"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import {
  Plus,
  ArrowRight,
  FileText,
  Check,
  Copy,
  Banknote,
  CheckCircle2,
  Clock,
  Printer,
  KeyRound,
} from "lucide-react";
import { formatCurrency, formatRelativeTime, getGreeting } from "@/lib/utils";
import { ORDER_STATUS_LABELS } from "@/lib/types";
import type { PrintOrder, OrderStatus } from "@/lib/types";

interface CustomerHomeProps {
  onNavigate: (tab: "home" | "orders" | "upload" | "profile") => void;
  onSelectOrder?: (order: PrintOrder) => void;
}

const emptySubscribe = () => () => {};

function getProgressStage(status: OrderStatus): number {
  if (status === "READY") return 4;
  if (status === "PRINTING" || status === "QUALITY_CHECK") return 3;
  if (status === "ACCEPTED") return 2;
  return 1; // SUBMITTED, ORDER_RECEIVED, PAYMENT_PENDING
}

function getPaymentBadgeMeta(order: PrintOrder): {
  label: string;
  bg: string;
  color: string;
  border: string;
  icon: "paid" | "counter" | "pending";
} {
  const isPaid = order.paymentStatus === "PAID" || order.paymentStatus === "PAID_AT_COUNTER";
  const isCounter = order.paymentMethod === "COUNTER" || order.paymentStatus === "PAY_AT_COUNTER";
  if (isPaid) {
    return {
      label: order.paymentStatus === "PAID_AT_COUNTER" ? "Paid at Counter" : "Paid via UPI",
      bg: "#dcfce7",
      color: "#15803d",
      border: "#86efac",
      icon: "paid",
    };
  }
  if (isCounter) {
    return {
      label: `Pay ${formatCurrency(order.totalAmount)} at Counter`,
      bg: "#eff6ff",
      color: "#1d4ed8",
      border: "#bfdbfe",
      icon: "counter",
    };
  }
  return {
    label: "UPI Verification Pending",
    bg: "#fef3c7",
    color: "#b45309",
    border: "#fcd34d",
    icon: "pending",
  };
}

export function CustomerHome({ onNavigate, onSelectOrder }: CustomerHomeProps) {
  const { user } = useAuth();
  const { orders, getOrderItems } = useOrderStore();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [selectedActiveOrderId, setSelectedActiveOrderId] = useState<string | null>(null);
  const [copiedPinOrderId, setCopiedPinOrderId] = useState<string | null>(null);

  // Find customer's orders (supports logged-in user OR guest tracking via localStorage)
  const customerOrders = useMemo(() => {
    if (!isClient) return [];

    let guestOrderIds: string[] = [];
    let guestPhoneNormalized = "";
    try {
      const guestOrderIdsRaw = localStorage.getItem("printflow_guest_orders");
      guestOrderIds = guestOrderIdsRaw ? JSON.parse(guestOrderIdsRaw) : [];
      const guestPhone = localStorage.getItem("printflow_customer_phone") || "";
      guestPhoneNormalized = guestPhone.replace(/\D/g, "").slice(-10);
    } catch {}

    return orders
      .filter((o) => {
        if (user && o.customerId === user.id) return true;
        if (
          guestOrderIds.includes(o.id) ||
          guestOrderIds.includes(o.orderId || "") ||
          guestOrderIds.includes(o.orderNumber)
        ) {
          return true;
        }
        if (guestPhoneNormalized.length === 10 && o.customerPhone) {
          const orderPhone = o.customerPhone.replace(/\D/g, "").slice(-10);
          if (orderPhone === guestPhoneNormalized) return true;
        }
        return false;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [isClient, user, orders]);

  // Active orders prioritized with READY at the top so pickup PIN is immediately visible
  const activeOrders = useMemo(() => {
    return customerOrders
      .filter((o) => !["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"].includes(o.status))
      .sort((a, b) => {
        const aReady = a.status === "READY" ? 1 : 0;
        const bReady = b.status === "READY" ? 1 : 0;
        if (aReady !== bReady) return bReady - aReady;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [customerOrders]);

  const recentOrders = useMemo(
    () =>
      customerOrders
        .filter((o) => ["COLLECTED", "COMPLETED"].includes(o.status))
        .slice(0, 5),
    [customerOrders]
  );

  // Customer Name
  let displayName = user?.fullName?.split(" ")[0] || "there";
  if (isClient && !user?.fullName) {
    try {
      const savedContact = localStorage.getItem("printflow_customer_contact");
      const parsedContact = savedContact ? JSON.parse(savedContact) : null;
      if (parsedContact?.name) {
        displayName = String(parsedContact.name).trim().split(" ")[0] || displayName;
      }
    } catch {}
  }

  const activeOrder =
    activeOrders.find((o) => o.id === selectedActiveOrderId) || activeOrders[0] || null;

  const activeStage = activeOrder ? getProgressStage(activeOrder.status) : 1;

  const handleCopyPin = (e: React.MouseEvent, orderId: string, pin: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(pin);
    setCopiedPinOrderId(orderId);
    setTimeout(() => setCopiedPinOrderId(null), 1800);
  };

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* PINNED LIVE ORDER & PICKUP PIN BANNER (Always at top when user has active/ready orders) */}
      {activeOrder && (() => {
        const isReady = activeOrder.status === "READY";
        const isActionReq = activeOrder.status === "ACTION_REQUIRED";
        const isCustomerResp = activeOrder.status === "CUSTOMER_RESPONDED";
        const isPrinting = activeOrder.status === "PRINTING" || activeOrder.status === "QUALITY_CHECK";
        const paymentMeta = getPaymentBadgeMeta(activeOrder);
        const orderItems = getOrderItems(activeOrder.id);
        const fileCount = orderItems.length || activeOrder.files?.length || 1;
        const pageCount =
          activeOrder.totalPages ||
          orderItems.reduce((sum, i) => sum + (i.pageCount || 1), 0) ||
          activeOrder.files?.reduce((sum, f) => sum + (f.pageCount || 1), 0) ||
          1;
        const steps = [
          { num: 1, label: "Sent" },
          { num: 2, label: "Accepted" },
          { num: 3, label: "Printing" },
          { num: 4, label: "Ready" },
        ];

        const pinDigits = (activeOrder.pickupCode || "----").split("").slice(0, 4);

        return (
          <div className="pf-animate-in" style={{ marginBottom: 20 }}>
            <style>{`
              .pf-home-ticket {
                display: grid;
                grid-template-columns: minmax(0, 1fr) 256px;
              }
              .pf-home-ticket-stub {
                border-left: 1.5px dashed #cbd5e1;
                padding: 20px 22px;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                text-align: center;
                background: #f8fafc;
              }
              @media (max-width: 660px) {
                .pf-home-ticket {
                  grid-template-columns: 1fr;
                }
                .pf-home-ticket-stub {
                  border-left: none;
                  border-top: 1.5px dashed #cbd5e1;
                  padding: 16px 18px;
                }
              }
            `}</style>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: isReady ? "#10b981" : isPrinting ? "#f59e0b" : "#3b82f6",
                    boxShadow: isReady ? "0 0 0 4px rgba(16, 185, 129, 0.16)" : "0 0 0 4px rgba(59, 130, 246, 0.14)",
                  }}
                />
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: isReady ? "#047857" : "var(--pf-text-tertiary)",
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  {isReady
                    ? "Ready for Pickup"
                    : isActionReq
                      ? "Action Required — Tap to Fix"
                      : isCustomerResp
                        ? "Fix Sent — Under Shop Review"
                        : "Live Active Order"}
                </span>
              </div>

              {activeOrders.length > 1 && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {activeOrders.slice(0, 3).map((ao) => {
                    const isSelected = ao.id === activeOrder.id;
                    return (
                      <button
                        key={ao.id}
                        type="button"
                        onClick={() => setSelectedActiveOrderId(ao.id)}
                        style={{
                          padding: "3px 9px",
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          border: isSelected ? "1px solid #0f172a" : "1px solid #e2e8f0",
                          background: isSelected ? "#0f172a" : "#ffffff",
                          color: isSelected ? "#ffffff" : "#475569",
                          cursor: "pointer",
                        }}
                      >
                        #{ao.orderNumber}
                        {ao.status === "READY" ? " • Ready" : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className="pf-card-hover"
              style={{
                borderRadius: 18,
                overflow: "hidden",
                cursor: "pointer",
                border: isReady ? "1px solid #a7f3d0" : "1px solid #e2e8f0",
                background: "#ffffff",
                boxShadow: isReady
                  ? "0 12px 30px -14px rgba(16, 185, 129, 0.28)"
                  : "0 10px 26px -14px rgba(15, 23, 42, 0.1)",
              }}
              onClick={() => {
                if (onSelectOrder) onSelectOrder(activeOrder);
                else onNavigate("orders");
              }}
            >
              {/* Slim Top Accent Strip */}
              <div
                style={{
                  height: 4,
                  background: isReady
                    ? "linear-gradient(90deg, #10b981, #059669)"
                    : isPrinting
                      ? "linear-gradient(90deg, #f59e0b, #f97316)"
                      : "var(--pf-accent-gradient, linear-gradient(90deg, #2563eb, #4f46e5))",
                }}
              />

              <div className="pf-home-ticket">
                {/* Left Pane: Order Details & Connected Stepper */}
                <div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 20, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>
                          #{activeOrder.orderNumber}
                        </span>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "3px 10px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: paymentMeta.bg,
                            color: paymentMeta.color,
                            border: `1px solid ${paymentMeta.border}`,
                          }}
                        >
                          {paymentMeta.icon === "paid" ? (
                            <CheckCircle2 size={12} />
                          ) : paymentMeta.icon === "counter" ? (
                            <Banknote size={12} />
                          ) : (
                            <Clock size={12} />
                          )}
                          {paymentMeta.label}
                        </span>
                      </div>
                      <p style={{ fontSize: 12.5, color: "#64748b", margin: "5px 0 0", fontWeight: 500 }}>
                        {ORDER_STATUS_LABELS[activeOrder.status] || "In progress"} • {formatRelativeTime(activeOrder.createdAt)} •{" "}
                        {fileCount} {fileCount === 1 ? "file" : "files"} ({pageCount} {pageCount === 1 ? "pg" : "pgs"})
                      </p>
                    </div>

                    <span style={{ fontSize: 21, fontWeight: 900, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                      {formatCurrency(activeOrder.totalAmount)}
                    </span>
                  </div>

                  {/* Connected Node Stepper */}
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 4 }}>
                    {steps.map((s, idx) => {
                      const reached = activeStage >= s.num;
                      const done = activeStage > s.num || (s.num === 4 && isReady);
                      const activeColor = isReady ? "#10b981" : isPrinting ? "#f59e0b" : "#2563eb";
                      return (
                        <React.Fragment key={s.num}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 48 }}>
                            <div
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: "50%",
                                background: reached ? activeColor : "#f1f5f9",
                                border: reached ? `2px solid ${activeColor}` : "2px solid #cbd5e1",
                                color: reached ? "#ffffff" : "#94a3b8",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 10.5,
                                fontWeight: 800,
                              }}
                            >
                              {done ? <Check size={12} strokeWidth={3} /> : s.num}
                            </div>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: reached ? 700 : 500,
                                color: reached ? "#0f172a" : "#94a3b8",
                              }}
                            >
                              {s.label}
                            </span>
                          </div>
                          {idx < steps.length - 1 && (
                            <div
                              style={{
                                flex: 1,
                                height: 2,
                                marginTop: 10,
                                borderRadius: 999,
                                background: activeStage > s.num ? activeColor : "#e2e8f0",
                              }}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* Footer Link */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4, borderTop: "1px solid #f1f5f9" }}>
                    <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                      {isReady ? "Show PIN at counter for fast handover" : "Live updates refresh automatically"}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        color: isReady ? "#047857" : "var(--pf-blue-600)",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      View Details <ArrowRight size={14} />
                    </span>
                  </div>
                </div>

                {/* Right Ticket Stub: PIN Tiles (when Ready) or Live Stage Indicator */}
                <div
                  className="pf-home-ticket-stub"
                  style={{
                    background: isReady ? "linear-gradient(160deg, #ecfdf5 0%, #f0fdf4 100%)" : "#f8fafc",
                    borderColor: isReady ? "#a7f3d0" : "#e2e8f0",
                  }}
                >
                  {isReady ? (
                    <>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: "#047857",
                          textTransform: "uppercase",
                          letterSpacing: "0.08em",
                          marginBottom: 10,
                        }}
                      >
                        <KeyRound size={12} />
                        <span>Pickup PIN</span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                        {pinDigits.map((digit, i) => (
                          <div
                            key={i}
                            style={{
                              width: 40,
                              height: 48,
                              borderRadius: 11,
                              background: "#ffffff",
                              border: "1.5px solid #86efac",
                              boxShadow: "0 2px 6px rgba(16, 185, 129, 0.1)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 22,
                              fontWeight: 900,
                              fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                              color: "#0f172a",
                            }}
                          >
                            {digit}
                          </div>
                        ))}
                      </div>

                      <div style={{ fontSize: 11.5, color: "#065f46", fontWeight: 600, marginBottom: 10 }}>
                        {activeOrder.paymentStatus === "PAY_AT_COUNTER" || activeOrder.paymentMethod === "COUNTER"
                          ? `Pay ${formatCurrency(activeOrder.totalAmount)} & give PIN`
                          : "Ready at counter"}
                      </div>

                      {activeOrder.pickupCode && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyPin(e, activeOrder.id, activeOrder.pickupCode!)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "6px 12px",
                            borderRadius: 999,
                            border: "1px solid #6ee7b7",
                            background: copiedPinOrderId === activeOrder.id ? "#10b981" : "#ffffff",
                            color: copiedPinOrderId === activeOrder.id ? "#ffffff" : "#047857",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {copiedPinOrderId === activeOrder.id ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedPinOrderId === activeOrder.id ? "PIN Copied" : "Copy PIN"}</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          background: isPrinting ? "#fef3c7" : "#eff6ff",
                          border: isPrinting ? "1px solid #fde68a" : "1px solid #bfdbfe",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          marginBottom: 10,
                        }}
                      >
                        {isPrinting ? <Printer size={20} color="#d97706" /> : <Clock size={20} color="#2563eb" />}
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                        {isPrinting ? "Printing Now" : activeOrder.status === "ACCEPTED" ? "Queued to Print" : "Order Sent"}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748b", lineHeight: 1.4 }}>
                        {isPrinting
                          ? "Your 4-digit PIN will unlock once printing finishes."
                          : "Your Pickup PIN will appear here as soon as it is ready."}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Hero */}
      <div
        className="pf-glass pf-animate-in"
        style={{
          padding: activeOrder ? "24px 22px" : "36px 24px",
          marginBottom: 20,
          textAlign: "left",
          background: "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(240, 247, 255, 0.85) 100%)",
        }}
      >
        <p style={{ fontSize: 14, color: "var(--pf-text-tertiary)", margin: "0 0 6px" }}>
          {getGreeting()}, {displayName}
        </p>

        <h1
          style={{
            fontSize: activeOrder ? 24 : 30,
            fontWeight: 800,
            lineHeight: 1.15,
            margin: "0 0 10px",
            color: "var(--pf-text-primary)",
            letterSpacing: "-0.02em",
          }}
        >
          Print without
          <br />
          the queue.
        </h1>

        <p
          style={{
            fontSize: 14,
            color: "var(--pf-text-secondary)",
            lineHeight: 1.5,
            maxWidth: 340,
            margin: "0 0 20px",
          }}
        >
          Upload your documents, choose how you want them printed and collect when they&apos;re ready.
        </p>

        <div>
          <button
            className="pf-btn pf-btn-primary pf-btn-lg"
            onClick={() => onNavigate("upload")}
            style={{
              padding: "14px 28px",
              fontSize: 16,
              fontWeight: 700,
              boxShadow: "0 6px 20px rgba(37, 99, 235, 0.25)",
            }}
          >
            <Plus size={20} />
            Upload &amp; Print
          </button>
        </div>
      </div>

      {/* RECENT ORDERS */}
      <div className="pf-animate-in pf-animate-in-delay-2">
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: "var(--pf-text-tertiary)",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 10,
          }}
        >
          RECENT ORDERS
        </div>

        {recentOrders.length === 0 ? (
          <div className="pf-glass pf-empty" style={{ padding: "28px 16px", textAlign: "center" }}>
            <FileText size={24} style={{ color: "var(--pf-text-tertiary)", margin: "0 auto 8px" }} />
            <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: 0 }}>
              No completed orders yet.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="pf-glass-sm pf-card-hover"
                style={{
                  padding: "14px 16px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
                onClick={() => {
                  if (onSelectOrder) onSelectOrder(order);
                  else onNavigate("orders");
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                    #{order.orderNumber}
                  </span>
                  <span
                    className="pf-badge pf-badge-green"
                    style={{ fontSize: 11, padding: "2px 8px" }}
                  >
                    Collected
                  </span>
                </div>

                <span style={{ fontSize: 14, fontWeight: 700 }} className="pf-price">
                  {formatCurrency(order.totalAmount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
