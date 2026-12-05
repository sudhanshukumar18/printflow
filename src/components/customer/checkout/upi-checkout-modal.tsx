/* =============================================
   PrintFlow — Direct UPI Checkout Modal
   Authentic UPI Intent & Dynamic QR Checkout
   ============================================= */

"use client";

import React, { useState, useEffect } from "react";
import {
  Smartphone,
  QrCode,
  Check,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Copy,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  AlertTriangle,
  ArrowLeft,
  X,
  Lock,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { generateQrDataUrl } from "@/lib/qr-service";

interface UpiCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onViewOrder?: () => void;
  orderNumber: string;
  amount: number;
  shopName: string;
  shopUpiId: string;
  onPaymentConfirmed: (details: {
    upiRefNumber?: string;
    upiApp: string;
  }) => void;
}

type CheckoutStep = "CHOOSING" | "INITIATED" | "WAITING_FOR_SHOP";

export function UpiCheckoutModal({
  isOpen,
  onClose,
  onViewOrder,
  orderNumber,
  amount,
  shopName,
  shopUpiId,
  onPaymentConfirmed,
}: UpiCheckoutModalProps) {
  const [step, setStep] = useState<CheckoutStep>("CHOOSING");
  const [selectedApp, setSelectedApp] = useState<string>("UPI");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(300); // 5 minutes
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showUtrField, setShowUtrField] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [utrError, setUtrError] = useState("");

  // Clean UPI ID fallback if not configured
  const effectiveUpiId = shopUpiId.trim() || "quickprint@okhdfcbank";
  const effectiveShopName = shopName.trim() || "PrintFlow Shop";

  // Standard UPI URI format: upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...
  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(
    effectiveUpiId
  )}&pn=${encodeURIComponent(effectiveShopName)}&am=${amount.toFixed(
    2
  )}&cu=INR&tn=${encodeURIComponent(`Order ${orderNumber}`)}`;

  // Dynamic QR Image URL (Local offline high-speed generation with fallback)
  const [localQrCodeUrl, setLocalQrCodeUrl] = useState<string>("");

  useEffect(() => {
    if (upiIntentUrl) {
      generateQrDataUrl(upiIntentUrl, { width: 300, margin: 1 }).then((url) => {
        if (url) setLocalQrCodeUrl(url);
      });
    }
  }, [upiIntentUrl]);

  const qrCodeUrl = localQrCodeUrl || `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(
    upiIntentUrl
  )}`;

  // Countdown Timer for QR Expiry
  useEffect(() => {
    if (!isOpen || step === "WAITING_FOR_SHOP") return;
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, step]);

  if (!isOpen) return null;

  const formatTimer = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const handleCopyUpiId = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(effectiveUpiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    }
  };

  const handleSelectApp = (appName: string, customScheme?: string) => {
    setSelectedApp(appName);
    // If mobile custom scheme is available or universal upi://
    const targetUrl = customScheme || upiIntentUrl;
    if (typeof window !== "undefined") {
      window.location.href = targetUrl;
    }
    // Transition to Payment Initiated state
    setStep("INITIATED");
  };

  const handleConfirmPaid = (explicitUtr?: string) => {
    const refToUse = explicitUtr !== undefined ? explicitUtr : utrNumber.trim();
    if (refToUse && refToUse.length < 6) {
      setUtrError("Please enter a valid UPI reference number (or leave blank).");
      return;
    }
    setUtrError("");

    // Notify parent to create order with ORDER_RECEIVED status & UPI details
    onPaymentConfirmed({
      upiRefNumber: refToUse || undefined,
      upiApp: selectedApp,
    });

    // Move to Waiting for Shop state
    setStep("WAITING_FOR_SHOP");
  };

  const handleResetQr = () => {
    setSecondsRemaining(300);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        className="pf-animate-in"
        style={{
          background: "white",
          borderRadius: "20px",
          width: "100%",
          maxWidth: "460px",
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          border: "1px solid rgba(226, 232, 240, 0.8)",
          position: "relative",
        }}
      >
        {/* Top Header Bar */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid #f1f5f9",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {step === "INITIATED" && (
              <button
                onClick={() => setStep("CHOOSING")}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  padding: 4,
                  display: "flex",
                  alignItems: "center",
                  color: "#64748b",
                }}
                title="Back to payment options"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  color: "#4f46e5",
                  textTransform: "uppercase",
                }}
              >
                PRINTFLOW
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                Order #{orderNumber}
              </div>
            </div>
          </div>

          {step !== "WAITING_FOR_SHOP" && (
            <button
              onClick={onClose}
              style={{
                background: "#f1f5f9",
                border: "none",
                borderRadius: "50%",
                width: 32,
                height: 32,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#64748b",
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Amount & Shop Context Card */}
        {step !== "WAITING_FOR_SHOP" && (
          <div
            style={{
              background: "linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)",
              padding: "20px",
              textAlign: "center",
              borderBottom: "1px dashed #e2e8f0",
            }}
          >
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "#64748b",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginBottom: 4,
            }}
          >
            Total Amount to Pay
          </div>
          <div
            style={{
              fontSize: 34,
              fontWeight: 900,
              color: "#0f172a",
              letterSpacing: "-0.02em",
              lineHeight: 1.1,
              marginBottom: 8,
            }}
          >
            {formatCurrency(amount)}
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#eff6ff",
              padding: "4px 12px",
              borderRadius: "100px",
              border: "1px solid #bfdbfe",
            }}
          >
            <span style={{ fontSize: 12, color: "#1e40af", fontWeight: 600 }}>
              Pay to: <strong>{effectiveShopName}</strong>
            </span>
            <span style={{ color: "#93c5fd" }}>•</span>
            <code
              style={{
                fontSize: 11,
                fontFamily: "monospace",
                color: "#1e3a8a",
                fontWeight: 700,
              }}
            >
              {effectiveUpiId}
            </code>
            <button
              onClick={handleCopyUpiId}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 2,
                display: "flex",
                alignItems: "center",
                color: copiedUpi ? "#16a34a" : "#3b82f6",
              }}
              title="Copy UPI ID"
            >
              {copiedUpi ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
        </div>
      )}

        {/* STEP 1: CHOOSE HOW TO PAY */}
        {step === "CHOOSING" && (
          <div style={{ padding: "20px" }}>
            {/* Mobile UPI Intent Buttons */}
            <div style={{ marginBottom: 20 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: "#334155",
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Smartphone size={16} color="#4f46e5" />
                <span>Choose how to pay on this phone:</span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                }}
              >
                {/* Google Pay */}
                <button
                  type="button"
                  onClick={() => handleSelectApp("Google Pay")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    background: "#ffffff",
                    border: "1.5px solid #e2e8f0",
                    borderRadius: "12px",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#3b82f6";
                    e.currentTarget.style.background = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#e2e8f0";
                    e.currentTarget.style.background = "#ffffff";
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "8px",
                      background: "#f1f5f9",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 15,
                      fontWeight: 800,
                      color: "#4285F4",
                    }}
                  >
                    G
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                      Google Pay
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>Instant UPI</div>
                  </div>
                </button>

                {/* PhonePe */}
                <button
                  type="button"
                  onClick={() => handleSelectApp("PhonePe")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    background: "#ffffff",
                    border: "1.5px solid #e2e8f0",
                    borderRadius: "12px",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#5f259f";
                    e.currentTarget.style.background = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#e2e8f0";
                    e.currentTarget.style.background = "#ffffff";
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "8px",
                      background: "#f3e8ff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                      fontWeight: 800,
                      color: "#5f259f",
                    }}
                  >
                    Pe
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                      PhonePe
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>Fast 1-tap</div>
                  </div>
                </button>

                {/* Paytm */}
                <button
                  type="button"
                  onClick={() => handleSelectApp("Paytm")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    background: "#ffffff",
                    border: "1.5px solid #e2e8f0",
                    borderRadius: "12px",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#00baf2";
                    e.currentTarget.style.background = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#e2e8f0";
                    e.currentTarget.style.background = "#ffffff";
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "8px",
                      background: "#e0f2fe",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 800,
                      color: "#00baf2",
                    }}
                  >
                    Pay
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                      Paytm UPI
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>Direct Bank</div>
                  </div>
                </button>

                {/* Other UPI / BHIM */}
                <button
                  type="button"
                  onClick={() => handleSelectApp("Other UPI")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    background: "#ffffff",
                    border: "1.5px solid #e2e8f0",
                    borderRadius: "12px",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#059669";
                    e.currentTarget.style.background = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#e2e8f0";
                    e.currentTarget.style.background = "#ffffff";
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "8px",
                      background: "#dcfce7",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 800,
                      color: "#059669",
                    }}
                  >
                    UPI
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                      Other Apps
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>BHIM / Cred</div>
                  </div>
                </button>
              </div>
            </div>

            {/* OR Divider */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                margin: "18px 0",
              }}
            >
              <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: "#94a3b8",
                  letterSpacing: "0.08em",
                }}
              >
                OR
              </span>
              <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
            </div>

            {/* Dynamic QR Code Card */}
            <div
              style={{
                background: "#f8fafc",
                border: "1.5px solid #e2e8f0",
                borderRadius: "16px",
                padding: "18px",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  marginBottom: 10,
                }}
              >
                <QrCode size={16} color="#4f46e5" />
                <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>
                  Scan with any UPI App
                </span>
              </div>

              {secondsRemaining > 0 ? (
                <div style={{ position: "relative", display: "inline-block" }}>
                  <img
                    src={qrCodeUrl}
                    alt="UPI Payment QR Code"
                    style={{
                      width: 190,
                      height: 190,
                      borderRadius: 12,
                      border: "2px solid #cbd5e1",
                      background: "white",
                      display: "block",
                      margin: "0 auto",
                    }}
                  />
                  <div
                    style={{
                      marginTop: 8,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      color: secondsRemaining < 60 ? "#dc2626" : "#475569",
                      background: "white",
                      padding: "4px 10px",
                      borderRadius: 100,
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <Clock size={13} />
                    <span>Expires in {formatTimer(secondsRemaining)}</span>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    padding: "30px 10px",
                    background: "#fef2f2",
                    borderRadius: 12,
                    border: "1px dashed #fca5a5",
                  }}
                >
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#991b1b",
                      marginBottom: 8,
                    }}
                  >
                    QR Code Expired
                  </p>
                  <button
                    onClick={handleResetQr}
                    className="pf-btn pf-btn-secondary pf-btn-sm"
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    <RefreshCw size={13} /> Refresh QR Code
                  </button>
                </div>
              )}

              <p
                style={{
                  fontSize: 11,
                  color: "#64748b",
                  marginTop: 10,
                  marginBottom: 12,
                }}
              >
                Scan with Google Pay, PhonePe, Paytm, BHIM, or your bank app.
                Amount is pre-filled.
              </p>

              {/* Tapped QR Button to trigger manual move to step 2 */}
              <button
                type="button"
                onClick={() => setStep("INITIATED")}
                className="pf-btn pf-btn-secondary pf-btn-full"
                style={{ fontSize: 13 }}
              >
                I&apos;ve scanned and paid on my phone
              </button>
            </div>

            {/* Trust Footer */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                marginTop: 16,
                fontSize: 12,
                color: "#64748b",
              }}
            >
              <Lock size={13} color="#16a34a" />
              <span>
                Secure UPI Payment • Exact order amount: <strong>{formatCurrency(amount)}</strong>
              </span>
            </div>
          </div>
        )}

        {/* STEP 2: PAYMENT INITIATED / RETURNING FROM UPI */}
        {step === "INITIATED" && (
          <div style={{ padding: "24px 20px" }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "50%",
                background: "rgba(59, 130, 246, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
              }}
            >
              <Clock size={28} color="#2563eb" style={{ animation: "spin 4s linear infinite" }} />
            </div>

            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                {formatCurrency(amount)} payment initiated
              </h3>
              <div
                style={{
                  display: "inline-block",
                  padding: "3px 10px",
                  background: "#f1f5f9",
                  borderRadius: 100,
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#475569",
                  marginBottom: 8,
                }}
              >
                Order #{orderNumber}
              </div>
              <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
                Complete {formatCurrency(amount)} payment in your UPI app.
              </p>
            </div>

            {/* Prompt Card */}
            <div
              style={{
                background: "#f8fafc",
                borderRadius: "14px",
                padding: "16px",
                border: "1px solid #e2e8f0",
                marginBottom: 20,
                textAlign: "center",
              }}
            >
              <p
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#1e293b",
                  marginBottom: 14,
                }}
              >
                Did you complete the payment?
              </p>

              {/* Primary Action Button */}
              <button
                type="button"
                onClick={() => handleConfirmPaid()}
                className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  boxShadow: "0 4px 14px rgba(37, 99, 235, 0.3)",
                }}
              >
                <Check size={18} /> Yes, I&apos;ve Paid {formatCurrency(amount)}
              </button>
            </div>

            {/* Secondary Option: Collapsible UPI Reference / UTR Number */}
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: "12px",
                overflow: "hidden",
                marginBottom: 16,
                background: "#ffffff",
              }}
            >
              <button
                type="button"
                onClick={() => setShowUtrField(!showUtrField)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: "#f8fafc",
                  border: "none",
                  cursor: "pointer",
                  padding: "12px 14px",
                  color: "#475569",
                  fontSize: 13,
                  fontWeight: 600,
                  textAlign: "left",
                }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span>{showUtrField ? "▾" : "▸"}</span>
                  <span>Having trouble with payment?</span>
                </span>
                {showUtrField ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              {showUtrField && (
                <div style={{ padding: "14px", borderTop: "1px solid #f1f5f9" }}>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#334155",
                      display: "block",
                      marginBottom: 6,
                    }}
                  >
                    Enter UPI reference number
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={utrNumber}
                    onChange={(e) => {
                      setUtrNumber(e.target.value.replace(/[^0-9]/g, "").slice(0, 12));
                      setUtrError("");
                    }}
                    placeholder="12-digit UTR"
                    className="pf-input"
                    style={{
                      fontFamily: "monospace",
                      fontSize: 14,
                      letterSpacing: "0.08em",
                      marginBottom: 6,
                    }}
                  />
                  {utrError && (
                    <p style={{ fontSize: 11, color: "#dc2626", margin: "0 0 6px 0" }}>
                      {utrError}
                    </p>
                  )}
                  <p
                    style={{
                      fontSize: 11,
                      color: "#64748b",
                      margin: "0 0 10px 0",
                      lineHeight: 1.4,
                    }}
                  >
                    You can find this in your UPI app&apos;s payment details.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (!utrNumber.trim()) {
                        setUtrError("Please enter your 12-digit UTR number.");
                        return;
                      }
                      if (utrNumber.trim().length < 6) {
                        setUtrError("Please enter a valid UPI reference number.");
                        return;
                      }
                      handleConfirmPaid(utrNumber.trim());
                    }}
                    className="pf-btn pf-btn-secondary pf-btn-sm pf-btn-full"
                    style={{ fontWeight: 700 }}
                  >
                    Submit reference
                  </button>
                </div>
              )}
            </div>

            {/* Re-open UPI or Switch */}
            <div style={{ textAlign: "center" }}>
              <button
                type="button"
                onClick={() => setStep("CHOOSING")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#3b82f6",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                Change app or show QR code again
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: WAITING FOR SHOP SCREEN */}
        {step === "WAITING_FOR_SHOP" && (
          <div style={{ padding: "32px 24px 28px", textAlign: "center" }} className="pf-animate-in">
            {/* Top Hourglass Icon */}
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: "50%",
                background: "linear-gradient(135deg, #fef3c7, #fde68a)",
                border: "2px solid #fcd34d",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 16px",
                fontSize: 30,
                boxShadow: "0 6px 20px rgba(245, 158, 11, 0.15)",
              }}
            >
              <Clock size={32} color="#b45309" style={{ animation: "pulse 2s infinite" }} />
            </div>

            {/* Title & Order Number */}
            <h2
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: "#0f172a",
                letterSpacing: "-0.02em",
                margin: "0 0 6px 0",
              }}
            >
              Order submitted
            </h2>

            <div
              style={{
                display: "inline-block",
                padding: "3px 12px",
                background: "#f1f5f9",
                borderRadius: 100,
                fontSize: 13,
                fontWeight: 800,
                color: "#475569",
                marginBottom: 10,
                letterSpacing: "0.02em",
              }}
            >
              #{orderNumber}
            </div>

            <p
              style={{
                fontSize: 14,
                color: "#475569",
                lineHeight: 1.5,
                margin: "0 0 20px 0",
              }}
            >
              Your order has been sent to<br />
              <strong style={{ color: "#0f172a" }}>{effectiveShopName}</strong>.
            </p>

            {/* Divider */}
            <div style={{ height: 1, background: "#e2e8f0", margin: "18px 0" }} />

            {/* PAYMENT Section */}
            <div style={{ textAlign: "left", marginBottom: 18 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#94a3b8",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  marginBottom: 10,
                }}
              >
                PAYMENT
              </div>

              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: "14px",
                  padding: "14px 16px",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: utrNumber.trim() ? 8 : 0 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#16a34a",
                      }}
                    >
                      <Check size={15} strokeWidth={2.5} />
                      <span>Payment submitted</span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#b45309",
                      }}
                    >
                      <Clock size={13} />
                      <span>Verification pending</span>
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 900,
                      color: "#0f172a",
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {formatCurrency(amount)}
                  </div>
                </div>

                {utrNumber.trim() && (
                  <div
                    style={{
                      fontSize: 11,
                      color: "#64748b",
                      paddingTop: 6,
                      borderTop: "1px dashed #e2e8f0",
                    }}
                  >
                    UTR Reference: <code style={{ fontFamily: "monospace", fontWeight: 700 }}>{utrNumber}</code>
                  </div>
                )}
              </div>
            </div>

            {/* Divider */}
            <div style={{ height: 1, background: "#e2e8f0", margin: "18px 0" }} />

            {/* ORDER Section */}
            <div style={{ textAlign: "left", marginBottom: 24 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#94a3b8",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  marginBottom: 10,
                }}
              >
                ORDER
              </div>

              <div
                style={{
                  background: "#fffbeb",
                  borderRadius: "14px",
                  padding: "14px 16px",
                  border: "1px solid #fde68a",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#92400e",
                    marginBottom: 4,
                  }}
                >
                  <Clock size={15} />
                  <span>Waiting for shop confirmation</span>
                </div>
                <p
                  style={{
                    fontSize: 12,
                    color: "#78350f",
                    margin: 0,
                    lineHeight: 1.4,
                  }}
                >
                  We&apos;ll notify you when your order is accepted.
                </p>
              </div>
            </div>

            {/* View Order Button */}
            <button
              type="button"
              className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
              style={{
                fontSize: 15,
                fontWeight: 800,
                boxShadow: "0 4px 14px rgba(37, 99, 235, 0.25)",
              }}
              onClick={() => {
                if (onViewOrder) {
                  onViewOrder();
                } else {
                  onClose();
                }
              }}
            >
              View Order
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
