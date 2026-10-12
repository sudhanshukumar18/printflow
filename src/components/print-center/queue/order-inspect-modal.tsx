"use client";

import React, { useState } from "react";
import {
  X, Printer, FileText, CheckCircle2,
  Clock, AlertCircle, Copy, Share2, ArrowRight,
  HardDrive, ShieldCheck, Trash2, Download, Eye,
  Check, XCircle, MessageSquare, Banknote, ChevronRight
} from "lucide-react";
import type { PrintOrder, OrderItem, OrderStatus } from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TRANSITIONS,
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

export function OrderInspectModal({
  order,
  items,
  onClose,
  onUpdateStatus,
  isReadOnly = false,
}: OrderInspectModalProps) {
  const { purgeOrderDocuments, updatePaymentStatus } = useOrderStore();
  const [copied, setCopied] = useState(false);
  const [isPurged, setIsPurged] = useState(Boolean(order.documentPurged));
  const [showPrintConfirm, setShowPrintConfirm] = useState(false);
  const [selectedPrinter, setSelectedPrinter] = useState("HP LaserJet 4050");
  const [activePreviewDoc, setActivePreviewDoc] = useState<string | null>(null);

  const isNew = order.status === "SUBMITTED" || order.status === "ORDER_RECEIVED";
  const isAccepted = order.status === "ACCEPTED";
  const isPrinting = order.status === "PRINTING";
  const isReady = order.status === "READY";
  const isCounter = order.paymentMethod === "COUNTER" || order.paymentStatus === "PAY_AT_COUNTER";
  const isPaid = order.paymentStatus === "PAID" || order.paymentStatus === "PAID_AT_COUNTER";

  const totalPages = order.totalPages || items.reduce((s, i) => s + (i.pageCount || 1), 0);
  const totalFiles = order.files?.length || items.length || 1;

  // WhatsApp click-to-chat link
  const customerPhoneClean = order.customerPhone ? order.customerPhone.replace(/\D/g, "") : "";
  const whatsappUrl = customerPhoneClean
    ? `https://wa.me/${customerPhoneClean}?text=${encodeURIComponent(
        isReady
          ? `PrintFlow: Your order #${order.orderNumber} is ready for pickup! Pickup code: ${order.pickupCode || ""}. Location: QuickPrint Hub.`
          : `QuickPrint Hub: Regarding your print order #${order.orderNumber}...`
      )}`
    : null;

  const handleCopyJobTicket = () => {
    const ticket = `PrintFlow Job Ticket #${order.orderNumber}
