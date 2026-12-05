import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import {
  markOrderPaidByGatewayOnServer,
  verifyCashfreeOrderStatus,
  verifyOrderTrackingToken,
  verifyPhonePeStatus,
  verifyRazorpaySignature,
} from "@/lib/server/payment-gateways";
import type { PaymentGatewayProvider, PrintCenter } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      orderId,
      trackingToken,
      provider,
      gatewayOrderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = body as {
      orderId?: string;
      trackingToken?: string;
      provider?: PaymentGatewayProvider;
      gatewayOrderId?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };

    if (!orderId || !trackingToken || !provider || provider === "NONE") {
      return NextResponse.json(
        { error: "Missing orderId, trackingToken, or gateway provider" },
        { status: 400 }
      );
    }

    const order = await verifyOrderTrackingToken(orderId, trackingToken);
    if (!order) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid order or tracking token" },
        { status: 403 }
      );
    }

    if (order.paymentStatus === "PAID") {
      return NextResponse.json({
        success: true,
        verified: true,
        order,
      });
    }

    // Check shop's autoAcceptPaidOrders preference (default true for gateway payments)
    let autoAccept = true;
    const db = getAdminDb();
    if (db && order.printCenterId) {
      try {
        const shopSnap = await db.collection("shops").doc(order.printCenterId).get();
        if (shopSnap.exists) {
          const shop = shopSnap.data() as PrintCenter;
          if (typeof shop.paymentGateway?.autoAcceptPaidOrders === "boolean") {
            autoAccept = shop.paymentGateway.autoAcceptPaidOrders;
          }
        }
      } catch {
        // Default to true
      }
    }

    if (provider === "RAZORPAY") {
      const rzpOrderId = razorpay_order_id || gatewayOrderId || order.payment?.gatewayOrderId || "";
      const rzpPaymentId = razorpay_payment_id || "";
      const rzpSignature = razorpay_signature || "";

      if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
        return NextResponse.json(
          { error: "Missing Razorpay payment signature fields" },
          { status: 400 }
        );
      }

      if (order.payment?.gatewayOrderId && order.payment.gatewayOrderId !== rzpOrderId) {
        return NextResponse.json(
          { error: "Razorpay order mismatch" },
          { status: 400 }
        );
      }

      const valid = verifyRazorpaySignature({
        gatewayOrderId: rzpOrderId,
        paymentId: rzpPaymentId,
        signature: rzpSignature,
      });

      if (!valid) {
        return NextResponse.json(
          { error: "Payment signature verification failed" },
          { status: 400 }
        );
      }

      const updatedOrder = await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "RAZORPAY",
        gatewayOrderId: rzpOrderId,
        gatewayPaymentId: rzpPaymentId,
        autoAccept,
      });

      return NextResponse.json({
        success: true,
        verified: true,
        order: updatedOrder,
      });
    }

    if (provider === "CASHFREE") {
      const cfOrderId = gatewayOrderId || order.payment?.gatewayOrderId || "";
      if (!cfOrderId) {
        return NextResponse.json({ error: "Missing Cashfree order_id" }, { status: 400 });
      }

      const result = await verifyCashfreeOrderStatus(cfOrderId, order.totalAmount);
      if (!result.paid) {
        return NextResponse.json({
          success: false,
          verified: false,
          message: "Payment not yet confirmed by Cashfree",
        });
      }

      const updatedOrder = await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "CASHFREE",
        gatewayOrderId: cfOrderId,
        gatewayPaymentId: result.paymentId,
        autoAccept,
      });

      return NextResponse.json({
        success: true,
        verified: true,
        order: updatedOrder,
      });
    }

    if (provider === "PHONEPE") {
      const txnId = gatewayOrderId || order.payment?.gatewayOrderId || "";
      if (!txnId) {
        return NextResponse.json({ error: "Missing PhonePe merchantTransactionId" }, { status: 400 });
      }

      const result = await verifyPhonePeStatus(txnId, order.totalAmount);
      if (!result.paid) {
        return NextResponse.json({
          success: false,
          verified: false,
          message: "Payment not yet confirmed by PhonePe",
        });
      }

      const updatedOrder = await markOrderPaidByGatewayOnServer({
        orderId: order.id,
        provider: "PHONEPE",
        gatewayOrderId: txnId,
        gatewayPaymentId: result.paymentId,
        autoAccept,
      });

      return NextResponse.json({
        success: true,
        verified: true,
        order: updatedOrder,
      });
    }

    return NextResponse.json({ error: "Unsupported payment provider" }, { status: 400 });
  } catch (err: unknown) {
    console.error("[API POST /api/payments/verify error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment verification failed" },
      { status: 500 }
    );
  }
}
