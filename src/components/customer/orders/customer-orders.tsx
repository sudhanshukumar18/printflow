"use client";

import React, { useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/lib/types";
import type { PrintOrder, OrderStatus } from "@/lib/types";
import { FileText, Check, Clock, RotateCcw, Package, ChevronRight, X as XIcon, AlertCircle } from "lucide-react";
import { OrderDetailView } from "./order-detail-view";

type FilterTab = "all" | "active" | "completed" | "cancelled";

function StatusBadge({ status }: { status: OrderStatus }) {
  const color = ORDER_STATUS_COLORS[status];
  return (
    <span className={`pf-badge pf-badge-${color}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function CustomerOrders() {
  const { user } = useAuth();
  const { getCustomerOrders } = useOrderStore();
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const allOrders = user ? getCustomerOrders(user.id) : [];

  const filteredOrders = allOrders.filter((order) => {
    switch (activeFilter) {
      case "active":
        return !["COMPLETED", "CANCELLED"].includes(order.status);
      case "completed":
        return order.status === "COMPLETED";
      case "cancelled":
        return order.status === "CANCELLED";
      default:
        return true;
    }
  });

  if (selectedOrderId) {
    return (
      <OrderDetailView
        orderId={selectedOrderId}
        onBack={() => setSelectedOrderId(null)}
      />
    );
  }

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 16 }}>My Orders</h1>

      {/* Filter Tabs */}
      <div className="pf-tabs" style={{ marginBottom: 20 }}>
        {(["all", "active", "completed", "cancelled"] as FilterTab[]).map((tab) => (
          <button
            key={tab}
            className={`pf-tab ${activeFilter === tab ? "pf-tab-active" : ""}`}
            onClick={() => setActiveFilter(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="pf-glass pf-empty pf-animate-in">
          <div className="pf-empty-icon">
            {activeFilter === "active" ? <Package size={28} /> : <FileText size={28} />}
          </div>
          <p style={{ fontSize: 15, fontWeight: 600, color: "var(--pf-text-primary)", marginBottom: 4 }}>
            {activeFilter === "active"
              ? "No active print orders"
              : activeFilter === "cancelled"
              ? "No cancelled orders"
              : "No orders yet"}
          </p>
          <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
            {activeFilter === "active"
              ? "Upload a document whenever you're ready."
              : "Your print history will appear here."}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filteredOrders.map((order, idx) => (
            <div
              key={order.id}
              className="pf-glass-sm pf-card-hover pf-animate-in"
              style={{ padding: 16, cursor: "pointer", animationDelay: `${idx * 0.05}s` }}
              onClick={() => setSelectedOrderId(order.id)}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 15, fontWeight: 700 }}>#{order.orderNumber}</span>
                    <StatusBadge status={order.status} />
                  </div>
                  <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                    {formatRelativeTime(order.createdAt)}
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }} className="pf-price">
                    {formatCurrency(order.totalAmount)}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 6 }}>
                  {order.status === "COMPLETED" && (
                    <button
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                      onClick={(e) => { e.stopPropagation(); }}
                    >
                      <RotateCcw size={13} />
                      Order Again
                    </button>
                  )}
                </div>
                <ChevronRight size={16} style={{ color: "var(--pf-text-tertiary)" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
