"use client";

import React, { useState, useMemo } from "react";
import {
  Search, CheckCircle2, AlertCircle, Banknote, Clock,
  Package, User, Phone, Check, QrCode, FileText, ArrowRight
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { PrintOrder } from "@/lib/types";

export function OwnerPickupScreen() {
  const { orders, getOrderItems, updateOrderStatus, updatePaymentStatus } = useOrderStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<PrintOrder | null>(null);
  const [codeInputValue, setCodeInputValue] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [collectedSuccess, setCollectedSuccess] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);

  const isLockedOut = lockoutUntil !== null && Date.now() < lockoutUntil;
  const remainingSeconds = lockoutUntil ? Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000)) : 0;

  // Orders currently ready or completed
  const readyOrders = useMemo(() => {
    return orders.filter((o) => o.status === "READY");
  }, [orders]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setCollectedSuccess(false);
    setVerifyError("");
    setCodeInputValue("");

    const clean = query.trim().toUpperCase().replace("#", "");
    if (!clean) {
      setSelectedOrder(null);
      return;
    }

    const found = orders.find(
      (o) =>
        o.orderNumber.toUpperCase() === clean ||
        o.orderNumber.toUpperCase() === `PF${clean}` ||
        o.id === clean ||
        (o.pickupCode && o.pickupCode === clean) ||
        (o.customerPhone && o.customerPhone.includes(clean)) ||
        (o.customerName && o.customerName.toUpperCase().includes(clean))
    );

    setSelectedOrder(found || null);
  };

  const handleMarkCollected = () => {
    if (!selectedOrder) return;

    if (isLockedOut) {
      setVerifyError(`Too many incorrect code attempts. Verification locked for ${remainingSeconds}s.`);
      return;
    }

    // Verify 4-digit pickup code if entered or required
    if (codeInputValue.trim() && selectedOrder.pickupCode) {
      if (codeInputValue.trim() !== selectedOrder.pickupCode) {
        const nextFailed = failedAttempts + 1;
        setFailedAttempts(nextFailed);
        if (nextFailed >= 3) {
          setLockoutUntil(Date.now() + 60000);
          setVerifyError("Security Alert: 3 incorrect pickup code attempts. Verification locked for 60 seconds.");
        } else {
          setVerifyError(`Pickup code does not match customer's code (${3 - nextFailed} attempts remaining).`);
        }
        return;
      }
    }

    setFailedAttempts(0);
    setLockoutUntil(null);

    // If counter order, mark paid first
    if (selectedOrder.paymentStatus === "PAY_AT_COUNTER" || selectedOrder.paymentMethod === "COUNTER") {
      updatePaymentStatus(selectedOrder.id, "PAID_AT_COUNTER", {
        verifiedBy: "Counter Staff",
      });
    }

    // Advance order to COLLECTED
    updateOrderStatus(selectedOrder.id, "COLLECTED");
    setCollectedSuccess(true);
    setVerifyError("");
  };

  const items = selectedOrder ? getOrderItems(selectedOrder.id) : [];
  const isCounterPayment = selectedOrder?.paymentStatus === "PAY_AT_COUNTER" || selectedOrder?.paymentMethod === "COUNTER";

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40, maxWidth: 900 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 32, fontWeight: 900, color: "var(--pf-text-primary)", letterSpacing: "-0.02em", margin: "0 0 6px 0" }}>
          Counter Pickup
        </h1>
        <p style={{ fontSize: 15, color: "var(--pf-text-tertiary)", margin: 0 }}>
          Verify customer pickup codes, collect counter cash/UPI payments, and hand over documents
        </p>
      </div>

      {/* Search & Lookup Card */}
      <div className="pf-glass" style={{ padding: 24, marginBottom: 24, borderRadius: 18 }}>
        <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
          ENTER ORDER NUMBER OR 4-DIGIT PICKUP CODE
        </label>
        <div style={{ position: "relative" }}>
          <Search
            size={20}
            style={{
              position: "absolute",
              left: 16,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--pf-text-tertiary)",
            }}
          />
          <input
            type="text"
            className="pf-input"
            style={{ paddingLeft: 46, fontSize: 16, fontWeight: 700, height: 48 }}
            placeholder="e.g. PF1971, 1971, or 4-digit Pickup Code"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            autoFocus
          />
        </div>

        {/* Quick Click for Orders currently READY */}
        {readyOrders.length > 0 && !selectedOrder && (
          <div style={{ marginTop: 18 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: 8 }}>
              Currently Ready for Pickup ({readyOrders.length}):
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {readyOrders.map((ro) => (
                <button
                  key={ro.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery(ro.orderNumber);
                    handleSearch(ro.orderNumber);
                  }}
                  className="pf-btn pf-btn-secondary pf-btn-sm"
                  style={{ fontWeight: 700, borderRadius: 100, gap: 6 }}
                >
                  <span>#{ro.orderNumber}</span>
                  <span style={{ color: "var(--pf-text-secondary)" }}>• {ro.customerName || "Customer"}</span>
                  <span style={{ color: "var(--pf-success)", fontWeight: 800 }}>Code: {ro.pickupCode || "Ready"}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Selected Order Lookup Card */}
      {selectedOrder && (
        <div className="pf-glass pf-animate-in" style={{ padding: 24, borderRadius: 18 }}>
          {collectedSuccess ? (
            <div style={{ textAlign: "center", padding: "32px 16px" }}>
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
                  margin: "0 auto 16px",
                }}
              >
                <Check size={36} strokeWidth={3} />
              </div>
              <h2 style={{ fontSize: 24, fontWeight: 900, color: "#065f46", margin: "0 0 6px" }}>
                Order #{selectedOrder.orderNumber} Collected!
              </h2>
              <p style={{ fontSize: 14, color: "var(--pf-text-secondary)", margin: "0 0 20px" }}>
                Documents handed over to {selectedOrder.customerName || "Customer"}. Order marked complete.
              </p>
              <button
                className="pf-btn pf-btn-secondary pf-btn-md"
                onClick={() => {
                  setSelectedOrder(null);
                  setSearchQuery("");
                  setCollectedSuccess(false);
                }}
              >
                Lookup Another Order
              </button>
            </div>
          ) : (
            <div>
              {/* Order Meta Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 24, fontWeight: 900, color: "var(--pf-text-primary)" }}>
                      #{selectedOrder.orderNumber}
                    </span>
                    <span
                      className={`pf-badge ${
                        selectedOrder.status === "READY"
                          ? "pf-badge-green"
                          : selectedOrder.status === "COLLECTED" || selectedOrder.status === "COMPLETED"
                          ? "pf-badge-gray"
                          : "pf-badge-blue"
                      }`}
                    >
                      {selectedOrder.status}
                    </span>
                  </div>
                  <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)", margin: "4px 0 0" }}>
                    Placed {formatDate(selectedOrder.createdAt)}
                  </p>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 24, fontWeight: 900 }} className="pf-price-total">
                    {formatCurrency(selectedOrder.totalAmount)}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--pf-text-secondary)", marginTop: 2 }}>
                    {selectedOrder.totalPages || items.reduce((s, i) => s + (i.pageCount || 1), 0) || 1} pages total
                  </div>
                </div>
              </div>

              {/* Customer Details */}
              <div
                style={{
                  padding: "14px 16px",
                  background: "#f8fafc",
                  borderRadius: 12,
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                    {selectedOrder.customerName || "Guest Customer"}
                  </div>
                  <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", marginTop: 2 }}>
                    {selectedOrder.customerPhone || "No phone provided"}
                  </div>
                </div>

                {selectedOrder.customerPhone && (
                  <a
                    href={`https://wa.me/${selectedOrder.customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                      `Hello ${selectedOrder.customerName || ""}, your print order #${selectedOrder.orderNumber} is ready at the counter.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                    style={{ color: "#16a34a", fontWeight: 700 }}
                  >
                    WhatsApp Customer
                  </a>
                )}
              </div>

              {/* Pickup Code Verification */}
              <div
                style={{
                  background: "#f0fdf4",
                  border: "2px solid #86efac",
                  borderRadius: 16,
                  padding: 20,
                  marginBottom: 20,
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: "#166534", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  CUSTOMER PICKUP CODE
                </div>
                <div
                  style={{
                    fontSize: 44,
                    fontWeight: 900,
                    letterSpacing: "0.15em",
                    fontFamily: "monospace",
                    color: "#0f172a",
                    margin: "6px 0",
                  }}
                >
                  {selectedOrder.pickupCode || "----"}
                </div>
                <p style={{ fontSize: 12, color: "#15803d", margin: "0 0 12px" }}>
                  Verify that this matches the 4-digit code shown on customer&apos;s phone.
                </p>

                {/* Optional Verification Input */}
                <div style={{ maxWidth: 260, margin: "0 auto", textAlign: "left" }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "#166534", display: "block", marginBottom: 4 }}>
                    Enter Code from Customer Phone:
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
                    style={{
                      width: "100%",
                      textAlign: "center",
                      fontFamily: "monospace",
                      fontSize: 18,
                      fontWeight: 800,
                      letterSpacing: "0.2em",
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "1.5px solid #86efac",
                      background: isLockedOut ? "#fee2e2" : "#ffffff",
                    }}
                  />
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
                    border: "2px solid #fda4af",
                    borderRadius: 14,
                    padding: 18,
                    marginBottom: 20,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#e11d48", fontWeight: 800, fontSize: 15 }}>
                      <Banknote size={20} />
                      <span>PAYMENT DUE AT COUNTER</span>
                    </div>
                    <span style={{ fontSize: 24, fontWeight: 900, color: "#9f1239" }}>
                      {formatCurrency(selectedOrder.totalAmount)}
                    </span>
                  </div>
                  <p style={{ fontSize: 13, color: "#9f1239", margin: 0 }}>
                    Customer chose Pay at Counter. Collect {formatCurrency(selectedOrder.totalAmount)} by Cash or UPI before handing over documents.
                  </p>
                </div>
              ) : selectedOrder.paymentStatus === "PAID" ? (
                <div
                  style={{
                    background: "#f0fdf4",
                    border: "1.5px solid #86efac",
                    borderRadius: 14,
                    padding: 16,
                    marginBottom: 20,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#15803d", fontWeight: 800, fontSize: 14 }}>
                    <CheckCircle2 size={18} />
                    <span>✓ Payment complete via UPI</span>
                  </div>
                  <div style={{ fontSize: 12, color: "#166534", marginTop: 4 }}>
                    {formatCurrency(selectedOrder.totalAmount)} fully paid • Ready for immediate handover
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    background: "#fffbeb",
                    border: "1.5px solid #fde68a",
                    borderRadius: 14,
                    padding: 16,
                    marginBottom: 20,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#b45309", fontWeight: 800, fontSize: 14 }}>
                    <Clock size={18} />
                    <span>UPI Payment Pending Verification</span>
                  </div>
                  <div style={{ fontSize: 12, color: "#92400e", marginTop: 4 }}>
                    Customer submitted UPI payment of {formatCurrency(selectedOrder.totalAmount)}. Verify bank account before handover.
                  </div>
                </div>
              )}

              {verifyError && (
                <div style={{ padding: "10px 14px", background: "#fee2e2", color: "#dc2626", borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
                  {verifyError}
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: 12 }}>
                {isCounterPayment ? (
                  <button
                    className="pf-btn pf-btn-success pf-btn-lg pf-btn-full"
                    onClick={handleMarkCollected}
                    style={{ fontSize: 16, fontWeight: 800 }}
                  >
                    <Banknote size={20} />
                    Mark Paid & Collected ({formatCurrency(selectedOrder.totalAmount)})
                  </button>
                ) : (
                  <button
                    className="pf-btn pf-btn-primary pf-btn-lg pf-btn-full"
                    onClick={handleMarkCollected}
                    style={{ fontSize: 16, fontWeight: 800 }}
                  >
                    <Check size={20} strokeWidth={2.5} />
                    Mark as Collected
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
