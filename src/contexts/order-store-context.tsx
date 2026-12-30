/* =============================================
   PrintFlow — Order Store Context
   Global order state management for MVP
   ============================================= */

"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type {
  PrintOrder,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Notification,
  UploadFile,
  PrintConfiguration,
  OrderItemService,
  DocumentRetentionPolicy,
  UserRole,
} from "@/lib/types";
import { ORDER_STATUS_TRANSITIONS, ORDER_STATUS_LABELS } from "@/lib/types";
import {
  generateOrderNumber,
  formatCurrency,
  generatePickupCode,
  generateTrackingToken,
  hashTrackingToken,
  calculateRetentionDeleteAt,
} from "@/lib/utils";
import {
  saveOrderToDB,
  updateOrderStatusInDB,
  updateOrderPaymentStatusInDB,
  subscribeToAllOrders,
  subscribeToShopOrders,
} from "@/lib/db-service";
import { useAuth } from "@/contexts/auth-context";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { calculatePrice } from "@/lib/pricing";
import { purgeOrderStorageFiles } from "@/lib/storage-service";
import {
  getEditorDraftFromIDB,
  toExactArrayBuffer,
} from "@/lib/editor-storage";


interface OrderStoreContextType {
  // Orders
  orders: PrintOrder[];
  orderItems: OrderItem[];
  getOrderById: (id: string) => PrintOrder | undefined;
  getOrderItems: (orderId: string) => OrderItem[];
  getCustomerOrders: (customerId: string) => PrintOrder[];
  getCenterOrders: (centerId: string) => PrintOrder[];
  createOrder: (
    order: Omit<PrintOrder, "id" | "orderNumber"> & { orderNumber?: string },
    items: Omit<OrderItem, "id" | "orderId">[],
    options?: { skipServerCreate?: boolean; serverOrderId?: string; trackingToken?: string }
  ) => PrintOrder;
  updateOrderStatus: (orderId: string, newStatus: OrderStatus) => boolean;
  syncOrderRecord: (updatedOrder: Partial<PrintOrder> & { id: string }) => void;
  pushOrderNotification: (notification: Notification) => void;
  updatePaymentStatus: (
    orderId: string,
    paymentStatus: PaymentStatus,
    details?: {
      upiRefNumber?: string;
      upiApp?: string;
      verifiedBy?: string;
      advanceToStatus?: OrderStatus;
    }
  ) => boolean;

  // Storage & Document Retention
  documentRetentionPolicy: DocumentRetentionPolicy;
  setDocumentRetentionPolicy: (policy: DocumentRetentionPolicy) => void;
  purgeOrderDocuments: (orderId: string) => boolean;
  purgeCompletedDocuments: () => { purgedCount: number; freedBytes: number };
  getStorageMetrics: () => {
    usedBytes: number;
    maxBytes: number;
    activeFilesCount: number;
    purgedFilesCount: number;
  };

  // Notifications
  notifications: Notification[];
  getUnreadCount: (userId: string, role?: UserRole) => number;
  getUserNotifications: (userId: string, role?: UserRole) => Notification[];
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: (userId: string, role?: UserRole) => void;
  clearNotifications: (userId: string, role?: UserRole) => void;

  // Upload state
  uploadFiles: UploadFile[];
  addUploadFile: (file: File) => void;
  addCompletedUploadFile: (file: File, pageCount: number, documentId?: string) => string;
  replaceUploadFileWithEdited: (
    id: string,
    editedFile: File,
    pageCount: number,
    printRange?: {
      pageSelection: "ALL" | "CUSTOM";
      customPageRange: string;
      selectedPageCount: number;
    }
  ) => void;
  removeUploadFile: (id: string) => void;
  clearUploadFiles: () => void;
  setUploadProgress: (id: string, progress: number) => void;
  setUploadComplete: (id: string, documentId: string, pageCount: number) => void;

  // Print configuration state
  printConfig: PrintConfiguration;
  setPrintConfig: (config: Partial<PrintConfiguration>) => void;
  resetPrintConfig: () => void;
  selectedServices: OrderItemService[];
  toggleService: (service: OrderItemService) => void;
  clearServices: () => void;
}

const DEFAULT_PRINT_CONFIG: PrintConfiguration = {
  paperSize: "A4",
  colorMode: "BW",
  sides: "SINGLE",
  orientation: "AUTO",
  copies: 1,
  pageSelection: "ALL",
  customPageRange: "",
  selectedPageCount: 0,
};

const STATUS_ORDER_RANK: Record<string, number> = {
  SUBMITTED: 1,
  ORDER_RECEIVED: 2,
  PAYMENT_PENDING: 2,
  ACTION_REQUIRED: 2,
  CUSTOMER_RESPONDED: 2,
  ACCEPTED: 3,
  PRINTING: 4,
  QUALITY_CHECK: 5,
  READY: 6,
  COLLECTED: 7,
  COMPLETED: 8,
  REJECTED: 9,
  CANCELLED: 9,
};

