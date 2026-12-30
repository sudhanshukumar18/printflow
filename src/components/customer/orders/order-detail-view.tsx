"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft, Check, Loader2, Circle, Clock, CheckCircle2,
  MessageSquare, ShieldAlert, Lock, Pencil,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatDate, hashTrackingToken } from "@/lib/utils";
import {
  fetchOrderIssuesBundle,
  getLocalIssuesBundle,
  getTrackingTokenForOrder,
} from "@/lib/issue-client";
import {
  loadOrderPdfForEditor,
  loadShopPostAcceptEditSettingClient,
  resolveCustomerOrderEditPermission,
} from "@/lib/editor-client";

const DocumentEditor = dynamic(
  () => import("@/components/editor/document-editor").then((m) => m.DocumentEditor),
  { ssr: false }
);
const CustomerIssuePanel = dynamic(
  () => import("./customer-issue-panel").then((m) => m.CustomerIssuePanel),
  { ssr: false }
);
import { getShopById } from "@/lib/multi-shop";
import { getShopFromDB } from "@/lib/db-service";
import {
  PAPER_SIZE_LABELS,
  COLOR_MODE_LABELS,
  SIDES_LABELS,
} from "@/lib/types";
import type {
  OrderActivityEvent,
  OrderFileVersion,
  OrderIssue,
  OrderStatus,
  PrintCenter,
} from "@/lib/types";

interface OrderDetailViewProps {
  orderId: string;
  onBack: () => void;
}

// 5-step clean progression as specified:
// Order submitted -> Shop accepted -> Printing -> Ready for pickup -> Collected
const TRACKING_STEPS: { key: string; label: string; subtext?: string }[] = [
  { key: "SUBMITTED", label: "Order submitted" },
  { key: "ACCEPTED", label: "Shop accepted" },
  { key: "PRINTING", label: "Printing", subtext: "Your documents are being printed" },
  { key: "READY", label: "Ready for pickup", subtext: "Collect at the Xerox counter" },
  { key: "COLLECTED", label: "Collected" },
];

