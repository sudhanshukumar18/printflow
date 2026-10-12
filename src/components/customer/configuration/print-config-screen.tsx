"use client";

import React, { useState, useMemo } from "react";
import {
  ArrowLeft, ArrowRight, Minus, Plus, Check, Clock,
  BookOpen, FileText, Briefcase, User, ShoppingCart,
  CreditCard, Banknote, ShieldCheck, MapPin, Store, CheckCircle2
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { useAuth } from "@/contexts/auth-context";
import { calculatePrice, getPageRate, SERVICE_DISPLAY_NAMES, SERVICE_CATEGORIES } from "@/lib/pricing";
import { PRINT_PRESETS } from "@/lib/presets";
import { formatCurrency, generateOrderNumber } from "@/lib/utils";
import { DEMO_PRICING_RULES, DEMO_SERVICES } from "@/lib/mock-data";
import { getShopFromDB } from "@/lib/db-service";
import { getShopById } from "@/lib/multi-shop";
import { UpiCheckoutModal } from "../checkout/upi-checkout-modal";
import type { PaperSize, ColorMode, Sides, Orientation, ServiceType, OrderItemService, PrintPreset } from "@/lib/types";
import {
  PAPER_SIZE_LABELS,
  COLOR_MODE_LABELS,
  SIDES_LABELS,
  ORIENTATION_LABELS,
} from "@/lib/types";

interface PrintConfigScreenProps {
  onBack: () => void;
  onCheckout: () => void;
  onNavigateToOrders?: () => void;
  isCheckout?: boolean;
}

const PRESET_ICONS: Record<string, React.ReactNode> = {
  BookOpen: <BookOpen size={20} />,
  FileText: <FileText size={20} />,
  Briefcase: <Briefcase size={20} />,
  User: <User size={20} />,
};

export function PrintConfigScreen({ onBack, onCheckout, onNavigateToOrders, isCheckout }: PrintConfigScreenProps) {
  const { user } = useAuth();
  const {
    printConfig,
    setPrintConfig,
    selectedServices,
    toggleService,
    uploadFiles,
    createOrder,
    resetPrintConfig,
    clearUploadFiles,
  } = useOrderStore();

  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  // Guest Contact Details
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [contactError, setContactError] = useState("");

  // Payment Choices: "UPI" | "COUNTER"
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "COUNTER">("UPI");
  const [submittedPaymentMethod, setSubmittedPaymentMethod] = useState<"UPI" | "COUNTER">("UPI");

  const [createdOrderNumber, setCreatedOrderNumber] = useState("");
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [provisionalOrderNumber, setProvisionalOrderNumber] = useState("");

  const [targetShop, setTargetShop] = useState<{ id: string; name: string; upiId: string; address?: string }>({
    id: "center_001",
    name: "QuickPrint Hub",
    upiId: "quickprint@okhdfcbank",
    address: "Shop 12, University Road, Near Gate 3",
  });

  // Load saved customer contact and target shop
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("printflow_customer_contact");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.name) setCustomerName(parsed.name);
          if (parsed.phone) setCustomerPhone(parsed.phone);
        } catch {
          // ignore
        }
      } else if (user?.fullName && user.role === "CUSTOMER") {
        setCustomerName(user.fullName);
        if (user.phone) setCustomerPhone(user.phone);
      }

      const centerId = localStorage.getItem("printflow_target_center_id") || "center_001";
      getShopFromDB(centerId).then((shop) => {
        if (shop) {
          setTargetShop({
            id: shop.id,
            name: shop.name,
            upiId: shop.upiId || "quickprint@okhdfcbank",
            address: shop.address || "Shop 12, University Road, Near Gate 3",
          });
        } else {
          const local = getShopById(centerId);
          if (local) {
            setTargetShop({
              id: local.id,
              name: local.name,
              upiId: local.upiId || "quickprint@okhdfcbank",
              address: local.address || "Shop 12, University Road, Near Gate 3",
            });
          }
        }
      });
    }
  }, [user]);

  const totalPages = uploadFiles.reduce((sum, f) => sum + (f.pageCount || 1), 0);
  const effectivePages = printConfig.pageSelection === "ALL" ? totalPages : (printConfig.selectedPageCount || totalPages);

  // Live Price calculation
  const priceBreakdown = useMemo(() => {
    return calculatePrice({
      pages: effectivePages,
      copies: printConfig.copies,
      paperSize: printConfig.paperSize,
      colorMode: printConfig.colorMode,
      sides: printConfig.sides,
      selectedServices,
      pricingRules: DEMO_PRICING_RULES,
    });
  }, [effectivePages, printConfig.copies, printConfig.paperSize, printConfig.colorMode, printConfig.sides, selectedServices]);

  const pageRate = getPageRate(printConfig.paperSize, printConfig.colorMode, DEMO_PRICING_RULES);

  const handlePresetSelect = (preset: PrintPreset) => {
    setSelectedPreset(preset.id);
    setPrintConfig({
      ...preset.config,
      copies: printConfig.copies,
      selectedPageCount: effectivePages,
    });

    // Clear and apply preset services
    const presetServices: OrderItemService[] = preset.services
      .map((st) => {
        const svc = DEMO_SERVICES.find((s) => s.serviceType === st && s.active);
        if (svc) return { name: svc.name, serviceType: st, price: svc.price };
        return null;
      })
      .filter(Boolean) as OrderItemService[];

    selectedServices.forEach((s) => toggleService(s));
    presetServices.forEach((s) => toggleService(s));
  };

  const validateContact = (): boolean => {
    if (!customerName.trim()) {
      setContactError("Please enter your name.");
      return false;
    }
    if (!customerPhone.trim()) {
      setContactError("Please enter your WhatsApp number.");
      return false;
    }
    setContactError("");
    return true;
  };

  const saveContactLocally = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem(
        "printflow_customer_contact",
        JSON.stringify({ name: customerName.trim(), phone: customerPhone.trim() })
      );
      localStorage.setItem("printflow_customer_phone", customerPhone.trim());
      localStorage.setItem("printflow_customer_name", customerName.trim());
    }
  };

  // Online UPI Checkout Trigger
  const handleInitiateOnlinePayment = () => {
    if (!validateContact()) return;
    saveContactLocally();

    const orderNum = generateOrderNumber();
    setProvisionalOrderNumber(orderNum);
    setShowUpiModal(true);
  };

  // Counter Checkout Trigger
  const handlePlaceCounterOrder = () => {
    if (!validateContact()) return;
    saveContactLocally();

    const orderNum = generateOrderNumber();
    const order = createOrder(
      {
        customerId: user?.id || `cust_${Date.now()}`,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerNotes: customerNotes.trim() || undefined,
        printCenterId: targetShop.id,
        shopId: targetShop.id,
        orderId: orderNum,
        orderNumber: orderNum,
        status: "SUBMITTED",
        paymentStatus: "PAY_AT_COUNTER",
        paymentMethod: "COUNTER",
        subtotal: priceBreakdown.printingSubtotal,
        serviceTotal: priceBreakdown.serviceTotal,
        deliveryFee: 0,
        totalAmount: priceBreakdown.total,
        totalFileSize: uploadFiles.reduce((sum, f) => sum + (f.size || 0), 0),
        currency: "INR",
        createdAt: new Date().toISOString(),
        files: uploadFiles.map((f) => ({
          fileId: f.documentId || f.id,
          fileName: f.name,
          fileType: f.type,
          pageCount: f.pageCount || 1,
          fileSize: f.size,
          storagePath: `orders/${orderNum}/${f.name}`,
        })),
        totalPages: effectivePages,
        printSettings: printConfig,
        pricing: {
          subtotal: priceBreakdown.printingSubtotal,
          serviceTotal: priceBreakdown.serviceTotal,
          pageRate,
          total: priceBreakdown.total,
        },
        payment: {
          method: "COUNTER",
          status: "PAY_AT_COUNTER",
        },
      },
      uploadFiles.map((file) => ({
        documentId: file.documentId || file.id,
        documentName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        paperSize: printConfig.paperSize,
        colorMode: printConfig.colorMode,
        sides: printConfig.sides,
        orientation: printConfig.orientation,
        selectedPages: printConfig.pageSelection === "ALL" ? `1-${file.pageCount || 1}` : (printConfig.customPageRange || `1-${file.pageCount || 1}`),
        pageCount: file.pageCount || 1,
        copies: printConfig.copies,
        basePrice: priceBreakdown.printingSubtotal,
        servicePrice: priceBreakdown.serviceTotal,
        totalPrice: priceBreakdown.total,
        services: selectedServices,
        configurationSnapshot: {
          paperSize: printConfig.paperSize,
          colorMode: printConfig.colorMode,
          sides: printConfig.sides,
          orientation: printConfig.orientation,
          copies: printConfig.copies,
          selectedPages: effectivePages,
          pageRate,
          printingTotal: priceBreakdown.printingSubtotal,
          services: selectedServices,
          total: priceBreakdown.total,
        },
        createdAt: new Date().toISOString(),
      }))
    );

    if (typeof window !== "undefined") {
      const existing = JSON.parse(localStorage.getItem("printflow_guest_orders") || "[]");
      if (!existing.includes(order.id)) {
        localStorage.setItem("printflow_guest_orders", JSON.stringify([order.id, ...existing]));
      }
    }

    setCreatedOrderNumber(order.orderNumber);
    setSubmittedPaymentMethod("COUNTER");
    setShowSuccess(true);
    setTimeout(() => {
      resetPrintConfig();
      clearUploadFiles();
    }, 500);
  };

  // UPI payment submitted with UTR / Intent
  const handleUpiPaymentConfirmed = (details: { upiRefNumber?: string; upiApp: string }) => {
    const orderNum = provisionalOrderNumber || generateOrderNumber();
    const order = createOrder(
      {
        customerId: user?.id || `cust_${Date.now()}`,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerNotes: customerNotes.trim() || undefined,
        printCenterId: targetShop.id,
        shopId: targetShop.id,
        orderId: orderNum,
        orderNumber: orderNum,
        status: "SUBMITTED",
        // Strict: online payment starts as PENDING until verified by the shop owner
        paymentStatus: "PENDING",
        paymentMethod: "UPI",
        upiRefNumber: details.upiRefNumber,
        upiApp: details.upiApp,
        subtotal: priceBreakdown.printingSubtotal,
        serviceTotal: priceBreakdown.serviceTotal,
        deliveryFee: 0,
        totalAmount: priceBreakdown.total,
        totalFileSize: uploadFiles.reduce((sum, f) => sum + (f.size || 0), 0),
        currency: "INR",
        createdAt: new Date().toISOString(),
        files: uploadFiles.map((f) => ({
          fileId: f.documentId || f.id,
          fileName: f.name,
          fileType: f.type,
          pageCount: f.pageCount || 1,
          fileSize: f.size,
          storagePath: `orders/${orderNum}/${f.name}`,
        })),
        totalPages: effectivePages,
        printSettings: printConfig,
        pricing: {
          subtotal: priceBreakdown.printingSubtotal,
          serviceTotal: priceBreakdown.serviceTotal,
          pageRate,
          total: priceBreakdown.total,
        },
        payment: {
          method: "UPI",
          status: "PENDING",
          utr: details.upiRefNumber,
          upiApp: details.upiApp,
        },
      },
      uploadFiles.map((file) => ({
        documentId: file.documentId || file.id,
        documentName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        paperSize: printConfig.paperSize,
        colorMode: printConfig.colorMode,
        sides: printConfig.sides,
        orientation: printConfig.orientation,
        selectedPages: printConfig.pageSelection === "ALL" ? `1-${file.pageCount || 1}` : (printConfig.customPageRange || `1-${file.pageCount || 1}`),
        pageCount: file.pageCount || 1,
        copies: printConfig.copies,
        basePrice: priceBreakdown.printingSubtotal,
        servicePrice: priceBreakdown.serviceTotal,
        totalPrice: priceBreakdown.total,
        services: selectedServices,
        configurationSnapshot: {
          paperSize: printConfig.paperSize,
          colorMode: printConfig.colorMode,
          sides: printConfig.sides,
          orientation: printConfig.orientation,
          copies: printConfig.copies,
          selectedPages: effectivePages,
          pageRate,
          printingTotal: priceBreakdown.printingSubtotal,
          services: selectedServices,
          total: priceBreakdown.total,
        },
        createdAt: new Date().toISOString(),
      }))
    );

    if (typeof window !== "undefined") {
      const existing = JSON.parse(localStorage.getItem("printflow_guest_orders") || "[]");
      if (!existing.includes(order.id)) {
        localStorage.setItem("printflow_guest_orders", JSON.stringify([order.id, ...existing]));
      }
    }

    setCreatedOrderNumber(order.orderNumber);
    setSubmittedPaymentMethod("UPI");
    setShowSuccess(true);
    setTimeout(() => {
      resetPrintConfig();
      clearUploadFiles();
    }, 500);
  };

  // Screen 07 — Order Submitted View
  if (showSuccess) {
    return (
      <div style={{ paddingTop: 32, paddingBottom: 40, textAlign: "center" }} className="pf-animate-in">
        <div
          style={{
            width: 76,
            height: 76,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #10b981, #059669)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 20px",
            boxShadow: "0 10px 25px rgba(16, 185, 129, 0.3)",
          }}
        >
          <Check size={40} color="white" strokeWidth={2.5} />
        </div>

        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 6, color: "var(--pf-text-primary)" }}>
          Order submitted
        </h2>

        <div
          style={{
            display: "inline-block",
            padding: "4px 14px",
            background: "rgba(59, 130, 246, 0.1)",
            borderRadius: 100,
            color: "var(--pf-blue-600)",
            fontWeight: 800,
            fontSize: 14,
            marginBottom: 12,
            letterSpacing: "0.02em",
          }}
        >
          #{createdOrderNumber || "PF1971"}
        </div>

        <p style={{ fontSize: 14, color: "var(--pf-text-secondary)", marginBottom: 6, lineHeight: 1.5 }}>
          Your order has been sent to <strong>{targetShop.name}</strong>.
        </p>

        {/* Status Callout: Waiting for shop confirmation */}
        <div
          style={{
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            borderRadius: 12,
            padding: "12px 16px",
            margin: "16px auto 24px",
            maxWidth: 440,
            textAlign: "left",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <Clock size={20} style={{ color: "var(--pf-blue-600)", flexShrink: 0 }} />
          <div style={{ fontSize: 13, color: "#1e40af" }}>
            <strong>Waiting for shop confirmation.</strong> We&apos;ll notify you when the shop accepts your order.
          </div>
        </div>

        {/* Detailed Order Card */}
        <div
          className="pf-glass"
          style={{
            padding: 20,
            marginBottom: 24,
            textAlign: "left",
            maxWidth: 440,
            margin: "0 auto 24px",
          }}
        >
          {/* Payment Breakdown */}
          <div style={{ paddingBottom: 14, borderBottom: "1px solid var(--pf-border-subtle)" }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 8px" }}>
              Payment
            </p>
            {submittedPaymentMethod === "UPI" ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#d97706", display: "flex", alignItems: "center", gap: 6 }}>
                    <Clock size={16} /> UPI Submitted (Pending Verification)
                  </span>
                  <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)", display: "block", marginTop: 2 }}>
                    Owner will verify before printing
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Amount</span>
                  <span style={{ fontSize: 18, fontWeight: 800, color: "#b45309" }}>
                    {formatCurrency(priceBreakdown.total)}
                  </span>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-blue-600)", display: "flex", alignItems: "center", gap: 6 }}>
                    <Banknote size={16} /> PAY AT COUNTER
                  </span>
                  <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)", display: "block", marginTop: 2 }}>
                    {formatCurrency(priceBreakdown.total)} due at pickup
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Amount Due</span>
                  <span style={{ fontSize: 18, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                    {formatCurrency(priceBreakdown.total)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Pickup Details */}
          <div style={{ paddingTop: 14 }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", margin: "0 0 6px" }}>
              Pickup Location
            </p>
            <p style={{ fontSize: 14, fontWeight: 700, margin: "0 0 2px" }}>{targetShop.name}</p>
            <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: 0 }}>
              {targetShop.address || "Shop 12, University Road"}
            </p>
          </div>
        </div>

        <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)", marginBottom: 20 }}>
          We&apos;ll notify you on WhatsApp when your order is ready.
        </p>

        <div style={{ display: "flex", gap: 12, justifyContent: "center", maxWidth: 440, margin: "0 auto" }}>
          <button
            className="pf-btn pf-btn-primary pf-btn-lg"
            style={{ flex: 1 }}
            onClick={() => {
              if (onNavigateToOrders) onNavigateToOrders();
              else onBack();
            }}
          >
            Track Order
          </button>
          <button
            className="pf-btn pf-btn-secondary pf-btn-lg"
            style={{ flex: 1 }}
            onClick={onBack}
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // Screen 04 — Review & Checkout View
  if (isCheckout) {
    return (
      <div style={{ paddingTop: 8, paddingBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>Review & Checkout</h1>
            <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
              {targetShop.name} • Fast Counter Collection
            </p>
          </div>
        </div>

        {/* Section 1: How can we contact you? (Guest Checkout) */}
        <div className="pf-glass pf-animate-in" style={{ padding: 20, marginBottom: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--pf-text-primary)", marginBottom: 4 }}>
            How can we contact you?
          </h3>
          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginBottom: 14 }}>
            We&apos;ll use this number to send your order and pickup updates.
          </p>

          <div style={{ marginBottom: 12 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
              Your name *
            </label>
            <input
              type="text"
              className="pf-input"
              placeholder="e.g. Arjun Mehta"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setContactError("");
              }}
              required
            />
          </div>

          <div style={{ marginBottom: 4 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
              WhatsApp number *
            </label>
            <input
              type="tel"
              className="pf-input"
              placeholder="+91 98765 43210"
              value={customerPhone}
              onChange={(e) => {
                setCustomerPhone(e.target.value);
                setContactError("");
              }}
              required
            />
          </div>

          {contactError && (
            <div
              style={{
                marginTop: 10,
                padding: "8px 12px",
                background: "rgba(239, 68, 68, 0.08)",
                color: "var(--pf-error)",
                borderRadius: "var(--pf-radius-sm)",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {contactError}
            </div>
          )}
        </div>

        {/* Section 2: Your files */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 20, marginBottom: 16 }}>
          <h3 style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 12 }}>
            {uploadFiles.length} FILES
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {uploadFiles.map((file) => (
              <div key={file.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: "var(--pf-text-primary)" }}>{file.name}</span>
                <span style={{ fontSize: 13, color: "var(--pf-text-secondary)" }}>
                  {file.pageCount || 1} {file.pageCount === 1 ? "page" : "pages"}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Section 3: Print settings */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 20, marginBottom: 16 }}>
          <h3 style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
            Print settings
          </h3>
          <p style={{ fontSize: 14, fontWeight: 600, color: "var(--pf-text-primary)", margin: "0 0 4px" }}>
            {PAPER_SIZE_LABELS[printConfig.paperSize]} • {COLOR_MODE_LABELS[printConfig.colorMode]} • {SIDES_LABELS[printConfig.sides]}
          </p>
          <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: 0 }}>
            {ORIENTATION_LABELS[printConfig.orientation]} • {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"}
          </p>
        </div>

        {/* Section 4: Customer instructions */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-2" style={{ padding: 20, marginBottom: 16 }}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            Special instructions (optional)
          </label>
          <input
            type="text"
            className="pf-input"
            placeholder="e.g. Staple top-left, urgent pickup..."
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
          />
        </div>

        {/* Section 5: Transparent price breakdown */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-2" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 8 }}>
            <span style={{ color: "var(--pf-text-secondary)" }}>
              {effectivePages} pages × {formatCurrency(pageRate)} × {printConfig.copies} copy
            </span>
            <span style={{ fontWeight: 600 }}>{formatCurrency(priceBreakdown.printingSubtotal)}</span>
          </div>

          {priceBreakdown.services.map((svc) => (
            <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 8 }}>
              <span style={{ color: "var(--pf-text-secondary)" }}>{svc.name}</span>
              <span style={{ fontWeight: 600 }}>{formatCurrency(svc.price)}</span>
            </div>
          ))}

          <div className="pf-divider" style={{ margin: "10px 0" }} />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>TOTAL</span>
            <span className="pf-price-total">{formatCurrency(priceBreakdown.total)}</span>
          </div>
        </div>

        {/* Section 6: Payment Method Choice */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-3" style={{ padding: 20, marginBottom: 20 }}>
          <h3 style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 12 }}>
            PAYMENT METHOD
          </h3>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {/* Pay Online */}
            <div
              onClick={() => setPaymentMethod("UPI")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "14px 16px",
                borderRadius: 14,
                border: paymentMethod === "UPI" ? "2px solid var(--pf-blue-500)" : "1px solid var(--pf-border-subtle)",
                background: paymentMethod === "UPI" ? "rgba(59, 130, 246, 0.04)" : "#ffffff",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  border: paymentMethod === "UPI" ? "6px solid var(--pf-blue-500)" : "2px solid #cbd5e1",
                  background: "#ffffff",
                }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                  Pay Online
                </div>
                <div style={{ fontSize: 12, color: "var(--pf-text-secondary)" }}>
                  UPI • Fast & convenient
                </div>
              </div>
            </div>

            {/* Pay at Counter */}
            <div
              onClick={() => setPaymentMethod("COUNTER")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "14px 16px",
                borderRadius: 14,
                border: paymentMethod === "COUNTER" ? "2px solid var(--pf-blue-500)" : "1px solid var(--pf-border-subtle)",
                background: paymentMethod === "COUNTER" ? "rgba(59, 130, 246, 0.04)" : "#ffffff",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  border: paymentMethod === "COUNTER" ? "6px solid var(--pf-blue-500)" : "2px solid #cbd5e1",
                  background: "#ffffff",
                }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
                  Pay at Counter
                </div>
                <div style={{ fontSize: 12, color: "var(--pf-text-secondary)" }}>
                  Pay when you collect
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Primary Checkout Button */}
        {paymentMethod === "UPI" ? (
          <button
            className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
            onClick={handleInitiateOnlinePayment}
          >
            <ShoppingCart size={18} />
            Pay {formatCurrency(priceBreakdown.total)} & Place Order
          </button>
        ) : (
          <button
            className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
            onClick={handlePlaceCounterOrder}
          >
            <Banknote size={18} />
            Place Order — Pay at Counter
          </button>
        )}

        {/* Dedicated Direct UPI Checkout Modal */}
        <UpiCheckoutModal
          isOpen={showUpiModal}
          onClose={() => {
            setShowUpiModal(false);
            if (createdOrderNumber) {
              if (onNavigateToOrders) onNavigateToOrders();
              else onBack();
            }
          }}
          onViewOrder={() => {
            setShowUpiModal(false);
            if (onNavigateToOrders) onNavigateToOrders();
            else onBack();
          }}
          orderNumber={createdOrderNumber || provisionalOrderNumber || "PF1971"}
          amount={priceBreakdown.total}
          shopName={targetShop.name}
          shopUpiId={targetShop.upiId}
          onPaymentConfirmed={handleUpiPaymentConfirmed}
        />
      </div>
    );
  }

  // Screen 03 — Configure Print View
  return (
    <div style={{ paddingTop: 8, paddingBottom: 100 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Configure Print</h1>
          <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
            {uploadFiles.length} {uploadFiles.length === 1 ? "file" : "files"} • {totalPages} pages
          </p>
        </div>
      </div>

      {/* Quick Presets (Shortcuts) */}
      <div className="pf-animate-in" style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">QUICK PRESETS</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {PRINT_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className={`pf-preset-card ${selectedPreset === preset.id ? "pf-preset-card-active" : ""}`}
              onClick={() => handlePresetSelect(preset)}
            >
              <div style={{ color: selectedPreset === preset.id ? "var(--pf-blue-500)" : "var(--pf-text-tertiary)", marginBottom: 8 }}>
                {PRESET_ICONS[preset.icon] || <FileText size={20} />}
              </div>
              <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>{preset.name}</p>
              <p style={{ fontSize: 11, color: "var(--pf-text-tertiary)", lineHeight: 1.4 }}>{preset.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Paper Size */}
      <div className="pf-animate-in pf-animate-in-delay-1" style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">PAPER SIZE</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(Object.keys(PAPER_SIZE_LABELS) as PaperSize[]).map((size) => (
            <button
              key={size}
              className={`pf-option ${printConfig.paperSize === size ? "pf-option-active" : ""}`}
              style={{ minWidth: 56 }}
              onClick={() => { setPrintConfig({ paperSize: size }); setSelectedPreset(null); }}
            >
              {PAPER_SIZE_LABELS[size]}
            </button>
          ))}
        </div>
      </div>

      {/* Color */}
      <div className="pf-animate-in pf-animate-in-delay-2" style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">COLOR</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {(Object.keys(COLOR_MODE_LABELS) as ColorMode[]).map((mode) => (
            <button
              key={mode}
              className={`pf-option ${printConfig.colorMode === mode ? "pf-option-active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => { setPrintConfig({ colorMode: mode }); setSelectedPreset(null); }}
            >
              {mode === "BW" ? "● B&W" : "Color"}
            </button>
          ))}
        </div>
      </div>

      {/* Sides */}
      <div className="pf-animate-in pf-animate-in-delay-3" style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">SIDES</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {(Object.keys(SIDES_LABELS) as Sides[]).map((side) => (
            <button
              key={side}
              className={`pf-option ${printConfig.sides === side ? "pf-option-active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => { setPrintConfig({ sides: side }); setSelectedPreset(null); }}
            >
              {side === "SINGLE" ? "● Single-sided" : "Double-sided"}
            </button>
          ))}
        </div>
      </div>

      {/* Orientation */}
      <div style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">ORIENTATION</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {(Object.keys(ORIENTATION_LABELS) as Orientation[]).map((orient) => (
            <button
              key={orient}
              className={`pf-option ${printConfig.orientation === orient ? "pf-option-active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => { setPrintConfig({ orientation: orient }); setSelectedPreset(null); }}
            >
              {ORIENTATION_LABELS[orient]}
            </button>
          ))}
        </div>
      </div>

      {/* Copies */}
      <div style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">COPIES</h3>
        <div className="pf-stepper">
          <button
            onClick={() => setPrintConfig({ copies: Math.max(1, printConfig.copies - 1) })}
            disabled={printConfig.copies <= 1}
          >
            <Minus size={18} />
          </button>
          <div className="pf-stepper-value">{printConfig.copies}</div>
          <button
            onClick={() => setPrintConfig({ copies: printConfig.copies + 1 })}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>

      {/* Pages Selection */}
      <div style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">PAGES</h3>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <button
            className={`pf-option ${printConfig.pageSelection === "ALL" ? "pf-option-active" : ""}`}
            style={{ flex: 1 }}
            onClick={() => setPrintConfig({ pageSelection: "ALL", selectedPageCount: totalPages })}
          >
            All pages ({totalPages})
          </button>
          <button
            className={`pf-option ${printConfig.pageSelection === "CUSTOM" ? "pf-option-active" : ""}`}
            style={{ flex: 1 }}
            onClick={() => setPrintConfig({ pageSelection: "CUSTOM" })}
          >
            Custom range
          </button>
        </div>
        {printConfig.pageSelection === "CUSTOM" && (
          <input
            className="pf-input"
            placeholder="e.g., 1-10, 15, 18-25"
            value={printConfig.customPageRange || ""}
            onChange={(e) => setPrintConfig({ customPageRange: e.target.value })}
          />
        )}
      </div>

      {/* Additional Services */}
      <div style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">FINISHING SERVICES</h3>
        {Object.entries(SERVICE_CATEGORIES).map(([key, category]) => (
          <div key={key} style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-tertiary)", marginBottom: 6 }}>
              {category.label}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {category.services.map((serviceType) => {
                const service = DEMO_SERVICES.find((s) => s.serviceType === serviceType && s.active);
                if (!service) return null;
                const isSelected = selectedServices.some((s) => s.serviceType === serviceType);

                return (
                  <button
                    key={serviceType}
                    className={`pf-option ${isSelected ? "pf-option-active" : ""}`}
                    style={{ fontSize: 13 }}
                    onClick={() =>
                      toggleService({
                        name: service.name,
                        serviceType,
                        price: service.price,
                      })
                    }
                  >
                    {SERVICE_DISPLAY_NAMES[serviceType]}
                    <span style={{ fontSize: 11, opacity: 0.7, marginLeft: 4 }}>
                      {formatCurrency(service.price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Sticky Bottom Live Price Bar */}
      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 40,
          background: "rgba(255, 255, 255, 0.95)",
          backdropFilter: "blur(14px)",
          borderTop: "1px solid rgba(0, 0, 0, 0.08)",
          padding: "12px 16px",
          boxShadow: "0 -4px 20px rgba(0, 0, 0, 0.06)",
        }}
      >
        <div
          style={{
            maxWidth: 1000,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
              {effectivePages} pages × {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"}
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>
              {PAPER_SIZE_LABELS[printConfig.paperSize]} · {printConfig.colorMode === "BW" ? "B&W" : "Color"} · {printConfig.sides === "SINGLE" ? "Single-sided" : "Double-sided"}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ textAlign: "right" }}>
              <span className="pf-price-total" style={{ fontSize: 22, fontWeight: 800 }}>
                {formatCurrency(priceBreakdown.total)}
              </span>
            </div>

            <button
              className="pf-btn pf-btn-primary pf-btn-lg"
              onClick={onCheckout}
              style={{ minWidth: 140 }}
            >
              Continue <ArrowRight size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
