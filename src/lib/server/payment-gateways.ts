import crypto from "crypto";
import { getAdminDb } from "./firebase-admin";
import { hashToken, secureCompareHashes } from "./auth";
import type { OrderStatus, PaymentGatewayProvider, PrintOrder } from "../types";

export interface GatewayAvailability {
  RAZORPAY: { configured: boolean; keyId?: string; webhookSecretConfigured: boolean };
  CASHFREE: { configured: boolean; env: "sandbox" | "production" };
  PHONEPE: { configured: boolean; env: "sandbox" | "production" };
}

export function getServerGatewayAvailability(): GatewayAvailability {
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

  const cashfreeId = process.env.CASHFREE_APP_ID?.trim();
  const cashfreeSecret = process.env.CASHFREE_SECRET_KEY?.trim();
  const cashfreeEnv = process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";

  const phonepeMerchantId = process.env.PHONEPE_MERCHANT_ID?.trim();
  const phonepeSaltKey = process.env.PHONEPE_SALT_KEY?.trim();
  const phonepeEnv = process.env.PHONEPE_ENV === "production" ? "production" : "sandbox";

  return {
    RAZORPAY: {
      configured: Boolean(razorpayKeyId && razorpaySecret),
      keyId: razorpayKeyId || undefined,
      webhookSecretConfigured: Boolean(razorpayWebhookSecret),
    },
    CASHFREE: {
      configured: Boolean(cashfreeId && cashfreeSecret),
      env: cashfreeEnv,
    },
    PHONEPE: {
      configured: Boolean(phonepeMerchantId && phonepeSaltKey),
      env: phonepeEnv,
    },
  };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a.trim(), "utf8");
    const bufB = Buffer.from(b.trim(), "utf8");
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export async function verifyOrderTrackingToken(
  orderId: string,
  trackingToken: string
): Promise<PrintOrder | null> {
  if (!orderId || !trackingToken) return null;
  const db = getAdminDb();
  if (!db) return null;

  const snap = await db.collection("orders").doc(orderId).get();
  if (!snap.exists) return null;

  const order = snap.data() as PrintOrder;
  if (!order.trackingTokenHash) return null;

  const submittedHash = hashToken(trackingToken);
  if (!secureCompareHashes(order.trackingTokenHash, submittedHash)) {
    return null;
  }
  return order;
}

export async function attachGatewaySessionToOrder(params: {
  orderId: string;
  provider: PaymentGatewayProvider;
  gatewayOrderId: string;
}): Promise<void> {
  const db = getAdminDb();
  if (!db) return;

  await db.collection("orders").doc(params.orderId).update({
    "payment.gateway": params.provider,
    "payment.gatewayOrderId": params.gatewayOrderId,
    updatedAt: new Date().toISOString(),
  });
}

export async function findOrderByGatewayOrderId(gatewayOrderId: string): Promise<PrintOrder | null> {
  if (!gatewayOrderId) return null;
  const db = getAdminDb();
  if (!db) return null;

  const snap = await db
    .collection("orders")
    .where("payment.gatewayOrderId", "==", gatewayOrderId)
    .limit(1)
    .get();

  if (snap.empty) return null;
  return snap.docs[0].data() as PrintOrder;
}

/**
 * Authoritatively marks an order PAID after cryptographic/server gateway verification,
 * and advances it straight to ACCEPTED in the print queue when autoAccept is enabled.
 */
export async function markOrderPaidByGatewayOnServer(params: {
  orderId: string;
  provider: PaymentGatewayProvider;
  gatewayOrderId?: string;
  gatewayPaymentId: string;
  autoAccept?: boolean;
}): Promise<PrintOrder> {
  const { orderId, provider, gatewayOrderId, gatewayPaymentId, autoAccept = true } = params;

  const db = getAdminDb();
  if (!db) throw new Error("Database service unavailable");

  const orderRef = db.collection("orders").doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) throw new Error(`Order ${orderId} not found`);

  const order = snap.data() as PrintOrder;
  const now = new Date().toISOString();

  const shouldAutoAccept =
    autoAccept &&
    (order.status === "SUBMITTED" ||
      order.status === "ORDER_RECEIVED" ||
      order.status === "PAYMENT_PENDING");

  const nextStatus: OrderStatus = shouldAutoAccept ? "ACCEPTED" : order.status;

  const updateFields: Record<string, unknown> = {
    paymentStatus: "PAID",
    paymentVerifiedAt: now,
    paymentVerifiedBy: `GATEWAY:${provider}`,
    upiRefNumber: gatewayPaymentId,
    upiApp: provider,
    updatedAt: now,
    "payment.method": "UPI",
    "payment.status": "PAID",
    "payment.gateway": provider,
    "payment.gatewayPaymentId": gatewayPaymentId,
    "payment.utr": gatewayPaymentId,
    "payment.upiApp": provider,
    "payment.autoVerified": true,
    "payment.verifiedAt": now,
    "payment.verifiedBy": `GATEWAY:${provider}`,
  };

  if (gatewayOrderId) {
    updateFields["payment.gatewayOrderId"] = gatewayOrderId;
  }

  if (shouldAutoAccept) {
    updateFields.status = "ACCEPTED";
    updateFields.acceptedAt = order.acceptedAt || now;
  }

  await orderRef.update(updateFields);

  return {
    ...order,
    status: nextStatus,
    paymentStatus: "PAID",
    paymentVerifiedAt: now,
    paymentVerifiedBy: `GATEWAY:${provider}`,
    upiRefNumber: gatewayPaymentId,
    upiApp: provider,
    acceptedAt: shouldAutoAccept ? order.acceptedAt || now : order.acceptedAt,
    payment: {
      ...(order.payment || { method: "UPI", status: "PAID" }),
      method: "UPI",
      status: "PAID",
      gateway: provider,
      gatewayOrderId: gatewayOrderId || order.payment?.gatewayOrderId,
      gatewayPaymentId,
      utr: gatewayPaymentId,
      upiApp: provider,
      autoVerified: true,
      verifiedAt: now,
      verifiedBy: `GATEWAY:${provider}`,
    },
  };
}

