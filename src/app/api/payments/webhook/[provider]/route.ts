import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import {
  findOrderByGatewayOrderId,
  markOrderPaidByGatewayOnServer,
  verifyCashfreeWebhookSignature,
  verifyPhonePeWebhookSignature,
  verifyRazorpayWebhookSignature,
} from "@/lib/server/payment-gateways";
import type { PrintCenter, PrintOrder } from "@/lib/types";

async function resolveAutoAcceptForOrder(order: PrintOrder): Promise<boolean> {
  const db = getAdminDb();
  if (!db || !order.printCenterId) return true;
  try {
    const snap = await db.collection("shops").doc(order.printCenterId).get();
    if (snap.exists) {
      const shop = snap.data() as PrintCenter;
      if (typeof shop.paymentGateway?.autoAcceptPaidOrders === "boolean") {
        return shop.paymentGateway.autoAcceptPaidOrders;
      }
    }
  } catch {
    // Fallback to true
  }
  return true;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider } = await params;
    const normalized = provider.toLowerCase();
    const rawBody = await req.text();

    if (normalized === "razorpay") {
      const signature = req.headers.get("x-razorpay-signature") || "";
      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        return NextResponse.json({ error: "Invalid Razorpay webhook signature" }, { status: 401 });
      }

      const payload = JSON.parse(rawBody) as {
        event?: string;
        payload?: {
          payment?: {
            entity?: {
              id?: string;
              order_id?: string;
              amount?: number;
              status?: string;
              notes?: { printflow_order_id?: string };
            };
          };
        };
      };

      const event = payload.event || "";
      if (event !== "payment.captured" && event !== "order.paid") {
        return NextResponse.json({ received: true, ignored: true });
      }

      const entity = payload.payload?.payment?.entity;
      const gatewayOrderId = entity?.order_id || "";
      const paymentId = entity?.id || gatewayOrderId;
      const explicitOrderId = entity?.notes?.printflow_order_id;

      let order: PrintOrder | null = null;
      const db = getAdminDb();
      if (explicitOrderId && db) {
        const snap = await db.collection("orders").doc(explicitOrderId).get();
        if (snap.exists) order = snap.data() as PrintOrder;
      }
      if (!order && gatewayOrderId) {
        order = await findOrderByGatewayOrderId(gatewayOrderId);
      }

      if (!order) {
        return NextResponse.json({ received: true, orderFound: false });
      }

      const expectedPaise = Math.round(order.totalAmount * 100);
      if (typeof entity?.amount === "number" && Math.abs(entity.amount - expectedPaise) > 5) {
        return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
      }

      const autoAccept = await resolveAutoAcceptForOrder(order);
      await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "RAZORPAY",
        gatewayOrderId,
        gatewayPaymentId: paymentId,
        autoAccept,
      });

      return NextResponse.json({ received: true, verified: true, orderId: order.id });
    }

    if (normalized === "cashfree") {
      const timestamp = req.headers.get("x-webhook-timestamp") || "";
      const signature = req.headers.get("x-webhook-signature") || "";
      if (!verifyCashfreeWebhookSignature(rawBody, timestamp, signature)) {
        return NextResponse.json({ error: "Invalid Cashfree webhook signature" }, { status: 401 });
      }

      const payload = JSON.parse(rawBody) as {
        type?: string;
        data?: {
          order?: {
            order_id?: string;
            order_amount?: number;
            order_tags?: { printflow_order_id?: string };
          };
          payment?: { cf_payment_id?: string | number; payment_status?: string };
        };
      };

      if (payload.type !== "PAYMENT_SUCCESS_WEBHOOK" && payload.data?.payment?.payment_status !== "SUCCESS") {
        return NextResponse.json({ received: true, ignored: true });
      }

      const gatewayOrderId = payload.data?.order?.order_id || "";
      const explicitOrderId = payload.data?.order?.order_tags?.printflow_order_id;
      const paymentId = String(payload.data?.payment?.cf_payment_id || gatewayOrderId);

      let order: PrintOrder | null = null;
      const db = getAdminDb();
      if (explicitOrderId && db) {
        const snap = await db.collection("orders").doc(explicitOrderId).get();
        if (snap.exists) order = snap.data() as PrintOrder;
      }
      if (!order && gatewayOrderId) {
        order = await findOrderByGatewayOrderId(gatewayOrderId);
      }

      if (!order) {
        return NextResponse.json({ received: true, orderFound: false });
      }

      const paidAmount = payload.data?.order?.order_amount;
      if (typeof paidAmount === "number" && Math.abs(paidAmount - order.totalAmount) > 0.05) {
        return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
      }

      const autoAccept = await resolveAutoAcceptForOrder(order);
      await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "CASHFREE",
        gatewayOrderId,
        gatewayPaymentId: paymentId,
        autoAccept,
      });

      return NextResponse.json({ received: true, verified: true, orderId: order.id });
    }

    if (normalized === "phonepe") {
      const xVerify = req.headers.get("x-verify") || "";
      const parsed = JSON.parse(rawBody) as { response?: string };
      const base64Response = parsed?.response || "";

      if (!verifyPhonePeWebhookSignature(base64Response, xVerify)) {
        return NextResponse.json({ error: "Invalid PhonePe callback checksum" }, { status: 401 });
      }

      const decoded = JSON.parse(Buffer.from(base64Response, "base64").toString("utf8")) as {
        success?: boolean;
        code?: string;
        data?: {
          merchantTransactionId?: string;
          transactionId?: string;
          amount?: number;
        };
      };

      if (!decoded?.success || decoded?.code !== "PAYMENT_SUCCESS") {
        return NextResponse.json({ received: true, ignored: true });
      }

      const gatewayOrderId = decoded.data?.merchantTransactionId || "";
      const paymentId = decoded.data?.transactionId || gatewayOrderId;
      const order = await findOrderByGatewayOrderId(gatewayOrderId);
      if (!order) {
        return NextResponse.json({ received: true, orderFound: false });
      }

      const expectedPaise = Math.round(order.totalAmount * 100);
      if (typeof decoded.data?.amount === "number" && Math.abs(decoded.data.amount - expectedPaise) > 5) {
        return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
      }

      const autoAccept = await resolveAutoAcceptForOrder(order);
      await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "PHONEPE",
        gatewayOrderId,
        gatewayPaymentId: paymentId,
        autoAccept,
      });

      return NextResponse.json({ received: true, verified: true, orderId: order.id });
    }

    return NextResponse.json({ error: "Unknown payment provider" }, { status: 404 });
  } catch (err: unknown) {
    console.error("[API POST /api/payments/webhook error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook processing failed" },
      { status: 500 }
    );
  }
}
