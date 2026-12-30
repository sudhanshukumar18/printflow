"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import {
  X,
  Printer,
  FileText,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Check,
  MessageSquare,
  Banknote,
  Layers,
  Palette,
  BookOpen,
  Maximize2,
  Hash,
  User as UserIcon,
  Phone,
  Sparkles,
  XCircle,
  ExternalLink,
  Loader2,
  FileCheck2,
  AlertTriangle,
  Wand2,
  Pencil,
} from "lucide-react";
import type {
  PrintOrder,
  OrderItem,
  OrderStatus,
  OrderIssue,
  OrderFileVersion,
  OrderActivityEvent,
} from "@/lib/types";
import type { EditorToolTab } from "@/components/editor/document-editor";
import {
  loadOrderPdfForEditor,
  resolveOwnerOrderEditPermission,
} from "@/lib/editor-client";
import { formatCurrency, formatDate } from "@/lib/utils";
import { resolveStorageDownloadUrl } from "@/lib/storage-service";
import {
  fetchOrderIssuesBundle,
  getLocalIssuesBundle,
} from "@/lib/issue-client";
import { useAuth } from "@/contexts/auth-context";
import {
  prepareSingleOrderPrintReadyPdf,
  downloadGeneratedBlob,
  openPrintReadyPdfTab,
  type SmartPrintClientResult,
} from "@/lib/smart-print-client";

const DocumentEditor = dynamic(
  () => import("@/components/editor/document-editor").then((m) => m.DocumentEditor),
  { ssr: false }
);
const OrderIssueOwnerPanel = dynamic(
  () => import("./order-issue-owner-panel").then((m) => m.OrderIssueOwnerPanel),
  { ssr: false }
);
import {
  ORDER_STATUS_LABELS,
  PAPER_SIZE_LABELS,
  COLOR_MODE_LABELS,
  SIDES_LABELS,
  ORIENTATION_LABELS,
} from "@/lib/types";
import { useOrderStore } from "@/contexts/order-store-context";

interface OrderInspectModalProps {
  order: PrintOrder;
  items: OrderItem[];
  onClose: () => void;
  onUpdateStatus: (orderId: string, status: OrderStatus) => void;
  isReadOnly?: boolean;
}

