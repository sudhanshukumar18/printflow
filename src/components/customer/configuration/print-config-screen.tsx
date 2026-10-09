"use client";

import React, { useState, useMemo } from "react";
import {
  ArrowLeft, ArrowRight, Minus, Plus, Check, Clock,
  BookOpen, FileText, Briefcase, User, ShoppingCart,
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
  const { printConfig, setPrintConfig, selectedServices, toggleService, uploadFiles, createOrder, resetPrintConfig, clearUploadFiles } = useOrderStore();
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  // Customer contact state for guest ordering (Name & Phone only)
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [contactError, setContactError] = useState("");
  const [createdOrderNumber, setCreatedOrderNumber] = useState("");
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [provisionalOrderNumber, setProvisionalOrderNumber] = useState("");
  const [targetShop, setTargetShop] = useState<{ id: string; name: string; upiId: string }>({
    id: "center_001",
    name: "QuickPrint Hub",
    upiId: "quickprint@okhdfcbank",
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
          });
        } else {
          const local = getShopById(centerId);
          if (local) {
            setTargetShop({
              id: local.id,
              name: local.name,
              upiId: local.upiId || "quickprint@okhdfcbank",
            });
          }
        }
      });
    }
  }, [user]);

  const totalPages = uploadFiles.reduce((sum, f) => sum + (f.pageCount || 0), 0);
  const effectivePages = printConfig.pageSelection === "ALL" ? totalPages : (printConfig.selectedPageCount || totalPages);

  // Price calculation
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

    // Toggle off existing, then add preset
    selectedServices.forEach((s) => toggleService(s));
    presetServices.forEach((s) => toggleService(s));
  };

  const handleInitiatePayment = () => {
    if (!customerName.trim()) {
      setContactError("Please enter your name so the print center knows whose order this is.");
      return;
    }
    if (!customerPhone.trim()) {
      setContactError("Please enter your phone number to receive ready notifications.");
      return;
    }
    setContactError("");

    // Save contact locally for all future orders on this phone
    if (typeof window !== "undefined") {
      localStorage.setItem(
        "printflow_customer_contact",
        JSON.stringify({ name: customerName.trim(), phone: customerPhone.trim() })
      );
    }

    const orderNum = generateOrderNumber();
    setProvisionalOrderNumber(orderNum);
    setShowUpiModal(true);
  };

  const handleUpiPaymentConfirmed = (details: { upiRefNumber?: string; upiApp: string }) => {
    const order = createOrder(
      {
        customerId: user?.id || `cust_${Date.now()}`,
        customerName: customerName.trim(),
        customerNotes: customerNotes.trim() || undefined,
        printCenterId: targetShop.id,
        status: "ORDER_RECEIVED",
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
        selectedPages: printConfig.pageSelection === "ALL" ? `1-${file.pageCount}` : (printConfig.customPageRange || `1-${file.pageCount}`),
        pageCount: file.pageCount || 0,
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

    setCreatedOrderNumber(order.orderNumber);
    setTimeout(() => {
      resetPrintConfig();
      clearUploadFiles();
    }, 500);
  };

  if (showSuccess) {
    return (
      <div style={{ paddingTop: 40, textAlign: "center" }} className="pf-animate-in">
        <div style={{
          width: 72, height: 72, borderRadius: "50%",
          background: "linear-gradient(135deg, #f59e0b, #d97706)",
          display: "flex", alignItems: "center", justifyContent: "center",
          margin: "0 auto 20px",
          boxShadow: "0 8px 24px rgba(245, 158, 11, 0.25)",
        }}>
          <Clock size={36} color="white" />
        </div>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 8 }}>Order Submitted</h2>
        <div style={{ display: "inline-block", padding: "4px 12px", background: "rgba(59, 130, 246, 0.1)", borderRadius: 100, color: "var(--pf-blue-600)", fontWeight: 700, fontSize: 13, marginBottom: 12 }}>
          Order #{createdOrderNumber || "PF1030"}
        </div>
        <p style={{ fontSize: 14, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
          Your order has been sent to <strong>QuickPrint Hub</strong>.
        </p>
        <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)", marginBottom: 24 }}>
          ⏳ Waiting for shop confirmation. We&apos;ll notify you when your order is accepted.
        </p>

        <div className="pf-glass" style={{ padding: 20, marginBottom: 24, textAlign: "left" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
            <span style={{ color: "var(--pf-text-secondary)", fontSize: 14 }}>Amount</span>
            <span style={{ fontSize: 20, fontWeight: 700 }} className="pf-price-total">
              {formatCurrency(priceBreakdown.total)}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)", paddingTop: 8, borderTop: "1px dashed var(--pf-border-subtle)" }}>
            Pickup Counter: Shop 12, University Road, Near Gate 3
          </div>
        </div>

        <button
          className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
          onClick={() => {
            if (onNavigateToOrders) onNavigateToOrders();
            else onBack();
          }}
        >
          View Order
        </button>
      </div>
    );
  }

  // Checkout View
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
              QuickPrint Hub • Fast Counter Collection
            </p>
          </div>
        </div>

        {/* Customer Contact Details (Name & Phone Number Only) */}
        <div className="pf-glass pf-animate-in" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <User size={18} color="var(--pf-blue-600)" />
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>
              Pickup Contact Details
            </h3>
          </div>
          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginBottom: 14 }}>
            No password or account registration needed. Fill your name and phone number so the Xerox shop can notify you.
          </p>

          <div style={{ marginBottom: 12 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
              Your Full Name *
            </label>
            <input
              type="text"
              className="pf-input"
              placeholder="e.g. Rahul Sharma"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setContactError("");
              }}
              required
            />
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
              Mobile / WhatsApp Number *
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

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
              Special Notes / Instructions (Optional)
            </label>
            <input
              type="text"
              className="pf-input"
              placeholder="e.g. Staple top left, urgent pickup"
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
            />
          </div>

          {contactError && (
            <div
              style={{
                marginTop: 12,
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

        {/* Order Summary */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 20, marginBottom: 16 }}>
          <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 14 }}>
            Document & Print Summary
          </h3>

          {uploadFiles.map((file) => (
            <div key={file.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottom: "1px solid var(--pf-border-subtle)", marginBottom: 12 }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 600 }}>{file.name}</p>
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                  {file.pageCount} pages • {PAPER_SIZE_LABELS[printConfig.paperSize]} • {COLOR_MODE_LABELS[printConfig.colorMode]} • {SIDES_LABELS[printConfig.sides]}
                </p>
              </div>
              <span style={{ fontSize: 14, fontWeight: 600 }}>×{printConfig.copies}</span>
            </div>
          ))}

          {selectedServices.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginBottom: 6 }}>Finishing Services</p>
              {selectedServices.map((svc) => (
                <div key={svc.serviceType} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                  <span>{svc.name}</span>
                  <span>{formatCurrency(svc.price)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Price Breakdown */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-2" style={{ padding: 20, marginBottom: 20 }}>
          <h3 style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 14 }}>
            Total Breakdown
          </h3>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 8 }}>
            <span style={{ color: "var(--pf-text-secondary)" }}>
              {effectivePages} pages × {formatCurrency(pageRate)} × {printConfig.copies} copies
            </span>
            <span style={{ fontWeight: 600 }}>{formatCurrency(priceBreakdown.printingSubtotal)}</span>
          </div>

          {priceBreakdown.services.map((svc) => (
            <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 8 }}>
              <span style={{ color: "var(--pf-text-secondary)" }}>{svc.name}</span>
              <span style={{ fontWeight: 600 }}>{formatCurrency(svc.price)}</span>
            </div>
          ))}

          <div className="pf-divider" />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>Total To Pay</span>
            <span className="pf-price-total">{formatCurrency(priceBreakdown.total)}</span>
          </div>
        </div>

        <button
          className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
          onClick={handleInitiatePayment}
        >
          <ShoppingCart size={18} />
          Pay {formatCurrency(priceBreakdown.total)} via UPI & Place Order
        </button>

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
          orderNumber={createdOrderNumber || provisionalOrderNumber || "PF1024"}
          amount={priceBreakdown.total}
          shopName={targetShop.name}
          shopUpiId={targetShop.upiId}
          onPaymentConfirmed={handleUpiPaymentConfirmed}
        />
      </div>
    );
  }

  // Configuration View
  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Configure Print</h1>
          <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
            {uploadFiles.length} file{uploadFiles.length !== 1 ? "s" : ""} • {totalPages} pages
          </p>
        </div>
      </div>

      {/* Presets */}
      <div className="pf-animate-in" style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">Quick Presets</h3>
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
        <h3 className="pf-section-title">Paper Size</h3>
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
        <h3 className="pf-section-title">Color</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {(Object.keys(COLOR_MODE_LABELS) as ColorMode[]).map((mode) => (
            <button
              key={mode}
              className={`pf-option ${printConfig.colorMode === mode ? "pf-option-active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => { setPrintConfig({ colorMode: mode }); setSelectedPreset(null); }}
            >
              {COLOR_MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      </div>

      {/* Sides */}
      <div className="pf-animate-in pf-animate-in-delay-3" style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">Sides</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {(Object.keys(SIDES_LABELS) as Sides[]).map((side) => (
            <button
              key={side}
              className={`pf-option ${printConfig.sides === side ? "pf-option-active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => { setPrintConfig({ sides: side }); setSelectedPreset(null); }}
            >
              {SIDES_LABELS[side]}
            </button>
          ))}
        </div>
      </div>

      {/* Orientation */}
      <div style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">Orientation</h3>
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
      <div style={{ marginBottom: 20 }}>
        <h3 className="pf-section-title">Copies</h3>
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

      {/* Pages */}
      <div style={{ marginBottom: 24 }}>
        <h3 className="pf-section-title">Pages</h3>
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
        <h3 className="pf-section-title">Additional Services</h3>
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

      {/* Live Price */}
      <div className="pf-glass" style={{ padding: 18, marginBottom: 20, position: "sticky", bottom: 80, zIndex: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
          <span style={{ color: "var(--pf-text-secondary)" }}>
            {effectivePages} pg × {formatCurrency(pageRate)} × {printConfig.copies}
          </span>
          <span style={{ fontWeight: 600 }}>{formatCurrency(priceBreakdown.printingSubtotal)}</span>
        </div>
        {priceBreakdown.services.map((svc) => (
          <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: "var(--pf-text-secondary)" }}>{svc.name}</span>
            <span style={{ fontWeight: 600 }}>{formatCurrency(svc.price)}</span>
          </div>
        ))}
        <div className="pf-divider" style={{ margin: "10px 0" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>Total</span>
          <span className="pf-price-total">{formatCurrency(priceBreakdown.total)}</span>
        </div>
      </div>

      <button
        className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
        onClick={onCheckout}
      >
        <ShoppingCart size={18} />
        Checkout — {formatCurrency(priceBreakdown.total)}
      </button>
    </div>
  );
}
