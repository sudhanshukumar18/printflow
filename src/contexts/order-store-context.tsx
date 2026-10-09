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
  ServiceType,
  OrderItemService,
  DocumentRetentionPolicy,
} from "@/lib/types";
import { ORDER_STATUS_TRANSITIONS, ORDER_STATUS_LABELS } from "@/lib/types";
import { generateOrderNumber, formatCurrency } from "@/lib/utils";
import {
  saveOrderToDB,
  updateOrderStatusInDB,
  updateOrderPaymentStatusInDB,
  subscribeToAllOrders,
  getAllOrdersFromDB,
} from "@/lib/db-service";


interface OrderStoreContextType {
  // Orders
  orders: PrintOrder[];
  orderItems: OrderItem[];
  getOrderById: (id: string) => PrintOrder | undefined;
  getOrderItems: (orderId: string) => OrderItem[];
  getCustomerOrders: (customerId: string) => PrintOrder[];
  getCenterOrders: (centerId: string) => PrintOrder[];
  createOrder: (order: Omit<PrintOrder, "id" | "orderNumber">, items: Omit<OrderItem, "id" | "orderId">[]) => PrintOrder;
  updateOrderStatus: (orderId: string, newStatus: OrderStatus) => boolean;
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
  getUnreadCount: (userId: string) => number;
  getUserNotifications: (userId: string) => Notification[];
  markNotificationRead: (notificationId: string) => void;

  // Upload state
  uploadFiles: UploadFile[];
  addUploadFile: (file: File) => void;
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

const OrderStoreContext = createContext<OrderStoreContextType | undefined>(undefined);

export function OrderStoreProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<PrintOrder[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_orders");
        if (saved) {
          const parsed = JSON.parse(saved);
          // Purge any legacy demo orders
          if (Array.isArray(parsed) && !parsed.some((o: PrintOrder) => o.id === "order_001" || o.orderNumber === "PF1024")) {
            return parsed;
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


  // Real-time Cloud Firestore synchronization & Cross-tab local sync
  useEffect(() => {
    getAllOrdersFromDB().then((dbOrders) => {
      if (dbOrders && dbOrders.length > 0) {
        setOrders((prev) => {
          const map = new Map<string, PrintOrder>();
          prev.forEach((o) => map.set(o.id, o));
          dbOrders.forEach((o) => map.set(o.id, o));
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
      }
    });

    const unsubscribe = subscribeToAllOrders((dbOrders) => {
      if (dbOrders && dbOrders.length > 0) {
        setOrders((prev) => {
          const map = new Map<string, PrintOrder>();
          prev.forEach((o) => map.set(o.id, o));
          dbOrders.forEach((o) => map.set(o.id, o));
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });
      }
    });

    // Cross-tab real-time synchronization via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "printflow_orders" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setOrders((prev) => {
              const map = new Map<string, PrintOrder>();
              prev.forEach((o) => map.set(o.id, o));
              parsed.forEach((o) => map.set(o.id, o));
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              );
            });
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
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      unsubscribe();
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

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
    (orderData: Omit<PrintOrder, "id" | "orderNumber">, items: Omit<OrderItem, "id" | "orderId">[]) => {
      const newOrder: PrintOrder = {
        ...orderData,
        id: `order_${Date.now()}`,
        orderNumber: generateOrderNumber(),
      };

      const newItems: OrderItem[] = items.map((item, idx) => ({
        ...item,
        id: `oi_${Date.now()}_${idx}`,
        orderId: newOrder.id,
      }));

      setOrders((prev) => [newOrder, ...prev]);
      setOrderItems((prev) => [...newItems, ...prev]);

      // Save to localStorage immediately
      try {
        const existingRaw = localStorage.getItem("printflow_orders");
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const updated = [newOrder, ...existing.filter((o: PrintOrder) => o.id !== newOrder.id)];
        localStorage.setItem("printflow_orders", JSON.stringify(updated));

        const existingItemsRaw = localStorage.getItem("printflow_order_items");
        const existingItems = existingItemsRaw ? JSON.parse(existingItemsRaw) : [];
        localStorage.setItem("printflow_order_items", JSON.stringify([...newItems, ...existingItems]));
      } catch {}

      // Persist to Cloud Firestore database
      saveOrderToDB(newOrder, newItems).catch((err) =>
        console.error("Firestore order persistence error:", err)
      );

      // Create notification for customer
      const notif: Notification = {
        id: `notif_${Date.now()}`,
        userId: orderData.customerId,
        orderId: newOrder.id,
        type: "ORDER_RECEIVED",
        title: "Order Submitted",
        message: `Your order #${newOrder.orderNumber} has been submitted. Waiting for shop confirmation.`,
        read: false,
        createdAt: new Date().toISOString(),
      };

      // Create notification for shop owner
      const ownerNotif: Notification = {
        id: `notif_${Date.now()}_owner`,
        userId: "all",
        orderId: newOrder.id,
        type: "ORDER_RECEIVED",
        title: `New Order #${newOrder.orderNumber}`,
        message: `${newOrder.customerName || "Customer"} submitted order for ${formatCurrency(newOrder.totalAmount)}. Payment verification pending.`,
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

  const updateOrderStatus = useCallback(
    (orderId: string, newStatus: OrderStatus) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return false;

      const validTransitions = ORDER_STATUS_TRANSITIONS[order.status];
      if (!validTransitions.includes(newStatus)) return false;

      const now = new Date().toISOString();
      const timestamps: Partial<PrintOrder> = {};

      switch (newStatus) {
        case "ACCEPTED":
          timestamps.acceptedAt = now;
          break;
        case "PRINTING":
          timestamps.printingStartedAt = now;
          break;
        case "QUALITY_CHECK":
          timestamps.qualityCheckedAt = now;
          break;
        case "READY":
          timestamps.readyAt = now;
          break;
        case "COMPLETED":
          timestamps.completedAt = now;
          if (documentRetentionPolicy === "immediate") {
            timestamps.documentPurged = true;
            timestamps.documentPurgedAt = now;
          }
          break;
        case "CANCELLED":
          timestamps.cancelledAt = now;
          if (documentRetentionPolicy === "immediate") {
            timestamps.documentPurged = true;
            timestamps.documentPurgedAt = now;
          }
          break;
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: newStatus, ...timestamps }
            : o
        )
      );

      // Persist to Cloud Firestore database
      updateOrderStatusInDB(orderId, newStatus).catch((err) =>
        console.error("Firestore order status update error:", err)
      );

      if (documentRetentionPolicy === "immediate" && (newStatus === "COMPLETED" || newStatus === "CANCELLED")) {
        setOrderItems((prev) =>
          prev.map((item) =>
            item.orderId === orderId ? { ...item, documentPurged: true } : item
          )
        );
      }

      // Create notification for customer
      const notif: Notification = {
        id: `notif_${Date.now()}`,
        userId: order.customerId,
        orderId,
        type: newStatus === "READY"
          ? "ORDER_READY"
          : newStatus === "COMPLETED"
          ? "ORDER_COMPLETED"
          : newStatus === "CANCELLED"
          ? "ORDER_CANCELLED"
          : newStatus === "ACCEPTED"
          ? "ORDER_ACCEPTED"
          : newStatus === "PRINTING"
          ? "PRINTING_STARTED"
          : "ORDER_RECEIVED",
        title: ORDER_STATUS_LABELS[newStatus],
        message: `Your order #${order.orderNumber} is now ${ORDER_STATUS_LABELS[newStatus].toLowerCase()}.`,
        read: false,
        createdAt: now,
      };
      setNotifications((prev) => [notif, ...prev]);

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
        if (details.advanceToStatus === "PRINTING") updates.printingStartedAt = now;
      }

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, ...updates } : o))
      );

