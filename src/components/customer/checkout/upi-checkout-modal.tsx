/* =============================================
   PrintFlow — Dynamic UPI QR & Gateway Checkout Modal
   Exact-Amount upi://pay QR + Optional Razorpay/Cashfree/PhonePe Auto-Verify
   ============================================= */

"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Smartphone,
  QrCode,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ArrowLeft,
  X,
  Lock,
  Download,
  Zap,
  Loader2,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { generateQrDataUrl, generateQrSvg } from "@/lib/qr-service";
import type { PaymentGatewayProvider, PaymentGatewaySettings } from "@/lib/types";

export interface UpiPaymentConfirmationDetails {
  upiRefNumber?: string;
  upiApp: string;
  autoVerified?: boolean;
  gateway?: PaymentGatewayProvider;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  accepted?: boolean;
  serverOrderId?: string;
  trackingToken?: string;
}

interface UpiCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onViewOrder?: () => void;
  orderNumber: string;
  amount: number;
  shopName: string;
  shopUpiId: string;
  customerName?: string;
  customerPhone?: string;
  gatewaySettings?: PaymentGatewaySettings;
  onEnsureServerOrder?: () => Promise<{
    orderId: string;
    orderNumber: string;
    trackingToken: string;
  } | null>;
  onPaymentConfirmed: (details: UpiPaymentConfirmationDetails) => void;
}

type CheckoutStep = "CHOOSING" | "INITIATED" | "WAITING_FOR_SHOP" | "VERIFIED_QUEUED";

const emptySubscribe = () => () => { };

function loadExternalScript(src: string, id: string): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);
  if (document.getElementById(id)) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const GATEWAY_LABELS: Record<Exclude<PaymentGatewayProvider, "NONE">, { name: string; color: string; bg: string }> = {
  RAZORPAY: { name: "Razorpay", color: "#2563eb", bg: "#eff6ff" },
  CASHFREE: { name: "Cashfree", color: "#7c3aed", bg: "#f5f3ff" },
  PHONEPE: { name: "PhonePe PG", color: "#5f259f", bg: "#faf5ff" },
};