Customer: ${order.customerName || "Customer"} (${order.customerPhone || "No phone"})
Status: ${order.status}
Total Amount: ₹${order.totalAmount}
Payment: ${order.paymentStatus}
Items:
${items
  .map(
    (i) =>
      `- ${i.documentName}: ${i.pageCount} pages, ${i.copies} copies, ${i.paperSize} ${i.colorMode}, ${i.sides} sided.`
  )
  .join("\n")}`;

    navigator.clipboard?.writeText(ticket);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrintConfirm = () => {
    onUpdateStatus(order.id, "PRINTING");
    setShowPrintConfirm(false);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(6px)",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 680,
          maxHeight: "92vh",
          backgroundColor: "white",
          borderRadius: 20,
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Matching Screen 18) */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#ffffff",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onClose}>
              <X size={20} />
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 style={{ fontSize: 20, fontWeight: 900, margin: 0, color: "var(--pf-text-primary)" }}>
                  #{order.orderNumber}
                </h2>
                <span
                  className={`pf-badge ${
                    isReady
                      ? "pf-badge-green"
                      : isPrinting
                      ? "pf-badge-orange"
                      : isNew
                      ? "pf-badge-blue"
                      : "pf-badge-yellow"
                  }`}
                  style={{ fontSize: 11 }}
                >
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
              </div>
              <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                Received {formatDate(order.createdAt)}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={handleCopyJobTicket}
              className="pf-btn pf-btn-secondary pf-btn-sm"
              title="Copy Job Ticket"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? "Copied" : "Ticket"}</span>
            </button>
          </div>
        </div>

        {/* Modal Scroll Body */}
        <div style={{ padding: 24, overflowY: "auto", flex: 1 }}>
          {/* CUSTOMER SECTION */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-text-tertiary)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
              CUSTOMER
            </div>
            <div
              style={{
                padding: "14px 16px",
                background: "#f8fafc",
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                  {order.customerName || "Arjun Mehta"}
                </div>
                <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", marginTop: 2 }}>
                  {order.customerPhone || "+91 98765 43210"}
                </div>
              </div>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pf-btn pf-btn-secondary pf-btn-sm"
                  style={{ color: "#16a34a", borderColor: "#bbf7d0", fontWeight: 700, gap: 6 }}
                >
                  <MessageSquare size={14} />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          {/* FILES SECTION */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-text-tertiary)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
              FILES ({totalFiles})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  style={{
                    padding: "12px 16px",
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                    <FileText size={18} style={{ color: "var(--pf-blue-600)", flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.documentName}
                      </p>
                      <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
                        {item.pageCount} {item.pageCount === 1 ? "page" : "pages"} • {item.copies} {item.copies === 1 ? "copy" : "copies"}
                      </p>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <button
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                      onClick={() => setActivePreviewDoc(item.documentName)}
                      style={{ padding: "6px 10px", fontSize: 12, gap: 4 }}
                    >
                      <Eye size={13} /> Preview
                    </button>
                    <button
                      className="pf-btn pf-btn-ghost pf-btn-sm"
                      onClick={() => alert(`Downloading ${item.documentName}...`)}
                      style={{ padding: "6px 10px", fontSize: 12, gap: 4 }}
                    >
                      <Download size={13} /> Download
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PRINT SETTINGS SECTION */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-text-tertiary)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
              PRINT SETTINGS
            </div>
            <div
              style={{
                padding: "14px 16px",
                background: "#f8fafc",
                borderRadius: 14,
                border: "1px solid #e2e8f0",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: 12,
              }}
            >
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Paper Size</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{items[0]?.paperSize || "A4"}</span>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Color</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: items[0]?.colorMode === "COLOR" ? "var(--pf-blue-600)" : "inherit" }}>
                  {items[0]?.colorMode === "COLOR" ? "Color" : "B&W"}
                </span>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Sides</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>
                  {items[0]?.sides === "DOUBLE" ? "Double-sided" : "Single-sided"}
                </span>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Orientation</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{items[0]?.orientation || "Portrait"}</span>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Total Pages</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{totalPages} pages</span>
              </div>
              <div>
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Copies</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{items[0]?.copies || 1} copy</span>
              </div>
            </div>
          </div>

          {/* PAYMENT SECTION */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-text-tertiary)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
              PAYMENT & VERIFICATION
            </div>

            {isCounter ? (
              <div
                style={{
                  padding: 16,
                  background: "#eff6ff",
                  border: "1.5px solid #bfdbfe",
                  borderRadius: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "var(--pf-blue-600)", display: "flex", alignItems: "center", gap: 6 }}>
                    <Banknote size={16} /> PAY AT COUNTER
                  </div>
                  <div style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginTop: 2 }}>
                    Collect at pickup before handover
                  </div>
                </div>
                <div style={{ fontSize: 20, fontWeight: 900 }} className="pf-price-total">
                  {formatCurrency(order.totalAmount)}
                </div>
              </div>
            ) : isPaid ? (
              <div
                style={{
                  padding: 16,
                  background: "#f0fdf4",
                  border: "1.5px solid #86efac",
                  borderRadius: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#15803d", display: "flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={16} /> ✓ Paid via UPI
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: "#14532d" }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                </div>
                {order.upiRefNumber && (
                  <div style={{ fontSize: 12, color: "#166534", fontFamily: "monospace", marginTop: 4 }}>
                    UTR: {order.upiRefNumber}
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: 16,
                  background: "#fffbeb",
                  border: "1.5px solid #fde68a",
                  borderRadius: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#b45309", display: "flex", alignItems: "center", gap: 6 }}>
                    <Clock size={16} /> UPI PAYMENT PENDING VERIFICATION
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: "#78350f" }}>
                    {formatCurrency(order.totalAmount)}
                  </div>
                </div>
                <p style={{ fontSize: 12, color: "#92400e", margin: "0 0 10px" }}>
                  Customer submitted payment. Check your bank app or UPI transaction history.
                </p>
                {order.upiRefNumber && (
                  <div style={{ fontSize: 12, color: "#78350f", background: "#fef3c7", padding: "4px 8px", borderRadius: 6, display: "inline-block", fontFamily: "monospace", marginBottom: 12 }}>
                    Customer UTR: <strong>{order.upiRefNumber}</strong>
                  </div>
                )}
                {!isReadOnly && (
                  <div>
                    <button
                      onClick={() => {
                        updatePaymentStatus(order.id, "PAID", {
                          verifiedBy: "Shop Owner",
                        });
                      }}
                      className="pf-btn pf-btn-success pf-btn-sm"
                      style={{ fontWeight: 800 }}
                    >
                      <CheckCircle2 size={15} /> Verify & Mark Paid ({formatCurrency(order.totalAmount)})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CUSTOMER NOTE */}
          {order.customerNotes && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-text-tertiary)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                CUSTOMER NOTE
              </div>
              <div style={{ padding: "12px 14px", background: "#f1f5f9", borderRadius: 10, fontSize: 13, color: "#334155", fontStyle: "italic" }}>
                &ldquo;{order.customerNotes}&rdquo;
              </div>
            </div>
          )}

          {/* PICKUP CODE BANNER (If Ready) */}
          {isReady && (
            <div style={{ padding: 16, background: "#ecfdf5", border: "2px solid #34d399", borderRadius: 14, textAlign: "center", marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#065f46", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                PICKUP CODE
              </div>
              <div style={{ fontSize: 36, fontWeight: 900, fontFamily: "monospace", letterSpacing: "0.1em", color: "#0f172a" }}>
                {order.pickupCode || "----"}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions (Matching Screens 18, 21, 22) */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: "#ffffff",
          }}
        >
          <button onClick={onClose} className="pf-btn pf-btn-secondary">
            Close
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {/* If New Order: Accept or Reject */}
            {isNew && !isReadOnly && (
              <>
                <button
                  onClick={() => {
                    onUpdateStatus(order.id, "REJECTED");
                    onClose();
                  }}
                  className="pf-btn pf-btn-ghost"
                  style={{ color: "#dc2626", fontWeight: 700 }}
                >
                  Reject Order
                </button>
                <button
                  onClick={() => {
                    onUpdateStatus(order.id, "ACCEPTED");
                    onClose();
                  }}
                  className="pf-btn pf-btn-primary"
                  style={{ fontWeight: 800 }}
                >
                  <Check size={16} /> Accept Order
                </button>
              </>
            )}

            {/* If Accepted: Print Button -> Shows Print Modal */}
            {isAccepted && !isReadOnly && (
              <button
                onClick={() => setShowPrintConfirm(true)}
                className="pf-btn pf-btn-primary"
                style={{ fontWeight: 800 }}
              >
                <Printer size={16} /> PRINT
              </button>
            )}

            {/* If Printing: Mark Ready Button */}
            {isPrinting && !isReadOnly && (
              <button
                onClick={() => {
                  onUpdateStatus(order.id, "READY");
                  onClose();
                }}
                className="pf-btn pf-btn-success"
                style={{ fontWeight: 800 }}
              >
                <CheckCircle2 size={16} /> Mark as Ready
              </button>
            )}

            {/* If Ready: Handover / Collect Button */}
            {isReady && !isReadOnly && (
              <button
                onClick={() => {
                  if (isCounter) {
                    updatePaymentStatus(order.id, "PAID_AT_COUNTER");
                  }
                  onUpdateStatus(order.id, "COLLECTED");
                  onClose();
                }}
                className="pf-btn pf-btn-success"
                style={{ fontWeight: 800 }}
              >
                {isCounter ? "Mark Paid & Collected" : "Mark as Collected"}
              </button>
            )}
          </div>
        </div>

        {/* Screen 21 — Print Confirmation Modal */}
        {showPrintConfirm && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 110,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(15, 23, 42, 0.7)",
              backdropFilter: "blur(4px)",
              padding: 16,
            }}
            onClick={() => setShowPrintConfirm(false)}
          >
            <div
              className="pf-animate-in"
              style={{
                width: "100%",
                maxWidth: 440,
                background: "white",
                borderRadius: 18,
                padding: 24,
                boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 10px" }}>
                Print Order #{order.orderNumber}?
              </h3>
              <p style={{ fontSize: 14, color: "var(--pf-text-secondary)", margin: "0 0 16px" }}>
                {totalFiles} files • {totalPages} pages • {items[0]?.paperSize || "A4"} • {items[0]?.colorMode === "COLOR" ? "Color" : "B&W"} • {items[0]?.sides === "DOUBLE" ? "Double-sided" : "Single-sided"} • {items[0]?.copies || 1} copy
              </p>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", marginBottom: 6 }}>
                  Target Printer
                </label>
                <select
                  className="pf-input"
                  value={selectedPrinter}
                  onChange={(e) => setSelectedPrinter(e.target.value)}
                  style={{ fontWeight: 600 }}
                >
                  <option value="HP LaserJet 4050">HP LaserJet 4050 (Laser • B&W • Fast)</option>
                  <option value="Canon imageRUNNER 2625">Canon imageRUNNER 2625 (Multi-Function)</option>
                  <option value="Epson EcoTank L805">Epson EcoTank L805 (High Res Color)</option>
                </select>
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button
                  className="pf-btn pf-btn-secondary"
                  onClick={() => setShowPrintConfirm(false)}
                >
                  Cancel
                </button>
                <button
                  className="pf-btn pf-btn-primary"
                  onClick={handlePrintConfirm}
                  style={{ fontWeight: 800 }}
                >
                  <Printer size={16} /> Print {totalPages} Pages
                </button>
              </div>
            </div>
          </div>
        )}

        {/* File Preview Simulation Modal */}
        {activePreviewDoc && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 120,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(15, 23, 42, 0.7)",
              padding: 16,
            }}
            onClick={() => setActivePreviewDoc(null)}
          >
            <div
              className="pf-glass pf-animate-in"
              style={{
                width: "100%",
                maxWidth: 480,
                background: "white",
                borderRadius: 18,
                padding: 24,
                textAlign: "center",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <FileText size={48} style={{ color: "var(--pf-blue-500)", margin: "0 auto 12px" }} />
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 6px" }}>{activePreviewDoc}</h3>
              <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: "0 0 16px" }}>
                Rendered preview for print job verification.
              </p>
              <button
                className="pf-btn pf-btn-secondary pf-btn-full"
                onClick={() => setActivePreviewDoc(null)}
              >
                Close Preview
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