      // Persist to Cloud Firestore database
      updateOrderPaymentStatusInDB(orderId, paymentStatus, details).catch((err) =>
        console.error("Firestore payment status update error:", err)
      );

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
      if ((o.status === "COMPLETED" || o.status === "CANCELLED") && !o.documentPurged) {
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
    if (documentRetentionPolicy === "manual") return;

    const hours =
      documentRetentionPolicy === "immediate"
        ? 0
        : documentRetentionPolicy === "24h"
        ? 24
        : documentRetentionPolicy === "48h"
        ? 48
        : 168; // 7 days

    const now = Date.now();
    let hasChanges = false;

    const checkedOrders = orders.map((o) => {
      if ((o.status === "COMPLETED" || o.status === "CANCELLED") && !o.documentPurged) {
        const referenceTime = o.completedAt || o.cancelledAt || o.createdAt;
        const elapsedHours = (now - new Date(referenceTime).getTime()) / (1000 * 60 * 60);

        if (hours === 0 || elapsedHours >= hours) {
          hasChanges = true;
          return {
            ...o,
            documentPurged: true,
            documentPurgedAt: new Date().toISOString(),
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
  const getUnreadCount = useCallback(
    (userId: string) => notifications.filter((n) => n.userId === userId && !n.read).length,
    [notifications]
  );

  const getUserNotifications = useCallback(
    (userId: string) =>
      notifications
        .filter((n) => n.userId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [notifications]
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
  }, []);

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
        uploadFiles,
        addUploadFile,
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