function mergeSingleOrder(existing: PrintOrder, incoming: PrintOrder): PrintOrder {
  // Prefer authoritative server ID (`ord_...`) when reconciling client (`order_...`) + server records
  const preferIncomingId = incoming.id.startsWith("ord_") && !existing.id.startsWith("ord_");
  const primary = preferIncomingId ? incoming : existing;
  const secondary = preferIncomingId ? existing : incoming;

  const existingRank = STATUS_ORDER_RANK[existing.status] || 0;
  const incomingRank = STATUS_ORDER_RANK[incoming.status] || 0;

  let statusWinner: PrintOrder;
  if (incomingRank !== existingRank) {
    statusWinner = incomingRank > existingRank ? incoming : existing;
  } else {
    // Among equal-rank pre-print states (SUBMITTED <-> ACTION_REQUIRED <-> CUSTOMER_RESPONDED),
    // pick the record with the newer issue/update timestamp
    const existingTs = new Date(existing.lastIssueUpdatedAt || existing.createdAt).getTime();
    const incomingTs = new Date(incoming.lastIssueUpdatedAt || incoming.createdAt).getTime();
    statusWinner = incomingTs >= existingTs ? incoming : existing;
  }

  const existingIssueTs = existing.lastIssueUpdatedAt
    ? new Date(existing.lastIssueUpdatedAt).getTime()
    : 0;
  const incomingIssueTs = incoming.lastIssueUpdatedAt
    ? new Date(incoming.lastIssueUpdatedAt).getTime()
    : 0;
  const issueWinner = incomingIssueTs >= existingIssueTs ? incoming : existing;

  const existingPaid = existing.paymentStatus === "PAID" || existing.paymentStatus === "PAID_AT_COUNTER";
  const incomingPaid = incoming.paymentStatus === "PAID" || incoming.paymentStatus === "PAID_AT_COUNTER";
  const paymentWinner = incomingPaid && !existingPaid ? incoming : existingPaid && !incomingPaid ? existing : primary;

  const mergedFiles =
    (primary.files && primary.files.length > 0 ? primary.files : secondary.files) || [];
  const hydratedFiles = mergedFiles.map((f, idx) => {
    const alt = secondary.files?.find((sf) => sf.fileId === f.fileId || sf.fileName === f.fileName) || secondary.files?.[idx];
    return {
      ...f,
      fileUrl: f.fileUrl || alt?.fileUrl,
      storagePath: f.storagePath || alt?.storagePath,
    };
  });

  const resolvedTotal =
    primary.totalAmount && primary.totalAmount > 0
      ? primary.totalAmount
      : secondary.totalAmount && secondary.totalAmount > 0
        ? secondary.totalAmount
        : 0;

  return {
    ...secondary,
    ...primary,
    id: primary.id,
    status: statusWinner.status,
    acceptedAt: statusWinner.acceptedAt || primary.acceptedAt || secondary.acceptedAt,
    printingStartedAt: statusWinner.printingStartedAt || primary.printingStartedAt || secondary.printingStartedAt,
    printingAt: statusWinner.printingAt || primary.printingAt || secondary.printingAt,
    readyAt: statusWinner.readyAt || primary.readyAt || secondary.readyAt,
    collectedAt: statusWinner.collectedAt || primary.collectedAt || secondary.collectedAt,
    completedAt: statusWinner.completedAt || primary.completedAt || secondary.completedAt,
    pickupCode: primary.pickupCode || secondary.pickupCode,
    paymentStatus: paymentWinner.paymentStatus,
    upiRefNumber: primary.upiRefNumber || secondary.upiRefNumber,
    paymentVerifiedAt: paymentWinner.paymentVerifiedAt || primary.paymentVerifiedAt || secondary.paymentVerifiedAt,
    payment: paymentWinner.payment || primary.payment || secondary.payment,
    totalAmount: resolvedTotal,
    subtotal: primary.subtotal || secondary.subtotal,
    serviceTotal: primary.serviceTotal || secondary.serviceTotal,
    pricing: (primary.pricing?.total || 0) > 0 ? primary.pricing : secondary.pricing,
    files: hydratedFiles,
    hasActiveIssue: issueWinner.hasActiveIssue ?? primary.hasActiveIssue ?? secondary.hasActiveIssue,
    issueStatus: issueWinner.issueStatus ?? primary.issueStatus ?? secondary.issueStatus,
    activeIssueId: issueWinner.activeIssueId !== undefined ? issueWinner.activeIssueId : (primary.activeIssueId ?? secondary.activeIssueId),
    lastIssueUpdatedAt: issueWinner.lastIssueUpdatedAt || primary.lastIssueUpdatedAt || secondary.lastIssueUpdatedAt,
    issuesCount: Math.max(primary.issuesCount || 0, secondary.issuesCount || 0) || undefined,
    activePrintVersionId:
      issueWinner.activePrintVersionId !== undefined
        ? issueWinner.activePrintVersionId
        : (primary.activePrintVersionId ?? secondary.activePrintVersionId),
  };
}

function ensureNonZeroOrderTotal(order: PrintOrder): PrintOrder {
  if (order.totalAmount && order.totalAmount > 0) return order;
  const pricingTotal = order.pricing?.total;
  if (pricingTotal && pricingTotal > 0) {
    return { ...order, totalAmount: pricingTotal };
  }
  const hasFiles = (order.files?.length || 0) > 0 || (order.totalPages || 0) > 0;
  if (!hasFiles) return order;

  const filePages =
    order.files?.reduce((sum, f) => sum + Math.max(1, f.pageCount || 1), 0) ||
    order.totalPages ||
    1;
  const calc = calculatePrice({
    pages: Math.max(1, filePages),
    copies: Math.max(1, order.printSettings?.copies || 1),
    paperSize: order.printSettings?.paperSize || "A4",
    colorMode: order.printSettings?.colorMode || "BW",
    sides: order.printSettings?.sides || "SINGLE",
    selectedServices: [],
    deliveryFee: order.deliveryFee || 0,
  });
  return {
    ...order,
    totalAmount: Math.max(1, calc.total),
    subtotal: order.subtotal || calc.printingSubtotal,
    pricing: {
      subtotal: calc.printingSubtotal,
      serviceTotal: order.serviceTotal || calc.serviceTotal,
      pageRate: calc.pageRate,
      total: Math.max(1, calc.total),
    },
  };
}

