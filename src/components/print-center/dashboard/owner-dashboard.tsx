"use client";

import React, { useState } from "react";
import {
  Clock, Printer, IndianRupee,
  Layers, ChevronRight, CheckCircle2,
  HardDrive, Copy, QrCode, FileText, Banknote, Check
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

  // Force re-render on order events
  const [, setOrderRefreshTick] = useState(0);
  React.useEffect(() => {
    const handleOrderPlaced = () => {
      setOrderRefreshTick((t) => t + 1);
    };
    window.addEventListener("printflow:order-placed", handleOrderPlaced);
    return () => window.removeEventListener("printflow:order-placed", handleOrderPlaced);
  }, []);

  // Dynamic metrics from actual live orders in local calendar day
  const isToday = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      const now = new Date();
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    } catch {
      return false;
    }
  };
  const todayOrders = orders.filter((o) => isToday(o.createdAt));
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
  const newOrders = orders.filter((o) =>
    ["ORDER_RECEIVED", "SUBMITTED", "PAYMENT_PENDING"].includes(o.status)
  );
  const printingOrders = orders.filter((o) => o.status === "PRINTING");
  const readyOrders = orders.filter((o) => o.status === "READY");
  const activeQueueCount = orders.filter((o) =>
    ["SUBMITTED", "ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK"].includes(o.status)
  ).length;

  const urgentOrders = [...newOrders, ...printingOrders].slice(0, 4);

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
              fontSize: 32,
              fontWeight: 800,
              color: "var(--pf-text-primary, #0f172a)",
              letterSpacing: "-0.025em",
              display: "flex",
              alignItems: "center",
              gap: 10,
              margin: 0,
            }}
          >
            <span>{greeting}, {ownerName}!</span>
            <span role="img" aria-label="wave">👋</span>
          </h1>
          <p
            style={{
              fontSize: 15,
              color: "var(--pf-text-secondary, #64748b)",
              margin: "6px 0 0 0",
              fontWeight: 500,
            }}
          >
            Here&apos;s your print center overview for today
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={handleCopyLink}
            className={`pf-btn ${linkCopied ? "pf-btn-success" : "pf-btn-secondary"}`}
            style={{
              borderRadius: 100,
              padding: "10px 20px",
              background: "white",
              border: "1px solid #e2e8f0",
              fontWeight: 600,
              fontSize: 13.5,
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
            }}
            title="Copy customer ordering link"
          >
            {linkCopied ? <CheckCircle2 size={16} /> : <Copy size={16} />}
            <span>{linkCopied ? "Copied Link!" : "Copy Customer Link"}</span>
          </button>

          <button
            onClick={() => setShowStandeeModal(true)}
            className="pf-btn pf-btn-primary"
            style={{
              borderRadius: 100,
              padding: "10px 22px",
              fontWeight: 700,
              fontSize: 13.5,
              background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
              color: "white",
              boxShadow: "0 4px 14px rgba(99, 102, 241, 0.35)",
              border: "none",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
            title="Display or print shop counter QR code standee"
          >
            <QrCode size={16} />
            <span>Counter QR Standee</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
          gap: 20,
          marginBottom: 32,
        }}
      >
        {/* Card 1: Active in Queue */}
        <div
          onClick={() => onNavigate("queue")}
          className="pf-card-hover"
          style={{
            background: "white",
            borderRadius: 18,
            padding: "22px 24px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 2px 8px -2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.03)",
            display: "flex",
            alignItems: "center",
            gap: 18,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: "#f3e8ff",
              color: "#9333ea",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Printer size={26} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Active in Queue
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>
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
            borderRadius: 18,
            padding: "22px 24px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 2px 8px -2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.03)",
            display: "flex",
            alignItems: "center",
            gap: 18,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: "#e0f2fe",
              color: "#0284c7",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Clock size={26} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Today&apos;s Orders
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>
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
            borderRadius: 18,
            padding: "22px 24px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 2px 8px -2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.03)",
            display: "flex",
            alignItems: "center",
            gap: 18,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: "#dcfce7",
              color: "#16a34a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <IndianRupee size={26} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Today&apos;s Revenue
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>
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
            borderRadius: 18,
            padding: "22px 24px",
            border: "1px solid #f1f5f9",
            boxShadow: "0 2px 8px -2px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.03)",
            display: "flex",
            alignItems: "center",
            gap: 18,
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: "#ffedd5",
              color: "#ea580c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={26} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
              Ready for Pickup
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>
              {readyOrders.length}
            </div>
          </div>
        </div>
      </div>

      {/* Urgent Orders Section */}
      <div style={{ marginBottom: 32 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div className="pf-section-title" style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
            Orders Needing Immediate Action ({urgentOrders.length})
          </div>
          <button
            onClick={() => onNavigate("queue")}
            className="pf-btn pf-btn-ghost pf-btn-sm"
            style={{ fontSize: 13, fontWeight: 600 }}
          >
            View Full Queue <ChevronRight size={15} />
          </button>
        </div>

        {urgentOrders.length === 0 ? (
          <div className="pf-glass" style={{ padding: "30px 24px", textAlign: "center", borderRadius: 16 }}>
            <div style={{ color: "var(--pf-success)", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontWeight: 700, fontSize: 15 }}>
              <CheckCircle2 size={20} /> Queue is clear! All orders are up to date.
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
            {urgentOrders.map((order) => {
              const items = getOrderItems(order.id);
              const fallbackFiles =
                items.length === 0 && order.files?.length
                  ? order.files.map((f, idx) => ({
                      id: f.fileId || `${order.id}_file_${idx}`,
                      documentName: f.fileName,
                      pageCount: f.pageCount || 1,
                      copies: order.printSettings?.copies || 1,
                      paperSize: order.printSettings?.paperSize || "A4",
                      colorMode: order.printSettings?.colorMode || "BW",
                      sides: order.printSettings?.sides || "SINGLE",
                    }))
                  : items;
              const isNew = ["ORDER_RECEIVED", "SUBMITTED", "PAYMENT_PENDING"].includes(order.status);
              const totalPages = order.totalPages || fallbackFiles.reduce((sum, i) => sum + (i.pageCount || 1), 0) || 1;
              const firstItem = fallbackFiles[0];
              const copies = firstItem?.copies || order.printSettings?.copies || 1;
              const paperSize = firstItem?.paperSize || order.printSettings?.paperSize || "A4";
              const colorMode = firstItem?.colorMode || order.printSettings?.colorMode || "BW";
              const sides = firstItem?.sides || order.printSettings?.sides || "SINGLE";

              return (
                <div
                  key={order.id}
                  className="pf-glass pf-card-hover"
                  style={{
                    padding: "20px",
                    borderRadius: 18,
                    border: isNew ? "1.5px solid var(--pf-blue-400)" : "1px solid var(--pf-border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    background: "#ffffff",
                    boxShadow: isNew ? "0 4px 18px rgba(59, 130, 246, 0.08)" : "var(--pf-shadow-sm)",
                  }}
                >
                  {/* Header: #PF1971 • Time elapsed */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 900, fontSize: 17, color: "var(--pf-text-primary)" }}>
                        #{order.orderNumber}
                      </span>
                      <span className={`pf-badge ${isNew ? "pf-badge-blue" : "pf-badge-orange"}`} style={{ fontSize: 11 }}>
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                      {formatRelativeTime(order.createdAt)}
                    </span>
                  </div>

                  {/* Customer Info */}
                  <div style={{ fontSize: 13, color: "var(--pf-text-secondary)" }}>
                    <strong style={{ color: "var(--pf-text-primary)" }}>{order.customerName || "Customer"}</strong>
                    {order.customerPhone ? ` · ${order.customerPhone}` : ""}
                  </div>

                  {/* Files Section (Screen 17) */}
                  <div style={{ background: "#f8fafc", borderRadius: 12, padding: "10px 12px", border: "1px solid #e2e8f0" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {fallbackFiles.map((item, idx) => (
                        <div key={item.id || idx} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5 }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, color: "var(--pf-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "70%" }}>
                            <FileText size={14} color="var(--pf-blue-600)" style={{ flexShrink: 0 }} />
                            {item.documentName}
                          </span>
                          <span style={{ color: "var(--pf-text-secondary)", fontWeight: 600, flexShrink: 0 }}>
                            {item.pageCount || 1} {(item.pageCount || 1) === 1 ? "page" : "pages"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Specs & Pricing Line */}
                  <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)", lineHeight: 1.4 }}>
                    {totalPages} {totalPages === 1 ? "page" : "pages"} · {paperSize} · {colorMode === "COLOR" ? "Color" : "B&W"} · {sides === "DOUBLE" ? "Double-sided" : "Single-sided"} · {copies} {copies === 1 ? "copy" : "copies"}
                  </div>

                  {/* Price & Payment Badge */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 900, fontSize: 17, color: "var(--pf-text-primary)" }}>
                        {formatCurrency(order.totalAmount)}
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
                    </div>
                  </div>

                  {/* Customer Note if present */}
                  {order.customerNotes && (
                    <div style={{ fontSize: 12, color: "#475569", background: "#f1f5f9", padding: "6px 10px", borderRadius: 8, fontStyle: "italic" }}>
                      Note: &ldquo;{order.customerNotes}&rdquo;
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: "auto", paddingTop: 8 }}>
                    <button
                      onClick={() => setInspectingOrder(order)}
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                      style={{ flex: 1, fontWeight: 700 }}
                    >
                      View Order
                    </button>

                    <button
                      onClick={() => handleQuickAdvance(order)}
                      className="pf-btn pf-btn-primary pf-btn-sm"
                      style={{ flex: 1, fontWeight: 800 }}
                    >
                      {isNew ? (
                        <>
                          <Check size={14} /> Accept
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={14} /> Mark Ready
                        </>
                      )}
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
        <div className="pf-section-title" style={{ fontSize: 14, fontWeight: 700, marginBottom: 14 }}>
          Hardware & Station Status
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
          <div className="pf-glass" style={{ padding: "22px 24px", borderRadius: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <HardDrive size={20} color="var(--pf-blue-600)" />
                <span style={{ fontWeight: 700, fontSize: 15 }}>LaserJet Enterprise (B&W)</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 12 }}>Online</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", marginBottom: 10 }}>
              Paper Tray 1 (A4): 85% • Black Toner: 92%
            </div>
            <div className="pf-progress" style={{ height: 7, borderRadius: 6 }}>
              <div className="pf-progress-bar" style={{ width: "92%" }} />
            </div>
          </div>

          <div className="pf-glass" style={{ padding: "22px 24px", borderRadius: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <HardDrive size={20} color="var(--pf-aqua-500)" />
                <span style={{ fontWeight: 700, fontSize: 15 }}>Canon Color Pro (A4/A3)</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 12 }}>Online</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", marginBottom: 10 }}>
              Paper Tray 2 (A3): 60% • CMYK Cartridges: 74%
            </div>
            <div className="pf-progress" style={{ height: 7, borderRadius: 6 }}>
              <div className="pf-progress-bar" style={{ width: "74%" }} />
            </div>
          </div>

          <div className="pf-glass" style={{ padding: "22px 24px", borderRadius: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Layers size={20} color="var(--pf-warning)" />
                <span style={{ fontWeight: 700, fontSize: 15 }}>Heavy Spiral & Lamination</span>
              </div>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 12 }}>Ready</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", marginBottom: 10 }}>
              Coil stock: 240 units • Thermal pouches: 180 units
            </div>
            <div className="pf-progress" style={{ height: 7, borderRadius: 6 }}>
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
