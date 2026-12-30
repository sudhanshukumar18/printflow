"use client";

import React, { useState, useMemo, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  Search, Printer, CheckCircle2, Clock, Eye,
  Check, XCircle, FileText, Banknote, ShieldCheck, Phone,
  Archive, Loader2, AlertTriangle
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { OrderStatus, PrintOrder } from "@/lib/types";
import { ORDER_STATUS_LABELS, ORDER_STATUS_TRANSITIONS } from "@/lib/types";

const OrderInspectModal = dynamic(
  () => import("./order-inspect-modal").then((m) => m.OrderInspectModal),
  { ssr: false }
);

type QueueTab = "ALL" | "ORDER_RECEIVED" | "ACCEPTED" | "PRINTING" | "READY" | "COMPLETED";

const QUEUE_STEPS = [
  { key: "WAITING", label: "Waiting" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PRINTING", label: "Printing" },
  { key: "READY", label: "Ready" },
] as const;

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case "SUBMITTED":
    case "ORDER_RECEIVED":
    case "PAYMENT_PENDING":
    case "ACTION_REQUIRED":
    case "CUSTOMER_RESPONDED":
      return 0;
    case "ACCEPTED":
      return 1;
    case "PRINTING":
    case "QUALITY_CHECK":
      return 2;
    case "READY":
      return 3;
    case "COLLECTED":
    case "COMPLETED":
      return 4;
    default:
      return -1;
  }
}

function getFifoStageTimer(
  order: PrintOrder,
  nowMs: number
): { label: string; bg: string; color: string; border: string } | null {
  const stageMap: Record<string, { prefix: string; since?: string }> = {
    SUBMITTED: { prefix: "Waiting", since: order.createdAt },
    ORDER_RECEIVED: { prefix: "Waiting", since: order.createdAt },
    PAYMENT_PENDING: { prefix: "Waiting", since: order.createdAt },
    ACTION_REQUIRED: { prefix: "Awaiting Fix", since: order.lastIssueUpdatedAt || order.createdAt },
    CUSTOMER_RESPONDED: { prefix: "Responded", since: order.lastIssueUpdatedAt || order.createdAt },
    ACCEPTED: { prefix: "Accepted", since: order.acceptedAt || order.createdAt },
    PRINTING: { prefix: "Printing", since: order.printingAt || order.printingStartedAt || order.acceptedAt || order.createdAt },
    QUALITY_CHECK: { prefix: "Checking", since: order.qualityCheckedAt || order.createdAt },
    READY: { prefix: "Ready", since: order.readyAt || order.createdAt },
  };

  const info = stageMap[order.status];
  if (!info || !info.since) return null;

  const diffMs = Math.max(0, nowMs - new Date(info.since).getTime());
  const mins = Math.floor(diffMs / 60000);
  const duration = mins < 1 ? "<1m" : mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;

  const isBottleneckWarn = mins >= 5 && order.status !== "READY";
  const isBottleneckHigh = mins >= 15 && order.status !== "READY";

  if (isBottleneckHigh) {
    return {
      label: `${info.prefix} ${duration}`,
      bg: "#fef2f2",
      color: "#b91c1c",
      border: "#fecaca",
    };
  }
  if (isBottleneckWarn) {
    return {
      label: `${info.prefix} ${duration}`,
      bg: "#fffbeb",
      color: "#b45309",
      border: "#fde68a",
    };
  }
  return {
    label: `${info.prefix} ${duration}`,
    bg: "#f1f5f9",
    color: "#475569",
    border: "#e2e8f0",
  };
}

