import { NextResponse } from "next/server";
import {
  attachGatewaySessionToOrder,
  createCashfreeOrder,
  createPhonePePayment,
  createRazorpayOrder,
  getServerGatewayAvailability,
  verifyOrderTrackingToken,
} from "@/lib/server/payment-gateways";
import type { PaymentGatewayProvider } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      orderId,
      trackingToken,
      provider,
      shopName,
      returnUrl,
    } = body as {
      orderId?: string;
      trackingToken?: string;
      provider?: PaymentGatewayProvider;
      shopName?: string;
      returnUrl?: string;
    };

    if (!orderId || !trackingToken || !provider || provider === "NONE") {
      return NextResponse.json(
        { error: "Missing orderId, trackingToken, or payment gateway provider" },
        { status: 400 }
      );
    }

    const availability = getServerGatewayAvailability();
    const isConfigured =
      (provider === "RAZORPAY" && availability.RAZORPAY.configured) ||
      (provider === "CASHFREE" && availability.CASHFREE.configured) ||
      (provider === "PHONEPE" && availability.PHONEPE.configured);

    if (!isConfigured) {
      return NextResponse.json({
        success: false,
        configured: false,
        provider,
        fallback: "DIRECT_UPI_QR",
        message: `${provider} credentials are not configured on the server. Using direct dynamic UPI QR checkout.`,
      });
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
        alreadyPaid: true,
        order,
      });
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      new URL(req.url).origin;

    const safeReturnUrl =
      returnUrl ||
      `${appUrl}/?order=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(
        trackingToken
      )}`;

    if (provider === "RAZORPAY") {
      const session = await createRazorpayOrder({
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountInr: order.totalAmount,
        shopName,
      });

      await attachGatewaySessionToOrder({
        orderId: order.id,
        provider,
        gatewayOrderId: session.gatewayOrderId,
      });

      return NextResponse.json({
        success: true,
        configured: true,
        provider,
        ...session,
      });
    }

    if (provider === "CASHFREE") {
      const session = await createCashfreeOrder({
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountInr: order.totalAmount,
        customerId: order.customerId,
        customerName: order.customerName || "Customer",
        customerPhone: order.customerPhone || "9999999999",
        returnUrl: safeReturnUrl,
        notifyUrl: `${appUrl}/api/payments/webhook/cashfree`,
      });

      await attachGatewaySessionToOrder({
        orderId: order.id,
        provider,
        gatewayOrderId: session.gatewayOrderId,
      });

      return NextResponse.json({
        success: true,
        configured: true,
        provider,
        ...session,
      });
    }

    if (provider === "PHONEPE") {
      const session = await createPhonePePayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountInr: order.totalAmount,
        customerId: order.customerId,
        customerPhone: order.customerPhone || "",
        redirectUrl: safeReturnUrl,
        callbackUrl: `${appUrl}/api/payments/webhook/phonepe`,
      });

      await attachGatewaySessionToOrder({
        orderId: order.id,
        provider,
        gatewayOrderId: session.gatewayOrderId,
      });

      return NextResponse.json({
        success: true,
        configured: true,
        provider,
        ...session,
      });
    }

    return NextResponse.json({ error: "Unsupported payment provider" }, { status: 400 });
  } catch (err: unknown) {
    console.error("[API POST /api/payments/create-session error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initialize payment gateway session" },
      { status: 500 }
    );
  }
}
