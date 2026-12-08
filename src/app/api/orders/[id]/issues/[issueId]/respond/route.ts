import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { submitCustomerIssueResponseOnServer } from "@/lib/server/issues";
import { IssueOperationError } from "@/lib/issue-logic";
import type { IssueAttachment } from "@/lib/types";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; issueId: string }> }
) {
  try {
    const { id: orderId, issueId } = await params;
    const authCtx = await getServerAuthContext();
    const body = (await req.json()) as {
      trackingToken?: string;
      message?: string;
      upiRefNumber?: string;
      attachments?: IssueAttachment[];
      expectedVersion?: number;
    };

    const trackingToken =
      req.headers.get("x-tracking-token") || body.trackingToken || null;

    const result = await submitCustomerIssueResponseOnServer({
      orderId,
      issueId,
      authCtx,
      trackingToken,
      message: body.message,
      upiRefNumber: body.upiRefNumber,
      attachments: Array.isArray(body.attachments) ? body.attachments : undefined,
      expectedVersion: body.expectedVersion,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    if (err instanceof IssueOperationError) {
      const clientFallbackAllowed =
        err.code === "DB_UNAVAILABLE" || err.code === "ORDER_NOT_FOUND";
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          ...(clientFallbackAllowed ? { clientFallbackAllowed: true } : {}),
        },
        { status: err.statusCode }
      );
    }
    console.error(
      "[API POST /api/orders/[id]/issues/[issueId]/respond error]:",
      err
    );
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit response" },
      { status: 500 }
    );
  }
}