// ── RAZORPAY ──

export async function createRazorpayOrder(params: {
  orderId: string;
  orderNumber: string;
  amountInr: number;
  shopName?: string;
}): Promise<{ gatewayOrderId: string; amountPaise: number; currency: string; keyId: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are not configured on the server");
  }

  const amountPaise = Math.max(100, Math.round(params.amountInr * 100));
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${authHeader}`,
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: params.orderNumber,
      notes: {
        printflow_order_id: params.orderId,
        order_number: params.orderNumber,
        shop_name: params.shopName || "PrintFlow",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Razorpay order creation failed: ${errText}`);
  }

  const data = (await res.json()) as { id: string; amount: number; currency: string };
  return {
    gatewayOrderId: data.id,
    amountPaise: data.amount,
    currency: data.currency || "INR",
    keyId,
  };
}

export function verifyRazorpaySignature(params: {
  gatewayOrderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) return false;
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${params.gatewayOrderId}|${params.paymentId}`)
    .digest("hex");
  return timingSafeHexEqual(expected, params.signature);
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || !signature) return false;
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return timingSafeHexEqual(expected, signature);
}

// ── CASHFREE ──

function getCashfreeBaseUrl(): string {
  return process.env.CASHFREE_ENV === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
}

export async function createCashfreeOrder(params: {
  orderId: string;
  orderNumber: string;
  amountInr: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  returnUrl: string;
  notifyUrl: string;
}): Promise<{ gatewayOrderId: string; paymentSessionId: string; env: "sandbox" | "production" }> {
  const appId = process.env.CASHFREE_APP_ID?.trim();
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!appId || !secretKey) {
    throw new Error("Cashfree credentials are not configured on the server");
  }

  const gatewayOrderId = `cf_${params.orderNumber}_${Date.now().toString(36)}`.slice(0, 45);
  const cleanPhone = (params.customerPhone || "").replace(/\D/g, "").slice(-10) || "9999999999";

  const res = await fetch(`${getCashfreeBaseUrl()}/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-client-id": appId,
      "x-client-secret": secretKey,
      "x-api-version": "2023-08-01",
    },
    body: JSON.stringify({
      order_id: gatewayOrderId,
      order_amount: Number(params.amountInr.toFixed(2)),
      order_currency: "INR",
      customer_details: {
        customer_id: params.customerId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 45) || "guest_customer",
        customer_name: params.customerName || "Customer",
        customer_phone: cleanPhone,
      },
      order_meta: {
        return_url: params.returnUrl,
        notify_url: params.notifyUrl,
      },
      order_tags: {
        printflow_order_id: params.orderId,
        order_number: params.orderNumber,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cashfree order creation failed: ${errText}`);
  }

  const data = (await res.json()) as { order_id: string; payment_session_id: string };
  return {
    gatewayOrderId: data.order_id,
    paymentSessionId: data.payment_session_id,
    env: process.env.CASHFREE_ENV === "production" ? "production" : "sandbox",
  };
}

export async function verifyCashfreeOrderStatus(
  gatewayOrderId: string,
  expectedAmountInr: number
): Promise<{ paid: boolean; paymentId: string }> {
  const appId = process.env.CASHFREE_APP_ID?.trim();
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!appId || !secretKey) {
    return { paid: false, paymentId: "" };
  }

  const res = await fetch(`${getCashfreeBaseUrl()}/orders/${encodeURIComponent(gatewayOrderId)}`, {
    headers: {
      "x-client-id": appId,
      "x-client-secret": secretKey,
      "x-api-version": "2023-08-01",
    },
  });

  if (!res.ok) return { paid: false, paymentId: "" };
  const data = (await res.json()) as {
    order_status?: string;
    order_amount?: number;
    cf_order_id?: string | number;
  };

  const amountMatches =
    typeof data.order_amount === "number" &&
    Math.abs(data.order_amount - expectedAmountInr) < 0.05;

  return {
    paid: data.order_status === "PAID" && amountMatches,
    paymentId: String(data.cf_order_id || gatewayOrderId),
  };
}

export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string,
  signature: string
): boolean {
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!secretKey || !timestamp || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secretKey)
    .update(`${timestamp}${rawBody}`)
    .digest("base64");
  return timingSafeHexEqual(expected, signature);
}

// ── PHONEPE ──

function getPhonePeBaseUrl(): string {
  return process.env.PHONEPE_ENV === "production"
    ? "https://api.phonepe.com/apis/hermes"
    : "https://api-preprod.phonepe.com/apis/pg-sandbox";
}

export async function createPhonePePayment(params: {
  orderId: string;
  orderNumber: string;
  amountInr: number;
  customerId: string;
  customerPhone: string;
  redirectUrl: string;
  callbackUrl: string;
}): Promise<{ gatewayOrderId: string; redirectUrl: string }> {
  const merchantId = process.env.PHONEPE_MERCHANT_ID?.trim();
  const saltKey = process.env.PHONEPE_SALT_KEY?.trim();
  const saltIndex = process.env.PHONEPE_SALT_INDEX?.trim() || "1";
  if (!merchantId || !saltKey) {
    throw new Error("PhonePe credentials are not configured on the server");
  }

  const merchantTransactionId = `PF${params.orderNumber}${Date.now().toString(36)}`
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 35);

  const payload = {
    merchantId,
    merchantTransactionId,
    merchantUserId: params.customerId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 35) || "PF_USER",
    amount: Math.max(100, Math.round(params.amountInr * 100)),
    redirectUrl: params.redirectUrl,
    redirectMode: "REDIRECT",
    callbackUrl: params.callbackUrl,
    mobileNumber: (params.customerPhone || "").replace(/\D/g, "").slice(-10) || undefined,
    paymentInstrument: {
      type: "PAY_PAGE",
    },
  };

  const base64Payload = Buffer.from(JSON.stringify(payload)).toString("base64");
  const checksum =
    crypto
      .createHash("sha256")
      .update(`${base64Payload}/pg/v1/pay${saltKey}`)
      .digest("hex") + `###${saltIndex}`;

  const res = await fetch(`${getPhonePeBaseUrl()}/pg/v1/pay`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-VERIFY": checksum,
    },
    body: JSON.stringify({ request: base64Payload }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`PhonePe payment creation failed: ${errText}`);
  }

  const data = (await res.json()) as {
    success?: boolean;
    data?: { instrumentResponse?: { redirectInfo?: { url?: string } } };
    message?: string;
  };

  const redirectUrl = data?.data?.instrumentResponse?.redirectInfo?.url;
  if (!data?.success || !redirectUrl) {
    throw new Error(data?.message || "PhonePe did not return a payment URL");
  }

  return {
    gatewayOrderId: merchantTransactionId,
    redirectUrl,
  };
}

