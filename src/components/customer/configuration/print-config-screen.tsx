"use client";

import React, { useState, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeft, ArrowRight, Minus, Plus, Check, Clock,
  BookOpen, FileText, Briefcase, User, ShoppingCart,
  CreditCard, Banknote, ShieldCheck, MapPin, Store, CheckCircle2,
  Sparkles, Palette, Printer, Layers, Pencil,
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import {
  saveEditorDraftToIDB,
  toExactArrayBuffer,
} from "@/lib/editor-storage";
import type { UploadFile } from "@/lib/types";
import { useAuth } from "@/contexts/auth-context";
import { calculatePrice, getPageRate, SERVICE_DISPLAY_NAMES, SERVICE_CATEGORIES } from "@/lib/pricing";
import { PRINT_PRESETS } from "@/lib/presets";
import { formatCurrency, generateOrderNumber } from "@/lib/utils";
import { DEMO_PRICING_RULES, DEMO_SERVICES } from "@/lib/mock-data";
import { getShopFromDB } from "@/lib/db-service";
import { uploadDocumentToStorage } from "@/lib/storage-service";
import { getShopById } from "@/lib/multi-shop";

const DocumentEditor = dynamic(
  () => import("@/components/editor/document-editor").then((m) => m.DocumentEditor),
  { ssr: false }
);
const UpiCheckoutModal = dynamic(
  () => import("../checkout/upi-checkout-modal").then((m) => m.UpiCheckoutModal),
  { ssr: false }
);
import type { PaperSize, ColorMode, Sides, Orientation, ServiceType, OrderItemService, PrintPreset, PaymentGatewayProvider, PaymentGatewaySettings, OrderFile, PrintCenter } from "@/lib/types";
import {
  PAPER_SIZE_LABELS,
  COLOR_MODE_LABELS,
  SIDES_LABELS,
  ORIENTATION_LABELS,
} from "@/lib/types";

interface PrintConfigScreenProps {
  shop?: PrintCenter | null;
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

export function PrintConfigScreen({ shop: shopProp, onBack, onCheckout, onNavigateToOrders, isCheckout }: PrintConfigScreenProps) {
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
    replaceUploadFileWithEdited,
  } = useOrderStore();

  const [editingPdf, setEditingPdf] = useState<{
    documentId: string;
    uploadId: string;
    fileName: string;
    bytes: Uint8Array;
  } | null>(null);

  const pdfUploads = uploadFiles.filter(
    (f) =>
      f.status === "success" &&
      (f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf")
  );

  const handleOpenPdfEditor = async (targetFile: UploadFile) => {
    try {
      const buf = await targetFile.file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const docId = targetFile.documentId || targetFile.id;
      await saveEditorDraftToIDB({
        documentId: docId,
        uploadId: targetFile.id,
        originalFilename: targetFile.name,
        currentFilename: targetFile.name,
        originalBytes: toExactArrayBuffer(bytes),
        pageCount: targetFile.pageCount || 1,
        pageSelection: printConfig.pageSelection,
        customPageRange: printConfig.customPageRange,
        returnUrl: "/",
      });
      setEditingPdf({
        documentId: docId,
        uploadId: targetFile.id,
        fileName: targetFile.name,
        bytes,
      });
    } catch {
      // Ignore file read failures silently
    }
  };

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
  const [submittedAutoVerified, setSubmittedAutoVerified] = useState(false);
  const [submittedTotalAmount, setSubmittedTotalAmount] = useState(0);
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [provisionalOrderNumber, setProvisionalOrderNumber] = useState("");
  const [gatewayServerOrder, setGatewayServerOrder] = useState<{
    orderId: string;
    orderNumber: string;
    trackingToken: string;
  } | null>(null);

  const [targetShop, setTargetShop] = useState<{
    id: string;
    name: string;
    upiId: string;
    address?: string;
    paymentGateway?: PaymentGatewaySettings;
  }>(() =>
    shopProp
      ? {
          id: shopProp.id,
          name: shopProp.name,
          upiId: shopProp.upiId || `${shopProp.slug || "printflow"}@upi`,
          address: shopProp.address || "Shop Counter",
          paymentGateway: shopProp.paymentGateway,
        }
      : {
          id: "center_001",
          name: "QuickPrint Hub",
          upiId: "quickprint@okhdfcbank",
          address: "Shop 12, University Road, Near Gate 3",
        }
  );

  React.useEffect(() => {
    if (!shopProp) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setTargetShop((prev) => ({
        id: shopProp.id,
        name: shopProp.name,
        upiId: shopProp.upiId || prev.upiId || `${shopProp.slug || "printflow"}@upi`,
        address: shopProp.address || prev.address || "Shop Counter",
        paymentGateway: shopProp.paymentGateway || prev.paymentGateway,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [shopProp]);

  // Load saved customer contact and target shop
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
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
    });

    const handleTargetShopUpdated = (e: Event) => {
      const updatedShop = (e as CustomEvent<PrintCenter>).detail;
      if (!updatedShop?.id) return;
      setTargetShop({
        id: updatedShop.id,
        name: updatedShop.name,
        upiId: updatedShop.upiId || `${updatedShop.slug || "printflow"}@upi`,
        address: updatedShop.address || "Shop Counter",
        paymentGateway: updatedShop.paymentGateway,
      });
    };
    window.addEventListener("printflow:target-shop-updated", handleTargetShopUpdated);

    if (!shopProp) {
      const centerId = localStorage.getItem("printflow_target_center_id") || "center_001";
      let localGatewayFallback: PaymentGatewaySettings | undefined;
      try {
        const savedInfo = localStorage.getItem("printflow_shop_info");
        if (savedInfo) {
          const parsedInfo = JSON.parse(savedInfo);
          if (parsedInfo?.paymentGateway && (!parsedInfo.id || parsedInfo.id === centerId)) {
            localGatewayFallback = parsedInfo.paymentGateway;
          }
        }
      } catch {}

      getShopFromDB(centerId).then((shop) => {
        if (cancelled) return;
        if (shop) {
          setTargetShop({
            id: shop.id,
            name: shop.name,
            upiId: shop.upiId || `${shop.slug || "printflow"}@upi`,
            address: shop.address || "Shop Counter",
            paymentGateway: shop.paymentGateway || localGatewayFallback,
          });
        } else {
          const local = getShopById(centerId);
          if (local) {
            setTargetShop({
              id: local.id,
              name: local.name,
              upiId: local.upiId || `${local.slug || "printflow"}@upi`,
              address: local.address || "Shop Counter",
              paymentGateway: local.paymentGateway || localGatewayFallback,
            });
          } else if (localGatewayFallback) {
            setTargetShop((prev) => ({ ...prev, paymentGateway: localGatewayFallback }));
          }
        }
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("printflow:target-shop-updated", handleTargetShopUpdated);
    };
  }, [user, shopProp]);

  const totalPages = Math.max(1, uploadFiles.reduce((sum, f) => sum + (f.pageCount || 1), 0));
  const effectivePages = Math.max(
    1,
    printConfig.pageSelection === "ALL" ? totalPages : (printConfig.selectedPageCount || totalPages)
  );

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

  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const uploadedFilesCacheRef = useRef<{ orderNum: string; promise: Promise<OrderFile[]> } | null>(null);
  const submittedOrderNumbersRef = useRef<Set<string>>(new Set());

  const prepareOrderFilesWithUrls = async (orderNum: string): Promise<OrderFile[]> => {
    if (uploadedFilesCacheRef.current?.orderNum === orderNum) {
      return uploadedFilesCacheRef.current.promise;
    }

    const promise = Promise.all(
      uploadFiles.map(async (f) => {
        if (f.fileUrl) {
          return {
            fileId: f.documentId || f.id,
            fileName: f.name,
            fileType: f.type,
            fileUrl: f.fileUrl,
            storagePath: f.storagePath || `orders/${orderNum}/${f.name}`,
            pageCount: f.pageCount || 1,
            fileSize: f.size,
          };
        }
        const uploaded = await uploadDocumentToStorage(orderNum, f.file);
        return {
          fileId: f.documentId || f.id,
          fileName: f.name,
          fileType: f.type,
          fileUrl: uploaded.downloadUrl,
          storagePath: uploaded.storagePath,
          pageCount: f.pageCount || 1,
          fileSize: f.size,
        };
      })
    );

    uploadedFilesCacheRef.current = { orderNum, promise };
    return promise;
  };

  // Online UPI Checkout Trigger
  const handleInitiateOnlinePayment = () => {
    if (!validateContact()) return;
    saveContactLocally();

    const orderNum = generateOrderNumber();
    setProvisionalOrderNumber(orderNum);
    setGatewayServerOrder(null);
    setSubmittedAutoVerified(false);
    void prepareOrderFilesWithUrls(orderNum);
    setShowUpiModal(true);
  };

  // Creates an authoritative server order before starting Razorpay/Cashfree/PhonePe gateway flow
  const handleEnsureServerOrder = async (): Promise<{
    orderId: string;
    orderNumber: string;
    trackingToken: string;
  } | null> => {
    if (gatewayServerOrder) return gatewayServerOrder;

    const orderNum = provisionalOrderNumber || generateOrderNumber();
    try {
      const preparedFiles = await prepareOrderFilesWithUrls(orderNum);
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId: targetShop.id,
          orderNumber: orderNum,
          customerId: user?.id || `cust_${Date.now()}`,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerNotes: customerNotes.trim() || undefined,
          paymentMethod: "UPI",
          files: preparedFiles.map((f) => ({
            fileId: f.fileId,
            fileName: f.fileName,
            fileUrl: f.fileUrl,
            mimeType: f.fileType,
            pageCount: f.pageCount || 1,
            fileSize: f.fileSize,
            storagePath: f.storagePath,
          })),
          printSettings: printConfig,
          services: selectedServices,
          deliveryFee: 0,
        }),
      });

      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.order?.id || !data?.trackingToken) return null;

      const info = {
        orderId: data.order.id as string,
        orderNumber: (data.order.orderNumber || orderNum) as string,
        trackingToken: data.trackingToken as string,
      };
      setGatewayServerOrder(info);
      setProvisionalOrderNumber(info.orderNumber);

      if (typeof window !== "undefined") {
        try {
          const tokenMap = JSON.parse(localStorage.getItem("printflow_tracking_tokens") || "{}");
          tokenMap[info.orderNumber] = info.trackingToken;
          tokenMap[info.orderId] = info.trackingToken;
          localStorage.setItem("printflow_tracking_tokens", JSON.stringify(tokenMap));
        } catch {}
      }
      return info;
    } catch {
      return null;
    }
  };

  // Counter Checkout Trigger
  const handlePlaceCounterOrder = async () => {
    if (isPlacingOrder) return;
    if (!validateContact()) return;
    saveContactLocally();

    setIsPlacingOrder(true);
    try {
      const orderNum = generateOrderNumber();
      if (submittedOrderNumbersRef.current.has(orderNum)) return;
      submittedOrderNumbersRef.current.add(orderNum);

      const snapshotFiles = [...uploadFiles];
      const snapshotConfig = { ...printConfig };
      const snapshotServices = [...selectedServices];
      const snapshotBreakdown = { ...priceBreakdown, total: Math.max(1, priceBreakdown.total) };
      const snapshotPages = Math.max(1, effectivePages);
      const snapshotPageRate = pageRate;
      const preparedFiles = await prepareOrderFilesWithUrls(orderNum);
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
          subtotal: snapshotBreakdown.printingSubtotal,
          serviceTotal: snapshotBreakdown.serviceTotal,
          deliveryFee: 0,
          totalAmount: snapshotBreakdown.total,
          totalFileSize: snapshotFiles.reduce((sum, f) => sum + (f.size || 0), 0),
          currency: "INR",
          createdAt: new Date().toISOString(),
          files: preparedFiles,
          totalPages: snapshotPages,
          printSettings: snapshotConfig,
          pricing: {
            subtotal: snapshotBreakdown.printingSubtotal,
            serviceTotal: snapshotBreakdown.serviceTotal,
            pageRate: snapshotPageRate,
            total: snapshotBreakdown.total,
          },
          payment: {
            method: "COUNTER",
            status: "PAY_AT_COUNTER",
          },
        },
        snapshotFiles.map((file) => ({
          documentId: file.documentId || file.id,
          documentName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          paperSize: snapshotConfig.paperSize,
          colorMode: snapshotConfig.colorMode,
          sides: snapshotConfig.sides,
          orientation: snapshotConfig.orientation,
          selectedPages: snapshotConfig.pageSelection === "ALL" ? `1-${file.pageCount || 1}` : (snapshotConfig.customPageRange || `1-${file.pageCount || 1}`),
          pageCount: file.pageCount || 1,
          copies: snapshotConfig.copies,
          basePrice: snapshotBreakdown.printingSubtotal,
          servicePrice: snapshotBreakdown.serviceTotal,
          totalPrice: snapshotBreakdown.total,
          services: snapshotServices,
          configurationSnapshot: {
            paperSize: snapshotConfig.paperSize,
            colorMode: snapshotConfig.colorMode,
            sides: snapshotConfig.sides,
            orientation: snapshotConfig.orientation,
            copies: snapshotConfig.copies,
            selectedPages: snapshotPages,
            pageRate: snapshotPageRate,
            printingTotal: snapshotBreakdown.printingSubtotal,
            services: snapshotServices,
            total: snapshotBreakdown.total,
          },
          createdAt: new Date().toISOString(),
        }))
      );

      if (typeof window !== "undefined") {
        const existing = JSON.parse(localStorage.getItem("printflow_guest_orders") || "[]");
        const nextGuestIds = Array.from(new Set([order.orderNumber, order.id, ...existing]));
        localStorage.setItem("printflow_guest_orders", JSON.stringify(nextGuestIds));
      }

      setCreatedOrderNumber(order.orderNumber);
      setSubmittedPaymentMethod("COUNTER");
      setSubmittedTotalAmount(snapshotBreakdown.total);
      setShowSuccess(true);
      setTimeout(() => {
        resetPrintConfig();
        clearUploadFiles();
      }, 500);
    } finally {
      setIsPlacingOrder(false);
    }
  };

  // UPI payment submitted with UTR / Intent or Auto-Verified Gateway
  const handleUpiPaymentConfirmed = async (details: {
    upiRefNumber?: string;
    upiApp: string;
    autoVerified?: boolean;
    gateway?: PaymentGatewayProvider;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    accepted?: boolean;
    serverOrderId?: string;
    trackingToken?: string;
  }) => {
    const orderNum = gatewayServerOrder?.orderNumber || provisionalOrderNumber || generateOrderNumber();
    if (submittedOrderNumbersRef.current.has(orderNum)) return;
    submittedOrderNumbersRef.current.add(orderNum);

    const isVerified = Boolean(details.autoVerified && details.gatewayPaymentId);
    const resolvedOrderId = details.serverOrderId || gatewayServerOrder?.orderId;
    const resolvedTrackingToken = details.trackingToken || gatewayServerOrder?.trackingToken;

    const snapshotFiles = [...uploadFiles];
    const snapshotConfig = { ...printConfig };
    const snapshotServices = [...selectedServices];
    const snapshotBreakdown = { ...priceBreakdown, total: Math.max(1, priceBreakdown.total) };
    const snapshotPages = Math.max(1, effectivePages);
    const snapshotPageRate = pageRate;
    const preparedFiles = await prepareOrderFilesWithUrls(orderNum);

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
        status: isVerified && details.accepted !== false ? "ACCEPTED" : "SUBMITTED",
        acceptedAt: isVerified && details.accepted !== false ? new Date().toISOString() : undefined,
        paymentStatus: isVerified ? "PAID" : "PENDING",
        paymentMethod: "UPI",
        upiRefNumber: details.gatewayPaymentId || details.upiRefNumber,
        upiApp: details.gateway || details.upiApp,
        paymentVerifiedAt: isVerified ? new Date().toISOString() : undefined,
        paymentVerifiedBy: isVerified ? `GATEWAY:${details.gateway}` : undefined,
        subtotal: snapshotBreakdown.printingSubtotal,
        serviceTotal: snapshotBreakdown.serviceTotal,
        deliveryFee: 0,
        totalAmount: snapshotBreakdown.total,
        totalFileSize: snapshotFiles.reduce((sum, f) => sum + (f.size || 0), 0),
        currency: "INR",
        createdAt: new Date().toISOString(),
        files: preparedFiles,
        totalPages: snapshotPages,
        printSettings: snapshotConfig,
        pricing: {
          subtotal: snapshotBreakdown.printingSubtotal,
          serviceTotal: snapshotBreakdown.serviceTotal,
          pageRate: snapshotPageRate,
          total: snapshotBreakdown.total,
        },
        payment: {
          method: "UPI",
          status: isVerified ? "PAID" : "PENDING",
          utr: details.gatewayPaymentId || details.upiRefNumber,
          upiApp: details.gateway || details.upiApp,
          gateway: details.gateway,
          gatewayOrderId: details.gatewayOrderId,
          gatewayPaymentId: details.gatewayPaymentId,
          autoVerified: isVerified,
          verifiedAt: isVerified ? new Date().toISOString() : undefined,
          verifiedBy: isVerified ? `GATEWAY:${details.gateway}` : undefined,
        },
      },
      snapshotFiles.map((file) => ({
        documentId: file.documentId || file.id,
        documentName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        paperSize: snapshotConfig.paperSize,
        colorMode: snapshotConfig.colorMode,
        sides: snapshotConfig.sides,
        orientation: snapshotConfig.orientation,
        selectedPages: snapshotConfig.pageSelection === "ALL" ? `1-${file.pageCount || 1}` : (snapshotConfig.customPageRange || `1-${file.pageCount || 1}`),
        pageCount: file.pageCount || 1,
        copies: snapshotConfig.copies,
        basePrice: snapshotBreakdown.printingSubtotal,
        servicePrice: snapshotBreakdown.serviceTotal,
        totalPrice: snapshotBreakdown.total,
        services: snapshotServices,
        configurationSnapshot: {
          paperSize: snapshotConfig.paperSize,
          colorMode: snapshotConfig.colorMode,
          sides: snapshotConfig.sides,
          orientation: snapshotConfig.orientation,
          copies: snapshotConfig.copies,
          selectedPages: snapshotPages,
          pageRate: snapshotPageRate,
          printingTotal: snapshotBreakdown.printingSubtotal,
          services: snapshotServices,
          total: snapshotBreakdown.total,
        },
        createdAt: new Date().toISOString(),
      })),
      resolvedOrderId
        ? {
            skipServerCreate: true,
            serverOrderId: resolvedOrderId,
            trackingToken: resolvedTrackingToken,
          }
        : undefined
    );

    if (typeof window !== "undefined") {
      const existing = JSON.parse(localStorage.getItem("printflow_guest_orders") || "[]");
      const nextGuestIds = Array.from(new Set([order.orderNumber, order.id, ...existing]));
      localStorage.setItem("printflow_guest_orders", JSON.stringify(nextGuestIds));
    }

    setCreatedOrderNumber(order.orderNumber);
    setSubmittedPaymentMethod("UPI");
    setSubmittedAutoVerified(isVerified);
    setSubmittedTotalAmount(snapshotBreakdown.total);
    setShowSuccess(true);
    setTimeout(() => {
      resetPrintConfig();
      clearUploadFiles();
    }, 500);
  };

  const upiModalElement = (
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
      amount={submittedTotalAmount || priceBreakdown.total}
      shopName={targetShop.name}
      shopUpiId={targetShop.upiId}
      customerName={customerName}
      customerPhone={customerPhone}
      gatewaySettings={targetShop.paymentGateway}
      onEnsureServerOrder={handleEnsureServerOrder}
      onPaymentConfirmed={handleUpiPaymentConfirmed}
    />
  );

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

        {/* Status Callout */}
        {submittedAutoVerified ? (
          <div
            style={{
              background: "#ecfdf5",
              border: "1px solid #86efac",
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
            <CheckCircle2 size={20} style={{ color: "#16a34a", flexShrink: 0 }} />
            <div style={{ fontSize: 13, color: "#14532d" }}>
              <strong>Payment verified &amp; sent straight to print queue!</strong> Your order is accepted and queued automatically.
            </div>
          </div>
        ) : (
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
        )}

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
              submittedAutoVerified ? (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <span style={{ fontSize: 14, fontWeight: 700, color: "#16a34a", display: "flex", alignItems: "center", gap: 6 }}>
                      <CheckCircle2 size={16} /> Paid &amp; Verified Automatically
                    </span>
                    <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)", display: "block", marginTop: 2 }}>
                      Queued straight for printing
                    </span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Paid</span>
                    <span style={{ fontSize: 18, fontWeight: 800, color: "#15803d" }}>
                      {formatCurrency(submittedTotalAmount || priceBreakdown.total)}
                    </span>
                  </div>
                </div>
              ) : (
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
                      {formatCurrency(submittedTotalAmount || priceBreakdown.total)}
                    </span>
                  </div>
                </div>
              )
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-blue-600)", display: "flex", alignItems: "center", gap: 6 }}>
                    <Banknote size={16} /> PAY AT COUNTER
                  </span>
                  <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)", display: "block", marginTop: 2 }}>
                    {formatCurrency(submittedTotalAmount || priceBreakdown.total)} due at pickup
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", display: "block" }}>Amount Due</span>
                  <span style={{ fontSize: 18, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                    {formatCurrency(submittedTotalAmount || priceBreakdown.total)}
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

        {upiModalElement}
      </div>
    );
  }

  // Screen 04 — Review & Checkout View
  if (isCheckout) {
    return (
      <div style={{ paddingTop: 8, paddingBottom: 40 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack} aria-label="Back to configure">
            <ArrowLeft size={20} />
          </button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>
                Review & Checkout
              </h1>
              <span className="pf-badge pf-badge-blue" style={{ fontSize: 11, fontWeight: 700 }}>
                Step 3 of 3
              </span>
            </div>
            <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: "2px 0 0" }}>
              {targetShop.name} • Fast Counter Collection
            </p>
          </div>
        </div>

        <div className="pf-config-split">
          {/* Left Column: Contact & Payment Selection */}
          <div>
            {/* Section 1: Contact Details */}
            <div className="pf-config-card pf-animate-in">
              <div className="pf-config-card-header">
                <span className="pf-config-card-title">
                  <User size={16} color="var(--pf-blue-500)" />
                  How can we contact you?
                </span>
                <span className="pf-config-badge">Guest Checkout</span>
              </div>
              <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginBottom: 14 }}>
                We&apos;ll use this number to send your pickup code and order updates.
              </p>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  Your Name *
                </label>
                <input
                  type="text"
                  className="pf-input"
                  placeholder="e.g. Aarav Sharma"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setContactError("");
                  }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 6 }}>
                  WhatsApp / Phone Number *
                </label>
                <input
                  type="tel"
                  className="pf-input"
                  placeholder="e.g. 9876543210"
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
                    marginTop: 12,
                    padding: "10px 14px",
                    background: "rgba(239, 68, 68, 0.08)",
                    color: "var(--pf-error)",
                    borderRadius: "var(--pf-radius-md)",
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {contactError}
                </div>
              )}
            </div>

            {/* Section 2: Payment Method Choice */}
            <div className="pf-config-card pf-animate-in pf-animate-in-delay-1">
              <div className="pf-config-card-header">
                <span className="pf-config-card-title">
                  <CreditCard size={16} color="var(--pf-blue-500)" />
                  Payment Method
                </span>
              </div>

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
                    border: paymentMethod === "UPI" ? "2px solid var(--pf-blue-500)" : "1.5px solid var(--pf-border-subtle)",
                    background: paymentMethod === "UPI" ? "rgba(59, 130, 246, 0.05)" : "#ffffff",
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
                      Pay Online (UPI)
                    </div>
                    <div style={{ fontSize: 12, color: "var(--pf-text-secondary)" }}>
                      Direct UPI Intent & Dynamic QR • Instant Order Placement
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
                    border: paymentMethod === "COUNTER" ? "2px solid var(--pf-blue-500)" : "1.5px solid var(--pf-border-subtle)",
                    background: paymentMethod === "COUNTER" ? "rgba(59, 130, 246, 0.05)" : "#ffffff",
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
                      Pay via Cash or UPI when collecting at the store
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Special instructions */}
            <div className="pf-config-card pf-animate-in pf-animate-in-delay-2">
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-secondary)", marginBottom: 8 }}>
                Special instructions (Optional)
              </label>
              <input
                type="text"
                className="pf-input"
                placeholder="e.g. Staple top-left corner, urgent pickup..."
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Right Column: Order Summary & Place Order */}
          <div style={{ position: "sticky", top: 80 }}>
            <div
              className="pf-glass pf-animate-in"
              style={{
                padding: 24,
                borderRadius: "var(--pf-radius-xl)",
                border: "1px solid rgba(226, 232, 240, 0.9)",
                boxShadow: "0 10px 30px -5px rgba(0, 0, 0, 0.08)",
                background: "#ffffff",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-blue-600)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Order Summary
                  </span>
                  <h3 style={{ fontSize: 17, fontWeight: 800, margin: "2px 0 0", color: "var(--pf-text-primary)" }}>
                    {uploadFiles.length} {uploadFiles.length === 1 ? "File" : "Files"}
                  </h3>
                </div>
                <span className="pf-badge" style={{ background: "#f1f5f9", fontSize: 11, fontWeight: 700 }}>
                  {totalPages} pages
                </span>
              </div>

              {/* Files preview list */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16, maxHeight: 160, overflowY: "auto" }}>
                {uploadFiles.map((f) => (
                  <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <FileText size={14} style={{ color: "var(--pf-blue-500)", flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {f.name}
                      </span>
                    </div>
                    <span style={{ color: "var(--pf-text-tertiary)", flexShrink: 0, marginLeft: 8 }}>
                      {f.pageCount || 1} pgs
                    </span>
                  </div>
                ))}
              </div>

              {/* Print settings chips */}
              <div style={{
                display: "flex", flexWrap: "wrap", gap: 6, padding: "12px",
                background: "#f8fafc", borderRadius: "var(--pf-radius-md)", marginBottom: 18
              }}>
                <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                  {PAPER_SIZE_LABELS[printConfig.paperSize]}
                </span>
                <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                  {printConfig.colorMode === "BW" ? "B&W" : "Color"}
                </span>
                <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                  {printConfig.sides === "SINGLE" ? "Single-sided" : "Double-sided"}
                </span>
                <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                  {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"}
                </span>
              </div>

              {/* Price details */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--pf-text-secondary)" }}>
                    Printing Subtotal
                  </span>
                  <span style={{ fontWeight: 700 }}>{formatCurrency(priceBreakdown.printingSubtotal)}</span>
                </div>

                {priceBreakdown.services.map((svc) => (
                  <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ color: "var(--pf-text-secondary)" }}>{svc.name}</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(svc.price)}</span>
                  </div>
                ))}
              </div>

              <div className="pf-divider" style={{ margin: "14px 0" }} />

              {/* Total */}
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                  Grand Total
                </span>
                <span style={{ fontSize: 28, fontWeight: 900, color: "var(--pf-blue-600)", letterSpacing: "-0.03em" }}>
                  {formatCurrency(priceBreakdown.total)}
                </span>
              </div>

              {/* Primary Action Button */}
              {paymentMethod === "UPI" ? (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                  onClick={handleInitiateOnlinePayment}
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    padding: "14px",
                    borderRadius: "var(--pf-radius-lg)",
                    boxShadow: "0 6px 20px rgba(37, 99, 235, 0.35)",
                  }}
                >
                  <ShoppingCart size={18} />
                  Pay {formatCurrency(priceBreakdown.total)} & Place Order
                </button>
              ) : (
                <button
                  type="button"
                  className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
                  disabled={isPlacingOrder}
                  onClick={handlePlaceCounterOrder}
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    padding: "14px",
                    borderRadius: "var(--pf-radius-lg)",
                    boxShadow: "0 6px 20px rgba(37, 99, 235, 0.35)",
                  }}
                >
                  <Banknote size={18} />
                  {isPlacingOrder ? "Uploading Files & Placing Order..." : "Place Order (Pay at Counter)"}
                </button>
              )}

              {/* Security guarantee */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14 }}>
                <ShieldCheck size={14} color="#16a34a" />
                <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 600 }}>
                  Encrypted Order • Pick Up at {targetShop.name}
                </span>
              </div>
            </div>
          </div>
        </div>

        {upiModalElement}
      </div>
    );
  }

  // Screen 03 — Configure Print View
  return (
    <div style={{ paddingTop: 8, paddingBottom: 60 }}>
      {/* Top Breadcrumb & Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack} aria-label="Back to Upload">
            <ArrowLeft size={20} />
          </button>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>
                Configure Print
              </h1>
              <span className="pf-badge pf-badge-blue" style={{ fontSize: 11, fontWeight: 700 }}>
                Step 2 of 3
              </span>
            </div>
            <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", margin: "2px 0 0" }}>
              {targetShop.name} • {uploadFiles.length} {uploadFiles.length === 1 ? "document" : "documents"} ({totalPages} pages)
            </p>
          </div>
        </div>
      </div>

      {/* Selected Document Chips Header */}
      <div
        style={{
          display: "flex",
          gap: 8,
          overflowX: "auto",
          paddingBottom: 10,
          marginBottom: 18,
          scrollbarWidth: "none",
        }}
      >
        {uploadFiles.map((f) => (
          <div
            key={f.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderRadius: "999px",
              background: "#ffffff",
              border: "1px solid rgba(226, 232, 240, 0.9)",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.03)",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--pf-text-primary)",
              flexShrink: 0,
            }}
          >
            <FileText size={14} style={{ color: "var(--pf-blue-500)" }} />
            <span style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {f.name}
            </span>
            <span style={{ color: "var(--pf-text-tertiary)", fontWeight: 500 }}>
              {f.pageCount || 1} pgs
            </span>
          </div>
        ))}
      </div>

      {/* Responsive 2-Column Split: Form (Left) & Live Ticket (Right) */}
      <div className="pf-config-split">
        {/* Left Column: Configuration Controls */}
        <div>
          {/* Quick Presets */}
          <div className="pf-config-card pf-animate-in">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <Sparkles size={16} color="var(--pf-blue-500)" />
                Quick Presets
              </span>
              <span className="pf-config-badge">One-Tap Setup</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
              {PRINT_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className={`pf-preset-card ${selectedPreset === preset.id ? "pf-preset-card-active" : ""}`}
                  onClick={() => handlePresetSelect(preset)}
                  style={{ padding: 14 }}
                >
                  <div style={{ color: selectedPreset === preset.id ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)", marginBottom: 6 }}>
                    {PRESET_ICONS[preset.icon] || <FileText size={18} />}
                  </div>
                  <p style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{preset.name}</p>
                  <p style={{ fontSize: 11, color: "var(--pf-text-tertiary)", lineHeight: 1.35 }}>{preset.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Color Mode Card */}
          <div className="pf-config-card pf-animate-in pf-animate-in-delay-1">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <Palette size={16} color="var(--pf-blue-500)" />
                Color Mode
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--pf-text-tertiary)" }}>
                Rate: {printConfig.colorMode === "BW" ? "₹1 / page" : "₹5 / page"}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div
                className={`pf-visual-card ${printConfig.colorMode === "BW" ? "pf-visual-card-active" : ""}`}
                onClick={() => { setPrintConfig({ colorMode: "BW" }); setSelectedPreset(null); }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>Black & White</span>
                  <span style={{
                    width: 14, height: 14, borderRadius: "50%",
                    background: "#0f172a", border: "2px solid #e2e8f0"
                  }} />
                </div>
                <p style={{ fontSize: 11, color: "var(--pf-text-secondary)", margin: 0 }}>
                  Economical monochrome text & diagrams
                </p>
                <div style={{ marginTop: 8 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6,
                    background: "#f1f5f9", color: "#334155"
                  }}>
                    ₹1 / page
                  </span>
                </div>
              </div>

              <div
                className={`pf-visual-card ${printConfig.colorMode === "COLOR" ? "pf-visual-card-active" : ""}`}
                onClick={() => { setPrintConfig({ colorMode: "COLOR" }); setSelectedPreset(null); }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-primary)" }}>Full Color</span>
                  <span style={{
                    width: 14, height: 14, borderRadius: "50%",
                    background: "linear-gradient(135deg, #f59e0b, #ef4444, #3b82f6)",
                    boxShadow: "0 1px 4px rgba(0,0,0,0.15)"
                  }} />
                </div>
                <p style={{ fontSize: 11, color: "var(--pf-text-secondary)", margin: 0 }}>
                  Vibrant high-resolution photos & graphics
                </p>
                <div style={{ marginTop: 8 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6,
                    background: "rgba(59, 130, 246, 0.1)", color: "var(--pf-blue-600)"
                  }}>
                    ₹5 / page
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Paper Size Card */}
          <div className="pf-config-card pf-animate-in pf-animate-in-delay-1">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <Printer size={16} color="var(--pf-blue-500)" />
                Paper Size
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
              {(Object.keys(PAPER_SIZE_LABELS) as PaperSize[]).map((size) => {
                const isSelected = printConfig.paperSize === size;
                const isA4 = size === "A4";
                return (
                  <button
                    type="button"
                    key={size}
                    className={`pf-option ${isSelected ? "pf-option-active" : ""}`}
                    style={{
                      padding: "10px 12px",
                      position: "relative",
                      flexDirection: "column",
                      gap: 2,
                      minHeight: 52,
                    }}
                    onClick={() => { setPrintConfig({ paperSize: size }); setSelectedPreset(null); }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{PAPER_SIZE_LABELS[size]}</span>
                    <span style={{ fontSize: 10, opacity: 0.7, fontWeight: 500 }}>
                      {size === "A4" ? "210 × 297mm" : size === "A3" ? "297 × 420mm" : size === "LEGAL" ? "216 × 356mm" : "216 × 279mm"}
                    </span>
                    {isA4 && (
                      <span style={{
                        position: "absolute", top: -6, right: 6,
                        fontSize: 9, fontWeight: 800, padding: "1px 6px", borderRadius: 999,
                        background: "var(--pf-blue-600)", color: "white"
                      }}>
                        POPULAR
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sides & Orientation Card */}
          <div className="pf-config-card pf-animate-in pf-animate-in-delay-2">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <Layers size={16} color="var(--pf-blue-500)" />
                Sides & Orientation
              </span>
            </div>
            
            {/* Sides */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", marginBottom: 8 }}>
                Printing Sides (Duplex)
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {(Object.keys(SIDES_LABELS) as Sides[]).map((side) => {
                  const isSelected = printConfig.sides === side;
                  return (
                    <button
                      type="button"
                      key={side}
                      className={`pf-option ${isSelected ? "pf-option-active" : ""}`}
                      style={{ padding: "12px 14px", flexDirection: "column", alignItems: "flex-start", gap: 2, minHeight: 56 }}
                      onClick={() => { setPrintConfig({ sides: side }); setSelectedPreset(null); }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 700 }}>
                        {side === "SINGLE" ? "Single-sided" : "Double-sided"}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--pf-text-secondary)", fontWeight: 500 }}>
                        {side === "SINGLE" ? "1 page per sheet" : "2 pages per sheet (saves paper)"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Orientation */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", marginBottom: 8 }}>
                Orientation
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                {(Object.keys(ORIENTATION_LABELS) as Orientation[]).map((orient) => {
                  const isSelected = printConfig.orientation === orient;
                  return (
                    <button
                      type="button"
                      key={orient}
                      className={`pf-option ${isSelected ? "pf-option-active" : ""}`}
                      onClick={() => { setPrintConfig({ orientation: orient }); setSelectedPreset(null); }}
                    >
                      {ORIENTATION_LABELS[orient]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Copies & Page Range Card */}
          <div className="pf-config-card pf-animate-in pf-animate-in-delay-2">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <FileText size={16} color="var(--pf-blue-500)" />
                Quantity & Page Selection
              </span>
            </div>

            {/* Copies */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-secondary)" }}>
                  Number of Copies
                </span>
                <span style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                  Total impressions: {effectivePages * printConfig.copies}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div className="pf-stepper">
                  <button
                    type="button"
                    onClick={() => setPrintConfig({ copies: Math.max(1, printConfig.copies - 1) })}
                    disabled={printConfig.copies <= 1}
                    aria-label="Decrease copies"
                  >
                    <Minus size={18} />
                  </button>
                  <div className="pf-stepper-value">{printConfig.copies}</div>
                  <button
                    type="button"
                    onClick={() => setPrintConfig({ copies: printConfig.copies + 1 })}
                    aria-label="Increase copies"
                  >
                    <Plus size={18} />
                  </button>
                </div>

                {/* Quick copy shortcuts */}
                <div style={{ display: "flex", gap: 6 }}>
                  {[1, 2, 5, 10].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setPrintConfig({ copies: num })}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: printConfig.copies === num ? "1.5px solid var(--pf-blue-500)" : "1px solid #e2e8f0",
                        background: printConfig.copies === num ? "rgba(59, 130, 246, 0.08)" : "#f8fafc",
                        color: printConfig.copies === num ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Pages Selection */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", marginBottom: 8 }}>
                Pages to Print
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                <button
                  type="button"
                  className={`pf-option ${printConfig.pageSelection === "ALL" ? "pf-option-active" : ""}`}
                  onClick={() => setPrintConfig({ pageSelection: "ALL", selectedPageCount: totalPages })}
                >
                  All pages ({totalPages})
                </button>
                <button
                  type="button"
                  className={`pf-option ${printConfig.pageSelection === "CUSTOM" ? "pf-option-active" : ""}`}
                  onClick={() => setPrintConfig({ pageSelection: "CUSTOM" })}
                >
                  Custom range
                </button>
              </div>
              {printConfig.pageSelection === "CUSTOM" && (
                <input
                  className="pf-input pf-animate-in"
                  placeholder="e.g., 1-5, 8, 11-14"
                  value={printConfig.customPageRange || ""}
                  onChange={(e) => setPrintConfig({ customPageRange: e.target.value })}
                  style={{ marginTop: 6 }}
                />
              )}

              {pdfUploads.length > 0 && (
                <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {pdfUploads.map((pdf) => (
                    <button
                      key={pdf.id}
                      type="button"
                      onClick={() => void handleOpenPdfEditor(pdf)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "7px 11px",
                        borderRadius: 10,
                        border: "1px solid #fecdd3",
                        background: "#fff1f2",
                        color: "#be123c",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Pencil size={13} />
                      <span>
                        Edit {pdfUploads.length > 1 ? pdf.name : "PDF & Pages Visually"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Additional Finishing Services */}
          <div className="pf-config-card pf-animate-in pf-animate-in-delay-3">
            <div className="pf-config-card-header">
              <span className="pf-config-card-title">
                <Sparkles size={16} color="var(--pf-blue-500)" />
                Finishing & Binding Add-ons
              </span>
              <span className="pf-config-badge">Optional</span>
            </div>

            {Object.entries(SERVICE_CATEGORIES).map(([key, category]) => (
              <div key={key} style={{ marginBottom: 14 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                  {category.label}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {category.services.map((serviceType) => {
                    const service = DEMO_SERVICES.find((s) => s.serviceType === serviceType && s.active);
                    if (!service) return null;
                    const isSelected = selectedServices.some((s) => s.serviceType === serviceType);

                    return (
                      <button
                        type="button"
                        key={serviceType}
                        className={`pf-option ${isSelected ? "pf-option-active" : ""}`}
                        style={{ padding: "8px 14px", fontSize: 13 }}
                        onClick={() =>
                          toggleService({
                            name: service.name,
                            serviceType,
                            price: service.price,
                          })
                        }
                      >
                        <span>{SERVICE_DISPLAY_NAMES[serviceType]}</span>
                        <span style={{
                          fontSize: 11, fontWeight: 700, marginLeft: 6,
                          padding: "1px 6px", borderRadius: 4,
                          background: isSelected ? "var(--pf-blue-600)" : "rgba(0,0,0,0.06)",
                          color: isSelected ? "white" : "var(--pf-text-secondary)"
                        }}>
                          +{formatCurrency(service.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column (Desktop Sticky Live Ticket) */}
        <div className="pf-config-desktop-ticket" style={{ position: "sticky", top: 80 }}>
          <div
            className="pf-glass pf-animate-in"
            style={{
              padding: 24,
              borderRadius: "var(--pf-radius-xl)",
              border: "1px solid rgba(226, 232, 240, 0.9)",
              boxShadow: "0 10px 30px -5px rgba(0, 0, 0, 0.08)",
              background: "#ffffff",
            }}
          >
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 800, color: "var(--pf-blue-600)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  Live Order Summary
                </span>
                <h3 style={{ fontSize: 17, fontWeight: 800, margin: "2px 0 0", color: "var(--pf-text-primary)" }}>
                  {targetShop.name}
                </h3>
              </div>
              <div style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "3px 8px", borderRadius: 999, background: "#dcfce7", color: "#15803d",
                fontSize: 11, fontWeight: 700
              }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#16a34a" }} />
                Instant Quote
              </div>
            </div>

            {/* Spec breakdown badges */}
            <div style={{
              display: "flex", flexWrap: "wrap", gap: 6, padding: "12px",
              background: "#f8fafc", borderRadius: "var(--pf-radius-md)", marginBottom: 18
            }}>
              <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                {PAPER_SIZE_LABELS[printConfig.paperSize]}
              </span>
              <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                {printConfig.colorMode === "BW" ? "● B&W (₹1/p)" : "🎨 Color (₹5/p)"}
              </span>
              <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                {printConfig.sides === "SINGLE" ? "Single-sided" : "Double-sided"}
              </span>
              <span className="pf-badge" style={{ background: "#ffffff", border: "1px solid #e2e8f0", fontSize: 11, fontWeight: 700 }}>
                {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"}
              </span>
            </div>

            {/* Price lines */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: "var(--pf-text-secondary)" }}>
                  Printing ({effectivePages} sheets × {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"})
                </span>
                <span style={{ fontWeight: 700 }}>{formatCurrency(priceBreakdown.printingSubtotal)}</span>
              </div>

              {priceBreakdown.services.map((svc) => (
                <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--pf-text-secondary)" }}>{svc.name}</span>
                  <span style={{ fontWeight: 700 }}>{formatCurrency(svc.price)}</span>
                </div>
              ))}

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                <span>Store Pickup</span>
                <span style={{ color: "#16a34a", fontWeight: 700 }}>FREE</span>
              </div>
            </div>

            <div className="pf-divider" style={{ margin: "14px 0" }} />

            {/* Total */}
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
              <div>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--pf-text-tertiary)", textTransform: "uppercase" }}>
                  Estimated Total
                </span>
                <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                  Taxes & handling included
                </div>
              </div>
              <span style={{ fontSize: 28, fontWeight: 900, color: "var(--pf-blue-600)", letterSpacing: "-0.03em" }}>
                {formatCurrency(priceBreakdown.total)}
              </span>
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
              onClick={onCheckout}
              style={{
                fontSize: 15,
                fontWeight: 800,
                padding: "14px",
                borderRadius: "var(--pf-radius-lg)",
                boxShadow: "0 6px 20px rgba(37, 99, 235, 0.35)",
              }}
            >
              Continue to Payment <ArrowRight size={18} />
            </button>

            {/* Security note */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14 }}>
              <ShieldCheck size={14} color="#16a34a" />
              <span style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 600 }}>
                Instant Queue Placement • Counter Pickup
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Floating Bar (only visible on mobile screens < 860px) */}
      <div
        className="pf-config-mobile-bar"
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 40,
          background: "rgba(255, 255, 255, 0.96)",
          backdropFilter: "blur(16px)",
          borderTop: "1px solid rgba(0, 0, 0, 0.08)",
          padding: "12px 16px",
          boxShadow: "0 -6px 24px rgba(0, 0, 0, 0.08)",
        }}
      >
        <div
          style={{
            maxWidth: 1040,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 600 }}>
              {effectivePages} pgs × {printConfig.copies} {printConfig.copies === 1 ? "copy" : "copies"} • {printConfig.colorMode === "BW" ? "B&W" : "Color"}
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--pf-blue-600)", letterSpacing: "-0.02em" }}>
              {formatCurrency(priceBreakdown.total)}
            </div>
          </div>

          <button
            type="button"
            className="pf-btn pf-btn-primary pf-btn-lg"
            onClick={onCheckout}
            style={{ minWidth: 140, fontWeight: 700 }}
          >
            Continue <ArrowRight size={18} />
          </button>
        </div>
      </div>

      {editingPdf && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100020,
            background: "#f8fafc",
          }}
        >
          <DocumentEditor
            documentId={editingPdf.documentId}
            draftUploadId={editingPdf.uploadId}
            initialFileName={editingPdf.fileName}
            initialBytes={editingPdf.bytes}
            initialPrintConfig={{
              pageSelection: printConfig.pageSelection,
              customPageRange: printConfig.customPageRange,
              copies: printConfig.copies,
            }}
            fullPageHref={`/editor/${encodeURIComponent(editingPdf.documentId)}`}
            onSaveDraft={(payload) => {
              const editedFile = new File(
                [toExactArrayBuffer(payload.pdfBytes)],
                payload.fileName,
                { type: "application/pdf" }
              );
              replaceUploadFileWithEdited(
                editingPdf.uploadId,
                editedFile,
                payload.pageCount,
                {
                  pageSelection: payload.pageSelection,
                  customPageRange: payload.customPageRange,
                  selectedPageCount: payload.selectedPageCount,
                }
              );
            }}
            onClose={() => setEditingPdf(null)}
          />
        </div>
      )}
    </div>
  );
}
