"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Search,
  CheckCircle2,
  Banknote,
  Clock,
  Check,
  FileText,
  ArrowRight,
  X,
  Eye,
  EyeOff,
  PackageCheck,
  ShieldCheck,
  History,
  Phone,
  MessageSquare,
  AlertTriangle,
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/utils";
import type { PrintOrder } from "@/lib/types";
import { ORDER_STATUS_LABELS } from "@/lib/types";

export function OwnerPickupScreen() {
  const { orders, getOrderItems, updateOrderStatus, updatePaymentStatus } = useOrderStore();
  const { isReadOnly, checkCanMutate } = useSubscription();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [codeInputValue, setCodeInputValue] = useState("");
  const [revealCode, setRevealCode] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [collectedOrderSnapshot, setCollectedOrderSnapshot] = useState<PrintOrder | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!lockoutUntil) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockoutUntil) {
        setLockoutUntil(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutUntil]);

  const isLockedOut = lockoutUntil !== null && nowMs < lockoutUntil;
  const remainingSeconds = lockoutUntil ? Math.max(0, Math.ceil((lockoutUntil - nowMs) / 1000)) : 0;

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  // Ready orders sorted oldest-ready first (FIFO)
  const readyOrders = useMemo(() => {
    return orders
      .filter((o) => o.status === "READY")
      .sort(
        (a, b) =>
          new Date(a.readyAt || a.createdAt).getTime() -
          new Date(b.readyAt || b.createdAt).getTime()
      );
  }, [orders]);

  // Collected orders today (most recent first)
  const collectedTodayOrders = useMemo(() => {
    const todayDateStr = new Date().toDateString();
    return orders
      .filter((o) => {
        if (o.status !== "COLLECTED" && o.status !== "COMPLETED") return false;
        const ts = o.collectedAt || o.completedAt || o.createdAt;
        return Boolean(ts && new Date(ts).toDateString() === todayDateStr);
      })
      .sort(
        (a, b) =>
          new Date(b.collectedAt || b.completedAt || b.createdAt).getTime() -
          new Date(a.collectedAt || a.completedAt || a.createdAt).getTime()
      );
  }, [orders]);

  // Top 3 KPI metrics
  const kpiMetrics = useMemo(() => {
    const dueOrders = readyOrders.filter(
      (o) =>
        o.paymentStatus === "PAY_AT_COUNTER" ||
        o.paymentMethod === "COUNTER" ||
        o.paymentStatus === "PENDING"
    );
    const dueTotal = dueOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const collectedTodayTotal = collectedTodayOrders.reduce(
      (sum, o) => sum + (o.totalAmount || 0),
      0
    );
    return {
      readyCount: readyOrders.length,
      dueCount: dueOrders.length,
      dueTotal,
      collectedTodayCount: collectedTodayOrders.length,
      collectedTodayTotal,
    };
  }, [readyOrders, collectedTodayOrders]);

  const handleSelectOrder = (order: PrintOrder) => {
    setSelectedOrderId(order.id);
    setSearchQuery(order.orderNumber);
    setCollectedOrderSnapshot(null);
    setVerifyError("");
    setCodeInputValue("");
    setRevealCode(false);
  };

  const handleClearLookup = useCallback(() => {
    setSearchQuery("");
    setSelectedOrderId(null);
    setCollectedOrderSnapshot(null);
    setVerifyError("");
    setCodeInputValue("");
    setRevealCode(false);
  }, []);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setCollectedOrderSnapshot(null);
    setVerifyError("");
    setCodeInputValue("");

    const raw = query.trim();
    if (!raw) {
      setSelectedOrderId(null);
      return;
    }

    // Support QR payloads like PRINTFLOW:PF1971:3050
    let normalized = raw.toUpperCase().replace("#", "");
    let extractedPin = "";
    if (normalized.startsWith("PRINTFLOW:")) {
      const parts = normalized.split(":");
      normalized = parts[1] || normalized;
      extractedPin = parts[2] || "";
    }

    const found = orders.find(
      (o) =>
        o.orderNumber.toUpperCase() === normalized ||
        o.orderNumber.toUpperCase() === `PF${normalized}` ||
        o.id.toUpperCase() === normalized ||
        (o.pickupCode && o.pickupCode === normalized) ||
        (o.customerPhone && o.customerPhone.replace(/\D/g, "").includes(normalized.replace(/\D/g, "")) && normalized.replace(/\D/g, "").length >= 4) ||
        (o.customerName && o.customerName.toUpperCase().includes(normalized))
    );

    setSelectedOrderId(found ? found.id : null);
    if (found && extractedPin && /^\d{4}$/.test(extractedPin)) {
      setCodeInputValue(extractedPin);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (selectedOrderId || searchQuery)) {
        handleClearLookup();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedOrderId, searchQuery, handleClearLookup]);

  const handleMarkCollected = () => {
    if (!selectedOrder) return;
    if (!checkCanMutate("Completing counter pickup")) return;

    if (isLockedOut) {
      setVerifyError(`Too many incorrect code attempts. Locked for ${remainingSeconds}s.`);
      return;
    }

    if (codeInputValue.trim() && selectedOrder.pickupCode) {
      if (codeInputValue.trim() !== selectedOrder.pickupCode) {
        const nextFailed = failedAttempts + 1;
        setFailedAttempts(nextFailed);
        if (nextFailed >= 3) {
          const until = Date.now() + 60000;
          setNowMs(Date.now());
          setLockoutUntil(until);
          setVerifyError("Security Alert: 3 incorrect pickup code attempts. Locked for 60 seconds.");
        } else {
          setVerifyError(`Pickup code does not match (${3 - nextFailed} attempts remaining).`);
        }
        return;
      }
    }

    setFailedAttempts(0);
    setLockoutUntil(null);

    if (selectedOrder.paymentStatus === "PAY_AT_COUNTER" || selectedOrder.paymentMethod === "COUNTER") {
      updatePaymentStatus(selectedOrder.id, "PAID_AT_COUNTER", {
        verifiedBy: "Counter Staff",
      });
    } else if (selectedOrder.paymentStatus === "PENDING") {
      updatePaymentStatus(selectedOrder.id, "PAID", {
        verifiedBy: "Counter Staff",
      });
    }

    updateOrderStatus(selectedOrder.id, "COLLECTED");
    setCollectedOrderSnapshot(selectedOrder);
    setVerifyError("");
  };

  const getFilesSummary = (order: PrintOrder) => {
    const items = getOrderItems(order.id);
    if (items.length > 0) {
      return items.map((item, idx) => ({
        id: item.id || `${order.id}_item_${idx}`,
        name: item.documentName,
        pages: item.pageCount || 1,
        copies: item.copies || 1,
        paperSize: item.paperSize,
        colorMode: item.colorMode,
        sides: item.sides,
        services: (item.services || []).map((s) => s.name),
      }));
    }
    return (order.files || []).map((f, idx) => ({
      id: f.fileId || `${order.id}_file_${idx}`,
      name: f.fileName,
      pages: f.pageCount || 1,
      copies: order.printSettings?.copies || 1,
      paperSize: order.printSettings?.paperSize || "A4",
      colorMode: order.printSettings?.colorMode || "BW",
      sides: order.printSettings?.sides || "SINGLE",
      services: [] as string[],
    }));
  };

  const selectedFiles = selectedOrder ? getFilesSummary(selectedOrder) : [];
  const selectedTotalPages =
    selectedOrder?.totalPages ||
    selectedFiles.reduce((s, f) => s + f.pages, 0) ||
    1;
  const isCounterPayment =
    selectedOrder?.paymentStatus === "PAY_AT_COUNTER" ||
    selectedOrder?.paymentMethod === "COUNTER";
  const isPendingUpi = selectedOrder?.paymentStatus === "PENDING";
  const isAlreadyCollected =
    selectedOrder?.status === "COLLECTED" || selectedOrder?.status === "COMPLETED";
  const isCancelledOrRejected =
    selectedOrder?.status === "CANCELLED" || selectedOrder?.status === "REJECTED";
  const isPinMatched = Boolean(
    selectedOrder?.pickupCode && codeInputValue.trim() === selectedOrder.pickupCode
  );

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 48, width: "100%" }}>
      <style>{`
        .pf-pickup-kpi-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin-bottom: 22px;
        }
        .pf-pickup-workspace {
          display: grid;
          grid-template-columns: minmax(0, 1.55fr) minmax(320px, 1fr);
          gap: 22px;
          align-items: start;
        }
        @media (max-width: 1024px) {
          .pf-pickup-workspace {
            grid-template-columns: 1fr;
          }
        }
        @media (max-width: 768px) {
          .pf-pickup-kpi-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
      {/* Header */}
      <div style={{ marginBottom: 22 }}>
        <h1
          style={{
            fontSize: 32,
            fontWeight: 900,
            color: "var(--pf-text-primary, #0f172a)",
            letterSpacing: "-0.025em",
            margin: "0 0 6px 0",
          }}
        >
          Counter Pickup
        </h1>
        <p style={{ fontSize: 15, color: "var(--pf-text-tertiary, #64748b)", margin: 0 }}>
          Verify customer pickup codes, collect counter cash/UPI payments, and hand over documents
        </p>
      </div>

      {/* 3-Card KPI Strip */}
      <div className="pf-pickup-kpi-grid">
        {/* Card 1: Ready to Hand Over */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #e2e8f0",
            boxShadow: "0 2px 8px -2px rgba(15, 23, 42, 0.05)",
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 13,
              background: "#dcfce7",
              color: "#16a34a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <PackageCheck size={24} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748b" }}>
              Ready to Hand Over
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 2 }}>
              {kpiMetrics.readyCount}
            </div>
            <div style={{ fontSize: 11.5, color: kpiMetrics.readyCount > 0 ? "#15803d" : "#94a3b8", fontWeight: 600, marginTop: 2 }}>
              {kpiMetrics.readyCount > 0 ? "Waiting at counter" : "Counter shelf clear"}
            </div>
          </div>
        </div>

        {/* Card 2: Counter Cash / UPI Due */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #e2e8f0",
            boxShadow: "0 2px 8px -2px rgba(15, 23, 42, 0.05)",
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 13,
              background: "#fffbeb",
              color: "#d97706",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Banknote size={24} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748b" }}>
              Counter Cash / UPI Due
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
              {formatCurrency(kpiMetrics.dueTotal)}
            </div>
            <div style={{ fontSize: 11.5, color: kpiMetrics.dueCount > 0 ? "#b45309" : "#94a3b8", fontWeight: 600, marginTop: 2 }}>
              {kpiMetrics.dueCount > 0
                ? `${kpiMetrics.dueCount} ready order${kpiMetrics.dueCount === 1 ? "" : "s"} unpaid`
                : "No pending counter dues"}
            </div>
          </div>
        </div>

        {/* Card 3: Collected Today */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: 16,
            padding: "18px 20px",
            border: "1px solid #e2e8f0",
            boxShadow: "0 2px 8px -2px rgba(15, 23, 42, 0.05)",
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 13,
              background: "#eff6ff",
              color: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748b" }}>
              Collected Today
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", lineHeight: 1.15, marginTop: 2 }}>
              {kpiMetrics.collectedTodayCount}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600, marginTop: 2 }}>
              {formatCurrency(kpiMetrics.collectedTodayTotal)} handed over today
            </div>
          </div>
        </div>
      </div>

      {/* Search & Lookup Card */}
      <div
        style={{
          background: "#ffffff",
          padding: "20px 22px",
          marginBottom: 22,
          borderRadius: 18,
          border: "1px solid #e2e8f0",
          boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8 }}>
          <label
            htmlFor="pf-pickup-lookup"
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: "#475569",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Lookup by Order #, 4-Digit PIN, Customer Name, Phone, or QR
          </label>
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearLookup}
              style={{
                background: "transparent",
                border: "none",
                fontSize: 12,
                fontWeight: 700,
                color: "#2563eb",
                cursor: "pointer",
                padding: 0,
              }}
            >
              Clear lookup (Esc)
            </button>
          )}
        </div>

        <div style={{ position: "relative" }}>
          <Search
            size={19}
            style={{
              position: "absolute",
              left: 15,
              top: "50%",
              transform: "translateY(-50%)",
              color: "#94a3b8",
            }}
          />
          <input
            id="pf-pickup-lookup"
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="e.g. PF1971, 3050, Arjun, or 98765..."
            autoFocus
            style={{
              width: "100%",
              height: 48,
              paddingLeft: 44,
              paddingRight: searchQuery ? 42 : 16,
              fontSize: 15,
              fontWeight: 700,
              color: "#0f172a",
              background: "#f8fafc",
              border: "1.5px solid #cbd5e1",
              borderRadius: 12,
              outline: "none",
              boxSizing: "border-box",
              transition: "border-color 0.15s ease, box-shadow 0.15s ease",
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = "#2563eb";
              e.currentTarget.style.boxShadow = "0 0 0 3px rgba(37, 99, 235, 0.12)";
              e.currentTarget.style.background = "#ffffff";
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = "#cbd5e1";
              e.currentTarget.style.boxShadow = "none";
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearLookup}
              aria-label="Clear search"
              style={{
                position: "absolute",
                right: 10,
                top: "50%",
                transform: "translateY(-50%)",
                width: 28,
                height: 28,
                borderRadius: "50%",
                border: "none",
                background: "#e2e8f0",
                color: "#475569",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {searchQuery.trim() && !selectedOrder && !collectedOrderSnapshot && (
          <div
            style={{
              marginTop: 14,
              padding: "14px 16px",
              borderRadius: 12,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <AlertTriangle size={18} color="#dc2626" style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: "#991b1b" }}>
                  No order matched{" "}
                  {/^(PF)?\d+$/i.test(searchQuery.trim().replace(/^#/, ""))
                    ? `#${searchQuery.trim().replace(/^#/, "").toUpperCase()}`
                    : `"${searchQuery.trim()}"`}
                </div>
                <div style={{ fontSize: 12, color: "#b91c1c", marginTop: 1 }}>
                  Double-check the order number (e.g. PF1971), 4-digit PIN, customer name, or phone.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearLookup}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid #fca5a5",
                background: "#ffffff",
                color: "#b91c1c",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Clear Search
            </button>
          </div>
        )}
      </div>

      {/* Two-Column Workspace: Handover / Ready Shelf + Recently Collected */}
      <div className="pf-pickup-workspace">
        <div style={{ minWidth: 0 }}>
          {/* Selected Order Lookup / Handover Card */}
          {(selectedOrder || collectedOrderSnapshot) && (
        <div
          className="pf-animate-in"
          style={{
            background: "#ffffff",
            padding: 24,
            borderRadius: 18,
            border: "1px solid #e2e8f0",
            boxShadow: "0 10px 30px -10px rgba(15, 23, 42, 0.1)",
            marginBottom: 26,
          }}
        >
          {collectedOrderSnapshot ? (
            <div style={{ textAlign: "center", padding: "24px 16px" }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: "#10b981",
                  color: "white",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                  boxShadow: "0 8px 20px rgba(16, 185, 129, 0.28)",
                }}
              >
                <Check size={34} strokeWidth={3} />
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 900, color: "#065f46", margin: "0 0 6px" }}>
                Order #{collectedOrderSnapshot.orderNumber} Collected!
              </h2>
              <p style={{ fontSize: 14, color: "#475569", margin: "0 0 20px" }}>
                Documents handed over to <strong>{collectedOrderSnapshot.customerName || "Customer"}</strong>.
              </p>
              <button
                type="button"
                className="pf-btn pf-btn-primary pf-btn-md"
                onClick={handleClearLookup}
              >
                Next Customer Pickup
              </button>
            </div>
          ) : selectedOrder ? (
            <div>
              {/* Order Meta Header */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: 12,
                  marginBottom: 18,
                  paddingBottom: 16,
                  borderBottom: "1px solid #f1f5f9",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 22, fontWeight: 900, color: "#0f172a" }}>
                      #{selectedOrder.orderNumber}
                    </span>
                    <span
                      className={`pf-badge ${
                        selectedOrder.status === "READY"
                          ? "pf-badge-green"
                          : isAlreadyCollected
                          ? "pf-badge-gray"
                          : isCancelledOrRejected
                          ? "pf-badge-red"
                          : "pf-badge-blue"
                      }`}
                    >
                      {ORDER_STATUS_LABELS[selectedOrder.status] || selectedOrder.status}
                    </span>
                  </div>
                  <p style={{ fontSize: 12.5, color: "#64748b", margin: "4px 0 0" }}>
                    Placed {formatDate(selectedOrder.createdAt)} • {selectedTotalPages}{" "}
                    {selectedTotalPages === 1 ? "page" : "pages"} total
                  </p>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                    {formatCurrency(selectedOrder.totalAmount)}
                  </div>
                  <button
                    type="button"
                    onClick={handleClearLookup}
                    style={{
                      padding: "7px 12px",
                      borderRadius: 9,
                      border: "1px solid #e2e8f0",
                      background: "#f8fafc",
                      color: "#475569",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Back to List
                  </button>
                </div>
              </div>

              {/* Customer Details */}
              <div
                style={{
                  padding: "13px 16px",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                    {selectedOrder.customerName || "Walk-in Customer"}
                  </div>
                  <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2, display: "flex", alignItems: "center", gap: 5 }}>
                    <Phone size={12} color="#94a3b8" />
                    <span>{selectedOrder.customerPhone || "No phone provided"}</span>
                  </div>
                </div>

                {selectedOrder.customerPhone && (
                  <a
                    href={`https://wa.me/${selectedOrder.customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                      `Hello ${selectedOrder.customerName || ""}, your print order #${selectedOrder.orderNumber} is ready for pickup.${selectedOrder.pickupCode ? ` Pickup PIN: ${selectedOrder.pickupCode}.` : ""}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                    style={{ color: "#15803d", borderColor: "#bbf7d0", background: "#f0fdf4", fontWeight: 700, gap: 6 }}
                  >
                    <MessageSquare size={14} /> WhatsApp Customer
                  </a>
                )}
              </div>

              {/* Stack Verification Checklist */}
              {selectedFiles.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      marginBottom: 8,
                    }}
                  >
                    Print Stack Checklist ({selectedFiles.length}{" "}
                    {selectedFiles.length === 1 ? "file" : "files"})
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {selectedFiles.map((f) => (
                      <div
                        key={f.id}
                        style={{
                          padding: "10px 13px",
                          borderRadius: 10,
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <FileText size={15} color="#2563eb" style={{ flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                            {f.name}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                          <span>
                            {f.pages}p × {f.copies} {f.copies === 1 ? "copy" : "copies"}
                          </span>
                          <span>•</span>
                          <span>{f.paperSize}</span>
                          <span>•</span>
                          <span>{f.colorMode === "COLOR" ? "Color" : "B&W"}</span>
                          <span>•</span>
                          <span>{f.sides === "DOUBLE" ? "Double" : "Single"}</span>
                          {f.services.map((srv) => (
                            <span
                              key={srv}
                              style={{
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: "#eef2ff",
                                color: "#4338ca",
                                fontSize: 10.5,
                                fontWeight: 700,
                              }}
                            >
                              {srv}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Ready / Printing / Already Collected Status Guards */}
              {isAlreadyCollected ? (
                <div
                  style={{
                    padding: "16px 18px",
                    background: "#ecfdf5",
                    border: "1.5px solid #86efac",
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#065f46" }}>
                    <CheckCircle2 size={21} color="#16a34a" style={{ flexShrink: 0 }} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                        Already Collected
                        {(() => {
                          const ts = selectedOrder.collectedAt || selectedOrder.completedAt;
                          if (!ts) return "";
                          const d = new Date(ts);
                          const isSameDay = d.toDateString() === new Date().toDateString();
                          const timeStr = d.toLocaleTimeString("en-IN", {
                            hour: "numeric",
                            minute: "2-digit",
                            hour12: true,
                          });
                          return isSameDay ? ` at ${timeStr}` : ` on ${formatDate(ts)}`;
                        })()}
                      </div>
                      <div style={{ fontSize: 12, color: "#047857", marginTop: 2 }}>
                        Handed over to {selectedOrder.customerName || "customer"} • Second handover blocked.
                      </div>
                    </div>
                  </div>
                  <span className="pf-badge pf-badge-green" style={{ fontSize: 11 }}>
                    Handover Complete
                  </span>
                </div>
              ) : isCancelledOrRejected ? (
                <div
                  style={{
                    padding: "16px",
                    background: "#fef2f2",
                    border: "1.5px solid #fecaca",
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    color: "#991b1b",
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <AlertTriangle size={20} color="#dc2626" />
                  <span>This order is {selectedOrder.status.toLowerCase()} and cannot be collected.</span>
                </div>
              ) : selectedOrder.status !== "READY" ? (
                <div
                  style={{
                    padding: "16px 18px",
                    background: selectedOrder.status === "PRINTING" ? "#fff7ed" : "#eff6ff",
                    border:
                      selectedOrder.status === "PRINTING"
                        ? "1.5px solid #fdba74"
                        : "1.5px solid #bfdbfe",
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Clock
                      size={20}
                      color={selectedOrder.status === "PRINTING" ? "#ea580c" : "#2563eb"}
                      style={{ flexShrink: 0 }}
                    />
                    <div>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          color: selectedOrder.status === "PRINTING" ? "#9a3412" : "#1e3a8a",
                        }}
                      >
                        {ORDER_STATUS_LABELS[selectedOrder.status] || selectedOrder.status} — Not Ready for Pickup Yet
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: selectedOrder.status === "PRINTING" ? "#c2410c" : "#3b82f6",
                          marginTop: 2,
                        }}
                      >
                        {selectedOrder.status === "PRINTING" || selectedOrder.status === "QUALITY_CHECK"
                          ? "Finish printing and mark Ready to generate the 4-digit Pickup PIN."
                          : "Accept and print this job in Print Queue before handing it over."}
                      </div>
                    </div>
                  </div>

                  {!isReadOnly &&
                    (selectedOrder.status === "PRINTING" || selectedOrder.status === "QUALITY_CHECK") && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!checkCanMutate("Marking order ready")) return;
                          updateOrderStatus(selectedOrder.id, "READY");
                        }}
                        className="pf-btn pf-btn-success pf-btn-sm"
                        style={{ fontWeight: 700 }}
                      >
                        <CheckCircle2 size={14} /> Mark Ready Now
                      </button>
                    )}
                </div>
              ) : (
                <>
                  {/* Masked Pickup Code Verification */}
                  <div
                    style={{
                      background: isPinMatched ? "#ecfdf5" : "#f0fdf4",
                      border: isPinMatched ? "2px solid #16a34a" : "1.5px solid #86efac",
                      borderRadius: 14,
                      padding: 18,
                      marginBottom: 16,
                      textAlign: "center",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 800, color: "#166534", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                        Customer Pickup PIN
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealCode((v) => !v)}
                        style={{
                          background: "#ffffff",
                          border: "1px solid #bbf7d0",
                          borderRadius: 999,
                          padding: "2px 8px",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#15803d",
                          cursor: "pointer",
                        }}
                      >
                        {revealCode ? <EyeOff size={12} /> : <Eye size={12} />}
                        <span>{revealCode ? "Hide" : "Reveal"}</span>
                      </button>
                    </div>

                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 900,
                        letterSpacing: "0.18em",
                        fontFamily: "monospace",
                        color: "#0f172a",
                        margin: "6px 0",
                      }}
                    >
                      {selectedOrder.pickupCode
                        ? revealCode
                          ? selectedOrder.pickupCode
                          : "••••"
                        : "----"}
                    </div>

                    <div style={{ maxWidth: 260, margin: "0 auto", textAlign: "left" }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: "#166534", display: "block", marginBottom: 4 }}>
                        Enter 4-digit PIN from customer&apos;s phone:
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        disabled={isLockedOut}
                        placeholder="e.g. 1234"
                        value={codeInputValue}
                        onChange={(e) => {
                          setCodeInputValue(e.target.value.replace(/\D/g, ""));
                          setVerifyError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !isReadOnly) {
                            handleMarkCollected();
                          }
                        }}
                        style={{
                          width: "100%",
                          textAlign: "center",
                          fontFamily: "monospace",
                          fontSize: 18,
                          fontWeight: 800,
                          letterSpacing: "0.2em",
                          padding: "8px 12px",
                          borderRadius: 9,
                          border: isPinMatched ? "2px solid #16a34a" : "1.5px solid #86efac",
                          background: isLockedOut ? "#fee2e2" : "#ffffff",
                          boxSizing: "border-box",
                        }}
                      />
                      {isPinMatched && (
                        <div style={{ fontSize: 11.5, color: "#15803d", fontWeight: 700, marginTop: 4, textAlign: "center" }}>
                          PIN Matched ✓ Press Enter or click below
                        </div>
                      )}
                      {isLockedOut && (
                        <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 700, display: "block", marginTop: 4 }}>
                          Locked out: {remainingSeconds}s
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Payment Status Banner */}
                  {isCounterPayment ? (
                    <div
                      style={{
                        background: "#fff1f2",
                        border: "1.5px solid #fda4af",
                        borderRadius: 14,
                        padding: 16,
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#e11d48", fontWeight: 800, fontSize: 14 }}>
                          <Banknote size={19} />
                          <span>PAYMENT DUE AT COUNTER</span>
                        </div>
                        <span style={{ fontSize: 22, fontWeight: 900, color: "#9f1239" }}>
                          {formatCurrency(selectedOrder.totalAmount)}
                        </span>
                      </div>
                      <p style={{ fontSize: 12.5, color: "#9f1239", margin: 0 }}>
                        Collect {formatCurrency(selectedOrder.totalAmount)} by Cash or UPI before handing over documents.
                      </p>
                    </div>
                  ) : selectedOrder.paymentStatus === "PAID" || selectedOrder.paymentStatus === "PAID_AT_COUNTER" ? (
                    <div
                      style={{
                        background: "#f0fdf4",
                        border: "1.5px solid #86efac",
                        borderRadius: 14,
                        padding: 15,
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#15803d", fontWeight: 800, fontSize: 14 }}>
                        <CheckCircle2 size={18} />
                        <span>Payment Complete</span>
                      </div>
                      <div style={{ fontSize: 12, color: "#166534", marginTop: 3 }}>
                        {formatCurrency(selectedOrder.totalAmount)} verified • Ready for immediate handover
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        background: "#fffbeb",
                        border: "1.5px solid #fde68a",
                        borderRadius: 14,
                        padding: 15,
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#b45309", fontWeight: 800, fontSize: 14 }}>
                        <Clock size={18} />
                        <span>UPI Payment Pending Verification</span>
                      </div>
                      <div style={{ fontSize: 12, color: "#92400e", marginTop: 3 }}>
                        Confirm {formatCurrency(selectedOrder.totalAmount)} arrived in your UPI app; clicking below verifies payment and completes handover.
                      </div>
                    </div>
                  )}

                  {verifyError && (
                    <div
                      style={{
                        padding: "10px 14px",
                        background: "#fee2e2",
                        color: "#dc2626",
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 600,
                        marginBottom: 14,
                      }}
                    >
                      {verifyError}
                    </div>
                  )}

                  {!isReadOnly && (
                    <button
                      type="button"
                      className={`pf-btn ${isCounterPayment || isPendingUpi ? "pf-btn-success" : "pf-btn-primary"} pf-btn-lg pf-btn-full`}
                      onClick={handleMarkCollected}
                      style={{ fontSize: 15.5, fontWeight: 800 }}
                    >
                      {isCounterPayment ? (
                        <>
                          <Banknote size={19} />
                          Mark Paid &amp; Collected ({formatCurrency(selectedOrder.totalAmount)})
                        </>
                      ) : isPendingUpi ? (
                        <>
                          <ShieldCheck size={19} />
                          Verify UPI &amp; Mark Collected ({formatCurrency(selectedOrder.totalAmount)})
                        </>
                      ) : (
                        <>
                          <Check size={19} strokeWidth={2.5} />
                          Mark as Collected
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* Ready for Pickup Cards Grid (Shown when no order is actively selected) */}
      {!selectedOrder && !collectedOrderSnapshot && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Ready for Pickup ({readyOrders.length})
            </div>
            {readyOrders.length > 0 && (
              <span style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                Click any order card to verify PIN &amp; hand over
              </span>
            )}
          </div>

          {readyOrders.length === 0 ? (
            <div
              style={{
                background: "#ffffff",
                borderRadius: 18,
                padding: "36px 24px",
                border: "1px dashed #cbd5e1",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  background: "#f1f5f9",
                  color: "#64748b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 12px",
                }}
              >
                <PackageCheck size={24} />
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                No orders waiting for pickup
              </div>
              <p style={{ fontSize: 13, color: "#64748b", margin: 0, maxWidth: 420, marginInline: "auto" }}>
                Orders marked <strong>Ready for Pickup</strong> in the Print Queue will appear here with their PIN, file summary, and payment status.
              </p>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
                gap: 14,
              }}
            >
              {readyOrders.map((ro) => {
                const files = getFilesSummary(ro);
                const fileCount = files.length || 1;
                const roCounterDue =
                  ro.paymentStatus === "PAY_AT_COUNTER" || ro.paymentMethod === "COUNTER";
                const roPendingUpi = ro.paymentStatus === "PENDING";

                return (
                  <div
                    key={ro.id}
                    onClick={() => handleSelectOrder(ro)}
                    className="pf-card-hover"
                    style={{
                      background: "#ffffff",
                      borderRadius: 16,
                      padding: 16,
                      border: "1px solid #e2e8f0",
                      boxShadow: "0 2px 10px -2px rgba(15, 23, 42, 0.05)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16, fontWeight: 900, color: "#0f172a" }}>
                          #{ro.orderNumber}
                        </span>
                        {ro.pickupCode && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              fontFamily: "monospace",
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: "#ecfdf5",
                              color: "#047857",
                              border: "1px solid #a7f3d0",
                            }}
                          >
                            PIN ••••
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>
                        {formatRelativeTime(ro.readyAt || ro.createdAt)}
                      </span>
                    </div>

                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 700, color: "#0f172a" }}>
                        {ro.customerName || "Walk-in Customer"}
                      </div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {fileCount} {fileCount === 1 ? "file" : "files"} •{" "}
                        {ro.totalPages || files.reduce((s, f) => s + f.pages, 0) || 1} pages
                        {ro.customerPhone ? ` • ${ro.customerPhone}` : ""}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingTop: 10,
                        borderTop: "1px solid #f1f5f9",
                        marginTop: "auto",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 15, fontWeight: 900, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                          {formatCurrency(ro.totalAmount)}
                        </span>
                        {roCounterDue ? (
                          <span className="pf-badge pf-badge-blue" style={{ fontSize: 10.5 }}>
                            Due at Counter
                          </span>
                        ) : roPendingUpi ? (
                          <span className="pf-badge pf-badge-yellow" style={{ fontSize: 10.5 }}>
                            Verify UPI
                          </span>
                        ) : (
                          <span className="pf-badge pf-badge-green" style={{ fontSize: 10.5 }}>
                            Paid
                          </span>
                        )}
                      </div>

                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#2563eb",
                        }}
                      >
                        Select <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
        </div>

      {/* Recently Collected Today */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <History size={15} color="#64748b" />
          <span
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: "#475569",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            Recently Collected Today ({collectedTodayOrders.length})
          </span>
        </div>

        {collectedTodayOrders.length === 0 ? (
          <div
            style={{
              background: "#ffffff",
              borderRadius: 14,
              padding: "18px 20px",
              border: "1px solid #e2e8f0",
              fontSize: 13,
              color: "#64748b",
            }}
          >
            No orders collected today yet. Completed handovers will be logged here for quick shift tracking.
          </div>
        ) : (
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              border: "1px solid #e2e8f0",
              overflow: "hidden",
            }}
          >
            {collectedTodayOrders.slice(0, 8).map((co, idx) => {
              const files = getFilesSummary(co);
              const collectedTime = co.collectedAt || co.completedAt || co.createdAt;
              return (
                <div
                  key={co.id}
                  onClick={() => handleSelectOrder(co)}
                  style={{
                    padding: "12px 18px",
                    borderTop: idx > 0 ? "1px solid #f1f5f9" : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 9,
                        background: "#ecfdf5",
                        color: "#16a34a",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Check size={16} strokeWidth={2.5} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>
                          #{co.orderNumber}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: "#334155" }}>
                          {co.customerName || "Customer"}
                        </span>
                        <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                          • {files.length || 1} {(files.length || 1) === 1 ? "file" : "files"}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 1 }}>
                        Collected {formatRelativeTime(collectedTime)}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      className="pf-badge pf-badge-green"
                      style={{ fontSize: 10.5 }}
                    >
                      {co.paymentStatus === "PAID_AT_COUNTER" ? "Paid at Counter" : "Paid"}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                      {formatCurrency(co.totalAmount)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
