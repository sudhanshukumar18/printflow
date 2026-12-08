import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import {
  createOrderIssueOnServer,
  getOrderIssuesBundleOnServer,
} from "@/lib/server/issues";
import { IssueOperationError } from "@/lib/issue-logic";
import type { IssueCategory } from "@/lib/types";

function handleIssueRouteError(err: unknown, context: string) {
  if (err instanceof IssueOperationError) {
    const clientFallbackAllowed =
      err.code === "DB_UNAVAILABLE" ||
      err.code === "ORDER_NOT_FOUND" ||
      err.code === "STORAGE_UNAVAILABLE";
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        ...(clientFallbackAllowed ? { clientFallbackAllowed: true } : {}),
      },
      { status: err.statusCode }
    );
  }
  console.error(`[API ${context} error]:`, err);
  return NextResponse.json(
    { error: err instanceof Error ? err.message : "Internal server error" },
    { status: 500 }
  );
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const authCtx = await getServerAuthContext();
    const url = new URL(req.url);
    const trackingToken =
      req.headers.get("x-tracking-token") || url.searchParams.get("token");

    const bundle = await getOrderIssuesBundleOnServer({
      orderId,
      authCtx,
      trackingToken,
    });

    return NextResponse.json({
      success: true,
      ...bundle,
    });
  } catch (err: unknown) {
    return handleIssueRouteError(err, "GET /api/orders/[id]/issues");
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: orderId } = await params;
    const body = (await req.json()) as {
      type?: string;
      category?: IssueCategory;
      title?: string;
      message?: string;
    };

    const result = await createOrderIssueOnServer({
      orderId,
      authCtx,
      type: body.type || "CUSTOM",
      category: body.category || "CUSTOM",
      title: body.title || "",
      message: body.message || "",
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return handleIssueRouteError(err, "POST /api/orders/[id]/issues");
  }
}