const emptySubscribe = () => () => {};

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function OrderInspectModal({
  order,
  items,
  onClose,
  onUpdateStatus,
  isReadOnly = false,
}: OrderInspectModalProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const { user } = useAuth();
  const { updatePaymentStatus, syncOrderRecord, pushOrderNotification } = useOrderStore();
  const [copied, setCopied] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [showPrintConfirm, setShowPrintConfirm] = useState(false);
  const [selectedPrinter, setSelectedPrinter] = useState("HP LaserJet 4050");
  const [activePreview, setActivePreview] = useState<{
    name: string;
    fileId?: string;
    url?: string;
    mime?: string;
    storagePath?: string;
    loading?: boolean;
  } | null>(null);
  const [ownerEditor, setOwnerEditor] = useState<{
    documentId: string;
    fileName: string;
    bytes: Uint8Array;
    initialTab: EditorToolTab;
    readOnlyWarning: string | null;
  } | null>(null);
  const [ownerEditorOpeningKey, setOwnerEditorOpeningKey] = useState<string | null>(null);
  const [ownerEditorError, setOwnerEditorError] = useState<string | null>(null);
  const [smartPrintLoading, setSmartPrintLoading] = useState(false);
  const [smartPrintError, setSmartPrintError] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [smartPrintResult, setSmartPrintResult] = useState<SmartPrintClientResult | null>(null);

  const [issues, setIssues] = useState<OrderIssue[]>(() =>
    getLocalIssuesBundle(order).issues
  );
  const [fileVersions, setFileVersions] = useState<OrderFileVersion[]>(() =>
    getLocalIssuesBundle(order).fileVersions
  );
  const [activityLog, setActivityLog] = useState<OrderActivityEvent[]>(() =>
    getLocalIssuesBundle(order).activity
  );
  const fetchKey = `${order.id}:${order.lastIssueUpdatedAt || ""}`;
  const [loadedKey, setLoadedKey] = useState<string>("");
  const issuesLoading = loadedKey !== fetchKey;
  const latestOrderRef = useRef(order);

  useEffect(() => {
    latestOrderRef.current = order;
  });

  useEffect(() => {
    let cancelled = false;
    fetchOrderIssuesBundle(latestOrderRef.current)
      .then((bundle) => {
        if (cancelled) return;
        setIssues(bundle.issues);
        setFileVersions(bundle.fileVersions);
        setActivityLog(bundle.activity);
      })
      .catch(() => {
        // Keep local fallback snapshot on transient fetch errors
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(fetchKey);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchKey]);

  useEffect(() => {
    const urlToRevoke = smartPrintResult?.blobUrl;
    return () => {
      if (urlToRevoke) {
        URL.revokeObjectURL(urlToRevoke);
      }
    };
  }, [smartPrintResult]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (ownerEditor) {
        setOwnerEditor(null);
      } else if (activePreview) {
        setActivePreview(null);
      } else if (showPrintConfirm) {
        setShowPrintConfirm(false);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [ownerEditor, activePreview, showPrintConfirm, onClose]);

  const isNew =
    order.status === "SUBMITTED" ||
    order.status === "ORDER_RECEIVED" ||
    order.status === "PAYMENT_PENDING";
  const isActionRequired = order.status === "ACTION_REQUIRED";
  const isCustomerResponded = order.status === "CUSTOMER_RESPONDED";
  const isAccepted = order.status === "ACCEPTED";
  const isPrinting = order.status === "PRINTING";
  const isReady = order.status === "READY";
  const isRejected = order.status === "REJECTED" || order.status === "CANCELLED";
  const isCounter = order.paymentMethod === "COUNTER" || order.paymentStatus === "PAY_AT_COUNTER";
  const isPaid = order.paymentStatus === "PAID" || order.paymentStatus === "PAID_AT_COUNTER";

  const primaryItem = items[0];
  const paperSize = primaryItem?.paperSize || order.printSettings?.paperSize || "A4";
  const colorMode = primaryItem?.colorMode || order.printSettings?.colorMode || "BW";
  const sides = primaryItem?.sides || order.printSettings?.sides || "SINGLE";
  const orientation = primaryItem?.orientation || order.printSettings?.orientation || "AUTO";
  const copies = primaryItem?.copies || order.printSettings?.copies || 1;
  const totalPages = order.totalPages || items.reduce((s, i) => s + (i.pageCount || 1), 0) || 1;

  // Normalize file entries across OrderItem[] and order.files[]
  const displayFiles =
    items.length > 0
      ? items.map((item, idx) => {
          const matchedFile =
            order.files?.find((f) => f.fileId === item.documentId || f.fileName === item.documentName) ||
            order.files?.[idx];
          return {
            id: item.id || `${idx}`,
            fileId: matchedFile?.fileId || item.documentId,
            name: item.documentName,
            pages: item.pageCount || 1,
            copies: item.copies || copies,
            url: matchedFile?.fileUrl,
            mime: matchedFile?.fileType || item.mimeType,
            storagePath: matchedFile?.storagePath,
          };
        })
      : (order.files || []).map((f, idx) => ({
          id: f.fileId || `${idx}`,
          fileId: f.fileId || `${idx}`,
          name: f.fileName,
          pages: f.pageCount || 1,
          copies,
          url: f.fileUrl,
          mime: f.fileType,
          storagePath: f.storagePath,
        }));

  const totalFiles = displayFiles.length || 1;

  const extraServices = Array.from(
    new Set(items.flatMap((i) => (i.services || []).map((s) => s.name)).filter(Boolean))
  );

  // WhatsApp click-to-chat link
  const customerPhoneClean = order.customerPhone ? order.customerPhone.replace(/\D/g, "") : "";
  const whatsappUrl = customerPhoneClean
    ? `https://wa.me/${customerPhoneClean}?text=${encodeURIComponent(
        isReady
          ? `PrintFlow: Your order #${order.orderNumber} is ready for pickup! Pickup code: ${order.pickupCode || ""}.`
          : `PrintFlow: Regarding your print order #${order.orderNumber}...`
      )}`
    : null;

  const customerName = order.customerName || "Walk-in Customer";
  const customerInitial = customerName.trim().charAt(0).toUpperCase() || "C";

  const handleCopyJobTicket = () => {
    const ticket = `PrintFlow Job Ticket #${order.orderNumber}
Customer: ${customerName} (${order.customerPhone || "No phone"})
Status: ${ORDER_STATUS_LABELS[order.status] || order.status}
Total Amount: ₹${order.totalAmount}
Payment: ${order.paymentStatus}
Items:
${displayFiles
  .map(
    (f) =>
      `- ${f.name}: ${pluralize(f.pages, "page", "pages")}, ${pluralize(f.copies, "copy", "copies")}, ${paperSize} ${colorMode}, ${SIDES_LABELS[sides]}`
  )
  .join("\n")}`;

    navigator.clipboard?.writeText(ticket);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenPreview = async (file: { name: string; fileId?: string; url?: string; mime?: string; storagePath?: string }) => {
    if (file.url) {
      setActivePreview({ name: file.name, fileId: file.fileId, url: file.url, mime: file.mime, storagePath: file.storagePath, loading: false });
      return;
    }

    if (file.storagePath) {
      setActivePreview({ name: file.name, fileId: file.fileId, mime: file.mime, storagePath: file.storagePath, loading: true });
      const resolvedUrl = await resolveStorageDownloadUrl(file.storagePath);
      setActivePreview((prev) =>
        prev && prev.name === file.name
          ? { ...prev, url: resolvedUrl || undefined, loading: false }
          : prev
      );
      return;
    }

    setActivePreview({ name: file.name, fileId: file.fileId, mime: file.mime, loading: false });
  };

  const handleOpenOwnerEditor = async (opts?: {
    fileId?: string;
    versionId?: string;
    toolTab?: EditorToolTab;
    key?: string;
  }) => {
    const key = opts?.key || opts?.fileId || opts?.versionId || "smart-print";
    setOwnerEditorError(null);
    setOwnerEditorOpeningKey(key);
    try {
      const loaded = await loadOrderPdfForEditor({
        order,
        fileId: opts?.fileId,
        versionId: opts?.versionId,
        fileVersions,
        trackingToken: order.trackingToken || null,
      });
      const perm = resolveOwnerOrderEditPermission(order);
      setActivePreview(null);
      setOwnerEditor({
        documentId: loaded.fileId || `order_${order.id}`,
        fileName: loaded.fileName,
        bytes: loaded.bytes,
        initialTab: opts?.toolTab || "selection",
        readOnlyWarning: isReadOnly
          ? "Preview-only shop view: saving edits back to this order is disabled."
          : perm.allowed
            ? null
            : perm.reason,
      });
    } catch (err) {
      setOwnerEditorError(
        err instanceof Error ? err.message : "Failed to load PDF into Document Editor."
      );
    } finally {
      setOwnerEditorOpeningKey(null);
    }
  };

  const handleDownloadFile = async (file: { name: string; url?: string; storagePath?: string }) => {
    const resolvedUrl = file.url || (file.storagePath ? await resolveStorageDownloadUrl(file.storagePath) : null);
    if (resolvedUrl) {
      const a = document.createElement("a");
      a.href = resolvedUrl;
      a.download = file.name;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
      return;
    }
    setDownloadNotice(`File "${file.name}" has no cloud download URL stored for this order.`);
    setTimeout(() => setDownloadNotice(null), 2800);
  };

  const handlePrintConfirm = () => {
    onUpdateStatus(order.id, "PRINTING");
    setShowPrintConfirm(false);
  };

  const pageSelectionMode = order.printSettings?.pageSelection || "ALL";
  const requestedPageRange =
    pageSelectionMode === "CUSTOM"
      ? order.printSettings?.customPageRange || primaryItem?.selectedPages || ""
      : "ALL";

  const handlePrepareSmartPrint = async (fallbackToAllOnInvalidRange = false) => {
    if (smartPrintLoading) return;
    setSmartPrintLoading(true);
    setSmartPrintError(null);

    try {
      const result = await prepareSingleOrderPrintReadyPdf({
        order,
        items,
        overrides: fallbackToAllOnInvalidRange
          ? { fallbackToAllOnInvalidRange: true }
          : undefined,
      });
      setSmartPrintResult(result);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to prepare Print-Ready PDF.";
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : undefined;
      setSmartPrintError({ message, code });
    } finally {
      setSmartPrintLoading(false);
    }
  };

  if (!isClient) return null;

  const statusBadgeStyle = isReady
    ? { bg: "#dcfce7", color: "#15803d", border: "#86efac" }
    : isPrinting
    ? { bg: "#ffedd5", color: "#c2410c", border: "#fdba74" }
    : isRejected
    ? { bg: "#fee2e2", color: "#b91c1c", border: "#fca5a5" }
    : isCustomerResponded
    ? { bg: "#ede9fe", color: "#6d28d9", border: "#c4b5fd" }
    : isActionRequired
    ? { bg: "#fef3c7", color: "#b45309", border: "#fcd34d" }
    : isNew
    ? { bg: "#e0f2fe", color: "#0369a1", border: "#7dd3fc" }
    : { bg: "#fef3c7", color: "#b45309", border: "#fcd34d" };

  const modalContent = (
    <div
      id="pf-order-inspect-portal"
      role="dialog"
      aria-modal="true"
      aria-label={`Order #${order.orderNumber}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.62)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        padding: "16px",
      }}
      onClick={onClose}
    >
      {/* Main Order Inspect Card */}
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 660,
          maxHeight: "90vh",
          backgroundColor: "#ffffff",
          borderRadius: 22,
          border: "1px solid rgba(226, 232, 240, 0.9)",
          boxShadow: "0 28px 60px -15px rgba(15, 23, 42, 0.38)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div
          style={{
            height: 4,
            width: "100%",
            background: "var(--pf-accent-gradient, linear-gradient(90deg, #2563eb, #4f46e5))",
            flexShrink: 0,
          }}
        />

        {/* Header */}
        <div
          style={{
            padding: "16px 22px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#ffffff",
            flexShrink: 0,
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: "var(--pf-accent-light, #eff6ff)",
                border: "1px solid #dbeafe",
                color: "var(--pf-accent, #2563eb)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Printer size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ fontSize: 18, fontWeight: 900, margin: 0, color: "#0f172a", letterSpacing: "-0.02em" }}>
                  #{order.orderNumber}
                </h2>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: statusBadgeStyle.bg,
                    color: statusBadgeStyle.color,
                    border: `1px solid ${statusBadgeStyle.border}`,
                  }}
                >
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
              </div>
              <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                Received {formatDate(order.createdAt)}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleCopyJobTicket}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 12px",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                background: copied ? "#ecfdf5" : "#ffffff",
                color: copied ? "#047857" : "#475569",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
              title="Copy Job Ticket"
            >
              {copied ? <Check size={14} color="#059669" /> : <Copy size={14} />}
              <span>{copied ? "Copied" : "Ticket"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close order details"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                background: "#f8fafc",
                color: "#475569",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              title="Close (Esc)"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            padding: "20px 22px",
            overflowY: "auto",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 18,
            background: "#fcfdff",
          }}
        >
          {/* CUSTOMER SECTION */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "#64748b",
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                marginBottom: 8,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <UserIcon size={12} />
              <span>Customer</span>
            </div>
            <div
              style={{
                padding: "13px 16px",
                background: "#ffffff",
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.03)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #e0e7ff, #dbeafe)",
                    color: "#3730a3",
                    fontWeight: 800,
                    fontSize: 15,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {customerInitial}
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                    {customerName}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: "#64748b",
                      marginTop: 2,
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Phone size={11.5} color="#94a3b8" />
                    <span>{order.customerPhone || "No phone provided"}</span>
                  </div>
                </div>
              </div>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 13px",
                    borderRadius: 10,
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    color: "#15803d",
                    fontSize: 12.5,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  <MessageSquare size={14} />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          {/* FILES SECTION */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "#64748b",
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                marginBottom: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span>Files ({totalFiles})</span>
              {downloadNotice && (
                <span style={{ fontSize: 11, fontWeight: 600, color: "#0284c7", textTransform: "none", letterSpacing: 0 }}>
                  {downloadNotice}
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {displayFiles.map((file) => (
                <div
                  key={file.id}
                  style={{
                    padding: "12px 14px",
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 13,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#dc2626",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <FileText size={17} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: "#0f172a",
                          margin: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {file.name}
                      </p>
                      <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                        {pluralize(file.pages, "page", "pages")} • {pluralize(file.copies, "copy", "copies")}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {(file.name.toLowerCase().endsWith(".pdf") ||
                      file.mime === "application/pdf") &&
                      !order.documentPurged && (
                        <button
                          type="button"
                          disabled={ownerEditorOpeningKey === (file.fileId || file.id)}
                          onClick={() =>
                            void handleOpenOwnerEditor({
                              fileId: file.fileId,
                              key: file.fileId || file.id,
                            })
                          }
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
                          {ownerEditorOpeningKey === (file.fileId || file.id) ? (
                            <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
                          ) : (
                            <Pencil size={12} />
                          )}
                          <span>Edit PDF</span>
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => void handleOpenPreview(file)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 11px",
                        borderRadius: 9,
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        color: "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Eye size={13} />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadFile(file)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 11px",
                        borderRadius: 9,
                        border: "1px solid transparent",
                        background: "#f1f5f9",
                        color: "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Download size={13} />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PRINT SETTINGS (Balanced 3x2 Grid) */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "#64748b",
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                marginBottom: 8,
              }}
            >
              Print Settings
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              {[
                { icon: Maximize2, label: "Paper Size", value: PAPER_SIZE_LABELS[paperSize] || paperSize },
                {
                  icon: Palette,
                  label: "Color Mode",
                  value: COLOR_MODE_LABELS[colorMode] || colorMode,
                  accent: colorMode === "COLOR" ? "#2563eb" : undefined,
                },
                { icon: BookOpen, label: "Sides", value: SIDES_LABELS[sides] || sides },
                { icon: Layers, label: "Orientation", value: ORIENTATION_LABELS[orientation] || orientation },
                { icon: FileText, label: "Total Pages", value: pluralize(totalPages, "page", "pages") },
                { icon: Hash, label: "Copies", value: pluralize(copies, "copy", "copies") },
              ].map((spec) => {
                const SpecIcon = spec.icon;
                return (
                  <div
                    key={spec.label}
                    style={{
                      padding: "10px 12px",
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: 12,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 11,
                        color: "#64748b",
                        fontWeight: 600,
                        marginBottom: 3,
                      }}
                    >
                      <SpecIcon size={11.5} color="#94a3b8" />
                      <span>{spec.label}</span>
                    </div>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: spec.accent || "#0f172a",
                      }}
                    >
                      {spec.value}
                    </div>
                  </div>
                );
              })}
            </div>

            {extraServices.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>Finishing:</span>
                {extraServices.map((srv) => (
                  <span
                    key={srv}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 999,
                      background: "#eef2ff",
                      color: "#4338ca",
                      border: "1px solid #c7d2fe",
                    }}
                  >
                    <Sparkles size={10} />
                    {srv}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* SMART PRINT ENGINE — 1-CLICK PRE-CONFIGURED PRINT OUTPUT */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "#64748b",
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                marginBottom: 8,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Wand2 size={12} />
              <span>Smart Print Engine</span>
            </div>

            <div
              style={{
                padding: "14px 16px",
                background: "#ffffff",
                border: "1.5px solid #dbeafe",
                borderRadius: 14,
                boxShadow: "0 2px 8px rgba(37, 99, 235, 0.06)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>
                    1-Click Normalized Print Output
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 3, lineHeight: 1.45 }}>
                    Pages:{" "}
                    <strong style={{ color: "#334155" }}>
                      {pageSelectionMode === "CUSTOM" && requestedPageRange
                        ? requestedPageRange
                        : `All (${totalPages})`}
                    </strong>{" "}
                    • Orientation:{" "}
                    <strong style={{ color: "#334155" }}>
                      {ORIENTATION_LABELS[orientation] || orientation}
                    </strong>{" "}
                    • Copies:{" "}
                    <strong style={{ color: "#334155" }}>{copies}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={smartPrintLoading || Boolean(order.documentPurged)}
                  onClick={() => void handlePrepareSmartPrint(false)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "9px 15px",
                    borderRadius: 10,
                    border: "none",
                    background: order.documentPurged
                      ? "#cbd5e1"
                      : "var(--pf-accent-gradient, linear-gradient(135deg, #2563eb, #4f46e5))",
                    color: "#ffffff",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor:
                      smartPrintLoading || order.documentPurged
                        ? "not-allowed"
                        : "pointer",
                    opacity: smartPrintLoading ? 0.78 : 1,
                    boxShadow: order.documentPurged
                      ? "none"
                      : "0 4px 12px var(--pf-accent-shadow, rgba(37, 99, 235, 0.24))",
                    flexShrink: 0,
                  }}
                >
                  {smartPrintLoading ? (
                    <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
                  ) : (
                    <FileCheck2 size={15} />
                  )}
                  <span>
                    {smartPrintLoading
                      ? "Preparing PDF..."
                      : smartPrintResult
                        ? "Regenerate Print-Ready PDF"
                        : "Prepare Print-Ready PDF"}
                  </span>
                </button>
                {!order.documentPurged && (
                  <button
                    type="button"
                    disabled={ownerEditorOpeningKey === "smart-print"}
                    onClick={() =>
                      void handleOpenOwnerEditor({ key: "smart-print" })
                    }
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "9px 13px",
                      borderRadius: 10,
                      border: "1px solid #fecdd3",
                      background: "#fff1f2",
                      color: "#be123c",
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {ownerEditorOpeningKey === "smart-print" ? (
                      <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                    ) : (
                      <Pencil size={14} />
                    )}
                    <span>Edit PDF</span>
                  </button>
                )}
              </div>

              {ownerEditorError && (
                <div
                  style={{
                    marginTop: 10,
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    fontSize: 12,
                    color: "#b91c1c",
                  }}
                >
                  {ownerEditorError}
                </div>
              )}

              {order.documentPurged && (
                <div
                  style={{
                    marginTop: 10,
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    fontSize: 12,
                    color: "#64748b",
                  }}
                >
                  Source documents were already purged per file retention policy.
                </div>
              )}

              {smartPrintError && (
                <div
                  style={{
                    marginTop: 12,
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#b91c1c",
                    fontSize: 12,
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 7, flex: 1 }}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{smartPrintError.message}</span>
                  </div>
                  {smartPrintError.code === "INVALID_PAGE_RANGE" && (
                    <button
                      type="button"
                      onClick={() => void handlePrepareSmartPrint(true)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: 8,
                        border: "1px solid #fca5a5",
                        background: "#ffffff",
                        color: "#b91c1c",
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      Print All Pages Instead
                    </button>
                  )}
                </div>
              )}

              {smartPrintResult && (
                <div
                  style={{
                    marginTop: 12,
                    padding: "12px 14px",
                    borderRadius: 12,
                    background: "#f0fdf4",
                    border: "1px solid #86efac",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                      marginBottom: 8,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12.5,
                        fontWeight: 800,
                        color: "#15803d",
                      }}
                    >
                      <CheckCircle2 size={15} />
                      <span>
                        Print-Ready PDF Generated •{" "}
                        {pluralize(smartPrintResult.totalOutputPages, "page", "pages")} (
                        {smartPrintResult.totalPagesPerCopy}p × {smartPrintResult.copies}{" "}
                        {smartPrintResult.copies === 1 ? "copy" : "copies"})
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#166534",
                        background: "#dcfce7",
                        padding: "2px 8px",
                        borderRadius: 999,
                      }}
                    >
                      {ORIENTATION_LABELS[smartPrintResult.appliedOrientation] ||
                        smartPrintResult.appliedOrientation}
                    </span>
                  </div>

                  {smartPrintResult.warnings.length > 0 && (
                    <div
                      style={{
                        marginBottom: 9,
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        fontSize: 11.5,
                        color: "#92400e",
                      }}
                    >
                      {smartPrintResult.warnings.join(" • ")}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() =>
                        downloadGeneratedBlob(
                          smartPrintResult.blob,
                          smartPrintResult.fileName
                        )
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "none",
                        background: "#16a34a",
                        color: "#ffffff",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Download size={13} />
                      <span>Download PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintReadyPdfTab(smartPrintResult.blobUrl)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "1px solid #86efac",
                        background: "#ffffff",
                        color: "#15803d",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Printer size={13} />
                      <span>Open Print View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePreview({
                          name: smartPrintResult.fileName,
                          url: smartPrintResult.blobUrl,
                          mime: "application/pdf",
                          loading: false,
                        })
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "1px solid #bbf7d0",
                        background: "#ffffff",
                        color: "#166534",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Eye size={13} />
                      <span>Preview</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* PAYMENT & VERIFICATION SECTION */}
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "#64748b",
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                marginBottom: 8,
              }}
            >
              Payment &amp; Verification
            </div>

            {isCounter ? (
              <div
                style={{
                  padding: "14px 16px",
                  background: "#eff6ff",
                  border: "1.5px solid #bfdbfe",
                  borderRadius: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1d4ed8", display: "flex", alignItems: "center", gap: 6 }}>
                    <Banknote size={16} /> Pay at Counter
                  </div>
                  <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                    Collect payment at pickup before handover
                  </div>
                </div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#1e3a8a", fontVariantNumeric: "tabular-nums" }}>
                  {formatCurrency(order.totalAmount)}
                </div>
              </div>
            ) : isPaid ? (
              <div
                style={{
                  padding: "14px 16px",
                  background: "#f0fdf4",
                  border: "1.5px solid #86efac",
                  borderRadius: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#15803d", display: "flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={16} /> Paid via UPI
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#14532d", fontVariantNumeric: "tabular-nums" }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                </div>
                {order.upiRefNumber && (
                  <div style={{ fontSize: 12, color: "#166534", fontFamily: "monospace", marginTop: 6 }}>
                    UTR: {order.upiRefNumber}
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: "15px 16px",
                  background: "#fffbeb",
                  border: "1.5px solid #fde68a",
                  borderRadius: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: "#b45309", display: "flex", alignItems: "center", gap: 6, letterSpacing: "0.02em" }}>
                      <Clock size={15} /> UPI PAYMENT PENDING VERIFICATION
                    </div>
                    <p style={{ fontSize: 12, color: "#92400e", margin: "5px 0 0" }}>
                      Customer submitted payment. Check your bank app or UPI history before verifying.
                    </p>
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#78350f", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                </div>

                {order.upiRefNumber && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "#78350f",
                      background: "#fef3c7",
                      border: "1px solid #fcd34d",
                      padding: "4px 10px",
                      borderRadius: 8,
                      display: "inline-block",
                      fontFamily: "monospace",
                      marginTop: 10,
                    }}
                  >
                    Customer UTR: <strong>{order.upiRefNumber}</strong>
                  </div>
                )}

                {!isReadOnly && (
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      onClick={() => {
                        updatePaymentStatus(order.id, "PAID", {
                          verifiedBy: "Shop Owner",
                        });
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "8px 14px",
                        borderRadius: 10,
                        border: "none",
                        background: "linear-gradient(135deg, #16a34a, #059669)",
                        color: "#ffffff",
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: "pointer",
                        boxShadow: "0 4px 12px rgba(22, 163, 74, 0.25)",
                      }}
                    >
                      <CheckCircle2 size={15} />
                      <span>Verify &amp; Mark Paid ({formatCurrency(order.totalAmount)})</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CUSTOMER NOTE */}
          {order.customerNotes && (
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  letterSpacing: "0.07em",
                  textTransform: "uppercase",
                  marginBottom: 6,
                }}
              >
                Customer Note
              </div>
              <div
                style={{
                  padding: "11px 14px",
                  background: "#f1f5f9",
                  borderRadius: 10,
                  fontSize: 13,
                  color: "#334155",
                  fontStyle: "italic",
                }}
              >
                &ldquo;{order.customerNotes}&rdquo;
              </div>
            </div>
          )}

          {/* QUICK ISSUES, FILE VERSIONS & ACTIVITY TIMELINE */}
          <OrderIssueOwnerPanel
            order={order}
            issues={issues}
            fileVersions={fileVersions}
            activity={activityLog}
            loading={issuesLoading}
            isReadOnly={isReadOnly}
            ownerId={user?.id || "shop_owner"}
            ownerName={user?.fullName || "Shop Owner"}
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
              if (next.order?.status === "ACTION_REQUIRED" && next.order.activeIssueId) {
                pushOrderNotification({
                  id: `notif_issue_open_${order.id}_${next.order.activeIssueId}`,
                  userId: order.customerId,
                  orderId: order.id,
                  type: "ACTION_REQUIRED",
                  title: `Action Required on #${order.orderNumber}`,
                  message: `The print shop requested an update for order #${order.orderNumber}.`,
                  read: false,
                  createdAt: new Date().toISOString(),
                });
              } else if (next.order?.issueStatus === "RESOLVED") {
                pushOrderNotification({
                  id: `notif_issue_resolved_${order.id}_${Date.now()}`,
                  userId: order.customerId,
                  orderId: order.id,
                  type: "ISSUE_RESOLVED",
                  title: `Issue Resolved on #${order.orderNumber}`,
                  message: `Your correction for order #${order.orderNumber} has been resolved by the shop.`,
                  read: false,
                  createdAt: new Date().toISOString(),
                });
              }
            }}
            onPreviewAsset={(asset) =>
              setActivePreview({
                name: asset.name,
                url: asset.url,
                mime: asset.mime,
                storagePath: asset.storagePath,
                loading: false,
              })
            }
            onCloseParent={onClose}
          />

          {/* PICKUP CODE BANNER */}
          {isReady && (
            <div
              style={{
                padding: 16,
                background: "#ecfdf5",
                border: "1.5px solid #34d399",
                borderRadius: 14,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: "#065f46", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                Pickup Code
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, fontFamily: "monospace", letterSpacing: "0.12em", color: "#0f172a" }}>
                {order.pickupCode || "----"}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div
          style={{
            padding: "14px 22px",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: "#ffffff",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "9px 16px",
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              color: "#475569",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Close
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {(isNew || isActionRequired || isCustomerResponded) && !isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateStatus(order.id, "REJECTED");
                    onClose();
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "9px 14px",
                    borderRadius: 10,
                    border: "1px solid #fecaca",
                    background: "#fef2f2",
                    color: "#dc2626",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <XCircle size={15} />
                  <span>Reject Order</span>
                </button>
                {!isActionRequired && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateStatus(order.id, "ACCEPTED");
                        onClose();
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "9px 15px",
                        borderRadius: 10,
                        border: "1px solid #bfdbfe",
                        background: "#eff6ff",
                        color: "#1d4ed8",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Check size={15} />
                      <span>{isCustomerResponded ? "Accept After Response" : "Accept Order"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateStatus(order.id, "ACCEPTED");
                        setShowPrintConfirm(true);
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "9px 18px",
                        borderRadius: 10,
                        border: "none",
                        background: "var(--pf-accent-gradient, linear-gradient(135deg, #2563eb, #4f46e5))",
                        color: "#ffffff",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        boxShadow: "0 4px 14px var(--pf-accent-shadow, rgba(37, 99, 235, 0.28))",
                      }}
                    >
                      <Printer size={15} />
                      <span>Accept &amp; Print</span>
                    </button>
                  </>
                )}
              </>
            )}

            {isAccepted && !isReadOnly && (
              <button
                type="button"
                onClick={() => setShowPrintConfirm(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 18px",
                  borderRadius: 10,
                  border: "none",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #2563eb, #4f46e5))",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 4px 14px var(--pf-accent-shadow, rgba(37, 99, 235, 0.28))",
                }}
              >
                <Printer size={16} />
                <span>Print Order</span>
              </button>
            )}

            {isPrinting && !isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  onUpdateStatus(order.id, "READY");
                  onClose();
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 18px",
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #16a34a, #059669)",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(22, 163, 74, 0.28)",
                }}
              >
                <CheckCircle2 size={16} />
                <span>Mark as Ready</span>
              </button>
            )}

            {isReady && !isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  if (isCounter) {
                    updatePaymentStatus(order.id, "PAID_AT_COUNTER");
                  }
                  onUpdateStatus(order.id, "COLLECTED");
                  onClose();
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 18px",
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #16a34a, #059669)",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(22, 163, 74, 0.28)",
                }}
              >
                <CheckCircle2 size={16} />
                <span>{isCounter ? "Mark Paid & Collected" : "Mark as Collected"}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Print Confirmation Modal */}
      {showPrintConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100010,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(15, 23, 42, 0.68)",
            backdropFilter: "blur(4px)",
            padding: 16,
          }}
          onClick={(e) => {
            e.stopPropagation();
            setShowPrintConfirm(false);
          }}
        >
          <div
            className="pf-animate-in"
            style={{
              width: "100%",
              maxWidth: 440,
              background: "#ffffff",
              borderRadius: 18,
              padding: 24,
              border: "1px solid #e2e8f0",
              boxShadow: "0 24px 50px rgba(15, 23, 42, 0.32)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: "0 0 8px" }}>
              Print Order #{order.orderNumber}?
            </h3>
            <p style={{ fontSize: 13.5, color: "#64748b", margin: "0 0 18px", lineHeight: 1.5 }}>
              {pluralize(totalFiles, "file", "files")} • {pluralize(totalPages, "page", "pages")} •{" "}
              {PAPER_SIZE_LABELS[paperSize]} • {COLOR_MODE_LABELS[colorMode]} • {SIDES_LABELS[sides]} •{" "}
              {pluralize(copies, "copy", "copies")}
            </p>

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: 6,
                }}
              >
                Target Printer
              </label>
              <select
                className="pf-input"
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                style={{ fontWeight: 600 }}
              >
                <option value="HP LaserJet 4050">HP LaserJet 4050 (Laser • B&amp;W • Fast)</option>
                <option value="Canon imageRUNNER 2625">Canon imageRUNNER 2625 (Multi-Function)</option>
                <option value="Epson EcoTank L805">Epson EcoTank L805 (High Res Color)</option>
              </select>
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setShowPrintConfirm(false)}
                style={{
                  padding: "9px 16px",
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  color: "#475569",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={smartPrintLoading || Boolean(order.documentPurged)}
                onClick={() => {
                  setShowPrintConfirm(false);
                  void handlePrepareSmartPrint(false);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 14px",
                  borderRadius: 10,
                  border: "1px solid #bfdbfe",
                  background: "#eff6ff",
                  color: "#1d4ed8",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor:
                    smartPrintLoading || order.documentPurged
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                <FileCheck2 size={15} />
                <span>Prepare Print-Ready PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrintConfirm}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 16px",
                  borderRadius: 10,
                  border: "none",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #2563eb, #4f46e5))",
                  color: "#ffffff",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Printer size={15} />
                <span>Print {pluralize(totalPages, "Page", "Pages")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* File Preview Modal */}
      {activePreview && (() => {
        const previewUrl = activePreview.url;
        const isImagePreview = Boolean(
          previewUrl &&
            (/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(activePreview.name) ||
              activePreview.mime?.startsWith("image/") ||
              previewUrl.startsWith("data:image/"))
        );
        const isPdfPreview = Boolean(
          previewUrl &&
            (/\.pdf$/i.test(activePreview.name) ||
              activePreview.mime === "application/pdf" ||
              previewUrl.startsWith("data:application/pdf"))
        );

        return (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 100020,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(15, 23, 42, 0.74)",
              backdropFilter: "blur(6px)",
              padding: 16,
            }}
            onClick={(e) => {
              e.stopPropagation();
              setActivePreview(null);
            }}
          >
            <div
              className="pf-animate-in"
              style={{
                width: "100%",
                maxWidth: isPdfPreview ? 720 : 560,
                background: "#ffffff",
                borderRadius: 18,
                padding: 20,
                border: "1px solid #e2e8f0",
                boxShadow: "0 24px 50px rgba(15, 23, 42, 0.35)",
                textAlign: "center",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
                <span style={{ fontSize: 14.5, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {activePreview.name}
                </span>
                <button
                  type="button"
                  onClick={() => setActivePreview(null)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    border: "1px solid #e2e8f0",
                    background: "#f8fafc",
                    color: "#475569",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              {activePreview.loading ? (
                <div
                  style={{
                    padding: "48px 18px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    marginBottom: 16,
                    color: "#475569",
                  }}
                >
                  <Loader2 size={28} color="#2563eb" style={{ margin: "0 auto 10px", animation: "spin 1s linear infinite" }} />
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Loading document preview...</div>
                </div>
              ) : isImagePreview && previewUrl ? (
                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 16,
                    maxHeight: "65vh",
                    overflow: "auto",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt={activePreview.name}
                    style={{ maxWidth: "100%", maxHeight: "60vh", objectFit: "contain", borderRadius: 8 }}
                  />
                </div>
              ) : isPdfPreview && previewUrl ? (
                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    overflow: "hidden",
                    marginBottom: 16,
                    height: "62vh",
                    minHeight: 380,
                  }}
                >
                  <iframe
                    src={previewUrl}
                    title={activePreview.name}
                    style={{ width: "100%", height: "100%", border: "none", background: "#ffffff" }}
                  />
                </div>
              ) : previewUrl ? (
                <div
                  style={{
                    padding: "28px 18px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    marginBottom: 16,
                  }}
                >
                  <FileText size={40} color="#2563eb" style={{ margin: "0 auto 10px" }} />
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
                    Office Document Attached
                  </div>
                  <div style={{ fontSize: 12.5, color: "#64748b" }}>
                    Use Download below to open and print in Word / PowerPoint ({PAPER_SIZE_LABELS[paperSize]} • {COLOR_MODE_LABELS[colorMode]}).
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    padding: "28px 18px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    marginBottom: 16,
                  }}
                >
                  <FileText size={40} color="#94a3b8" style={{ margin: "0 auto 10px" }} />
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
                    Preview unavailable for this order
                  </div>
                  <div style={{ fontSize: 12.5, color: "#64748b", lineHeight: 1.5 }}>
                    No stored file link was attached to this order (it may have been created before cloud upload sync or already purged).
                  </div>
                </div>
              )}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {isPdfPreview && !order.documentPurged && (
                  <button
                    type="button"
                    disabled={ownerEditorOpeningKey === "preview-modal"}
                    onClick={() =>
                      void handleOpenOwnerEditor({
                        fileId: activePreview.fileId,
                        key: "preview-modal",
                      })
                    }
                    style={{
                      flex: 1,
                      padding: "9px 14px",
                      borderRadius: 10,
                      border: "1px solid #fecdd3",
                      background: "#fff1f2",
                      color: "#be123c",
                      fontSize: 13,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      cursor: "pointer",
                    }}
                  >
                    <Pencil size={14} />
                    <span>Edit PDF</span>
                  </button>
                )}
                {previewUrl && (
                  <>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        flex: 1,
                        padding: "9px 14px",
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        color: "#0f172a",
                        fontSize: 13,
                        fontWeight: 700,
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>Open</span>
                    </a>
                    <a
                      href={previewUrl}
                      download={activePreview.name}
                      style={{
                        flex: 1,
                        padding: "9px 14px",
                        borderRadius: 10,
                        border: "none",
                        background: "var(--pf-accent-gradient, linear-gradient(135deg, #2563eb, #4f46e5))",
                        color: "#ffffff",
                        fontSize: 13,
                        fontWeight: 700,
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                      }}
                    >
                      <Download size={14} />
                      <span>Download</span>
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setActivePreview(null)}
                  style={{
                    flex: previewUrl ? 0.8 : 1,
                    padding: "9px 16px",
                    borderRadius: 10,
                    border: "1px solid #e2e8f0",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Advanced PDF Document Editor Overlay */}
      {ownerEditor && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100040,
            background: "#f8fafc",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <DocumentEditor
            documentId={ownerEditor.documentId}
            initialFileName={ownerEditor.fileName}
            initialBytes={ownerEditor.bytes}
            initialToolTab={ownerEditor.initialTab}
            readOnlyWarning={ownerEditor.readOnlyWarning}
            initialPrintConfig={{
              pageSelection: order.printSettings?.pageSelection,
              customPageRange: order.printSettings?.customPageRange,
              copies: order.printSettings?.copies,
            }}
            fullPageHref={`/editor/${encodeURIComponent(ownerEditor.documentId)}?orderId=${encodeURIComponent(order.id)}&fileId=${encodeURIComponent(ownerEditor.documentId)}`}
            orderContext={{
              order,
              fileVersions,
              actorRole: user?.role === "ADMIN" ? "ADMIN" : "OWNER",
              trackingToken: order.trackingToken || null,
              onOrderSaved: (res) => {
                syncOrderRecord({ id: order.id, ...res.order });
                setFileVersions((prev) => {
                  const nextVersion = res.fileVersion;
                  const updated = prev.map((v) =>
                    nextVersion.isActivePrintSource
                      ? { ...v, isActivePrintSource: false }
                      : v
                  );
                  return [...updated, nextVersion];
                });
                setActivityLog((prev) => [...prev, res.activity]);
                setSmartPrintResult(null);
              },
              onAcceptOrderAndPrint: (id) => {
                onUpdateStatus(id, "ACCEPTED");
                setShowPrintConfirm(true);
              },
              onOpenPrintModal: () => {
                setShowPrintConfirm(true);
              },
            }}
            onClose={() => setOwnerEditor(null)}
          />
        </div>
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
}