export async function verifyPhonePeStatus(
  merchantTransactionId: string,
  expectedAmountInr: number
): Promise<{ paid: boolean; paymentId: string }> {
  const merchantId = process.env.PHONEPE_MERCHANT_ID?.trim();
  const saltKey = process.env.PHONEPE_SALT_KEY?.trim();
  const saltIndex = process.env.PHONEPE_SALT_INDEX?.trim() || "1";
  if (!merchantId || !saltKey) {
    return { paid: false, paymentId: "" };
  }

  const path = `/pg/v1/status/${merchantId}/${encodeURIComponent(merchantTransactionId)}`;
  const checksum =
    crypto.createHash("sha256").update(`${path}${saltKey}`).digest("hex") + `###${saltIndex}`;

  const res = await fetch(`${getPhonePeBaseUrl()}${path}`, {
    headers: {
      "Content-Type": "application/json",
      "X-VERIFY": checksum,
      "X-MERCHANT-ID": merchantId,
    },
  });

  if (!res.ok) return { paid: false, paymentId: "" };
  const data = (await res.json()) as {
    success?: boolean;
    code?: string;
    data?: { amount?: number; transactionId?: string };
  };

  const expectedPaise = Math.round(expectedAmountInr * 100);
  const amountMatches =
    typeof data?.data?.amount === "number" && Math.abs(data.data.amount - expectedPaise) <= 5;

  return {
    paid: Boolean(data?.success && data?.code === "PAYMENT_SUCCESS" && amountMatches),
    paymentId: data?.data?.transactionId || merchantTransactionId,
  };
}

export function verifyPhonePeWebhookSignature(base64Response: string, xVerifyHeader: string): boolean {
  const saltKey = process.env.PHONEPE_SALT_KEY?.trim();
  if (!saltKey || !base64Response || !xVerifyHeader) return false;
  const [receivedHash, receivedIndex] = xVerifyHeader.split("###");
  if (!receivedHash) return false;
  const expectedHash = crypto
    .createHash("sha256")
    .update(`${base64Response}${saltKey}`)
    .digest("hex");
  const expectedIndex = process.env.PHONEPE_SALT_INDEX?.trim() || "1";
  return timingSafeHexEqual(expectedHash, receivedHash) && (receivedIndex || "1") === expectedIndex;
}
