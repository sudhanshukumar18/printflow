import { NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/server/auth";
import { performOwnerIssueActionOnServer } from "@/lib/server/issues";
import { IssueOperationError, type OwnerIssueAction } from "@/lib/issue-logic";

const VALID_ACTIONS = new Set<OwnerIssueAction>([
  "MARK_REVIEWED",
  "APPROVE_VERSION",
  "RESOLVE",
  "CANCEL",
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; issueId: string }> }
) {
  try {
    const authCtx = await getServerAuthContext();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: orderId, issueId } = await params;
    const body = (await req.json()) as {
      action?: OwnerIssueAction;
      versionId?: string;
      resolutionNote?: string;
      acceptOrder?: boolean;
      expectedVersion?: number;
    };

    if (!body.action || !VALID_ACTIONS.has(body.action)) {
      return NextResponse.json(
        {
          error:
            "Invalid action. Must be MARK_REVIEWED, APPROVE_VERSION, RESOLVE, or CANCEL.",
          code: "INVALID_ACTION",
        },
        { status: 400 }
      );
    }

    const result = await performOwnerIssueActionOnServer({
      orderId,
      issueId,
      authCtx,
      action: body.action,
      versionId: body.versionId,
      resolutionNote: body.resolutionNote,
      acceptOrder: Boolean(body.acceptOrder),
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
      "[API POST /api/orders/[id]/issues/[issueId]/resolve error]:",
      err
    );
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update issue" },
      { status: 500 }
    );
  }
}