export function UpiCheckoutModal({
  isOpen,
  onClose,
  onViewOrder,
  orderNumber,
  amount,
  shopName,
  shopUpiId,
  customerName,
  customerPhone,
  gatewaySettings,
  onEnsureServerOrder,
  onPaymentConfirmed,
}: UpiCheckoutModalProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [step, setStep] = useState<CheckoutStep>("CHOOSING");
  const [mobilePayTab, setMobilePayTab] = useState<"qr" | "apps">("qr");
  const [selectedApp, setSelectedApp] = useState<string>("UPI");
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
  const confirmLockRef = useRef(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(300);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showUtrField, setShowUtrField] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [utrError, setUtrError] = useState("");

  // Payment Gateway Auto-Verify State
  const [gatewayLoading, setGatewayLoading] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [gatewayFallbackNote, setGatewayFallbackNote] = useState<string | null>(null);
  const [pendingGatewayTxn, setPendingGatewayTxn] = useState<{
    provider: Exclude<PaymentGatewayProvider, "NONE">;
    orderId: string;
    trackingToken: string;
    gatewayOrderId: string;
    redirectUrl?: string;
  } | null>(null);
  const [verifiedTxnId, setVerifiedTxnId] = useState<string>("");
  const [verifiedProvider, setVerifiedProvider] = useState<PaymentGatewayProvider>("NONE");
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const activeGateway: Exclude<PaymentGatewayProvider, "NONE"> | null =
    gatewaySettings?.enabled && gatewaySettings.provider !== "NONE"
      ? gatewaySettings.provider
      : null;

  const effectiveUpiId = shopUpiId.trim() || "quickprint@okhdfcbank";
  const effectiveShopName = shopName.trim() || "PrintFlow Shop";
  const lockedAmountStr = Math.max(1, amount).toFixed(2);

  // Full NPCI-compliant Exact-Amount UPI URI (pa, pn, tr, tn, am, cu)
  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(
    effectiveUpiId
  )}&pn=${encodeURIComponent(effectiveShopName)}&tr=${encodeURIComponent(
    orderNumber
  )}&tn=${encodeURIComponent(`PrintFlow #${orderNumber}`)}&am=${lockedAmountStr}&cu=INR`;

  const [localQrPng, setLocalQrPng] = useState<string>("");
  const [localQrSvgUrl, setLocalQrSvgUrl] = useState<string>("");

  useEffect(() => {
    if (!upiIntentUrl || !isOpen) return;
    let active = true;

    generateQrDataUrl(upiIntentUrl, { width: 600, margin: 2 }).then((url) => {
      if (active && url) setLocalQrPng(url);
    });

    generateQrSvg(upiIntentUrl, { margin: 1 }).then((svg) => {
      if (active && svg) {
        setLocalQrSvgUrl(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
      }
    });

    return () => {
      active = false;
    };
  }, [upiIntentUrl, isOpen]);

  const qrCodeUrl =
    localQrSvgUrl ||
    localQrPng ||
    `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=8&data=${encodeURIComponent(
      upiIntentUrl
    )}`;

  // Lock body scroll & Escape key when open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && step !== "WAITING_FOR_SHOP" && step !== "VERIFIED_QUEUED") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, step, onClose]);

  // Countdown Timer for QR Expiry
  useEffect(() => {
    if (!isOpen || step === "WAITING_FOR_SHOP" || step === "VERIFIED_QUEUED") return;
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

  // Poll Cashfree/PhonePe verification status automatically while pendingGatewayTxn is active
  useEffect(() => {
    if (!pendingGatewayTxn || !isOpen) return;

    const checkStatus = async () => {
      try {
        const res = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: pendingGatewayTxn.orderId,
            trackingToken: pendingGatewayTxn.trackingToken,
            provider: pendingGatewayTxn.provider,
            gatewayOrderId: pendingGatewayTxn.gatewayOrderId,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.verified && data?.order) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          const txnId = data.order.upiRefNumber || pendingGatewayTxn.gatewayOrderId;
          setVerifiedTxnId(txnId);
          setVerifiedProvider(pendingGatewayTxn.provider);
          setPendingGatewayTxn(null);
          setStep("VERIFIED_QUEUED");
          onPaymentConfirmed({
            autoVerified: true,
            gateway: pendingGatewayTxn.provider,
            gatewayOrderId: pendingGatewayTxn.gatewayOrderId,
            gatewayPaymentId: txnId,
            upiApp: pendingGatewayTxn.provider,
            accepted: data.order.status === "ACCEPTED",
            serverOrderId: pendingGatewayTxn.orderId,
            trackingToken: pendingGatewayTxn.trackingToken,
          });
        }
      } catch {
        // Keep polling quietly
      }
    };

    pollIntervalRef.current = setInterval(checkStatus, 3000);
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [pendingGatewayTxn, isOpen, onPaymentConfirmed]);

  if (!isOpen || !isClient) return null;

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

  const handleCopyUpiLink = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(upiIntentUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleDownloadQr = () => {
    const targetHref = localQrPng || qrCodeUrl;
    const a = document.createElement("a");
    a.href = targetHref;
    a.download = `PrintFlow-${orderNumber}-Rs${Math.round(amount)}-UPI-QR.png`;
    a.click();
  };

  const handleSelectApp = (appName: string) => {
    setSelectedApp(appName);
    if (typeof window !== "undefined") {
      window.location.assign(upiIntentUrl);
    }
    setStep("INITIATED");
  };

  const handleConfirmPaid = (explicitUtr?: string) => {
    if (confirmLockRef.current || isConfirmingPayment) return;
    const refToUse = explicitUtr !== undefined ? explicitUtr : utrNumber.trim();
    if (refToUse && refToUse.length < 6) {
      setUtrError("Please enter a valid UPI reference number (or leave blank).");
      return;
    }
    confirmLockRef.current = true;
    setIsConfirmingPayment(true);
    setUtrError("");

    onPaymentConfirmed({
      upiRefNumber: refToUse || undefined,
      upiApp: selectedApp,
      autoVerified: false,
    });

    setStep("WAITING_FOR_SHOP");
  };

  const handleStartGatewayCheckout = async () => {
    if (!activeGateway) return;
    setGatewayError(null);
    setGatewayFallbackNote(null);
    setGatewayLoading(true);

    try {
      const serverOrder = onEnsureServerOrder ? await onEnsureServerOrder() : null;
      if (!serverOrder) {
        setGatewayFallbackNote("Server session unavailable right now. Please pay using the exact-amount UPI QR below.");
        setGatewayLoading(false);
        return;
      }

      const sessionRes = await fetch("/api/payments/create-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: serverOrder.orderId,
          trackingToken: serverOrder.trackingToken,
          provider: activeGateway,
          shopName: effectiveShopName,
        }),
      });

      const sessionData = await sessionRes.json();

      if (sessionData?.alreadyPaid && sessionData?.order) {
        setVerifiedTxnId(sessionData.order.upiRefNumber || sessionData.order.orderNumber);
        setVerifiedProvider(activeGateway);
        setStep("VERIFIED_QUEUED");
        onPaymentConfirmed({
          autoVerified: true,
          gateway: activeGateway,
          gatewayPaymentId: sessionData.order.upiRefNumber || sessionData.order.orderNumber,
          upiApp: activeGateway,
          accepted: sessionData.order.status === "ACCEPTED",
          serverOrderId: serverOrder.orderId,
          trackingToken: serverOrder.trackingToken,
        });
        setGatewayLoading(false);
        return;
      }

      if (!sessionRes.ok || sessionData?.configured === false) {
        setGatewayFallbackNote(
          sessionData?.message ||
          `${GATEWAY_LABELS[activeGateway].name} isn't configured on this server yet. Please use the exact-amount UPI QR below.`
        );
        setGatewayLoading(false);
        return;
      }

      // 1. RAZORPAY CHECKOUT
      if (activeGateway === "RAZORPAY") {
        const loaded = await loadExternalScript("https://checkout.razorpay.com/v1/checkout.js", "pf-razorpay-sdk");
        const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        if (!loaded || !RazorpayCtor) {
          setGatewayError("Could not load Razorpay Checkout. Please use the dynamic UPI QR below.");
          setGatewayLoading(false);
          return;
        }

        const rzp = new RazorpayCtor({
          key: sessionData.keyId,
          amount: sessionData.amountPaise,
          currency: sessionData.currency || "INR",
          name: effectiveShopName,
          description: `Print Order #${serverOrder.orderNumber}`,
          order_id: sessionData.gatewayOrderId,
          prefill: {
            name: customerName || undefined,
            contact: customerPhone || undefined,
          },
          theme: { color: "#4f46e5" },
          modal: {
            ondismiss: () => {
              setGatewayLoading(false);
            },
          },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verifyRes = await fetch("/api/payments/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderId: serverOrder.orderId,
                  trackingToken: serverOrder.trackingToken,
                  provider: "RAZORPAY",
                  ...response,
                }),
              });
              const verifyData = await verifyRes.json();
              if (verifyRes.ok && verifyData?.verified) {
                setVerifiedTxnId(response.razorpay_payment_id);
                setVerifiedProvider("RAZORPAY");
                setStep("VERIFIED_QUEUED");
                onPaymentConfirmed({
                  autoVerified: true,
                  gateway: "RAZORPAY",
                  gatewayOrderId: response.razorpay_order_id,
                  gatewayPaymentId: response.razorpay_payment_id,
                  upiApp: "Razorpay",
                  accepted: verifyData.order?.status === "ACCEPTED",
                  serverOrderId: serverOrder.orderId,
                  trackingToken: serverOrder.trackingToken,
                });
              } else {
                setGatewayError(verifyData?.error || "Payment verification failed.");
              }
            } catch {
              setGatewayError("Network error while verifying payment.");
            } finally {
              setGatewayLoading(false);
            }
          },
        });
        rzp.open();
        return;
      }

      // 2. CASHFREE CHECKOUT
      if (activeGateway === "CASHFREE") {
        const loaded = await loadExternalScript("https://sdk.cashfree.com/js/v3/cashfree.js", "pf-cashfree-sdk");
        const CashfreeFn = (window as unknown as {
          Cashfree?: (opts: { mode: string }) => { checkout: (opts: Record<string, unknown>) => Promise<{ error?: { message?: string } }> };
        }).Cashfree;

        setPendingGatewayTxn({
          provider: "CASHFREE",
          orderId: serverOrder.orderId,
          trackingToken: serverOrder.trackingToken,
          gatewayOrderId: sessionData.gatewayOrderId,
        });

        if (loaded && CashfreeFn && sessionData.paymentSessionId) {
          const cf = CashfreeFn({ mode: sessionData.env === "production" ? "production" : "sandbox" });
          const result = await cf.checkout({
            paymentSessionId: sessionData.paymentSessionId,
            redirectTarget: "_modal",
          });
          if (result?.error) {
            setGatewayError(result.error.message || "Cashfree checkout closed.");
          }
        } else {
          setGatewayError("Could not initialize Cashfree SDK. Please use the dynamic UPI QR below.");
        }
        setGatewayLoading(false);
        return;
      }

      // 3. PHONEPE PG REDIRECT / POPUP
      if (activeGateway === "PHONEPE" && sessionData.redirectUrl) {
        setPendingGatewayTxn({
          provider: "PHONEPE",
          orderId: serverOrder.orderId,
          trackingToken: serverOrder.trackingToken,
          gatewayOrderId: sessionData.gatewayOrderId,
          redirectUrl: sessionData.redirectUrl,
        });
        window.open(sessionData.redirectUrl, "_blank", "noopener,noreferrer");
        setGatewayLoading(false);
        return;
      }

      setGatewayLoading(false);
    } catch (err) {
      setGatewayError(err instanceof Error ? err.message : "Could not launch payment gateway.");
      setGatewayLoading(false);
    }
  };

  const handleManualGatewayCheck = async () => {
    if (!pendingGatewayTxn) return;
    setGatewayLoading(true);
    setGatewayError(null);
    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: pendingGatewayTxn.orderId,
          trackingToken: pendingGatewayTxn.trackingToken,
          provider: pendingGatewayTxn.provider,
          gatewayOrderId: pendingGatewayTxn.gatewayOrderId,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.verified) {
        const txnId = data.order?.upiRefNumber || pendingGatewayTxn.gatewayOrderId;
        setVerifiedTxnId(txnId);
        setVerifiedProvider(pendingGatewayTxn.provider);
        setPendingGatewayTxn(null);
        setStep("VERIFIED_QUEUED");
        onPaymentConfirmed({
          autoVerified: true,
          gateway: pendingGatewayTxn.provider,
          gatewayOrderId: pendingGatewayTxn.gatewayOrderId,
          gatewayPaymentId: txnId,
          upiApp: pendingGatewayTxn.provider,
          accepted: data.order?.status === "ACCEPTED",
          serverOrderId: pendingGatewayTxn.orderId,
          trackingToken: pendingGatewayTxn.trackingToken,
        });
      } else {
        setGatewayError(data?.message || "Payment is not confirmed yet. Complete payment and retry.");
      }
    } catch {
      setGatewayError("Could not reach verification server.");
    } finally {
      setGatewayLoading(false);
    }
  };

  const modalNode = (
    <div
      id="pf-upi-checkout-portal"
      role="dialog"
      aria-modal="true"
      aria-label={`Pay for Order #${orderNumber}`}
      className="pf-upi-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <style>{`
        .pf-upi-modal-card {
          width: 100%;
          max-width: 720px;
          max-height: 90dvh;
          border-radius: 22px;
        }
        .pf-upi-mobile-tabs {
          display: none;
        }
        .pf-upi-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
          gap: 18px;
          align-items: stretch;
        }
        .pf-upi-pane-qr,
        .pf-upi-pane-apps {
          display: flex;
          flex-direction: column;
        }
        .pf-upi-handle {
          display: none;
        }
        @media (max-width: 680px) {
          .pf-upi-backdrop {
            align-items: flex-end !important;
            padding: 0 !important;
          }
          .pf-upi-modal-card {
            max-width: 100% !important;
            max-height: 92dvh !important;
            border-radius: 22px 22px 0 0 !important;
          }
          .pf-upi-handle {
            display: flex;
            justify-content: center;
            padding-top: 8px;
          }
          .pf-upi-mobile-tabs {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px;
            padding: 4px;
            background: #f1f5f9;
            border-radius: 12px;
            margin-bottom: 14px;
          }
          .pf-upi-grid {
            grid-template-columns: 1fr !important;
            gap: 12px;
          }
          .pf-upi-hide-mobile {
            display: none !important;
          }
          .pf-upi-header-pad {
            padding: 12px 16px !important;
          }
          .pf-upi-body-pad {
            padding: 14px 16px 18px !important;
          }
        }
      `}</style>

      <div
        className="pf-animate-in pf-upi-modal-card"
        style={{
          background: "#ffffff",
          boxShadow: "0 28px 60px -12px rgba(15, 23, 42, 0.35)",
          border: "1px solid rgba(226, 232, 240, 0.9)",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Mobile sheet drag handle */}
        <div className="pf-upi-handle">
          <div style={{ width: 38, height: 4, borderRadius: 999, background: "#cbd5e1" }} />
        </div>

        {/* Sticky Compact Header Bar */}
        <div
          className="pf-upi-header-pad"
          style={{
            padding: "14px 22px",
            borderBottom: "1px solid #f1f5f9",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexShrink: 0,
            background: "#ffffff",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {step === "INITIATED" && (
              <button
                type="button"
                onClick={() => setStep("CHOOSING")}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  cursor: "pointer",
                  width: 34,
                  height: 34,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#475569",
                  flexShrink: 0,
                }}
                title="Back to payment options"
              >
                <ArrowLeft size={17} />
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  color: "#4f46e5",
                  textTransform: "uppercase",
                }}
              >
                PRINTFLOW CHECKOUT
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0f172a" }}>
                Order #{orderNumber}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {step !== "WAITING_FOR_SHOP" && step !== "VERIFIED_QUEUED" && (
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#047857", display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <Lock size={10} /> Locked
                </div>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 900,
                    color: "#0f172a",
                    lineHeight: 1.05,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {formatCurrency(amount)}
                </div>
              </div>
            )}

            {step !== "WAITING_FOR_SHOP" && step !== "VERIFIED_QUEUED" && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close payment window"
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: 34,
                  height: 34,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "#475569",
                  flexShrink: 0,
                }}
              >
                <X size={17} />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div style={{ overflowY: "auto", flex: 1 }}>
          {/* Compact Shop & Locked UPI ID Strip */}
          {step !== "WAITING_FOR_SHOP" && step !== "VERIFIED_QUEUED" && (
            <div
              style={{
                background: "#f8fafc",
                padding: "10px 20px",
                borderBottom: "1px solid #eef2f6",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 12.5, color: "#334155", fontWeight: 600, minWidth: 0 }}>
                Pay to <strong style={{ color: "#0f172a" }}>{effectiveShopName}</strong>
              </div>

              <button
                type="button"
                onClick={handleCopyUpiId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: "#ffffff",
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: copiedUpi ? "1px solid #86efac" : "1px solid #cbd5e1",
                  cursor: "pointer",
                  maxWidth: "100%",
                }}
                title="Copy UPI ID"
              >
                <code
                  style={{
                    fontSize: 11.5,
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                    color: copiedUpi ? "#15803d" : "#1e3a8a",
                    fontWeight: 700,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {effectiveUpiId}
                </code>
                {copiedUpi ? <Check size={12} color="#16a34a" /> : <Copy size={12} color="#3b82f6" />}
              </button>
            </div>
          )}

          {/* STEP 1: CHOOSE HOW TO PAY */}
          {step === "CHOOSING" && (
            <div className="pf-upi-body-pad" style={{ padding: "18px 22px 22px" }}>
              {/* Optional Instant Auto-Verification Payment Gateway */}
              {activeGateway && (
                <div
                  style={{
                    marginBottom: 16,
                    padding: "13px 15px",
                    borderRadius: "15px",
                    background: "linear-gradient(135deg, #eef2ff 0%, #f5f3ff 100%)",
                    border: "1.5px solid #c7d2fe",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <Zap size={15} color="#4f46e5" />
                      <span style={{ fontSize: 13, fontWeight: 800, color: "#1e1b4b" }}>
                        Instant Auto-Verify via {GATEWAY_LABELS[activeGateway].name}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#dcfce7",
                        color: "#15803d",
                      }}
                    >
                      INSTANT QUEUE
                    </span>
                  </div>

                  <p style={{ fontSize: 12, color: "#4338ca", margin: "0 0 10px", lineHeight: 1.4 }}>
                    Pay via UPI, Card, or Netbanking to auto-verify and queue immediately.
                  </p>

                  <button
                    type="button"
                    disabled={gatewayLoading}
                    onClick={handleStartGatewayCheckout}
                    style={{
                      width: "100%",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      padding: "11px 16px",
                      borderRadius: "12px",
                      border: "none",
                      background: "linear-gradient(135deg, #4f46e5, #6366f1)",
                      color: "#ffffff",
                      fontSize: 13.5,
                      fontWeight: 800,
                      cursor: gatewayLoading ? "wait" : "pointer",
                      boxShadow: "0 6px 16px rgba(79, 70, 229, 0.28)",
                      opacity: gatewayLoading ? 0.8 : 1,
                    }}
                  >
                    {gatewayLoading ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Zap size={16} />}
                    <span>
                      {gatewayLoading
                        ? `Connecting ${GATEWAY_LABELS[activeGateway].name}...`
                        : `Pay ${formatCurrency(amount)} & Queue Instantly`}
                    </span>
                  </button>

                  {pendingGatewayTxn && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: "10px 12px",
                        borderRadius: 10,
                        background: "#ffffff",
                        border: "1px solid #c7d2fe",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ fontSize: 11.5, color: "#334155", fontWeight: 600 }}>
                        Waiting for {GATEWAY_LABELS[pendingGatewayTxn.provider].name} confirmation...
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        {pendingGatewayTxn.redirectUrl && (
                          <a
                            href={pendingGatewayTxn.redirectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: "#4f46e5",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              textDecoration: "none",
                            }}
                          >
                            Reopen <ExternalLink size={12} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={handleManualGatewayCheck}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 8,
                            border: "1px solid #c7d2fe",
                            background: "#eef2ff",
                            color: "#4338ca",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Check Status
                        </button>
                      </div>
                    </div>
                  )}

                  {gatewayError && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: "8px 10px",
                        borderRadius: 9,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#b91c1c",
                        fontSize: 11.5,
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <AlertCircle size={14} style={{ flexShrink: 0 }} />
                      <span>{gatewayError}</span>
                    </div>
                  )}

                  {gatewayFallbackNote && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: "8px 10px",
                        borderRadius: 9,
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        color: "#92400e",
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      {gatewayFallbackNote}
                    </div>
                  )}
                </div>
              )}

              {/* Mobile Segmented Switcher (Hidden on Desktop where both columns show side-by-side) */}
              <div className="pf-upi-mobile-tabs">
                <button
                  type="button"
                  onClick={() => setMobilePayTab("qr")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "9px 10px",
                    borderRadius: 9,
                    border: "none",
                    background: mobilePayTab === "qr" ? "#ffffff" : "transparent",
                    color: mobilePayTab === "qr" ? "#0f172a" : "#64748b",
                    fontSize: 12.5,
                    fontWeight: 700,
                    boxShadow: mobilePayTab === "qr" ? "0 1px 4px rgba(15, 23, 42, 0.08)" : "none",
                    cursor: "pointer",
                  }}
                >
                  <QrCode size={15} />
                  <span>Scan QR Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePayTab("apps")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "9px 10px",
                    borderRadius: 9,
                    border: "none",
                    background: mobilePayTab === "apps" ? "#ffffff" : "transparent",
                    color: mobilePayTab === "apps" ? "#0f172a" : "#64748b",
                    fontSize: 12.5,
                    fontWeight: 700,
                    boxShadow: mobilePayTab === "apps" ? "0 1px 4px rgba(15, 23, 42, 0.08)" : "none",
                    cursor: "pointer",
                  }}
                >
                  <Smartphone size={15} />
                  <span>Open UPI App</span>
                </button>
              </div>

              {/* 2-Column on Desktop / Tabbed on Mobile */}
              <div className="pf-upi-grid">
                {/* Left Column: Dynamic Exact-Amount QR Code */}
                <div
                  className={`pf-upi-pane-qr ${mobilePayTab !== "qr" ? "pf-upi-hide-mobile" : ""}`}
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "16px",
                    padding: "14px",
                    textAlign: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <QrCode size={15} color="#4f46e5" />
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: "#0f172a" }}>
                        Scan &amp; Pay {formatCurrency(amount)}
                      </span>
                    </div>
                    {secondsRemaining > 0 && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          color: secondsRemaining < 60 ? "#dc2626" : "#475569",
                          background: "#ffffff",
                          padding: "3px 8px",
                          borderRadius: 999,
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <Clock size={11} />
                        {formatTimer(secondsRemaining)}
                      </span>
                    )}
                  </div>

                  <div>
                    {secondsRemaining > 0 ? (
                      <div
                        style={{
                          position: "relative",
                          display: "inline-block",
                          padding: 10,
                          borderRadius: 14,
                          background: "#ffffff",
                          border: "1.5px solid #dbeafe",
                          boxShadow: "0 6px 16px rgba(15, 23, 42, 0.05)",
                        }}
                      >
                        {[
                          { top: 5, left: 5, borderTop: "3px solid #4f46e5", borderLeft: "3px solid #4f46e5", borderTopLeftRadius: 5 },
                          { top: 5, right: 5, borderTop: "3px solid #4f46e5", borderRight: "3px solid #4f46e5", borderTopRightRadius: 5 },
                          { bottom: 5, left: 5, borderBottom: "3px solid #4f46e5", borderLeft: "3px solid #4f46e5", borderBottomLeftRadius: 5 },
                          { bottom: 5, right: 5, borderBottom: "3px solid #4f46e5", borderRight: "3px solid #4f46e5", borderBottomRightRadius: 5 },
                        ].map((corner, idx) => (
                          <div
                            key={idx}
                            style={{ position: "absolute", width: 12, height: 12, pointerEvents: "none", ...corner }}
                          />
                        ))}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={qrCodeUrl}
                          alt={`Exact-amount UPI QR for ${formatCurrency(amount)}`}
                          style={{
                            width: 156,
                            height: 156,
                            display: "block",
                            margin: "0 auto",
                            objectFit: "contain",
                          }}
                        />
                      </div>
                    ) : (
                      <div
                        style={{
                          padding: "24px 10px",
                          background: "#fef2f2",
                          borderRadius: 12,
                          border: "1px dashed #fca5a5",
                        }}
                      >
                        <p style={{ fontSize: 13, fontWeight: 700, color: "#991b1b", marginBottom: 8 }}>
                          QR Code Expired
                        </p>
                        <button
                          type="button"
                          onClick={() => setSecondsRemaining(300)}
                          className="pf-btn pf-btn-secondary pf-btn-sm"
                          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                        >
                          <RefreshCw size={13} /> Refresh QR
                        </button>
                      </div>
                    )}

                    <p style={{ fontSize: 11.5, color: "#64748b", margin: "8px 0 10px", lineHeight: 1.4 }}>
                      Pre-fills <strong>{formatCurrency(amount)}</strong> in GPay, PhonePe, Paytm &amp; BHIM
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        padding: "8px 10px",
                        borderRadius: 9,
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        color: "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Download size={13} /> Save QR
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyUpiLink}
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        padding: "8px 10px",
                        borderRadius: 9,
                        border: "1px solid #e2e8f0",
                        background: copiedLink ? "#ecfdf5" : "#ffffff",
                        color: copiedLink ? "#047857" : "#334155",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedLink ? "Copied" : "Copy Link"}</span>
                    </button>
                  </div>
                </div>

                {/* Right Column: 1-Tap UPI Apps + Primary Confirmation CTA */}
                <div
                  className={`pf-upi-pane-apps ${mobilePayTab !== "apps" ? "pf-upi-hide-mobile" : ""}`}
                  style={{ justifyContent: "space-between", gap: 12 }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: "#334155",
                        marginBottom: 8,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Smartphone size={14} color="#4f46e5" />
                      <span>Tap to open UPI app directly</span>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      {[
                        { name: "Google Pay", badge: "G", sub: "Instant UPI", color: "#4285F4", bg: "#eff6ff" },
                        { name: "PhonePe", badge: "Pe", sub: "Fast 1-tap", color: "#5f259f", bg: "#f3e8ff" },
                        { name: "Paytm", badge: "Pay", sub: "Direct Bank", color: "#00baf2", bg: "#e0f2fe" },
                        { name: "Other UPI", badge: "UPI", sub: "BHIM / Cred", color: "#059669", bg: "#dcfce7" },
                      ].map((app) => (
                        <button
                          key={app.name}
                          type="button"
                          onClick={() => handleSelectApp(app.name)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 9,
                            padding: "11px 11px",
                            background: "#ffffff",
                            border: "1.5px solid #e2e8f0",
                            borderRadius: "12px",
                            cursor: "pointer",
                            textAlign: "left",
                            minHeight: 54,
                          }}
                        >
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: "9px",
                              background: app.bg,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: app.badge.length > 2 ? 11 : 14,
                              fontWeight: 800,
                              color: app.color,
                              flexShrink: 0,
                            }}
                          >
                            {app.badge}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>{app.name}</div>
                            <div style={{ fontSize: 10.5, color: "#64748b" }}>{app.sub}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Desktop-inline confirm helper note (Mobile also gets the always-visible primary CTA below) */}
                  <div
                    className="pf-upi-hide-mobile"
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                      color: "#475569",
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: "#0f172a", display: "block", marginBottom: 2 }}>
                      Finished paying via QR or UPI app?
                    </strong>
                    Click below to confirm payment and submit optional 12-digit UTR for instant shop verification.
                  </div>
                </div>
              </div>

              {/* Always-Accessible Primary CTA */}
              <button
                type="button"
                onClick={() => setStep("INITIATED")}
                className="pf-btn pf-btn-primary pf-btn-full"
                style={{
                  marginTop: 14,
                  minHeight: 48,
                  fontSize: 14.5,
                  fontWeight: 800,
                  borderRadius: 13,
                  boxShadow: "0 6px 18px rgba(37, 99, 235, 0.25)",
                }}
              >
                <CheckCircle2 size={17} />
                <span>I&apos;ve scanned &amp; paid {formatCurrency(amount)}</span>
              </button>
            </div>
          )}

          {/* STEP 2: PAYMENT INITIATED / RETURNING FROM UPI */}
          {step === "INITIATED" && (
            <div style={{ padding: "24px 20px" }}>
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: "50%",
                  background: "rgba(59, 130, 246, 0.1)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <Clock size={26} color="#2563eb" />
              </div>

              <div style={{ textAlign: "center", marginBottom: 18 }}>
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

              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: "14px",
                  padding: "16px",
                  border: "1px solid #e2e8f0",
                  marginBottom: 16,
                  textAlign: "center",
                }}
              >
                <p style={{ fontSize: 14, fontWeight: 700, color: "#1e293b", marginBottom: 14 }}>
                  Did you complete the payment?
                </p>
                <button
                  type="button"
                  disabled={isConfirmingPayment}
                  onClick={() => handleConfirmPaid()}
                  className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    boxShadow: "0 4px 14px rgba(37, 99, 235, 0.3)",
                    opacity: isConfirmingPayment ? 0.7 : 1,
                  }}
                >
                  <Check size={18} /> {isConfirmingPayment ? "Submitting..." : `Yes, I've Paid ${formatCurrency(amount)}`}
                </button>
              </div>

              {/* Optional 12-digit UTR reference */}
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  overflow: "hidden",
                  marginBottom: 14,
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
                    padding: "11px 14px",
                    color: "#475569",
                    fontSize: 12.5,
                    fontWeight: 600,
                    textAlign: "left",
                  }}
                >
                  <span>Add 12-digit UTR for faster verification (optional)</span>
                  {showUtrField ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {showUtrField && (
                  <div style={{ padding: "14px", borderTop: "1px solid #f1f5f9" }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={12}
                      value={utrNumber}
                      onChange={(e) => {
                        setUtrNumber(e.target.value.replace(/[^0-9]/g, "").slice(0, 12));
                        setUtrError("");
                      }}
                      placeholder="12-digit UTR number"
                      className="pf-input"
                      style={{ fontFamily: "monospace", fontSize: 14, letterSpacing: "0.08em", marginBottom: 8 }}
                    />
                    {utrError && (
                      <p style={{ fontSize: 11, color: "#dc2626", margin: "0 0 8px 0" }}>{utrError}</p>
                    )}
                    <button
                      type="button"
                      disabled={isConfirmingPayment}
                      onClick={() => {
                        if (!utrNumber.trim() || utrNumber.trim().length < 6) {
                          setUtrError("Please enter a valid 6–12 digit UPI reference number.");
                          return;
                        }
                        handleConfirmPaid(utrNumber.trim());
                      }}
                      className="pf-btn pf-btn-secondary pf-btn-sm pf-btn-full"
                      style={{ fontWeight: 700 }}
                    >
                      {isConfirmingPayment ? "Submitting..." : "Submit UTR & Confirm"}
                    </button>
                  </div>
                )}
              </div>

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
                  Show dynamic QR code again
                </button>
              </div>
            </div>
          )}

              {/* STEP 3A: AUTO-VERIFIED & QUEUED STRAIGHT TO PRINT QUEUE */}
              {step === "VERIFIED_QUEUED" && (
            <div style={{ padding: "30px 24px 26px", textAlign: "center" }} className="pf-animate-in">
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #10b981, #059669)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 16px",
                  boxShadow: "0 10px 24px rgba(16, 185, 129, 0.3)",
                }}
              >
                <CheckCircle2 size={36} color="#ffffff" />
              </div>

              <h2 style={{ fontSize: 21, fontWeight: 900, color: "#0f172a", margin: "0 0 6px" }}>
                Payment Verified &amp; Queued!
              </h2>

              <div
                style={{
                  display: "inline-block",
                  padding: "3px 12px",
                  background: "#dcfce7",
                  borderRadius: 999,
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: "#15803d",
                  marginBottom: 12,
                }}
              >
                #{orderNumber} • Accepted into Print Queue
              </div>

              <p style={{ fontSize: 13.5, color: "#475569", margin: "0 0 20px", lineHeight: 1.5 }}>
                Your {formatCurrency(amount)} payment via{" "}
                <strong>
                  {verifiedProvider !== "NONE" ? GATEWAY_LABELS[verifiedProvider].name : "Gateway"}
                </strong>{" "}
                was verified automatically. <strong>{effectiveShopName}</strong> can print your documents immediately.
              </p>

              <div
                style={{
                  background: "#f0fdf4",
                  border: "1px solid #86efac",
                  borderRadius: 14,
                  padding: "14px 16px",
                  textAlign: "left",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "#15803d" }}>
                    PAID &amp; VERIFIED
                  </span>
                  <span style={{ fontSize: 20, fontWeight: 900, color: "#14532d" }}>
                    {formatCurrency(amount)}
                  </span>
                </div>
                {verifiedTxnId && (
                  <div style={{ fontSize: 11.5, color: "#166534", fontFamily: "monospace", marginTop: 6 }}>
                    Txn ID: {verifiedTxnId}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                style={{ fontSize: 15, fontWeight: 800 }}
                onClick={() => {
                  if (onViewOrder) onViewOrder();
                  else onClose();
                }}
              >
                Track Order in Print Queue
              </button>
            </div>
          )}

          {/* STEP 3B: MANUAL DIRECT UPI SUBMITTED (WAITING FOR SHOP) */}
          {step === "WAITING_FOR_SHOP" && (
            <div style={{ padding: "30px 24px 26px", textAlign: "center" }} className="pf-animate-in">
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
                  boxShadow: "0 6px 20px rgba(245, 158, 11, 0.15)",
                }}
              >
                <Clock size={32} color="#b45309" />
              </div>

              <h2 style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", margin: "0 0 6px 0" }}>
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
                }}
              >
                #{orderNumber}
              </div>

              <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.5, margin: "0 0 18px 0" }}>
                Your order has been sent to <strong style={{ color: "#0f172a" }}>{effectiveShopName}</strong>.
              </p>

              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: "14px",
                  padding: "14px 16px",
                  border: "1px solid #e2e8f0",
                  textAlign: "left",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#16a34a" }}>
                      <Check size={15} strokeWidth={2.5} />
                      <span>Payment submitted</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#b45309", marginTop: 3 }}>
                      <Clock size={13} />
                      <span>Verification pending</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#0f172a" }}>
                    {formatCurrency(amount)}
                  </div>
                </div>
                {utrNumber.trim() && (
                  <div style={{ fontSize: 11, color: "#64748b", paddingTop: 8, marginTop: 8, borderTop: "1px dashed #e2e8f0" }}>
                    UTR Reference: <code style={{ fontFamily: "monospace", fontWeight: 700 }}>{utrNumber}</code>
                  </div>
                )}
              </div>

              <div
                style={{
                  background: "#fffbeb",
                  borderRadius: "14px",
                  padding: "13px 15px",
                  border: "1px solid #fde68a",
                  textAlign: "left",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#92400e", marginBottom: 4 }}>
                  <Clock size={15} />
                  <span>Waiting for shop confirmation</span>
                </div>
                <p style={{ fontSize: 12, color: "#78350f", margin: 0, lineHeight: 1.4 }}>
                  We&apos;ll notify you when your order is accepted into the queue.
                </p>
              </div>

              <button
                type="button"
                className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                style={{ fontSize: 15, fontWeight: 800, boxShadow: "0 4px 14px rgba(37, 99, 235, 0.25)" }}
                onClick={() => {
                  if (onViewOrder) onViewOrder();
                  else onClose();
                }}
              >
                View Order
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
}