export function OwnerQueue() {
  const { orders, getOrderItems, updateOrderStatus, updatePaymentStatus } = useOrderStore();
  const { isReadOnly, checkCanMutate } = useSubscription();
  const [activeTab, setActiveTab] = useState<QueueTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectingOrder, setInspectingOrder] = useState<PrintOrder | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [batchZipLoading, setBatchZipLoading] = useState(false);
  const [batchZipProgress, setBatchZipProgress] = useState<string>("");
  const [batchZipNotice, setBatchZipNotice] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  // Filter orders
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Tab filter
      if (
        activeTab === "ORDER_RECEIVED" &&
        ![
          "ORDER_RECEIVED",
          "SUBMITTED",
          "PAYMENT_PENDING",
          "ACTION_REQUIRED",
          "CUSTOMER_RESPONDED",
        ].includes(order.status)
      )
        return false;
      if (activeTab === "ACCEPTED" && order.status !== "ACCEPTED") return false;
      if (activeTab === "PRINTING" && order.status !== "PRINTING") return false;
      if (activeTab === "READY" && !["QUALITY_CHECK", "READY"].includes(order.status)) return false;
      if (activeTab === "COMPLETED" && !["COLLECTED", "COMPLETED"].includes(order.status)) return false;

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesNumber = order.orderNumber.toLowerCase().includes(query);
        const matchesCustomer = order.customerName?.toLowerCase().includes(query);
        const matchesPhone = order.customerPhone?.toLowerCase().includes(query);
        const matchesPin = order.pickupCode?.toLowerCase().includes(query);
        const items = getOrderItems(order.id);
        const matchesItemDoc = items.some((i) => i.documentName.toLowerCase().includes(query));
        const matchesFileDoc = (order.files || []).some((f) => f.fileName.toLowerCase().includes(query));
        return Boolean(
          matchesNumber ||
            matchesCustomer ||
            matchesPhone ||
            matchesPin ||
            matchesItemDoc ||
            matchesFileDoc
        );
      }

      return true;
    });
  }, [orders, activeTab, searchQuery, getOrderItems]);

  // Tab counts
  const counts = useMemo(() => {
    return {
      ALL: orders.length,
      ORDER_RECEIVED: orders.filter((o) =>
        [
          "ORDER_RECEIVED",
          "SUBMITTED",
          "PAYMENT_PENDING",
          "ACTION_REQUIRED",
          "CUSTOMER_RESPONDED",
        ].includes(o.status)
      ).length,
      ACCEPTED: orders.filter((o) => o.status === "ACCEPTED").length,
      PRINTING: orders.filter((o) => o.status === "PRINTING").length,
      READY: orders.filter((o) => ["QUALITY_CHECK", "READY"].includes(o.status)).length,
      COMPLETED: orders.filter((o) => ["COLLECTED", "COMPLETED"].includes(o.status)).length,
    };
  }, [orders]);

  const handleQuickAdvance = (order: PrintOrder) => {
    if (!checkCanMutate("Advancing order status")) return;
    if (
      order.status === "ORDER_RECEIVED" ||
      order.status === "SUBMITTED" ||
      order.status === "PAYMENT_PENDING" ||
      order.status === "CUSTOMER_RESPONDED"
    ) {
      updateOrderStatus(order.id, "ACCEPTED");
      return;
    }
    if (order.status === "READY") {
      if (order.paymentMethod === "COUNTER" || order.paymentStatus === "PAY_AT_COUNTER") {
        updatePaymentStatus(order.id, "PAID_AT_COUNTER", { verifiedBy: "Counter Staff" });
      }
      updateOrderStatus(order.id, "COLLECTED");
      return;
    }
    const transitions = ORDER_STATUS_TRANSITIONS[order.status];
    if (transitions && transitions.length > 0) {
      // Pick first non-cancelled status
      const nextStatus = transitions.find((s) => s !== "CANCELLED" && s !== "REJECTED") || transitions[0];
      if (nextStatus) {
        updateOrderStatus(order.id, nextStatus);
      }
    }
  };

  const handleVerifyUpi = (order: PrintOrder) => {
    if (!checkCanMutate("Verifying UPI payment")) return;
    updatePaymentStatus(order.id, "PAID", { verifiedBy: "Shop Owner" });
  };

  const handleRejectOrder = (order: PrintOrder) => {
    if (!checkCanMutate("Rejecting order")) return;
    updateOrderStatus(order.id, "REJECTED");
  };

  const printableVisibleOrders = useMemo(
    () =>
      filteredOrders.filter((o) => {
        if (o.documentPurged) return false;
        const items = getOrderItems(o.id);
        return (o.files?.length || 0) > 0 || items.length > 0;
      }),
    [filteredOrders, getOrderItems]
  );

  const validSelectedIds = useMemo(
    () =>
      selectedOrderIds.filter((id) =>
        orders.some((o) => o.id === id && !o.documentPurged)
      ),
    [selectedOrderIds, orders]
  );

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId)
        ? prev.filter((id) => id !== orderId)
        : [...prev, orderId]
    );
  };

  const handleSelectAllVisible = () => {
    const visibleIds = printableVisibleOrders.map((o) => o.id);
    if (visibleIds.length === 0) return;
    const allAlreadySelected = visibleIds.every((id) =>
      validSelectedIds.includes(id)
    );
    if (allAlreadySelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleDownloadBatchZip = async () => {
    if (batchZipLoading || validSelectedIds.length === 0) return;
    const targetOrders = orders.filter((o) => validSelectedIds.includes(o.id));
    if (targetOrders.length === 0) return;

    setBatchZipLoading(true);
    setBatchZipNotice(null);
    setBatchZipProgress(`0/${targetOrders.length}`);

    try {
      const { prepareBatchOrdersPrintZip, downloadGeneratedBlob } = await import(
        "@/lib/smart-print-client"
      );
      const zipRes = await prepareBatchOrdersPrintZip({
        orders: targetOrders,
        getOrderItems,
        onProgress: (completed, total, orderNum) => {
          setBatchZipProgress(`${completed}/${total} (#${orderNum})`);
        },
      });

      downloadGeneratedBlob(zipRes.blob, zipRes.fileName);

      if (zipRes.failedOrders.length > 0) {
        const failedList = zipRes.failedOrders
          .map((f) => `#${f.orderNumber}: ${f.error}`)
          .join(" • ");
        setBatchZipNotice({
          type: "warning",
          message: `Downloaded ZIP with ${zipRes.includedCount} print-ready PDF(s) (${zipRes.totalPdfPages} pages). ${zipRes.failedOrders.length} skipped — ${failedList}`,
        });
      } else {
        setBatchZipNotice({
          type: "success",
          message: `Downloaded ${zipRes.fileName} (${zipRes.includedCount} order PDFs, ${zipRes.totalPdfPages} total pages + PRINT-MANIFEST.txt).`,
        });
      }
    } catch (err: unknown) {
      setBatchZipNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to build batch Print-Ready ZIP.",
      });
    } finally {
      setBatchZipLoading(false);
      setBatchZipProgress("");
    }
  };

  const getQuickActionLabel = (status: OrderStatus) => {
    switch (status) {
      case "SUBMITTED":
      case "ORDER_RECEIVED":
        return { label: "Accept Order", icon: Check, variant: "pf-btn-primary" };
      case "CUSTOMER_RESPONDED":
        return { label: "Accept Response", icon: Check, variant: "pf-btn-primary" };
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
            placeholder="Search by order #, customer, phone, PIN, or file name..."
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
          marginBottom: 14,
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

      {/* Batch Smart Print ZIP Toolbar */}
      {printableVisibleOrders.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            padding: "11px 14px",
            marginBottom: 14,
            borderRadius: "var(--pf-radius-md)",
            background: validSelectedIds.length > 0 ? "#eff6ff" : "#f8fafc",
            border:
              validSelectedIds.length > 0
                ? "1.5px solid #bfdbfe"
                : "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleSelectAllVisible}
              className="pf-btn pf-btn-secondary pf-btn-sm"
              style={{ fontWeight: 700, fontSize: 12 }}
            >
              {printableVisibleOrders.every((o) => validSelectedIds.includes(o.id))
                ? "Deselect Visible"
                : `Select All (${printableVisibleOrders.length})`}
            </button>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: "#475569" }}>
              {validSelectedIds.length > 0
                ? `${validSelectedIds.length} order${validSelectedIds.length === 1 ? "" : "s"} selected for batch ZIP`
                : "Select multiple orders to download normalized PDFs in one ZIP"}
            </span>
          </div>

          {validSelectedIds.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setSelectedOrderIds([])}
                className="pf-btn pf-btn-ghost pf-btn-sm"
                style={{ fontSize: 12, color: "#64748b" }}
              >
                Clear
              </button>
              <button
                type="button"
                disabled={batchZipLoading}
                onClick={() => void handleDownloadBatchZip()}
                className="pf-btn pf-btn-primary pf-btn-sm"
                style={{ fontWeight: 700, gap: 6 }}
              >
                {batchZipLoading ? (
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                ) : (
                  <Archive size={14} />
                )}
                <span>
                  {batchZipLoading
                    ? `Preparing ZIP (${batchZipProgress})...`
                    : `Download Print-Ready ZIP (${validSelectedIds.length})`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {batchZipNotice && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 14px",
            marginBottom: 14,
            borderRadius: "var(--pf-radius-md)",
            background:
              batchZipNotice.type === "success"
                ? "#f0fdf4"
                : batchZipNotice.type === "warning"
                  ? "#fffbeb"
                  : "#fef2f2",
            border:
              batchZipNotice.type === "success"
                ? "1px solid #86efac"
                : batchZipNotice.type === "warning"
                  ? "1px solid #fde68a"
                  : "1px solid #fecaca",
            color:
              batchZipNotice.type === "success"
                ? "#15803d"
                : batchZipNotice.type === "warning"
                  ? "#92400e"
                  : "#b91c1c",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {batchZipNotice.type === "success" ? (
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
            )}
            <span>{batchZipNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBatchZipNotice(null)}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "inherit",
              fontWeight: 700,
              fontSize: 12,
            }}
          >
            Dismiss
          </button>
        </div>
      )}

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
                    services: [] as { name: string }[],
                  }))
                : items;
            const quickAction = getQuickActionLabel(order.status);
            const isNewOrder = ["ORDER_RECEIVED", "SUBMITTED", "PAYMENT_PENDING"].includes(order.status);
            const isActionReq = order.status === "ACTION_REQUIRED";
            const isCustomerResp = order.status === "CUSTOMER_RESPONDED";
            const isPendingUpi =
              order.paymentStatus === "PENDING" &&
              !["REJECTED", "CANCELLED"].includes(order.status);
            const isDoneOrRejected = ["COLLECTED", "COMPLETED", "REJECTED", "CANCELLED"].includes(order.status);
            const activeStepIdx = getStepIndex(order.status);
            const fifoTimer = getFifoStageTimer(order, nowMs);

            return (
              <div
                key={order.id}
                className={`pf-queue-card ${isNewOrder ? "pf-queue-card-next" : ""}`}
                style={{
                  background: "white",
                  borderRadius: "var(--pf-radius-lg)",
                  padding: 18,
                  border: isNewOrder ? "1.5px solid var(--pf-blue-400)" : "1px solid var(--pf-border-subtle)",
                  boxShadow: isNewOrder ? "0 4px 18px rgba(59, 130, 246, 0.12)" : "var(--pf-shadow-sm)",
                }}
              >
                {/* Top Row: Order # & Badges + Live FIFO Timer */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {!order.documentPurged && fallbackFiles.length > 0 && (
                      <input
                        type="checkbox"
                        checked={validSelectedIds.includes(order.id)}
                        onChange={() => toggleOrderSelection(order.id)}
                        aria-label={`Select order #${order.orderNumber} for batch ZIP`}
                        style={{
                          width: 17,
                          height: 17,
                          cursor: "pointer",
                          accentColor: "var(--pf-accent, #2563eb)",
                        }}
                      />
                    )}
                    <span style={{ fontSize: 16, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                      #{order.orderNumber}
                    </span>
                    {(order.status === "REJECTED" || order.status === "CANCELLED" || order.status === "COLLECTED" || order.status === "COMPLETED") && (
                      <span
                        className={`pf-badge ${
                          order.status === "COLLECTED" || order.status === "COMPLETED"
                            ? "pf-badge-green"
                            : "pf-badge-red"
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    )}
                    {order.paymentStatus === "PAID" ? (
                      <span className="pf-badge pf-badge-green" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <CheckCircle2 size={11} /> PAID
                      </span>
                    ) : order.paymentStatus === "PAID_AT_COUNTER" ? (
                      <span className="pf-badge pf-badge-green" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <CheckCircle2 size={11} /> PAID AT COUNTER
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
                    {order.status === "READY" && order.pickupCode && (
                      <span
                        className="pf-badge"
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          fontFamily: "monospace",
                          background: "#ecfdf5",
                          color: "#047857",
                          border: "1px solid #a7f3d0",
                        }}
                      >
                        PIN {order.pickupCode}
                      </span>
                    )}
                    {isNewOrder && (
                      <span className="pf-badge pf-badge-red" style={{ fontSize: 10, animation: "timelinePulse 2s infinite" }}>
                        New Order
                      </span>
                    )}
                    {isActionReq && (
                      <span className="pf-badge pf-badge-yellow" style={{ fontSize: 10.5, fontWeight: 800 }}>
                        Action Required • Waiting Customer
                      </span>
                    )}
                    {isCustomerResp && (
                      <span
                        className="pf-badge"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          background: "#ede9fe",
                          color: "#6d28d9",
                          border: "1px solid #c4b5fd",
                        }}
                      >
                        Customer Responded • Review Fix
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {fifoTimer ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "3px 10px",
                          borderRadius: 999,
                          background: fifoTimer.bg,
                          color: fifoTimer.color,
                          border: `1px solid ${fifoTimer.border}`,
                        }}
                        title="Time spent in current queue stage"
                      >
                        <Clock size={12} />
                        {fifoTimer.label}
                      </span>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                        <Clock size={13} />
                        {formatRelativeTime(order.createdAt)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact 4-Step Progress Strip (Waiting -> Accepted -> Printing -> Ready) */}
                {activeStepIdx >= 0 && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "8px 12px",
                      marginBottom: 12,
                      borderRadius: 10,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    {QUEUE_STEPS.map((step, idx) => {
                      const isDone = activeStepIdx > idx || (activeStepIdx === 4);
                      const isCurrent = activeStepIdx === idx;
                      const accentColor =
                        idx === 0
                          ? "#2563eb"
                          : idx === 1
                          ? "#4f46e5"
                          : idx === 2
                          ? "#ea580c"
                          : "#16a34a";

                      return (
                        <React.Fragment key={step.key}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                            <span
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: "50%",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 10,
                                fontWeight: 800,
                                background: isDone
                                  ? "#16a34a"
                                  : isCurrent
                                  ? accentColor
                                  : "#e2e8f0",
                                color: isDone || isCurrent ? "#ffffff" : "#94a3b8",
                                boxShadow: isCurrent ? `0 0 0 3px ${accentColor}22` : "none",
                              }}
                            >
                              {isDone ? <Check size={10} strokeWidth={3} /> : idx + 1}
                            </span>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: isCurrent ? 800 : isDone ? 700 : 600,
                                color: isCurrent
                                  ? accentColor
                                  : isDone
                                  ? "#15803d"
                                  : "#94a3b8",
                              }}
                            >
                              {step.label}
                            </span>
                          </div>
                          {idx < QUEUE_STEPS.length - 1 && (
                            <div
                              style={{
                                flex: 1,
                                height: 2,
                                minWidth: 10,
                                borderRadius: 999,
                                background: activeStepIdx > idx ? "#86efac" : "#e2e8f0",
                              }}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}

                {/* Customer and Document Details */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                        {order.customerName || "Customer"}
                      </span>
                      {order.customerPhone && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                          <Phone size={11.5} />
                          {order.customerPhone}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 800, color: "var(--pf-text-primary)", fontVariantNumeric: "tabular-nums" }}>
                      {formatCurrency(order.totalAmount)}
                    </span>
                  </div>

                  {fallbackFiles.map((item, idx) => (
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
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <FileText size={15} color="var(--pf-blue-600)" style={{ flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.documentName}
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: "var(--pf-text-secondary)", flexShrink: 0 }}>
                          {item.pageCount} {item.pageCount === 1 ? "page" : "pages"} × {item.copies} {item.copies > 1 ? "copies" : "copy"}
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

                {/* Bottom Actions Row: Compact & Right-Aligned */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingTop: 12,
                    borderTop: "1px solid var(--pf-border-subtle)",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setInspectingOrder(order)}
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                  >
                    <Eye size={14} /> View Job Ticket
                  </button>

                  {!isDoneOrRejected && !isReadOnly && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                      {isPendingUpi && (
                        <button
                          type="button"
                          onClick={() => handleVerifyUpi(order)}
                          className="pf-btn pf-btn-sm"
                          style={{
                            background: "#ecfdf5",
                            color: "#047857",
                            border: "1px solid #a7f3d0",
                            fontWeight: 700,
                          }}
                          title="Verify UPI payment received"
                        >
                          <ShieldCheck size={14} /> Verify {formatCurrency(order.totalAmount)}
                        </button>
                      )}

                      {(isNewOrder || isActionReq || isCustomerResp) && (
                        <button
                          type="button"
                          onClick={() => handleRejectOrder(order)}
                          className="pf-btn pf-btn-ghost pf-btn-sm"
                          style={{
                            color: "#dc2626",
                            border: "1px solid #fecaca",
                            background: "#fef2f2",
                            fontWeight: 600,
                          }}
                        >
                          <XCircle size={14} /> Reject
                        </button>
                      )}

                      {quickAction && (
                        <button
                          type="button"
                          onClick={() => handleQuickAdvance(order)}
                          className={`pf-btn ${quickAction.variant} pf-btn-sm`}
                          style={{ paddingLeft: 16, paddingRight: 16, fontWeight: 700 }}
                        >
                          <quickAction.icon size={15} />
                          {quickAction.label}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inspect Modal */}
      {inspectingOrder && (() => {
        const liveOrder =
          orders.find((o) => o.id === inspectingOrder.id) || inspectingOrder;
        return (
          <OrderInspectModal
            order={liveOrder}
            items={getOrderItems(liveOrder.id)}
            onClose={() => setInspectingOrder(null)}
            onUpdateStatus={(orderId, status) => {
              if (!checkCanMutate("Updating order status")) return;
              updateOrderStatus(orderId, status);
            }}
            isReadOnly={isReadOnly}
          />
        );
      })()}
    </div>
  );
}
