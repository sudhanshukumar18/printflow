import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  createRequestId,
  ForbiddenError,
  ServiceUnavailableError,
  toErrorResponse,
} from "@/lib/server/errors/app-error";
import {
  runIdempotentBackgroundJob,
  type BackgroundJobName,
} from "@/lib/server/services/background-jobs";

function verifyCronAuthorization(req: Request): void {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    throw new ServiceUnavailableError("CRON_SECRET is not configured");
  }
  const authHeader = req.headers.get("authorization") || "";
  const supplied = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!supplied || supplied.length !== expectedSecret.length) {
    throw new ForbiddenError("Invalid cron authorization");
  }
  const valid = crypto.timingSafeEqual(
    Buffer.from(supplied, "utf8"),
    Buffer.from(expectedSecret, "utf8")
  );
  if (!valid) {
    throw new ForbiddenError("Invalid cron authorization");
  }
}

export async function POST(req: Request) {
  const requestId = createRequestId();
  try {
    verifyCronAuthorization(req);

    const url = new URL(req.url);
    const jobParam = (url.searchParams.get("job") || "EXPIRED_DOCUMENT_CLEANUP") as BackgroundJobName;
    const validJobs: BackgroundJobName[] = [
      "EXPIRED_DOCUMENT_CLEANUP",
      "EXPIRY_REMINDER_SCAN",
      "DAILY_SUMMARY_SNAPSHOT",
    ];
    const jobName = validJobs.includes(jobParam) ? jobParam : "EXPIRED_DOCUMENT_CLEANUP";
    const now = new Date();
    const periodKey =
      jobName === "EXPIRED_DOCUMENT_CLEANUP"
        ? now.toISOString().slice(0, 13) // Hourly key: YYYY-MM-DDTHH
        : now.toISOString().slice(0, 10); // Daily key: YYYY-MM-DD

    const result = await runIdempotentBackgroundJob({ jobName, periodKey });

    return NextResponse.json(
      { success: result.status !== "FAILED", requestId, result },
      { status: result.status === "FAILED" ? 500 : 200, headers: { "x-request-id": requestId } }
    );
  } catch (err) {
    return toErrorResponse(err, requestId);
  }
}
