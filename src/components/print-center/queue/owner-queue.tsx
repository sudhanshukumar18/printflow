"use client";

import React, { useState, useMemo } from "react";
import {
  Search, Printer, CheckCircle2, Clock, Eye,
  ArrowRight, Check, XCircle, FileText, Filter, Banknote
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { OrderStatus, PrintOrder } from "@/lib/types";
import { ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from "@/lib/types";
import { OrderInspectModal } from "./order-inspect-modal";

type QueueTab = "ALL" | "ORDER_RECEIVED" | "ACCEPTED" | "PRINTING" | "READY" | "COMPLETED";

interface OwnerQueueProps {
  onSelectOrder?: (orderId: string) => void;
}

export function OwnerQueue({ onSelectOrder }: OwnerQueueProps) {
  const { orders, getOrderItems, updateOrderStatus, updatePaymentStatus } = useOrderStore();
  const { isReadOnly, checkCanMutate } = useSubscription();
  const [activeTab, setActiveTab] = useState<QueueTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectingOrder, setInspectingOrder] = useState<PrintOrder | null>(null);

  // Filter orders
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Tab filter
      if (activeTab === "ORDER_RECEIVED" && !["ORDER_RECEIVED", "SUBMITTED"].includes(order.status)) return false;
      if (activeTab === "ACCEPTED" && order.status !== "ACCEPTED") return false;
      if (activeTab === "PRINTING" && order.status !== "PRINTING") return false;
      if (activeTab === "READY" && !["QUALITY_CHECK", "READY"].includes(order.status)) return false;
      if (activeTab === "COMPLETED" && order.status !== "COMPLETED") return false;

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesNumber = order.orderNumber.toLowerCase().includes(query);
        const matchesCustomer = order.customerName?.toLowerCase().includes(query);
        const items = getOrderItems(order.id);
        const matchesDoc = items.some((i) => i.documentName.toLowerCase().includes(query));
        return matchesNumber || matchesCustomer || matchesDoc;
      }

      return true;
    });
  }, [orders, activeTab, searchQuery, getOrderItems]);

  // Tab counts
  const counts = useMemo(() => {
    return {
      ALL: orders.length,
      ORDER_RECEIVED: orders.filter((o) => ["ORDER_RECEIVED", "SUBMITTED"].includes(o.status)).length,
      ACCEPTED: orders.filter((o) => o.status === "ACCEPTED").length,
      PRINTING: orders.filter((o) => o.status === "PRINTING").length,
      READY: orders.filter((o) => ["QUALITY_CHECK", "READY"].includes(o.status)).length,
      COMPLETED: orders.filter((o) => o.status === "COMPLETED").length,
    };
  }, [orders]);

  const handleQuickAdvance = (order: PrintOrder) => {
    if (!checkCanMutate("Advancing order status")) return;
    if (order.status === "ORDER_RECEIVED" || order.status === "SUBMITTED") {
      updateOrderStatus(order.id, "ACCEPTED");
      return;
    }
    const transitions = ORDER_STATUS_TRANSITIONS[order.status];
    if (transitions && transitions.length > 0) {
      // Pick first non-cancelled status
      const nextStatus = transitions.find((s) => s !== "CANCELLED") || transitions[0];
      if (nextStatus) {
        updateOrderStatus(order.id, nextStatus);
      }
    }
  };

  const getQuickActionLabel = (status: OrderStatus) => {
    switch (status) {
      case "SUBMITTED":
      case "ORDER_RECEIVED":
        return { label: "Accept Order", icon: Check, variant: "pf-btn-primary" };
      case "ACCEPTED":
        return { label: "Start Printing", icon: Printer, variant: "pf-btn-primary" };
      case "PRINTING":
        return { label: "Mark as Ready", icon: CheckCircle2, variant: "pf-btn-success" };
      case "QUALITY_CHECK":
        return { label: "Ready for Pickup", icon: CheckCircle2, variant: "pf-btn-success" };
      case "READY":
        return { label: "Mark Picked Up", icon: Check, variant: "pf-btn-secondary" };
      default:
        return null;
    }
  };

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40 }}>
      {/* Header & Search */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div>
            <h1 style={{ fontSize: 32, fontWeight: 900, color: "var(--pf-text-primary)", letterSpacing: "-0.02em", margin: "0 0 6px 0" }}>
              Print Queue
            </h1>
            <p style={{ fontSize: 15, color: "var(--pf-text-tertiary)", margin: 0 }}>
              Manage active print jobs and customer pickups in real time
            </p>
          </div>
        </div>

        {/* Search Input */}
        <div style={{ position: "relative" }}>
          <Search
            size={18}
            style={{
              position: "absolute",
              left: 14,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--pf-text-tertiary)",
            }}
          />
          <input
            type="text"
            className="pf-input"
            style={{ paddingLeft: 42 }}
            placeholder="Search by order #, customer, or file name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="pf-btn pf-btn-ghost pf-btn-icon"
              style={{
                position: "absolute",
                right: 6,
                top: "50%",
                transform: "translateY(-50%)",
                minHeight: 32,
                minWidth: 32,
                padding: 4,
              }}
            >
              <XCircle size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Tabs Slider */}
      <div
        className="pf-tabs"
        style={{
          marginBottom: 20,
          overflowX: "auto",
          whiteSpace: "nowrap",
          padding: 4,
        }}
      >
        <button
          className={`pf-tab ${activeTab === "ALL" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("ALL")}
        >
          All ({counts.ALL})
        </button>
        <button
          className={`pf-tab ${activeTab === "ORDER_RECEIVED" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("ORDER_RECEIVED")}
        >
          Waiting for Shop ({counts.ORDER_RECEIVED})
        </button>
        <button
          className={`pf-tab ${activeTab === "ACCEPTED" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("ACCEPTED")}
        >
          Accepted ({counts.ACCEPTED})
        </button>
        <button
          className={`pf-tab ${activeTab === "PRINTING" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("PRINTING")}
        >
          Printing ({counts.PRINTING})
        </button>
        <button
          className={`pf-tab ${activeTab === "READY" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("READY")}
        >
          Ready ({counts.READY})
        </button>
        <button
          className={`pf-tab ${activeTab === "COMPLETED" ? "pf-tab-active" : ""}`}
          onClick={() => setActiveTab("COMPLETED")}
        >
          Done ({counts.COMPLETED})
        </button>
      </div>

      {/* Queue Cards List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {filteredOrders.length === 0 ? (
          <div className="pf-empty pf-glass" style={{ padding: 48 }}>
            <div className="pf-empty-icon">
              <Printer size={28} />
            </div>
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              No orders found
            </h3>
            <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
              {searchQuery ? "Try refining your search terms" : "There are currently no orders in this queue state"}
            </p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const items = getOrderItems(order.id);
            const quickAction = getQuickActionLabel(order.status);
            const isUrgent = order.status === "ORDER_RECEIVED";

            return (
              <div
                key={order.id}
                className={`pf-queue-card ${isUrgent ? "pf-queue-card-next" : ""}`}
                style={{
                  background: "white",
                  borderRadius: "var(--pf-radius-lg)",
                  padding: 18,
                  border: isUrgent ? "1.5px solid var(--pf-blue-400)" : "1px solid var(--pf-border-subtle)",
                  boxShadow: isUrgent ? "0 4px 18px rgba(59, 130, 246, 0.12)" : "var(--pf-shadow-sm)",
                }}
              >
                {/* Top Row: Order # & Status Badge */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 16, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                      #{order.orderNumber}
                    </span>
                    <span
                      className={`pf-badge ${
                        order.status === "READY" || order.status === "COMPLETED"
                          ? "pf-badge-green"
                          : order.status === "PRINTING"
                          ? "pf-badge-orange"
                          : order.status === "ORDER_RECEIVED"
                          ? "pf-badge-blue"
                          : "pf-badge-yellow"
                      }`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                    {order.paymentStatus === "PAID" ? (
                      <span className="pf-badge pf-badge-green" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <CheckCircle2 size={11} /> ✓ PAID
                      </span>
                    ) : order.paymentStatus === "PAID_AT_COUNTER" ? (
                      <span className="pf-badge pf-badge-green" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <CheckCircle2 size={11} /> ✓ PAID AT COUNTER
                      </span>
                    ) : order.paymentStatus === "PAY_AT_COUNTER" ? (
                      <span className="pf-badge pf-badge-blue" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <Banknote size={11} /> PAY AT COUNTER
                      </span>
                    ) : (
                      <span className="pf-badge pf-badge-yellow" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <Clock size={11} /> PENDING VERIFICATION
                      </span>
                    )}
                    {isUrgent && (
                      <span className="pf-badge pf-badge-red" style={{ fontSize: 10, animation: "timelinePulse 2s infinite" }}>
                        Action Required
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                    <Clock size={13} />
                    {formatRelativeTime(order.createdAt)}
                  </div>
                </div>

                {/* Customer and Document Details */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                      {order.customerName || "Customer"}
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                      {formatCurrency(order.totalAmount)}
                    </span>
                  </div>

                  {items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      style={{
                        padding: "8px 12px",
                        background: "#f8fafc",
                        borderRadius: "var(--pf-radius-sm)",
                        marginTop: 6,
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <FileText size={15} color="var(--pf-blue-600)" />
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{item.documentName}</span>
                        </div>
                        <span style={{ fontSize: 12, color: "var(--pf-text-secondary)" }}>
                          {item.pageCount} pages × {item.copies} {item.copies > 1 ? "copies" : "copy"}
                        </span>
                      </div>

                      {/* Specs Chips */}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        <span style={{ fontSize: 11, padding: "2px 8px", background: "white", borderRadius: 4, border: "1px solid #cbd5e1", fontWeight: 600 }}>
                          {item.paperSize}
                        </span>
                        <span style={{ fontSize: 11, padding: "2px 8px", background: "white", borderRadius: 4, border: "1px solid #cbd5e1", fontWeight: 600, color: item.colorMode === "COLOR" ? "#0284c7" : "inherit" }}>
                          {item.colorMode === "COLOR" ? "Color" : "B&W"}
                        </span>
                        <span style={{ fontSize: 11, padding: "2px 8px", background: "white", borderRadius: 4, border: "1px solid #cbd5e1" }}>
                          {item.sides === "DOUBLE" ? "Double-sided" : "Single-sided"}
                        </span>
                        {item.services?.map((svc, sIdx) => (
                          <span key={sIdx} style={{ fontSize: 11, padding: "2px 8px", background: "rgba(59, 130, 246, 0.1)", borderRadius: 4, color: "var(--pf-blue-700)", fontWeight: 600 }}>
                            {svc.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bottom Actions Row */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingTop: 12,
                    borderTop: "1px solid var(--pf-border-subtle)",
                    gap: 10,
                  }}
                >
                  <button
                    onClick={() => setInspectingOrder(order)}
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                    style={{ flex: "0 0 auto" }}
                  >
                    <Eye size={15} /> View Job Ticket
                  </button>

                  {quickAction && (
                    <button
                      onClick={() => handleQuickAdvance(order)}
                      className={`pf-btn ${quickAction.variant} pf-btn-sm`}
                      style={{ flex: 1 }}
                    >
                      <quickAction.icon size={15} />
                      {quickAction.label}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inspect Modal */}
      {inspectingOrder && (
        <OrderInspectModal
          order={inspectingOrder}
          items={getOrderItems(inspectingOrder.id)}
          onClose={() => setInspectingOrder(null)}
          onUpdateStatus={(orderId, status) => {
            if (!checkCanMutate("Updating order status")) return;
            updateOrderStatus(orderId, status);
          }}
          isReadOnly={isReadOnly}
        />
      )}
    </div>
  );
}