function dedupeOrders(list: PrintOrder[]): PrintOrder[] {
  const byKey = new Map<string, PrintOrder>();
  for (const order of list) {
    if (!order || !order.id) continue;
    const key = (order.orderNumber || order.id).trim().toUpperCase();
    const prev = byKey.get(key);
    const merged = prev ? mergeSingleOrder(prev, order) : order;
    byKey.set(key, ensureNonZeroOrderTotal(merged));
  }
  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

const OrderStoreContext = createContext<OrderStoreContextType | undefined>(undefined);

export function OrderStoreProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [firebaseUid, setFirebaseUid] = useState<string | null>(() => auth?.currentUser?.uid || null);

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);
  const [orders, setOrders] = useState<PrintOrder[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_orders");
        if (saved) {
          const parsed = JSON.parse(saved);
          // Purge any legacy demo orders
          if (Array.isArray(parsed) && !parsed.some((o: PrintOrder) => o.id === "order_001" || o.orderNumber === "PF1024")) {
            return dedupeOrders(parsed);
          } else {
            localStorage.removeItem("printflow_orders");
          }
        }
      } catch {}
    }
    return [];
  });

  const [orderItems, setOrderItems] = useState<OrderItem[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_order_items");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && !parsed.some((i: OrderItem) => i.id === "oi_001")) {
            return parsed;
          } else {
            localStorage.removeItem("printflow_order_items");
          }
        }
      } catch {}
    }
    return [];
  });

  const [notifications, setNotifications] = useState<Notification[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_notifications");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && !parsed.some((n: Notification) => n.id === "notif_001")) {
            return parsed;
          } else {
            localStorage.removeItem("printflow_notifications");
          }
        }
      } catch {}
    }
    return [];
  });

  const [uploadFiles, setUploadFiles] = useState<UploadFile[]>([]);
  const [printConfig, setPrintConfigState] = useState<PrintConfiguration>(DEFAULT_PRINT_CONFIG);
  const [selectedServices, setSelectedServices] = useState<OrderItemService[]>([]);

  // Document retention policy state
  const [documentRetentionPolicy, setDocumentRetentionPolicyState] = useState<DocumentRetentionPolicy>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_retention_policy");
        if (saved && ["immediate", "24h", "48h", "7d", "manual"].includes(saved)) {
          return saved as DocumentRetentionPolicy;
        }
      } catch {}
    }
    return "24h";
  });

  const setDocumentRetentionPolicy = useCallback((policy: DocumentRetentionPolicy) => {
    setDocumentRetentionPolicyState(policy);
    try {
      localStorage.setItem("printflow_retention_policy", policy);
    } catch {}
  }, []);

  // Sync state to localStorage on changes
  const emitIssueNotifications = useCallback((incoming: PrintOrder[]) => {
    const issueNotificationsToAdd: Notification[] = [];
    for (const o of incoming) {
      if (o.status === "ACTION_REQUIRED" && o.activeIssueId) {
        issueNotificationsToAdd.push({
          id: `notif_issue_open_${o.id}_${o.activeIssueId}`,
          userId: o.customerId,
          orderId: o.id,
          type: "ACTION_REQUIRED",
          title: `Action Required on #${o.orderNumber}`,
          message: `The print shop requested an update or corrected file for order #${o.orderNumber}.`,
          read: false,
          createdAt: o.lastIssueUpdatedAt || o.createdAt,
        });
      } else if (o.status === "CUSTOMER_RESPONDED" && o.activeIssueId) {
        issueNotificationsToAdd.push({
          id: `notif_issue_resp_${o.id}_${o.activeIssueId}_${o.lastIssueUpdatedAt || ""}`,
          userId: "all",
          orderId: o.id,
          type: "CUSTOMER_RESPONDED",
          title: `Customer Responded on #${o.orderNumber}`,
          message: `${o.customerName || "Customer"} uploaded a fix or response for order #${o.orderNumber}.`,
          read: false,
          createdAt: o.lastIssueUpdatedAt || o.createdAt,
        });
      }
    }

    if (issueNotificationsToAdd.length > 0) {
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const fresh = issueNotificationsToAdd.filter((n) => !existingIds.has(n.id));
        if (fresh.length === 0) return prev;
        return [...fresh, ...prev];
      });
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("printflow_orders", JSON.stringify(orders));
    } catch {}
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem("printflow_order_items", JSON.stringify(orderItems));
    } catch {}
  }, [orderItems]);

  useEffect(() => {
    try {
      localStorage.setItem("printflow_notifications", JSON.stringify(notifications));
    } catch {}
  }, [notifications]);


  // Authoritative server fetch once per owner shop session (avoids double fetch when Firebase auth flips)
  const fetchedShopKeyRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!user || user.role !== "PRINT_CENTER_OWNER" || !user.printCenterId) return;
    const key = `${user.id}:${user.printCenterId}`;
    if (fetchedShopKeyRef.current === key) return;
    fetchedShopKeyRef.current = key;

    let cancelled = false;
    fetch(`/api/orders?shopId=${encodeURIComponent(user.printCenterId)}`)
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (Array.isArray(data?.orders) && data.orders.length > 0 && !cancelled) {
          setOrders((prev) => dedupeOrders([...prev, ...data.orders]));
          emitIssueNotifications(data.orders);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [user, emitIssueNotifications]);

  // Real-time Cloud Firestore synchronization & Cross-tab local sync
  useEffect(() => {
    let cancelled = false;
    const mergeOrders = (incoming: PrintOrder[]) => {
      if (!incoming || incoming.length === 0 || cancelled) return;
      setOrders((prev) => dedupeOrders([...prev, ...incoming]));
      emitIssueNotifications(incoming);
    };

    let unsubscribe = () => {};

    if (user && user.role === "ADMIN" && firebaseUid === user.id) {
      unsubscribe = subscribeToAllOrders(mergeOrders);
    } else if (user && user.role === "PRINT_CENTER_OWNER" && user.printCenterId && firebaseUid === user.id) {
      unsubscribe = subscribeToShopOrders(user.printCenterId, mergeOrders);
    }

    // Cross-tab real-time synchronization via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "printflow_orders" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            mergeOrders(parsed);
          }
        } catch {}
      }
      if (e.key === "printflow_order_items" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setOrderItems(parsed);
          }
        } catch {}
      }
      if (e.key === "printflow_notifications" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setNotifications(parsed);
          }
        } catch {}
      }
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [user, firebaseUid, emitIssueNotifications]);

  // ── Orders ──
  const getOrderById = useCallback((id: string) => orders.find((o) => o.id === id), [orders]);

  const getOrderItems = useCallback(
    (orderId: string) => orderItems.filter((item) => item.orderId === orderId),
    [orderItems]
  );

  const getCustomerOrders = useCallback(
    (customerId: string) =>
      orders
        .filter((o) => o.customerId === customerId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  );

  const getCenterOrders = useCallback(
    (centerId: string) =>
      orders
        .filter((o) => o.printCenterId === centerId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  );

  const createOrder = useCallback(
    (
      orderData: Omit<PrintOrder, "id" | "orderNumber"> & { orderNumber?: string },
      items: Omit<OrderItem, "id" | "orderId">[],
      options?: { skipServerCreate?: boolean; serverOrderId?: string; trackingToken?: string }
    ) => {
      const orderNumber = orderData.orderNumber || generateOrderNumber();
      const trackingToken = options?.trackingToken || generateTrackingToken();
      const trackingTokenHash = hashTrackingToken(trackingToken);

      // Independent pricing verification: recompute totals from items & specs (or fallback to orderData.files)
      let verifiedSubtotal = 0;
      let verifiedServiceTotal = 0;
      items.forEach((item) => {
        const itemCalc = calculatePrice({
          pages: Math.max(1, item.pageCount || 1),
          copies: Math.max(1, item.copies || 1),
          paperSize: item.paperSize || "A4",
          colorMode: item.colorMode || "BW",
          sides: item.sides || "SINGLE",
          selectedServices: item.services || [],
        });
        verifiedSubtotal += itemCalc.printingSubtotal;
        verifiedServiceTotal += itemCalc.serviceTotal;
      });
      if (verifiedSubtotal === 0 && (orderData.files?.length || 0) > 0) {
        const filePages = Math.max(
          1,
          orderData.files?.reduce((sum, f) => sum + Math.max(1, f.pageCount || 1), 0) || orderData.totalPages || 1
        );
        const fallbackCalc = calculatePrice({
          pages: filePages,
          copies: Math.max(1, orderData.printSettings?.copies || 1),
          paperSize: orderData.printSettings?.paperSize || "A4",
          colorMode: orderData.printSettings?.colorMode || "BW",
          sides: orderData.printSettings?.sides || "SINGLE",
          selectedServices: [],
        });
        verifiedSubtotal = fallbackCalc.printingSubtotal;
      }
      const verifiedTotal = verifiedSubtotal + verifiedServiceTotal + (orderData.deliveryFee || 0);
      const rawOrderTotal = Number(orderData.totalAmount) || 0;
      const finalTotal = rawOrderTotal > 0 ? Math.max(rawOrderTotal, verifiedTotal) : Math.max(1, verifiedTotal);

      // Prevent duplicate order creation if same orderNumber or rapid duplicate submit
      const existingRecent = orders.find(
        (o) =>
          o.orderNumber === orderNumber ||
          (o.customerPhone &&
            o.customerPhone === orderData.customerPhone &&
            Date.now() - new Date(o.createdAt).getTime() < 20000 &&
            o.files?.[0]?.fileName === orderData.files?.[0]?.fileName)
      );
      if (existingRecent) {
        return existingRecent;
      }

      // Strict payment status: UPI is PENDING unless verified by an authoritative payment gateway
      const isGatewayVerified = Boolean(
        orderData.paymentStatus === "PAID" &&
          orderData.payment?.autoVerified &&
          orderData.payment?.gatewayPaymentId
      );
      const initialPaymentStatus: PaymentStatus =
        orderData.paymentMethod === "COUNTER" || orderData.paymentStatus === "PAY_AT_COUNTER"
          ? "PAY_AT_COUNTER"
          : isGatewayVerified
          ? "PAID"
          : "PENDING";

      const newOrder: PrintOrder = {
        ...orderData,
        id: options?.serverOrderId || `order_${Date.now()}`,
        orderId: orderNumber,
        orderNumber,
        shopId: orderData.shopId || orderData.printCenterId || "center_001",
        status: orderData.status || "SUBMITTED",
        paymentStatus: initialPaymentStatus,
        totalAmount: finalTotal,
        trackingToken,
        trackingTokenHash,
        pricing: {
          subtotal: verifiedSubtotal || orderData.subtotal || 0,
          serviceTotal: verifiedServiceTotal || orderData.serviceTotal || 0,
          pageRate: items[0]?.basePrice || 1,
          total: finalTotal,
        },
        payment: orderData.payment || {
          method: orderData.paymentMethod || "UPI",
          status: initialPaymentStatus,
          utr: orderData.upiRefNumber,
          upiApp: orderData.upiApp,
        },
      };

      const newItems: OrderItem[] = items.map((item, idx) => ({
        ...item,
        id: `oi_${Date.now()}_${idx}`,
        orderId: newOrder.id,
      }));

      setOrders((prev) => dedupeOrders([newOrder, ...prev]));
      setOrderItems((prev) => [...newItems, ...prev]);

      // Save to localStorage immediately
      try {
        const existingRaw = localStorage.getItem("printflow_orders");
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const updated = dedupeOrders([newOrder, ...existing]);
        localStorage.setItem("printflow_orders", JSON.stringify(updated));

        const existingItemsRaw = localStorage.getItem("printflow_order_items");
        const existingItems = existingItemsRaw ? JSON.parse(existingItemsRaw) : [];
        localStorage.setItem("printflow_order_items", JSON.stringify([...newItems, ...existingItems]));
      } catch {}

      // Persist to Cloud Firestore via authoritative server API route (unless already created by gateway session)
      if (!options?.skipServerCreate) {
        fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shopId: newOrder.printCenterId,
            orderNumber: newOrder.orderNumber,
            customerId: newOrder.customerId,
            customerName: newOrder.customerName,
            customerPhone: newOrder.customerPhone,
            customerNotes: newOrder.customerNotes,
            paymentMethod: newOrder.paymentMethod,
            files: newOrder.files || [],
            printSettings: newOrder.printSettings || {
              paperSize: items[0]?.paperSize || "A4",
              colorMode: items[0]?.colorMode || "BW",
              sides: items[0]?.sides || "SINGLE",
              copies: items[0]?.copies || 1,
            },
            services: items[0]?.services || [],
            deliveryFee: newOrder.deliveryFee || 0,
          }),
        })
          .then(async (res) => {
            if (res.ok) {
              const data = await res.json();
              if (data?.order) {
                const reconciledServerOrder = mergeSingleOrder(newOrder, data.order as PrintOrder);
                setOrders((prev) => dedupeOrders([reconciledServerOrder, ...prev]));
                if (data.order.id && data.order.id !== newOrder.id) {
                  setOrderItems((prev) =>
                    prev.map((it) => (it.orderId === newOrder.id ? { ...it, orderId: data.order.id } : it))
                  );
                }
              }
              if (data.trackingToken && typeof window !== "undefined") {
                try {
                  const tokenMap = JSON.parse(localStorage.getItem("printflow_tracking_tokens") || "{}");
                  tokenMap[data.order.orderNumber] = data.trackingToken;
                  tokenMap[data.order.id] = data.trackingToken;
                  localStorage.setItem("printflow_tracking_tokens", JSON.stringify(tokenMap));
                } catch {}
              }
              if (newOrder.upiRefNumber && data?.order?.id && data?.trackingToken) {
                fetch(`/api/orders/${data.order.id}/payment-evidence`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    trackingToken: data.trackingToken,
                    upiRefNumber: newOrder.upiRefNumber,
                    upiApp: newOrder.upiApp,
                  }),
                }).catch(() => {});
              }
            } else {
              // Fallback to client DB service in dev mode
              saveOrderToDB(newOrder, newItems).catch(() => {});
            }
          })
          .catch((err) => {
            console.warn("Server order creation network error, saving via local DB sync:", err);
            saveOrderToDB(newOrder, newItems).catch(() => {});
          });
      }

      // Create notification for customer
      const notif: Notification = {
        id: `notif_${Date.now()}`,
        userId: orderData.customerId,
        orderId: newOrder.id,
        type: "ORDER_RECEIVED",
        title: isGatewayVerified ? "Payment Verified & Queued" : "Order Submitted",
        message: isGatewayVerified
          ? `Your order #${newOrder.orderNumber} payment is verified and sent straight to the print queue.`
          : `Your order #${newOrder.orderNumber} has been submitted. Waiting for shop confirmation.`,
        read: false,
        createdAt: new Date().toISOString(),
      };

      // Create notification for shop owner
      const ownerNotif: Notification = {
        id: `notif_${Date.now()}_owner`,
        userId: "all",
        orderId: newOrder.id,
        type: "ORDER_RECEIVED",
        title: isGatewayVerified
          ? `Paid & Queued Order #${newOrder.orderNumber}`
          : `New Order #${newOrder.orderNumber}`,
        message: isGatewayVerified
          ? `${newOrder.customerName || "Customer"} paid ${formatCurrency(newOrder.totalAmount)} via ${newOrder.payment?.gateway || "Gateway"} (Auto-verified).`
          : `${newOrder.customerName || "Customer"} placed order for ${formatCurrency(newOrder.totalAmount)}. Payment verification pending.`,
        read: false,
        createdAt: new Date().toISOString(),
      };

      setNotifications((prev) => [ownerNotif, notif, ...prev]);

      // Trigger custom window events for immediate same-page updates
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("printflow:order-placed", { detail: newOrder }));
      }

      return newOrder;
    },
    []
  );

  const pushOrderNotification = useCallback((notification: Notification) => {
    setNotifications((prev) => {
      if (prev.some((n) => n.id === notification.id)) {
        return prev;
      }
      return [notification, ...prev];
    });
  }, []);

  const syncOrderRecord = useCallback(
    (updatedOrder: Partial<PrintOrder> & { id: string }) => {
      setOrders((prev) => {
        const exists = prev.some(
          (o) =>
            o.id === updatedOrder.id ||
            (updatedOrder.orderNumber && o.orderNumber === updatedOrder.orderNumber)
        );
        if (!exists) return prev;
        return prev.map((o) =>
          o.id === updatedOrder.id ||
          (updatedOrder.orderNumber && o.orderNumber === updatedOrder.orderNumber)
            ? { ...o, ...updatedOrder }
            : o
        );
      });
    },
    []
  );

  const updateOrderStatus = useCallback(
    (orderId: string, newStatus: OrderStatus) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return false;

      const validTransitions = ORDER_STATUS_TRANSITIONS[order.status] || [];
      if (!validTransitions.includes(newStatus)) return false;

      const now = new Date().toISOString();
      const updates: Partial<PrintOrder> = { status: newStatus };

      switch (newStatus) {
        case "ACCEPTED":
          updates.acceptedAt = now;
          break;
        case "PRINTING":
          updates.printingStartedAt = now;
          updates.printingAt = now;
          break;
        case "QUALITY_CHECK":
          updates.qualityCheckedAt = now;
          break;
        case "READY":
          updates.readyAt = now;
          if (!order.pickupCode) {
            updates.pickupCode = generatePickupCode();
          }
          break;
        case "COLLECTED":
        case "COMPLETED":
          updates.collectedAt = now;
          updates.completedAt = now;
          updates.retentionDeleteAt = calculateRetentionDeleteAt(documentRetentionPolicy, new Date());
          if (documentRetentionPolicy === "immediate") {
            updates.documentPurged = true;
            updates.documentPurgedAt = now;
          }
          break;
        case "REJECTED":
          updates.rejectedAt = now;
          break;
        case "CANCELLED":
          updates.cancelledAt = now;
          if (documentRetentionPolicy === "immediate") {
            updates.documentPurged = true;
            updates.documentPurgedAt = now;
          }
          break;
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, ...updates }
            : o
        )
      );

      // Persist to Cloud Firestore via authoritative server API route
      fetch(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newStatus }),
      })
        .then((res) => {
          if (!res.ok) {
            // Fallback to client DB service in dev mode
            updateOrderStatusInDB(orderId, newStatus, {
              pickupCode: updates.pickupCode || order.pickupCode,
              retentionPolicy: documentRetentionPolicy,
            }).catch(() => {});
          }
        })
        .catch((err) => {
          console.warn("Server status update error, falling back to local DB sync:", err);
          updateOrderStatusInDB(orderId, newStatus, {
            pickupCode: updates.pickupCode || order.pickupCode,
            retentionPolicy: documentRetentionPolicy,
          }).catch(() => {});
        });

      if (documentRetentionPolicy === "immediate" && (newStatus === "COMPLETED" || newStatus === "COLLECTED" || newStatus === "CANCELLED")) {
        setOrderItems((prev) =>
          prev.map((item) =>
            item.orderId === orderId ? { ...item, documentPurged: true } : item
          )
        );
      }

      // Update customer notification in place for this order so steps don't spam duplicates
      const notif: Notification = {
        id: `notif_${orderId}_${newStatus}`,
        userId: order.customerId,
        orderId,
        type: newStatus === "READY"
          ? "ORDER_READY"
          : newStatus === "COMPLETED" || newStatus === "COLLECTED"
          ? "ORDER_COMPLETED"
          : newStatus === "CANCELLED"
          ? "ORDER_CANCELLED"
          : newStatus === "ACCEPTED"
          ? "ORDER_ACCEPTED"
          : newStatus === "PRINTING"
          ? "PRINTING_STARTED"
          : "ORDER_RECEIVED",
        title: ORDER_STATUS_LABELS[newStatus] || "Order Updated",
        message: `Order #${order.orderNumber} is now ${ORDER_STATUS_LABELS[newStatus]?.toLowerCase() || "updated"}.${updates.pickupCode ? ` Pickup PIN: ${updates.pickupCode}` : ""}`,
        read: false,
        createdAt: now,
      };
      setNotifications((prev) => [
        notif,
        ...prev.filter((n) => !(n.orderId === orderId && n.userId === order.customerId)),
      ]);

      return true;
    },
    [orders, documentRetentionPolicy]
  );

  const updatePaymentStatus = useCallback(
    (
      orderId: string,
      paymentStatus: PaymentStatus,
      details?: {
        upiRefNumber?: string;
        upiApp?: string;
        verifiedBy?: string;
        advanceToStatus?: OrderStatus;
      }
    ) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return false;

      // Guard against redundant repeated verification
      if (order.paymentStatus === "PAID" && paymentStatus === "PAID") return true;
      if (order.paymentStatus === "PAID_AT_COUNTER" && paymentStatus === "PAID_AT_COUNTER") return true;

      // Prevent unauthorized reversal of verified payments
      if (
        (order.paymentStatus === "PAID" || order.paymentStatus === "PAID_AT_COUNTER") &&
        paymentStatus === "PENDING"
      ) {
        console.warn("Attempt to revert verified payment to pending blocked.");
        return false;
      }

      const now = new Date().toISOString();
      const updates: Partial<PrintOrder> = {
        paymentStatus,
      };

      if (paymentStatus === "PAID") {
        updates.paymentVerifiedAt = now;
        if (details?.verifiedBy) updates.paymentVerifiedBy = details.verifiedBy;
      }
      if (details?.upiRefNumber) {
        updates.upiRefNumber = details.upiRefNumber;
      }
      if (details?.upiApp) {
        updates.upiApp = details.upiApp;
      }
      if (details?.advanceToStatus) {
        updates.status = details.advanceToStatus;
        if (details.advanceToStatus === "ACCEPTED") updates.acceptedAt = now;
        if (details.advanceToStatus === "PRINTING") {
          updates.printingStartedAt = now;
          updates.printingAt = now;
        }
      }

      updates.payment = {
        method: order.payment?.method || order.paymentMethod || "UPI",
        status: paymentStatus,
        utr: details?.upiRefNumber || order.upiRefNumber,
        upiApp: details?.upiApp || order.upiApp,
        verifiedAt: (paymentStatus === "PAID" || paymentStatus === "PAID_AT_COUNTER") ? now : undefined,
        verifiedBy: details?.verifiedBy,
      };

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...updates } : o))
      );

      // Persist to Cloud Firestore via authoritative server API route
      fetch(`/api/orders/${orderId}/verify-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentStatus,
          upiRefNumber: details?.upiRefNumber,
          upiApp: details?.upiApp,
          advanceToStatus: details?.advanceToStatus,
        }),
      })
        .then((res) => {
          if (!res.ok) {
            // Fallback to client DB service in dev mode
            updateOrderPaymentStatusInDB(orderId, paymentStatus, details).catch(() => {});
          }
        })
        .catch((err) => {
          console.warn("Server payment verification error, falling back to local DB sync:", err);
          updateOrderPaymentStatusInDB(orderId, paymentStatus, details).catch(() => {});
        });

      if (paymentStatus === "PAID") {
        const notif: Notification = {
          id: `notif_${Date.now()}`,
          userId: order.customerId,
          orderId: order.id,
          type: "PAYMENT_SUCCESSFUL",
          title: "Payment Verified",
          message: `Your ₹${order.totalAmount} UPI payment for order #${order.orderNumber} has been verified.`,
          read: false,
          createdAt: now,
        };
        setNotifications((prev) => [notif, ...prev]);
      }

      return true;
    },
    [orders]
  );

  // ── Document Storage Management ──

  // Purge document for a specific order
  const purgeOrderDocuments = useCallback((orderId: string) => {
    const now = new Date().toISOString();
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? { ...o, documentPurged: true, documentPurgedAt: now }
          : o
      )
    );
    setOrderItems((prev) =>
      prev.map((item) =>
        item.orderId === orderId
          ? { ...item, documentPurged: true }
          : item
      )
    );
    return true;
  }, []);

  // Purge all completed or cancelled documents
  const purgeCompletedDocuments = useCallback(() => {
    const now = new Date().toISOString();
    let purgedCount = 0;
    let freedBytes = 0;

    const updatedOrders = orders.map((o) => {
      if (["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"].includes(o.status) && !o.documentPurged) {
        purgedCount += 1;
        const items = orderItems.filter((i) => i.orderId === o.id);
        const orderBytes = items.reduce(
          (sum, i) => sum + (i.fileSize || (i.pageCount ? i.pageCount * 250 * 1024 : 1024 * 1024)),
          0
        );
        freedBytes += o.totalFileSize || orderBytes || 2 * 1024 * 1024;
        return {
          ...o,
          documentPurged: true,
          documentPurgedAt: now,
        };
      }
      return o;
    });

    if (purgedCount > 0) {
      setOrders(updatedOrders);
      setOrderItems((prev) =>
        prev.map((item) => {
          const parentOrder = updatedOrders.find((o) => o.id === item.orderId);
          if (parentOrder && parentOrder.documentPurged) {
            return { ...item, documentPurged: true };
          }
          return item;
        })
      );
    }

    return { purgedCount, freedBytes };
  }, [orders, orderItems]);

  // Periodic Auto-purge check based on policy
  useEffect(() => {
    if (documentRetentionPolicy === "manual" || documentRetentionPolicy === "never") return;

    const policyHours: Record<string, number> = {
      immediate: 0,
      "24h": 24,
      "48h": 48,
      "3d": 72,
      "7d": 168,
      "30d": 720,
    };
    const hours = policyHours[documentRetentionPolicy] ?? 24;

    const timer = setTimeout(() => {
      const now = Date.now();
      const nowIso = new Date().toISOString();
      let hasChanges = false;

      const checkedOrders = orders.map((o) => {
        const isEligible = ["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"].includes(o.status);
        if (isEligible && !o.documentPurged) {
          const isExpiredByDeadline = o.retentionDeleteAt && nowIso >= o.retentionDeleteAt;
          const referenceTime = o.collectedAt || o.completedAt || o.cancelledAt || o.createdAt;
          const elapsedHours = (now - new Date(referenceTime).getTime()) / (1000 * 60 * 60);

          if (hours === 0 || isExpiredByDeadline || elapsedHours >= hours) {
            hasChanges = true;
            // Purge physical files from Firebase Cloud Storage
            if (o.files && o.files.length > 0) {
              purgeOrderStorageFiles(o.files).catch(() => {});
            }
            return {
              ...o,
              documentPurged: true,
              documentPurgedAt: nowIso,
            };
          }
        }
        return o;
      });

      if (hasChanges) {
        setOrders(checkedOrders);
        setOrderItems((prev) =>
          prev.map((item) => {
            const parent = checkedOrders.find((o) => o.id === item.orderId);
            if (parent?.documentPurged) {
              return { ...item, documentPurged: true };
            }
            return item;
          })
        );
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [orders, documentRetentionPolicy]);

  // Compute live storage metrics
  const getStorageMetrics = useCallback(() => {
    const maxBytes = 5 * 1024 * 1024 * 1024; // 5 GB Firebase Free Tier
    let usedBytes = 0;
    let activeFilesCount = 0;
    let purgedFilesCount = 0;

    orders.forEach((o) => {
      const items = orderItems.filter((i) => i.orderId === o.id);
      const isPurged = Boolean(o.documentPurged);

      items.forEach((item) => {
        const size = item.fileSize || (item.pageCount ? item.pageCount * 250 * 1024 : 1024 * 1024);
        if (isPurged || item.documentPurged) {
          purgedFilesCount += 1;
        } else {
          activeFilesCount += 1;
          usedBytes += size;
        }
      });
    });

    return {
      usedBytes,
      maxBytes,
      activeFilesCount,
      purgedFilesCount,
    };
  }, [orders, orderItems]);

  // ── Notifications ──
  const matchesNotificationAudience = useCallback(
    (n: Notification, userId: string, role?: UserRole) => {
      if (n.userId === userId) return true;
      if ((role === "PRINT_CENTER_OWNER" || role === "ADMIN") && n.userId === "all") return true;
      return false;
    },
    []
  );

  const getUserNotifications = useCallback(
    (userId: string, role?: UserRole) =>
      notifications
        .filter((n) => matchesNotificationAudience(n, userId, role))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [notifications, matchesNotificationAudience]
  );

  const getUnreadCount = useCallback(
    (userId: string, role?: UserRole) => {
      const relevant = notifications.filter(
        (n) => matchesNotificationAudience(n, userId, role) && !n.read
      );
      const uniqueKeys = new Set(relevant.map((n) => n.orderId || n.id));
      return uniqueKeys.size;
    },
    [notifications, matchesNotificationAudience]
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(
    (userId: string, role?: UserRole) => {
      setNotifications((prev) =>
        prev.map((n) =>
          matchesNotificationAudience(n, userId, role) ? { ...n, read: true } : n
        )
      );
    },
    [matchesNotificationAudience]
  );

  const clearNotifications = useCallback(
    (userId: string, role?: UserRole) => {
      setNotifications((prev) =>
        prev.filter((n) => !matchesNotificationAudience(n, userId, role))
      );
    },
    [matchesNotificationAudience]
  );

  // ── Upload Files ──
  const addUploadFile = useCallback((file: File) => {
    const uploadFile: UploadFile = {
      id: `upload_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      file,
      name: file.name,
      size: file.size,
      type: file.type,
      progress: 0,
      status: "idle",
    };
    setUploadFiles((prev) => [...prev, uploadFile]);
  }, []);

  const removeUploadFile = useCallback((id: string) => {
    setUploadFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const clearUploadFiles = useCallback(() => {
    setUploadFiles([]);
  }, []);

  const setUploadProgress = useCallback((id: string, progress: number) => {
    setUploadFiles((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, progress, status: "uploading" as const } : f
      )
    );
  }, []);

  const setUploadComplete = useCallback(
    (id: string, documentId: string, pageCount: number) => {
      setUploadFiles((prev) =>
        prev.map((f) =>
          f.id === id
            ? { ...f, progress: 100, status: "success" as const, documentId, pageCount }
            : f
        )
      );
    },
    []
  );

  const addCompletedUploadFile = useCallback(
    (file: File, pageCount: number, documentId?: string) => {
      const id = `upload_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      const newUpload: UploadFile = {
        id,
        file,
        name: file.name,
        size: file.size,
        type: file.type || "application/pdf",
        progress: 100,
        status: "success",
        documentId: documentId || `doc_${Date.now()}`,
        pageCount: Math.max(1, pageCount),
      };
      setUploadFiles((prev) => [...prev, newUpload]);
      return id;
    },
    []
  );

  const replaceUploadFileWithEdited = useCallback(
    (
      id: string,
      editedFile: File,
      pageCount: number,
      printRange?: {
        pageSelection: "ALL" | "CUSTOM";
        customPageRange: string;
        selectedPageCount: number;
      }
    ) => {
      setUploadFiles((prev) =>
        prev.map((f) =>
          f.id === id || f.documentId === id
            ? {
                ...f,
                file: editedFile,
                name: editedFile.name,
                size: editedFile.size,
                type: editedFile.type || "application/pdf",
                progress: 100,
                status: "success",
                pageCount: Math.max(1, pageCount),
                fileUrl: undefined,
              }
            : f
        )
      );
      if (printRange) {
        setPrintConfigState((prev) => ({
          ...prev,
          pageSelection: printRange.pageSelection,
          customPageRange: printRange.customPageRange,
          selectedPageCount: printRange.selectedPageCount,
          // Preserve user rotation decisions made in the editor without double-rotating
          orientation: "AUTO",
        }));
      }
    },
    []
  );

  useEffect(() => {
    const handleDraftSavedEvent = async (ev: Event) => {
      const detail = (ev as CustomEvent<{ documentId?: string }>).detail;
      const docId = detail?.documentId;
      if (!docId) return;
      try {
        const draft = await getEditorDraftFromIDB(docId);
        if (!draft) return;
        const bytes = draft.editedBytes
          ? new Uint8Array(draft.editedBytes)
          : new Uint8Array(draft.originalBytes);
        const file = new File(
          [toExactArrayBuffer(bytes)],
          draft.currentFilename || draft.originalFilename,
          { type: "application/pdf" }
        );
        const targetId = draft.uploadId || draft.documentId;
        replaceUploadFileWithEdited(targetId, file, draft.pageCount, {
          pageSelection: draft.pageSelection || "ALL",
          customPageRange: draft.customPageRange || "",
          selectedPageCount: draft.selectedPageCount || draft.pageCount,
        });
      } catch {
        // Ignore IndexedDB draft hydration error
      }
    };

    window.addEventListener(
      "printflow:editor-draft-saved",
      handleDraftSavedEvent as EventListener
    );
    return () => {
      window.removeEventListener(
        "printflow:editor-draft-saved",
        handleDraftSavedEvent as EventListener
      );
    };
  }, [replaceUploadFileWithEdited]);

  // ── Print Configuration ──
  const setPrintConfig = useCallback((config: Partial<PrintConfiguration>) => {
    setPrintConfigState((prev) => ({ ...prev, ...config }));
  }, []);

  const resetPrintConfig = useCallback(() => {
    setPrintConfigState(DEFAULT_PRINT_CONFIG);
    setSelectedServices([]);
  }, []);

  const toggleService = useCallback((service: OrderItemService) => {
    setSelectedServices((prev) => {
      const exists = prev.find((s) => s.serviceType === service.serviceType);
      if (exists) return prev.filter((s) => s.serviceType !== service.serviceType);
      return [...prev, service];
    });
  }, []);

  const clearServices = useCallback(() => {
    setSelectedServices([]);
  }, []);

  return (
    <OrderStoreContext.Provider
      value={{
        orders,
        orderItems,
        getOrderById,
        getOrderItems,
        getCustomerOrders,
        getCenterOrders,
        createOrder,
        updateOrderStatus,
        syncOrderRecord,
        pushOrderNotification,
        updatePaymentStatus,
        documentRetentionPolicy,
        setDocumentRetentionPolicy,
        purgeOrderDocuments,
        purgeCompletedDocuments,
        getStorageMetrics,
        notifications,
        getUnreadCount,
        getUserNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        uploadFiles,
        addUploadFile,
        addCompletedUploadFile,
        replaceUploadFileWithEdited,
        removeUploadFile,
        clearUploadFiles,
        setUploadProgress,
        setUploadComplete,
        printConfig,
        setPrintConfig,
        resetPrintConfig,
        selectedServices,
        toggleService,
        clearServices,
      }}
    >
      {children}
    </OrderStoreContext.Provider>
  );
}

export function useOrderStore() {
  const context = useContext(OrderStoreContext);
  if (!context) {
    throw new Error("useOrderStore must be used within an OrderStoreProvider");
  }
  return context;
}