export function OrderDetailView({ orderId, onBack }: OrderDetailViewProps) {
  const { user } = useAuth();
  const {
    getOrderById,
    getOrderItems,
    syncOrderRecord,
    pushOrderNotification,
  } = useOrderStore();

  const order = getOrderById(orderId);
  const items = getOrderItems(orderId);

  const [issues, setIssues] = useState<OrderIssue[]>(() =>
    order ? getLocalIssuesBundle(order).issues : []
  );
  const [fileVersions, setFileVersions] = useState<OrderFileVersion[]>(() =>
    order ? getLocalIssuesBundle(order).fileVersions : []
  );
  const [activityLog, setActivityLog] = useState<OrderActivityEvent[]>(() =>
    order ? getLocalIssuesBundle(order).activity : []
  );
  const fetchKey = order
    ? `${order.id}:${order.lastIssueUpdatedAt || ""}`
    : "";
  const [loadedKey, setLoadedKey] = useState<string>("");
  const issuesLoading = Boolean(order) && loadedKey !== fetchKey;
  const [allowPostAcceptEdits, setAllowPostAcceptEdits] = useState(false);
  const [editorLoadingId, setEditorLoadingId] = useState<string | null>(null);
  const [editorLoadError, setEditorLoadError] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState<{
    documentId: string;
    fileName: string;
    bytes: Uint8Array;
  } | null>(null);

  const latestOrderRef = useRef(order);
  const latestSyncRef = useRef(syncOrderRecord);
  useEffect(() => {
    latestOrderRef.current = order;
    latestSyncRef.current = syncOrderRecord;
  });

  useEffect(() => {
    const currentOrder = latestOrderRef.current;
    if (!currentOrder || !fetchKey) return;
    let cancelled = false;
    fetchOrderIssuesBundle(currentOrder)
      .then((bundle) => {
        if (cancelled) return;
        setIssues(bundle.issues);
        setFileVersions(bundle.fileVersions);
        setActivityLog(bundle.activity);
        if (bundle.order) {
          latestSyncRef.current({ id: currentOrder.id, ...bundle.order });
        }
      })
      .catch(() => {
        // Keep local fallback
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(fetchKey);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchKey]);

  const targetShopId = order?.printCenterId || order?.shopId || "";
  const [resolvedShop, setResolvedShop] = useState<PrintCenter | null>(null);
  useEffect(() => {
    if (!targetShopId) return;
    let cancelled = false;
    const localShop = getShopById(targetShopId);
    if (localShop) {
      queueMicrotask(() => {
        if (!cancelled) setResolvedShop(localShop);
      });
    }
    getShopFromDB(targetShopId)
      .then((dbShop) => {
        if (!cancelled && dbShop) setResolvedShop(dbShop);
      })
      .catch(() => {});
    loadShopPostAcceptEditSettingClient(targetShopId)
      .then((allowed) => {
        if (!cancelled) setAllowPostAcceptEdits(allowed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [targetShopId]);

  const isAuthorized = React.useMemo(() => {
    if (!order) return false;
    if (user && user.id === order.customerId) return true;
    if (typeof window === "undefined") return false;

    // Check device guest orders
    const guestOrderIdsRaw = localStorage.getItem("printflow_guest_orders");
    const guestOrderIds: string[] = guestOrderIdsRaw ? JSON.parse(guestOrderIdsRaw) : [];
    if (
      guestOrderIds.includes(order.id) ||
      guestOrderIds.includes(order.orderNumber) ||
      guestOrderIds.includes(order.orderId || "")
    ) {
      return true;
    }

    // Check saved guest token for this order
    const savedToken = localStorage.getItem(`printflow_guest_token_${order.orderNumber}`);
    if (savedToken && (savedToken === order.trackingToken || hashTrackingToken(savedToken) === order.trackingTokenHash)) {
      return true;
    }

    // Check URL token parameter
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token");
    if (urlToken && (urlToken === order.trackingToken || hashTrackingToken(urlToken) === order.trackingTokenHash)) {
      return true;
    }

    return false;
  }, [user, order]);

  if (!order) {
    return (
      <div style={{ paddingTop: 32, textAlign: "center" }}>
        <p style={{ color: "var(--pf-text-secondary)" }}>Order not found</p>
        <button className="pf-btn pf-btn-secondary" onClick={onBack}>Go Back</button>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div style={{ paddingTop: 40, textAlign: "center" }} className="pf-animate-in">
        <ShieldAlert size={52} style={{ color: "var(--pf-danger, #ef4444)", margin: "0 auto 16px" }} />
        <h2 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 8px" }}>Order Access Restricted</h2>
        <p style={{ color: "var(--pf-text-secondary)", fontSize: 13, maxWidth: 380, margin: "0 auto 20px" }}>
          For your document privacy and security, this order can only be viewed on the device that created it or via a secure tracking link.
        </p>
        <button className="pf-btn pf-btn-secondary" onClick={onBack}>Go Back</button>
      </div>
    );
  }

  // Map order status to tracking step index
  const getStepIndex = (status: OrderStatus) => {
    switch (status) {
      case "COLLECTED":
      case "COMPLETED":
        return 4;
      case "READY":
        return 3;
      case "PRINTING":
      case "QUALITY_CHECK":
        return 2;
      case "ACCEPTED":
        return 1;
      case "SUBMITTED":
      case "ORDER_RECEIVED":
      case "PAYMENT_PENDING":
      case "ACTION_REQUIRED":
      case "CUSTOMER_RESPONDED":
      default:
        return 0;
    }
  };

  const currentIdx = getStepIndex(order.status);
  const isCancelled = order.status === "CANCELLED" || order.status === "REJECTED";
  const isReady = order.status === "READY";
  const pickupCode = order.pickupCode || (isReady ? "----" : "");

  // Dynamic QR code for counter verification
  const qrData = `PRINTFLOW:${order.orderNumber}:${pickupCode || order.orderNumber}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=4&data=${encodeURIComponent(qrData)}`;

  // WhatsApp click-to-chat
  const shopDisplayName = resolvedShop?.name || "QuickPrint Hub";
  const shopDisplayAddress = resolvedShop?.address || "Shop 12, University Road, Near Gate 3";
  const cleanedShopDigits = (resolvedShop?.phone || "").replace(/\D/g, "");
  const shopPhone = cleanedShopDigits ? (cleanedShopDigits.length === 10 ? `91${cleanedShopDigits}` : cleanedShopDigits) : "919876543210";
  const whatsappUrl = `https://wa.me/${shopPhone}?text=${encodeURIComponent(
    `Hi ${shopDisplayName}, I am checking on my PrintFlow order #${order.orderNumber}.`
  )}`;

  const totalFiles = order.files?.length || items.length || 1;
  const totalPages = order.totalPages || items.reduce((sum, i) => sum + (i.pageCount || 1), 0);

  return (
    <div style={{ paddingTop: 8, paddingBottom: 32 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
        <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>
            #{order.orderNumber}
          </h1>
          <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: "2px 0 0" }}>
            {formatCurrency(order.totalAmount)} • {totalFiles} {totalFiles === 1 ? "file" : "files"} • {totalPages} pages
          </p>
        </div>
      </div>

      {/* Prominent 2-Way Issue Resolution, File Versions & Activity Timeline */}
      <CustomerIssuePanel
        order={order}
        issues={issues}
        fileVersions={fileVersions}
        activity={activityLog}
        loading={issuesLoading}
        customerId={user?.id || order.customerId || "customer"}
        onSyncBundle={(next) => {
          if (next.order) {
            syncOrderRecord({ id: order.id, ...next.order });
          }
          if (next.issues) setIssues(next.issues);
          if (next.fileVersions) setFileVersions(next.fileVersions);
          if (next.newActivities && next.newActivities.length > 0) {
            setActivityLog((prev) => {
              const map = new Map<string, OrderActivityEvent>();
              prev.forEach((e) => map.set(e.activityId, e));
              next.newActivities!.forEach((e) => map.set(e.activityId, e));
              return Array.from(map.values()).sort(
                (a, b) =>
                  new Date(a.timestamp).getTime() -
                  new Date(b.timestamp).getTime()
              );
            });
          }
          if (next.order?.status === "CUSTOMER_RESPONDED") {
            pushOrderNotification({
              id: `notif_issue_resp_${order.id}_${order.activeIssueId || ""}_${next.order.lastIssueUpdatedAt || ""}`,
              userId: "all",
              orderId: order.id,
              type: "CUSTOMER_RESPONDED",
              title: `Customer Responded on #${order.orderNumber}`,
              message: `${order.customerName || "Customer"} uploaded a fix or response for order #${order.orderNumber}.`,
              read: false,
              createdAt: new Date().toISOString(),
            });
          }
        }}
      />

      {/* Screen 16: Prominent READY Screen Banner when order is ready */}
      {isReady && (
        <div
          className="pf-animate-in"
          style={{
            background: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)",
            border: "2px solid #34d399",
            borderRadius: 20,
            padding: 24,
            marginBottom: 20,
            textAlign: "center",
            boxShadow: "0 10px 25px rgba(16, 185, 129, 0.15)",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "#10b981",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 12px",
              color: "white",
            }}
          >
            <Check size={32} strokeWidth={3} />
          </div>

          <h2 style={{ fontSize: 22, fontWeight: 900, color: "#065f46", margin: "0 0 4px" }}>
            Your order is ready!
          </h2>
          <p style={{ fontSize: 13, color: "#047857", margin: "0 0 16px" }}>
            Show this pickup code or scan the QR code at the counter.
          </p>

          {/* Large Pickup Code Box */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              padding: "16px 24px",
              display: "inline-block",
              border: "2px dashed #059669",
              marginBottom: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: "#6b7280", letterSpacing: "0.1em", textTransform: "uppercase" }}>
              PICKUP CODE
            </div>
            <div
              style={{
                fontSize: 42,
                fontWeight: 900,
                letterSpacing: "0.15em",
                color: "#0f172a",
                fontFamily: "monospace",
                lineHeight: 1.1,
                marginTop: 4,
              }}
            >
              {pickupCode}
            </div>
          </div>

          {/* QR Code */}
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
            <div
              style={{
                padding: 10,
                background: "#ffffff",
                borderRadius: 14,
                boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
              }}
            >
              <img
                src={qrCodeUrl}
                alt="Order QR Code"
                style={{ width: 140, height: 140, display: "block" }}
              />
            </div>
          </div>

          <div style={{ fontSize: 12, color: "#065f46", fontWeight: 600 }}>
            {shopDisplayName} • {shopDisplayAddress}
          </div>
        </div>
      )}

      {/* Real-time Order Tracking Stepper */}
      <div className="pf-glass pf-animate-in" style={{ padding: 20, marginBottom: 16 }}>
        <h3
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: "var(--pf-text-tertiary)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: 18,
          }}
        >
          ORDER STATUS
        </h3>

        {isCancelled ? (
          <div style={{ textAlign: "center", padding: "16px 0" }}>
            <div className="pf-badge pf-badge-red" style={{ fontSize: 14, padding: "8px 16px" }}>
              Order {order.status === "REJECTED" ? "Rejected by Shop" : "Cancelled"}
            </div>
          </div>
        ) : (
          <div className="pf-timeline">
            {TRACKING_STEPS.map((step, idx) => {
              const isDone = idx < currentIdx;
              const isCurrent = idx === currentIdx;
              const isPending = idx > currentIdx;
              const isLast = idx === TRACKING_STEPS.length - 1;

              return (
                <div key={step.key} className="pf-timeline-item">
                  <div>
                    <div
                      className={`pf-timeline-dot ${
                        isDone
                          ? "pf-timeline-dot-done"
                          : isCurrent
                          ? "pf-timeline-dot-active"
                          : "pf-timeline-dot-pending"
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
                    <p
                      style={{
                        fontSize: 14,
                        fontWeight: isCurrent ? 700 : 500,
                        color: isPending ? "var(--pf-text-tertiary)" : "var(--pf-text-primary)",
                        margin: 0,
                      }}
                    >
                      {step.label}
                    </p>

                    {/* Step specific subtext */}
                    {isCurrent && (
                      <p style={{ fontSize: 12, color: order.status === "ACTION_REQUIRED" ? "#d97706" : "var(--pf-blue-600)", fontWeight: 600, margin: "2px 0 0" }}>
                        {step.key === "SUBMITTED"
                          ? order.status === "ACTION_REQUIRED"
                            ? "Action required — please upload the requested fix above."
                            : order.status === "CUSTOMER_RESPONDED"
                              ? "Your fix was sent — waiting for shop review."
                              : "Waiting for shop confirmation..."
                          : step.key === "ACCEPTED"
                          ? "Your documents are in the print queue."
                          : step.key === "PRINTING"
                          ? "Your documents are being printed now."
                          : step.key === "READY"
                          ? "Ready at counter! Show pickup code."
                          : ""}
                      </p>
                    )}

                    {isDone && (
                      <p style={{ fontSize: 11, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                        {step.key === "SUBMITTED" && formatDate(order.createdAt)}
                        {step.key === "ACCEPTED" && order.acceptedAt && formatDate(order.acceptedAt)}
                        {step.key === "PRINTING" && (order.printingStartedAt || order.printingAt) && formatDate(order.printingStartedAt || order.printingAt || "")}
                        {step.key === "READY" && order.readyAt && formatDate(order.readyAt)}
                        {step.key === "COLLECTED" && order.collectedAt && formatDate(order.collectedAt)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Shop Details & Direct WhatsApp Contact */}
      <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 20, marginBottom: 16 }}>
        <h3
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: "var(--pf-text-tertiary)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: 10,
          }}
        >
          PICKUP LOCATION
        </h3>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <h4 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 2px" }}>
              {shopDisplayName}
            </h4>
            <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: 0 }}>
              {shopDisplayAddress}
            </p>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pf-btn pf-btn-secondary pf-btn-sm"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              color: "#16a34a",
              borderColor: "#bbf7d0",
              fontWeight: 700,
            }}
          >
            <MessageSquare size={14} />
            Contact Shop
          </a>
        </div>
      </div>

      {/* Payment & Verification Box */}
      <div className="pf-glass pf-animate-in pf-animate-in-delay-2" style={{ padding: 20, marginBottom: 16 }}>
        <h3
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: "var(--pf-text-tertiary)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: 14,
          }}
        >
          PAYMENT DETAILS
        </h3>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={{ fontSize: 14, color: "var(--pf-text-secondary)" }}>Total Amount</span>
          <span style={{ fontSize: 18, fontWeight: 800 }} className="pf-price-total">
            {formatCurrency(order.totalAmount)}
          </span>
        </div>

        {order.paymentMethod === "COUNTER" || order.paymentStatus === "PAY_AT_COUNTER" ? (
          <div
            style={{
              background: "#eff6ff",
              border: "1.5px solid #bfdbfe",
              borderRadius: 12,
              padding: 14,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-blue-600)" }}>
                PAY AT COUNTER
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                {formatCurrency(order.totalAmount)} due at pickup
              </span>
            </div>
            <p style={{ fontSize: 12, color: "var(--pf-text-secondary)", margin: 0 }}>
              Pay by cash or UPI directly when you collect your printed documents.
            </p>
          </div>
        ) : order.paymentStatus === "PAID" ? (
          <div
            style={{
              background: "#f0fdf4",
              border: "1.5px solid #86efac",
              borderRadius: 12,
              padding: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#15803d", fontWeight: 800, fontSize: 13, marginBottom: 4 }}>
              <CheckCircle2 size={16} />
              <span>✓ PAYMENT VERIFIED & COMPLETE</span>
            </div>
            <div style={{ fontSize: 12, color: "#166534" }}>
              {formatCurrency(order.totalAmount)} verified via UPI
              {order.upiRefNumber ? ` • Ref: ${order.upiRefNumber}` : ""}
            </div>
          </div>
        ) : (
          <div
            style={{
              background: "#fffbeb",
              border: "1.5px solid #fde68a",
              borderRadius: 12,
              padding: 14,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#b45309", display: "flex", alignItems: "center", gap: 6 }}>
                <Clock size={14} /> Payment Pending Verification
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: "#78350f" }}>
                {formatCurrency(order.totalAmount)}
              </span>
            </div>
            <p style={{ fontSize: 12, color: "#92400e", margin: 0, lineHeight: 1.4 }}>
              Your UPI payment has been submitted. The print center verifies the bank transaction before handing over documents.
            </p>
            {order.upiRefNumber && (
              <div style={{ fontSize: 11, color: "#78350f", marginTop: 6, fontFamily: "monospace" }}>
                UTR: {order.upiRefNumber}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Documents List */}
      {(items.length > 0 || (order.files && order.files.length > 0)) && (() => {
        const customerEditPerm = resolveCustomerOrderEditPermission(
          order,
          allowPostAcceptEdits
        );
        const trackingToken = getTrackingTokenForOrder(order);

        const openCustomerEditor = async (fileId?: string, key?: string) => {
          setEditorLoadError(null);
          setEditorLoadingId(key || fileId || "default");
          try {
            const loaded = await loadOrderPdfForEditor({
              order,
              fileId,
              fileVersions,
              trackingToken,
            });
            setEditingDoc({
              documentId: loaded.fileId || `order_${order.id}`,
              fileName: loaded.fileName,
              bytes: loaded.bytes,
            });
          } catch (err) {
            setEditorLoadError(
              err instanceof Error ? err.message : "Failed to load PDF for editing."
            );
          } finally {
            setEditorLoadingId(null);
          }
        };

        return (
        <div className="pf-glass pf-animate-in pf-animate-in-delay-3" style={{ padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <h3
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: "var(--pf-text-tertiary)",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                margin: 0,
              }}
            >
              DOCUMENTS
            </h3>
            {isAuthorized && !customerEditPerm.allowed && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#64748b",
                  background: "#f1f5f9",
                  padding: "4px 9px",
                  borderRadius: 999,
                }}
                title={customerEditPerm.reason}
              >
                <Lock size={11} />
                <span>Editing locked ({order.status})</span>
              </span>
            )}
          </div>

          {editorLoadError && (
            <div
              style={{
                marginBottom: 10,
                padding: "8px 12px",
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {editorLoadError}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {items.length > 0 ? items.map((item) => {
              const matchedFile =
                order.files?.find(
                  (f) => f.fileId === item.documentId || f.fileName === item.documentName
                ) || order.files?.[0];
              const isPdf =
                item.documentName.toLowerCase().endsWith(".pdf") ||
                matchedFile?.fileType === "application/pdf";
              return (
              <div key={item.id} style={{ paddingBottom: 10, borderBottom: "1px solid var(--pf-border-subtle)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{item.documentName}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, color: "var(--pf-text-secondary)" }}>
                      {item.pageCount || 1} {item.pageCount === 1 ? "page" : "pages"}
                    </span>
                    {isAuthorized && isPdf && customerEditPerm.allowed && (
                      <button
                        type="button"
                        disabled={editorLoadingId === (matchedFile?.fileId || item.id)}
                        onClick={() =>
                          void openCustomerEditor(matchedFile?.fileId, matchedFile?.fileId || item.id)
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "5px 10px",
                          borderRadius: 9,
                          border: "1px solid #fecdd3",
                          background: "#fff1f2",
                          color: "#be123c",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {editorLoadingId === (matchedFile?.fileId || item.id) ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Pencil size={12} />
                        )}
                        <span>Edit PDF</span>
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                  {PAPER_SIZE_LABELS[item.paperSize]} • {COLOR_MODE_LABELS[item.colorMode]} • {SIDES_LABELS[item.sides]} • {item.copies} {item.copies === 1 ? "copy" : "copies"}
                </div>
              </div>
              );
            }) : (order.files || []).map((f, idx) => {
              const isPdf =
                f.fileName.toLowerCase().endsWith(".pdf") ||
                f.fileType === "application/pdf";
              return (
              <div key={f.fileId || idx} style={{ paddingBottom: 10, borderBottom: "1px solid var(--pf-border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{f.fileName}</div>
                  <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                    {f.pageCount || 1} {(f.pageCount || 1) === 1 ? "page" : "pages"}
                  </div>
                </div>
                {isAuthorized && isPdf && customerEditPerm.allowed && (
                  <button
                    type="button"
                    disabled={editorLoadingId === (f.fileId || `${idx}`)}
                    onClick={() => void openCustomerEditor(f.fileId, f.fileId || `${idx}`)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 11px",
                      borderRadius: 9,
                      border: "1px solid #fecdd3",
                      background: "#fff1f2",
                      color: "#be123c",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {editorLoadingId === (f.fileId || `${idx}`) ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Pencil size={12} />
                    )}
                    <span>Edit PDF</span>
                  </button>
                )}
              </div>
              );
            })}
          </div>
        </div>
        );
      })()}

      {editingDoc && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100020,
            background: "#f8fafc",
          }}
        >
          <DocumentEditor
            documentId={editingDoc.documentId}
            initialFileName={editingDoc.fileName}
            initialBytes={editingDoc.bytes}
            initialPrintConfig={{
              pageSelection: order.printSettings?.pageSelection,
              customPageRange: order.printSettings?.customPageRange,
              copies: order.printSettings?.copies,
            }}
            fullPageHref={`/editor/${encodeURIComponent(editingDoc.documentId)}?orderId=${encodeURIComponent(order.id)}&fileId=${encodeURIComponent(editingDoc.documentId)}${getTrackingTokenForOrder(order) ? `&token=${encodeURIComponent(getTrackingTokenForOrder(order) || "")}` : ""}`}
            orderContext={{
              order,
              fileVersions,
              actorRole: "CUSTOMER",
              allowCustomerPostAcceptEdits: allowPostAcceptEdits,
              trackingToken: getTrackingTokenForOrder(order),
              onOrderSaved: (res) => {
                syncOrderRecord({ id: order.id, ...res.order });
                setFileVersions((prev) => {
                  const nextVersion = res.fileVersion;
                  const existing = prev.map((v) =>
                    nextVersion.isActivePrintSource
                      ? { ...v, isActivePrintSource: false }
                      : v
                  );
                  return [...existing, nextVersion];
                });
                setActivityLog((prev) => [...prev, res.activity]);
              },
            }}
            onClose={() => setEditingDoc(null)}
          />
        </div>
      )}
    </div>
  );
}
