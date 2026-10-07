"use client";

import React, { useState } from "react";
import {
  Clock, Printer, IndianRupee,
  Layers, ChevronRight, CheckCircle2,
  HardDrive, Copy, QrCode
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { OrderStatus, PrintOrder } from "@/lib/types";
import { ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from "@/lib/types";
import { OrderInspectModal } from "../queue/order-inspect-modal";
import { CounterStandeeModal } from "../settings/counter-standee-modal";

interface OwnerDashboardProps {
  onNavigate: (tab: "dashboard" | "queue" | "services" | "analytics" | "settings") => void;
}

export function OwnerDashboard({ onNavigate }: OwnerDashboardProps) {
  const { user } = useAuth();
  const { orders, getOrderItems, updateOrderStatus } = useOrderStore();
  const [inspectingOrder, setInspectingOrder] = useState<PrintOrder | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [showStandeeModal, setShowStandeeModal] = useState(false);

  // Dynamic time greeting (e.g. Good morning, Good afternoon, Good evening)
  const greeting = React.useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }, []);

  // Owner full name - reads from printflow_shop_info, user, and listens for profile updates
  const [profileName, setProfileName] = useState<string>(() => {
    try {
      const savedShop = localStorage.getItem("printflow_shop_info");
      if (savedShop) {
        const parsed = JSON.parse(savedShop);
        if (parsed.ownerName && parsed.ownerName.trim()) {
          return parsed.ownerName.trim();
        }
      }
    } catch {}

    if (user?.fullName && user.fullName.trim() && user.fullName !== "Shop Owner") {
      return user.fullName.trim();
    }

    try {
      const savedUser = localStorage.getItem("printflow_user");
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (parsed.fullName && parsed.fullName.trim() && parsed.fullName !== "Shop Owner") {
          return parsed.fullName.trim();
        }
      }
    } catch {}

    return "sudhanshu kumar";
  });

  React.useEffect(() => {
    const loadProfileName = () => {
      try {
        const savedShop = localStorage.getItem("printflow_shop_info");
        if (savedShop) {
          const parsed = JSON.parse(savedShop);
          if (parsed.ownerName && parsed.ownerName.trim()) {
            setProfileName(parsed.ownerName.trim());
            return;
          }
        }
      } catch {}

      if (user?.fullName && user.fullName.trim() && user.fullName !== "Shop Owner") {
        setProfileName(user.fullName.trim());
        return;
      }

      try {
        const savedUser = localStorage.getItem("printflow_user");
        if (savedUser) {
          const parsed = JSON.parse(savedUser);
          if (parsed.fullName && parsed.fullName.trim() && parsed.fullName !== "Shop Owner") {
            setProfileName(parsed.fullName.trim());
            return;
          }
        }
      } catch {}

      setProfileName("sudhanshu kumar");
    };

    loadProfileName();

    const handleProfileUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ ownerName?: string }>;
      if (customEvent.detail?.ownerName && customEvent.detail.ownerName.trim()) {
        setProfileName(customEvent.detail.ownerName.trim());
      } else {
        loadProfileName();
      }
    };

    window.addEventListener("printflow:profile-update", handleProfileUpdate);
    window.addEventListener("storage", loadProfileName);
    return () => {
      window.removeEventListener("printflow:profile-update", handleProfileUpdate);
      window.removeEventListener("storage", loadProfileName);
    };
  }, [user]);

  const ownerName = profileName || user?.fullName || "sudhanshu kumar";

  // Dynamic metrics from actual live orders
  const todayStr = new Date().toISOString().split("T")[0];
  const todayOrders = orders.filter((o) => o.createdAt.startsWith(todayStr));
  const revenueToday = todayOrders
    .filter((o) => o.paymentStatus === "PAID" || o.status !== "CANCELLED")
    .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const ordersTodayCount = todayOrders.length;

  const [shopSlug, setShopSlug] = useState("quickprint");

  React.useEffect(() => {
    try {
      const savedShop = localStorage.getItem("printflow_shop_info");
      if (savedShop) {
        const parsed = JSON.parse(savedShop);
        if (parsed.slug) setShopSlug(parsed.slug);
      }
    } catch {}
  }, [user]);

  const customerUrl = typeof window !== "undefined"
    ? `${window.location.origin}/?store=${shopSlug}`
    : `http://localhost:3000/?store=${shopSlug}`;

  const handleCopyLink = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(customerUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  };

  // Live order counts
  const newOrders = orders.filter((o) => o.status === "ORDER_RECEIVED");
  const printingOrders = orders.filter((o) => o.status === "PRINTING");
  const readyOrders = orders.filter((o) => o.status === "READY");
  const activeQueueCount = orders.filter((o) =>
    ["ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK"].includes(o.status)
  ).length;

  const urgentOrders = [...newOrders, ...printingOrders].slice(0, 3);

  const handleQuickAdvance = (order: PrintOrder) => {
    const transitions = ORDER_STATUS_TRANSITIONS[order.status];
    if (transitions && transitions.length > 0) {
      const next = transitions.find((s) => s !== "CANCELLED") || transitions[0];
      if (next) updateOrderStatus(order.id, next);
    }
  };

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40 }}>
      {/* Welcome Greeting Header (Matching Screenshot 2) */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: "var(--pf-text-primary, #0f172a)",
              letterSpacing: "-0.025em",
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: 0,
            }}
          >
            <span>{greeting}, {ownerName}!</span>
            <span role="img" aria-label="wave">👋</span>
          </h1>
          <p
            style={{
              fontSize: 14,
              color: "var(--pf-text-secondary, #64748b)",
              margin: "6px 0 0 0",
              fontWeight: 500,
            }}
          >
            Here&apos;s your print center overview for today
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            onClick={handleCopyLink}
            className={`pf-btn pf-btn-sm ${linkCopied ? "pf-btn-success" : "pf-btn-secondary"}`}
            style={{
              borderRadius: 100,
              padding: "9px 16px",
              background: "white",
              border: "1px solid #e2e8f0",
              fontWeight: 600,
              fontSize: 13,
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
            title="Copy customer ordering link"
          >
            {linkCopied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
            <span>{linkCopied ? "Copied Link!" : "Copy Customer Link"}</span>
          </button>

          <button
            onClick={() => setShowStandeeModal(true)}
            className="pf-btn pf-btn-primary pf-btn-sm"
            style={{
              borderRadius: 100,
              padding: "9px 20px",
              fontWeight: 700,
              fontSize: 13,
              background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
              color: "white",
              boxShadow: "0 4px 14px rgba(99, 102, 241, 0.35)",
              border: "none",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
            }}
            title="Display or print shop counter QR code standee"
          >
            <QrCode size={15} />
            <span>Counter QR Standee</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid (Matching Screenshot 2 styling: rounded pastel icon box + count) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
          marginBottom: 24,
        }}
      >
        {/* Card 1: Active in Queue */}
        <div
          onClick={() => onNavigate("queue")}
          className="pf-card-hover"
          style={{
            background: "white",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#f3e8ff",
              color: "#9333ea",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Printer size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Active in Queue
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>
              {activeQueueCount}
            </div>
          </div>
        </div>

        {/* Card 2: Today's Orders */}
        <div
          onClick={() => onNavigate("queue")}
          className="pf-card-hover"
          style={{
            background: "white",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#e0f2fe",
              color: "#0284c7",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Today&apos;s Orders
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>
              {ordersTodayCount}
            </div>
          </div>
        </div>

        {/* Card 3: Today's Revenue */}
        <div
          onClick={() => onNavigate("analytics")}
          className="pf-card-hover"
          style={{
            background: "white",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#dcfce7",
              color: "#16a34a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <IndianRupee size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Today&apos;s Revenue
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>
              {formatCurrency(revenueToday)}
            </div>
          </div>
        </div>

        {/* Card 4: Ready for Pickup */}
        <div
          onClick={() => onNavigate("queue")}
          className="pf-card-hover"
          style={{
            background: "white",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#ffedd5",
              color: "#ea580c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Ready for Pickup
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>
              {readyOrders.length}
            </div>
          </div>
        </div>
      </div>

      {/* Urgent Orders Section */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div className="pf-section-title" style={{ margin: 0 }}>
            Orders Needing Immediate Action ({urgentOrders.length})
          </div>
          <button
            onClick={() => onNavigate("queue")}
            className="pf-btn pf-btn-ghost pf-btn-sm"
            style={{ fontSize: 12 }}
          >
            View Full Queue <ChevronRight size={14} />
          </button>
        </div>

        {urgentOrders.length === 0 ? (
          <div className="pf-glass" style={{ padding: 24, textAlign: "center" }}>
            <div style={{ color: "var(--pf-success)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontWeight: 600 }}>
              <CheckCircle2 size={18} /> Queue is clear! All orders are up to date.
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {urgentOrders.map((order) => {
              const items = getOrderItems(order.id);
              const isNew = order.status === "ORDER_RECEIVED";

              return (
                <div
                  key={order.id}
                  className="pf-glass pf-card-hover"
                  style={{
                    padding: 16,
                    border: isNew ? "1.5px solid var(--pf-blue-400)" : "1px solid var(--pf-border-subtle)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: "var(--pf-radius-md)",
                        background: isNew ? "rgba(59, 130, 246, 0.1)" : "rgba(249, 115, 22, 0.1)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: isNew ? "var(--pf-blue-600)" : "var(--pf-pending)",
                      }}
                    >
                      <Printer size={20} />
                    </div>

                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontWeight: 800, fontSize: 15 }}>#{order.orderNumber}</span>
                        <span className="pf-badge pf-badge-blue" style={{ fontSize: 11 }}>
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                        <span style={{ fontSize: 13, color: "var(--pf-text-secondary)" }}>
                          • {order.customerName}
                        </span>
                      </div>

                      <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginTop: 2 }}>
                        {items.map((i) => `${i.documentName} (${i.pageCount} pgs × ${i.copies} ${i.paperSize} ${i.colorMode})`).join(", ")}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 15, color: "var(--pf-text-primary)" }}>
                      {formatCurrency(order.totalAmount)}
                    </span>

                    <button
                      onClick={() => setInspectingOrder(order)}
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                    >
                      Job Ticket
                    </button>

                    <button
                      onClick={() => handleQuickAdvance(order)}
                      className="pf-btn pf-btn-primary pf-btn-sm"
                    >
                      {isNew ? "Accept" : "Mark Ready"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Machine & Hardware Status */}
      <div>
        <div className="pf-section-title">Hardware & Station Status</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
          <div className="pf-glass" style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <HardDrive size={18} color="var(--pf-blue-600)" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>LaserJet Enterprise (B&W)</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 11 }}>Online</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
              Paper Tray 1 (A4): 85% • Black Toner: 92%
            </div>
            <div className="pf-progress">
              <div className="pf-progress-bar" style={{ width: "92%" }} />
            </div>
          </div>

          <div className="pf-glass" style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <HardDrive size={18} color="var(--pf-aqua-500)" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>Canon Color Pro (A4/A3)</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 11 }}>Online</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
              Paper Tray 2 (A3): 60% • CMYK Cartridges: 74%
            </div>
            <div className="pf-progress">
              <div className="pf-progress-bar" style={{ width: "74%" }} />
            </div>
          </div>

          <div className="pf-glass" style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Layers size={18} color="var(--pf-warning)" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>Heavy Spiral & Lamination</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 11 }}>Ready</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
              Coil stock: 240 units • Thermal pouches: 180 units
            </div>
            <div className="pf-progress">
              <div className="pf-progress-bar" style={{ width: "88%" }} />
            </div>
          </div>
        </div>
      </div>

      {/* Inspect Modal */}
      {inspectingOrder && (
        <OrderInspectModal
          order={inspectingOrder}
          items={getOrderItems(inspectingOrder.id)}
          onClose={() => setInspectingOrder(null)}
          onUpdateStatus={updateOrderStatus}
        />
      )}

      {/* Counter Standee QR Modal */}
      {showStandeeModal && (
        <CounterStandeeModal
          customerUrl={customerUrl}
          shopSlug={shopSlug}
          onClose={() => setShowStandeeModal(false)}
        />
      )}
    </div>
  );
}
