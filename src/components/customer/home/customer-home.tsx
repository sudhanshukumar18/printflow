"use client";

import React from "react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { Upload, ArrowRight, FileText, Clock, Package } from "lucide-react";
import { formatCurrency, formatRelativeTime, getGreeting } from "@/lib/utils";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/lib/types";
import type { PrintOrder } from "@/lib/types";

interface CustomerHomeProps {
  onNavigate: (tab: "home" | "orders" | "upload" | "profile") => void;
}

function StatusBadge({ status }: { status: PrintOrder["status"] }) {
  const color = ORDER_STATUS_COLORS[status];
  return (
    <span className={`pf-badge pf-badge-${color}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function CustomerHome({ onNavigate }: CustomerHomeProps) {
  const { user } = useAuth();
  const { getCustomerOrders } = useOrderStore();

  const orders = user ? getCustomerOrders(user.id) : [];
  const activeOrders = orders.filter(
    (o) => !["COMPLETED", "CANCELLED"].includes(o.status)
  );
  const recentOrders = orders.slice(0, 5);

  const firstName = user?.fullName?.split(" ")[0] || "there";

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* Hero */}
      <div className="pf-glass pf-animate-in" style={{ padding: "32px 24px", marginBottom: 20, textAlign: "center" }}>
        <p style={{ fontSize: 14, color: "var(--pf-text-tertiary)", marginBottom: 4 }}>
          {getGreeting()}, {firstName}
        </p>
        <h1 style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.2, marginBottom: 10 }}>
          Print without<br />
          <span className="pf-gradient-text">the queue.</span>
        </h1>
        <p style={{ fontSize: 14, color: "var(--pf-text-secondary)", lineHeight: 1.5, maxWidth: 320, margin: "0 auto 24px" }}>
          Upload your document, choose how you want it printed, pay online, and collect it when it&apos;s ready.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button
            className="pf-btn pf-btn-primary pf-btn-lg"
            onClick={() => onNavigate("upload")}
          >
            <Upload size={18} />
            Upload & Print
          </button>
          <button
            className="pf-btn pf-btn-secondary pf-btn-lg"
            onClick={() => onNavigate("orders")}
          >
            My Orders
          </button>
        </div>
      </div>

      {/* Active Order Card */}
      {activeOrders.length > 0 && (
        <div className="pf-animate-in pf-animate-in-delay-1">
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
            <Package size={18} style={{ color: "var(--pf-blue-500)" }} />
            Active Order
          </h2>
          <div
            className="pf-glass pf-card-hover"
            style={{ padding: 18, marginBottom: 20, cursor: "pointer" }}
            onClick={() => onNavigate("orders")}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <span style={{ fontSize: 15, fontWeight: 700 }}>
                  #{activeOrders[0].orderNumber}
                </span>
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginTop: 2 }}>
                  {formatRelativeTime(activeOrders[0].createdAt)}
                </p>
              </div>
              <StatusBadge status={activeOrders[0].status} />
            </div>

            {/* Mini Timeline */}
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 12 }}>
              {(["ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK", "READY", "COMPLETED"] as const).map((step, idx) => {
                const statuses: PrintOrder["status"][] = ["ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK", "READY", "COMPLETED"];
                const currentIdx = statuses.indexOf(activeOrders[0].status);
                const isDone = idx <= currentIdx;
                const isCurrent = idx === currentIdx;

                return (
                  <React.Fragment key={step}>
                    <div style={{
                      width: isCurrent ? 12 : 8,
                      height: isCurrent ? 12 : 8,
                      borderRadius: "50%",
                      background: isDone
                        ? isCurrent
                          ? "var(--pf-blue-500)"
                          : "var(--pf-success)"
                        : "#e2e8f0",
                      flexShrink: 0,
                      transition: "all 300ms",
                      boxShadow: isCurrent ? "0 0 0 3px rgba(59, 130, 246, 0.2)" : "none",
                    }} />
                    {idx < 5 && (
                      <div style={{
                        flex: 1, height: 2,
                        background: idx < currentIdx ? "var(--pf-success)" : "#e2e8f0",
                        borderRadius: 1,
                      }} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 16, fontWeight: 700 }} className="pf-price">
                {formatCurrency(activeOrders[0].totalAmount)}
              </span>
              <span style={{ fontSize: 12, color: "var(--pf-blue-500)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                View Details <ArrowRight size={14} />
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Recent Orders */}
      <div className="pf-animate-in pf-animate-in-delay-2">
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
          <Clock size={18} style={{ color: "var(--pf-text-tertiary)" }} />
          Recent Orders
        </h2>

        {recentOrders.length === 0 ? (
          <div className="pf-glass pf-empty">
            <div className="pf-empty-icon">
              <FileText size={28} />
            </div>
            <p style={{ fontSize: 15, fontWeight: 600, color: "var(--pf-text-primary)", marginBottom: 4 }}>
              No orders yet
            </p>
            <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
              Your print history will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="pf-glass-sm pf-card-hover"
                style={{ padding: 14, cursor: "pointer" }}
                onClick={() => onNavigate("orders")}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>#{order.orderNumber}</span>
                      <StatusBadge status={order.status} />
                    </div>
                    <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                      {formatRelativeTime(order.createdAt)}
                    </p>
                  </div>
                  <span style={{ fontSize: 15, fontWeight: 700 }} className="pf-price">
                    {formatCurrency(order.totalAmount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
