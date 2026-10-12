"use client";

import React, { useMemo } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { Plus, ArrowRight, FileText, Clock, Package, CheckCircle2 } from "lucide-react";
import { formatCurrency, formatRelativeTime, getGreeting } from "@/lib/utils";
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS } from "@/lib/types";
import type { PrintOrder, OrderStatus } from "@/lib/types";

interface CustomerHomeProps {
  onNavigate: (tab: "home" | "orders" | "upload" | "profile") => void;
  onSelectOrder?: (order: PrintOrder) => void;
}

export function CustomerHome({ onNavigate, onSelectOrder }: CustomerHomeProps) {
  const { user } = useAuth();
  const { orders } = useOrderStore();

  // Find customer's orders (supports logged-in user OR guest tracking via localStorage)
  const customerOrders = useMemo(() => {
    if (typeof window === "undefined") return [];

    const guestOrderIdsRaw = localStorage.getItem("printflow_guest_orders");
    const guestOrderIds: string[] = guestOrderIdsRaw ? JSON.parse(guestOrderIdsRaw) : [];
    const guestPhone = localStorage.getItem("printflow_customer_phone");

    return orders.filter((o) => {
      if (user && o.customerId === user.id) return true;
      if (guestOrderIds.includes(o.id) || guestOrderIds.includes(o.orderId || "") || guestOrderIds.includes(o.orderNumber)) return true;
      return false;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [user, orders]);

  // Active orders are any not collected/completed or cancelled
  const activeOrders = customerOrders.filter(
    (o) => !["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"].includes(o.status)
  );

  const recentOrders = customerOrders.filter(
    (o) => ["COLLECTED", "COMPLETED"].includes(o.status)
  ).slice(0, 5);

  // Customer Name
  const savedContact = typeof window !== "undefined" ? localStorage.getItem("printflow_customer_contact") : null;
  const parsedContact = savedContact ? JSON.parse(savedContact) : null;
  const displayName = user?.fullName?.split(" ")[0] || parsedContact?.name?.split(" ")[0] || "Arjun";

  const activeOrder = activeOrders[0];

  // Determine stage in 3-step progress: Received → Printing → Ready
  const getProgressStage = (status: OrderStatus) => {
    if (status === "READY") return 3;
    if (status === "PRINTING" || status === "QUALITY_CHECK") return 2;
    return 1; // SUBMITTED, ORDER_RECEIVED, ACCEPTED
  };

  const stage = activeOrder ? getProgressStage(activeOrder.status) : 1;

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* Hero */}
      <div
        className="pf-glass pf-animate-in"
        style={{
          padding: "36px 24px",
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
            fontSize: 30,
            fontWeight: 800,
            lineHeight: 1.15,
            margin: "0 0 12px",
            color: "var(--pf-text-primary)",
            letterSpacing: "-0.02em",
          }}
        >
          Print without<br />
          the queue.
        </h1>

        <p
          style={{
            fontSize: 14,
            color: "var(--pf-text-secondary)",
            lineHeight: 1.5,
            maxWidth: 340,
            margin: "0 0 24px",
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
            Upload & Print
          </button>
        </div>
      </div>

      {/* ACTIVE ORDER CARD */}
      {activeOrder && (
        <div className="pf-animate-in pf-animate-in-delay-1" style={{ marginBottom: 24 }}>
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
            ACTIVE ORDER
          </div>

          <div
            className="pf-glass pf-card-hover"
            style={{
              padding: 20,
              cursor: "pointer",
              border: "1px solid rgba(59, 130, 246, 0.2)",
              background: "#ffffff",
            }}
            onClick={() => {
              if (onSelectOrder) onSelectOrder(activeOrder);
              else onNavigate("orders");
            }}
          >
            {/* Header: ID and Price */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
              <div>
                <span style={{ fontSize: 17, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                  #{activeOrder.orderNumber}
                </span>
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                  {formatRelativeTime(activeOrder.createdAt)}
                </p>
              </div>
              <span className="pf-price" style={{ fontSize: 18, fontWeight: 800 }}>
                {formatCurrency(activeOrder.totalAmount)}
              </span>
            </div>

            {/* Status dot */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: activeOrder.status === "READY" ? "var(--pf-success)" : "var(--pf-blue-500)",
                  display: "inline-block",
                }}
              />
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                {ORDER_STATUS_LABELS[activeOrder.status] || "Order in progress"}
              </span>
            </div>

            {/* Stepper: Received → Printing → Ready */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <div style={{ textAlign: "center", flex: 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: stage >= 1 ? 700 : 500,
                    color: stage >= 1 ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)",
                  }}
                >
                  Received
                </div>
              </div>
              <div
                style={{
                  height: 2,
                  flex: 1,
                  background: stage >= 2 ? "var(--pf-blue-500)" : "#e2e8f0",
                  margin: "0 4px",
                }}
              />
              <div style={{ textAlign: "center", flex: 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: stage >= 2 ? 700 : 500,
                    color: stage >= 2 ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)",
                  }}
                >
                  Printing
                </div>
              </div>
              <div
                style={{
                  height: 2,
                  flex: 1,
                  background: stage >= 3 ? "var(--pf-success)" : "#e2e8f0",
                  margin: "0 4px",
                }}
              />
              <div style={{ textAlign: "center", flex: 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: stage >= 3 ? 700 : 500,
                    color: stage >= 3 ? "var(--pf-success)" : "var(--pf-text-tertiary)",
                  }}
                >
                  Ready
                </div>
              </div>
            </div>

            {/* Bottom link */}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <span
                style={{
                  fontSize: 13,
                  color: "var(--pf-blue-600)",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                View Order <ArrowRight size={15} />
              </span>
            </div>
          </div>
        </div>
      )}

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
