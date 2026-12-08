import { getAdminDb } from "./firebase-admin";
import {
  generateSecureToken,
  hashToken,
  secureCompareHashes,
  verifyShopOwnership,
} from "./auth";
import { calculateTrustedQuote } from "./pricing";
import { generateOrderNumber, generatePickupCode } from "../utils";
import {
  buildBaselineVersions,
} from "../issue-logic";
import type {
  PrintOrder,
  OrderStatus,
  PaymentStatus,
  PaperSize,
  ColorMode,
  Sides,
  Orientation,
  ServiceType,
  OrderActivityEvent,
} from "../types";

export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  SUBMITTED: ["ORDER_RECEIVED", "ACCEPTED", "PAYMENT_PENDING", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  ORDER_RECEIVED: ["ACCEPTED", "PAYMENT_PENDING", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  PAYMENT_PENDING: ["SUBMITTED", "ORDER_RECEIVED", "ACCEPTED", "ACTION_REQUIRED", "REJECTED", "CANCELLED"],
  ACTION_REQUIRED: ["CUSTOMER_RESPONDED", "SUBMITTED", "ACCEPTED", "REJECTED", "CANCELLED"],
  CUSTOMER_RESPONDED: ["ACCEPTED", "ACTION_REQUIRED", "SUBMITTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["PRINTING", "ACTION_REQUIRED", "CANCELLED"],
  PRINTING: ["QUALITY_CHECK", "READY"],
  QUALITY_CHECK: ["READY"],
  READY: ["COLLECTED", "COMPLETED"],
  COLLECTED: ["COMPLETED"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export interface CreateOrderServerPayload {
  shopId: string;
  orderNumber?: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerNotes?: string;
  paymentMethod: "UPI" | "COUNTER" | "CASH";
  files: {
    fileId: string;
    fileName: string;
    fileUrl?: string;
    storagePath?: string;
    pageCount: number;
    fileSize: number;
    mimeType?: string;
  }[];
  printSettings: {
    paperSize: PaperSize;
    colorMode: ColorMode;
    sides: Sides;
    orientation?: Orientation;
    copies: number;
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
  };
  services?: { serviceType: ServiceType; name?: string }[];
  deliveryFee?: number;
}

/**
 * Creates an authoritative order on the server.
 * Recalculates pricing, hashes tracking token, and persists via Admin SDK.
 */
export async function createOrderOnServer(
  payload: CreateOrderServerPayload
): Promise<{ order: PrintOrder; trackingToken: string }> {
  const {
    shopId,
    orderNumber: requestedOrderNumber,
    customerId = `cust_${Date.now()}`,
    customerName,
    customerPhone,
    customerNotes,
    paymentMethod,
    files,
    printSettings,
    services = [],
    deliveryFee = 0,
  } = payload;

  if (!shopId) throw new Error("Missing shopId");
  if (!customerName?.trim()) throw new Error("Customer name is required");
  if (!customerPhone?.trim()) throw new Error("Customer phone is required");
  if (!files || files.length === 0) throw new Error("At least one document file is required");

  // Total pages across all documents
  const totalPages = files.reduce((sum, f) => sum + Math.max(1, f.pageCount || 1), 0);
  const totalFileSize = files.reduce((sum, f) => sum + (f.fileSize || 0), 0);

  // Authoritative server-side price calculation
  const quote = await calculateTrustedQuote({
    shopId,
    pages: totalPages,
    copies: printSettings.copies || 1,
    paperSize: printSettings.paperSize || "A4",
    colorMode: printSettings.colorMode || "BW",
    sides: printSettings.sides || "SINGLE",
    selectedServices: services,
    deliveryFee,
  });

  const now = new Date().toISOString();
  const orderNumber =
    requestedOrderNumber && /^PF[A-Z0-9]{4,12}$/i.test(requestedOrderNumber.trim())
      ? requestedOrderNumber.trim().toUpperCase()
      : generateOrderNumber();
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Generate cryptographically random tracking token & hash
  const rawTrackingToken = generateSecureToken();
  const trackingTokenHash = hashToken(rawTrackingToken);

  const initialStatus: OrderStatus = "SUBMITTED";
  const initialPaymentStatus: PaymentStatus =
    paymentMethod === "COUNTER" ? "PAY_AT_COUNTER" : "PENDING";

  const orderData: PrintOrder = {
    id: orderId,
    orderId: orderNumber,
    orderNumber,
    shopId,
    printCenterId: shopId,
    customerId,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    customerNotes: customerNotes?.trim() || undefined,
    trackingTokenHash,
    // Note: raw trackingToken is intentionally OMITTED from database record!
    status: initialStatus,
    paymentStatus: initialPaymentStatus,
    files: files.map((f) => ({
      fileId: f.fileId,
      fileName: f.fileName,
      fileUrl: f.fileUrl,
      storagePath: f.storagePath,
      fileType: f.mimeType,
      pageCount: f.pageCount,
      fileSize: f.fileSize,
    })),
    totalPages,
    totalFileSize,
    printSettings: {
      paperSize: printSettings.paperSize || "A4",
      colorMode: printSettings.colorMode || "BW",
      sides: printSettings.sides || "SINGLE",
      orientation: printSettings.orientation || "PORTRAIT",
      copies: Math.max(1, printSettings.copies || 1),
      pageSelection: printSettings.pageSelection || "ALL",
      customPageRange: printSettings.customPageRange,
      selectedPageCount: totalPages,
    },
    pricing: {
      subtotal: quote.breakdown.printingSubtotal,
      serviceTotal: quote.breakdown.serviceTotal,
      deliveryFee: quote.breakdown.deliveryFee || 0,
      pageRate: quote.breakdown.pageRate,
      total: quote.breakdown.total,
    },
    subtotal: quote.breakdown.printingSubtotal,
    serviceTotal: quote.breakdown.serviceTotal,
    deliveryFee: quote.breakdown.deliveryFee || 0,
    totalAmount: quote.breakdown.total,
    currency: "INR",
    payment: {
      method: paymentMethod,
      status: initialPaymentStatus,
    },
    paymentMethod,
    createdAt: now,
  };

  const db = getAdminDb();
  if (db) {
    // Idempotency guard: prevent duplicate server orders for the same (shopId, orderNumber)
    const existingSnap = await db
      .collection("orders")
      .where("orderNumber", "==", orderNumber)
      .where("printCenterId", "==", shopId)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      const existingOrder = existingDoc.data() as PrintOrder;
      const updates: Record<string, unknown> = {
        trackingTokenHash,
        updatedAt: now,
      };
      // Ensure existing order never stays at ₹0 when quote has a valid positive total
      if ((!existingOrder.totalAmount || existingOrder.totalAmount <= 0) && quote.breakdown.total > 0) {
        updates.totalAmount = quote.breakdown.total;
        updates.subtotal = quote.breakdown.printingSubtotal;
        updates.serviceTotal = quote.breakdown.serviceTotal;
        updates.pricing = orderData.pricing;
      }
      // Attach any newly uploaded file URLs if missing on existing record
      if (orderData.files?.some((f) => f.fileUrl) && !existingOrder.files?.some((f) => f.fileUrl)) {
        updates.files = orderData.files;
      }
      await existingDoc.ref.update(updates);
      return {
        order: { ...existingOrder, ...updates } as PrintOrder,
        trackingToken: rawTrackingToken,
      };
    }

    await db.collection("orders").doc(orderId).set(orderData);

    // Initialize V1 file versions and baseline activity record without altering original files
    const batch = db.batch();
    const v1Versions = buildBaselineVersions(orderData);
    for (const v of v1Versions) {
      batch.set(
        db.collection("orders").doc(orderId).collection("file_versions").doc(v.versionId),
        v
      );
    }
    const createdEvent: OrderActivityEvent = {
      activityId: `act_${Date.now()}_sub_${Math.random().toString(36).slice(2, 6)}`,
      orderId,
      actionType: "ORDER_SUBMITTED",
      actorRole: "CUSTOMER",
      actorId: customerId,
      actorName: customerName.trim(),
      timestamp: now,
      message: `Order #${orderNumber} submitted (${files.length} file(s)).`,
    };
    batch.set(
      db.collection("orders").doc(orderId).collection("activity").doc(createdEvent.activityId),
      createdEvent
    );
    await batch.commit().catch(() => {});
  }

  return {
    order: orderData,
    trackingToken: rawTrackingToken,
  };
}

/**
 * Public customer tracking endpoint logic.
 * Validates tracking token in constant time and returns sanitized order details.
 */
export async function trackOrderOnServer(
  orderRef: string,
  submittedToken: string
): Promise<Partial<PrintOrder> | null> {
  if (!orderRef || !submittedToken) return null;

  const db = getAdminDb();
  if (!db) return null;

  let docSnap = await db.collection("orders").doc(orderRef).get();

  if (!docSnap.exists) {
    const q = await db
      .collection("orders")
      .where("orderNumber", "==", orderRef)
      .limit(1)
      .get();
    if (!q.empty) {
      docSnap = q.docs[0];
    }
  }

  if (!docSnap.exists) return null;
  const order = docSnap.data() as PrintOrder;

  const expectedHash = order.trackingTokenHash;
  if (!expectedHash) return null;

  const submittedHash = hashToken(submittedToken);
  const isValid = secureCompareHashes(expectedHash, submittedHash);

  if (!isValid) return null;

  // Return public-safe view (strip internal trackingTokenHash and internal metadata)
  const { trackingTokenHash, ...safeOrder } = order;
  return safeOrder;
}

/**
 * Authenticated status transition on the server.
 * Enforces verified Clerk identity, shop ownership, and valid transition rules.
 */
export async function updateOrderStatusOnServer(params: {
  orderId: string;
  newStatus: OrderStatus;
  userId: string;
  isAdmin?: boolean;
}): Promise<PrintOrder> {
  const { orderId, newStatus, userId, isAdmin = false } = params;

  const db = getAdminDb();
  if (!db) throw new Error("Database service unavailable");

  const orderRef = db.collection("orders").doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) throw new Error(`Order ${orderId} not found`);

  const order = snap.data() as PrintOrder;

  // Authorization check
  const isAuthorized = await verifyShopOwnership(userId, order.printCenterId, isAdmin);
  if (!isAuthorized) {
    throw new Error("Unauthorized: You do not have permission to manage this shop's orders");
  }

  // State machine transition validation
  const allowed = ALLOWED_STATUS_TRANSITIONS[order.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new Error(
      `Invalid state transition: Cannot change order status from ${order.status} to ${newStatus}`
    );
  }

  const now = new Date().toISOString();
  const updateFields: Record<string, unknown> = {
    status: newStatus,
    updatedAt: now,
  };

  if (newStatus === "ACCEPTED") updateFields.acceptedAt = now;
  if (newStatus === "PRINTING") {
    updateFields.printingStartedAt = now;
    updateFields.printingAt = now;
  }
  if (newStatus === "QUALITY_CHECK") updateFields.qualityCheckedAt = now;
  if (newStatus === "READY") {
    updateFields.readyAt = now;
    if (!order.pickupCode) {
      updateFields.pickupCode = generatePickupCode();
    }
  }
  if (newStatus === "COLLECTED" || newStatus === "COMPLETED") {
    updateFields.collectedAt = now;
    updateFields.completedAt = now;
  }
  if (newStatus === "REJECTED") updateFields.rejectedAt = now;
  if (newStatus === "CANCELLED") updateFields.cancelledAt = now;

  await orderRef.update(updateFields);

  // Append immutable status change event to activity log
  const statusActionMap: Partial<Record<OrderStatus, OrderActivityEvent["actionType"]>> = {
    ACCEPTED: "ORDER_ACCEPTED",
    PRINTING: "PRINTING_STARTED",
    READY: "ORDER_READY",
    COLLECTED: "ORDER_COLLECTED",
    COMPLETED: "ORDER_COLLECTED",
    REJECTED: "ORDER_REJECTED",
    CANCELLED: "ORDER_CANCELLED",
  };
  const mappedAction = statusActionMap[newStatus];
  if (mappedAction) {
    const ev: OrderActivityEvent = {
      activityId: `act_${Date.now()}_${newStatus.toLowerCase()}`,
      orderId,
      actionType: mappedAction,
      actorRole: isAdmin ? "ADMIN" : "OWNER",
      actorId: userId,
      actorName: isAdmin ? "Platform Admin" : "Shop Owner",
      timestamp: now,
      message:
        newStatus === "READY"
          ? `Order marked ready for pickup${updateFields.pickupCode || order.pickupCode ? ` (PIN ${updateFields.pickupCode || order.pickupCode})` : ""}.`
          : `Order status changed to ${newStatus}.`,
    };
    await orderRef.collection("activity").doc(ev.activityId).set(ev).catch(() => {});
  }

  return {
    ...order,
    ...updateFields,
  };
}

/**
 * Authoritative manual payment verification by shop owner.
 */
export async function verifyOrderPaymentOnServer(params: {
  orderId: string;
  paymentStatus: "PAID" | "PAID_AT_COUNTER";
  userId: string;
  isAdmin?: boolean;
  upiRefNumber?: string;
  upiApp?: string;
  advanceToStatus?: OrderStatus;
}): Promise<PrintOrder> {
  const {
    orderId,
    paymentStatus,
    userId,
    isAdmin = false,
    upiRefNumber,
    upiApp,
    advanceToStatus,
  } = params;

  const db = getAdminDb();
  if (!db) throw new Error("Database service unavailable");

  const orderRef = db.collection("orders").doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) throw new Error(`Order ${orderId} not found`);

  const order = snap.data() as PrintOrder;

  // Authorization check
  const isAuthorized = await verifyShopOwnership(userId, order.printCenterId, isAdmin);
  if (!isAuthorized) {
    throw new Error("Unauthorized: Only the shop owner can verify payments");
  }

  const now = new Date().toISOString();
  const updateFields: Record<string, unknown> = {
    paymentStatus,
    paymentVerifiedAt: now,
    paymentVerifiedBy: userId,
    updatedAt: now,
    "payment.status": paymentStatus,
    "payment.verifiedAt": now,
    "payment.verifiedBy": userId,
  };

  if (upiRefNumber) {
    updateFields.upiRefNumber = upiRefNumber;
    updateFields["payment.utr"] = upiRefNumber;
  }
  if (upiApp) {
    updateFields.upiApp = upiApp;
    updateFields["payment.upiApp"] = upiApp;
  }

  let advancedStatus: OrderStatus | undefined;
  if (advanceToStatus) {
    const allowed = ALLOWED_STATUS_TRANSITIONS[order.status] || [];
    if (allowed.includes(advanceToStatus)) {
      advancedStatus = advanceToStatus;
      updateFields.status = advanceToStatus;
      if (advanceToStatus === "ACCEPTED") updateFields.acceptedAt = now;
      if (advanceToStatus === "PRINTING") updateFields.printingStartedAt = now;
    }
  }

  await orderRef.update(updateFields);

  if (advancedStatus) {
    const statusActionMap: Partial<Record<OrderStatus, OrderActivityEvent["actionType"]>> = {
      ACCEPTED: "ORDER_ACCEPTED",
      PRINTING: "PRINTING_STARTED",
      READY: "ORDER_READY",
      COLLECTED: "ORDER_COLLECTED",
      COMPLETED: "ORDER_COLLECTED",
      REJECTED: "ORDER_REJECTED",
      CANCELLED: "ORDER_CANCELLED",
    };
    const mappedAction = statusActionMap[advancedStatus];
    if (mappedAction) {
      const ev: OrderActivityEvent = {
        activityId: `act_${Date.now()}_${advancedStatus.toLowerCase()}`,
        orderId,
        actionType: mappedAction,
        actorRole: isAdmin ? "ADMIN" : "OWNER",
        actorId: userId,
        actorName: isAdmin ? "Platform Admin" : "Shop Owner",
        timestamp: now,
        message: `Order status changed to ${advancedStatus} upon payment verification.`,
      };
      await orderRef.collection("activity").doc(ev.activityId).set(ev).catch(() => {});
    }
  }

  return {
    ...order,
    ...updateFields,
  };
}

/**
 * Customer evidence submission (UTR reference or screenshot).
 * Does NOT confirm payment. Keeps paymentStatus as PENDING.
 */
export async function submitPaymentEvidenceOnServer(params: {
  orderId: string;
  trackingToken: string;
  upiRefNumber?: string;
  upiApp?: string;
  screenshotUrl?: string;
}): Promise<boolean> {
  const { orderId, trackingToken, upiRefNumber, upiApp, screenshotUrl } = params;

  const db = getAdminDb();
  if (!db) return false;

  const orderRef = db.collection("orders").doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) return false;

  const order = snap.data() as PrintOrder;
  if (!order.trackingTokenHash) return false;

  const submittedHash = hashToken(trackingToken);
  if (!secureCompareHashes(order.trackingTokenHash, submittedHash)) {
    return false;
  }

  const now = new Date().toISOString();
  const updateFields: Record<string, unknown> = {
    updatedAt: now,
    "payment.evidenceSubmittedAt": now,
  };

  if (upiRefNumber) {
    updateFields.upiRefNumber = upiRefNumber.trim();
    updateFields["payment.submittedUtr"] = upiRefNumber.trim();
  }
  if (upiApp) {
    updateFields.upiApp = upiApp;
    updateFields["payment.upiApp"] = upiApp;
  }
  if (screenshotUrl) {
    updateFields["payment.screenshotEvidenceUrl"] = screenshotUrl;
  }

  // Ensure paymentStatus remains unverified/PENDING
  if (order.paymentStatus !== "PAID" && order.paymentStatus !== "PAID_AT_COUNTER") {
    updateFields.paymentStatus = "PENDING";
    updateFields["payment.status"] = "PENDING";
  }

  await orderRef.update(updateFields);
  return true;
}
