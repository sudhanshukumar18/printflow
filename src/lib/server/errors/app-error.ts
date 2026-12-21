import crypto from "crypto";
import { NextResponse } from "next/server";

export type ErrorCategory =
  | "AUTH"
  | "AUTHORIZATION"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMIT"
  | "DEPENDENCY"
  | "INTERNAL";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly category: ErrorCategory;
  public readonly details?: unknown;
  public readonly exposeMessage: boolean;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      code?: string;
      category?: ErrorCategory;
      details?: unknown;
      exposeMessage?: boolean;
    }
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = options?.statusCode ?? 400;
    this.code = options?.code ?? "APP_ERROR";
    this.category = options?.category ?? "VALIDATION";
    this.details = options?.details;
    this.exposeMessage = options?.exposeMessage ?? this.statusCode < 500;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required", code = "UNAUTHORIZED") {
    super(message, { statusCode: 401, code, category: "AUTH", exposeMessage: true });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission for this action", code = "FORBIDDEN") {
    super(message, { statusCode: 403, code, category: "AUTHORIZATION", exposeMessage: true });
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request payload", details?: unknown, code = "VALIDATION_ERROR") {
    super(message, { statusCode: 400, code, category: "VALIDATION", details, exposeMessage: true });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found", code = "NOT_FOUND") {
    super(message, { statusCode: 404, code, category: "NOT_FOUND", exposeMessage: true });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Operation conflicts with existing state", code = "CONFLICT") {
    super(message, { statusCode: 409, code, category: "CONFLICT", exposeMessage: true });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests. Please wait a moment and try again.") {
    super(message, { statusCode: 429, code: "RATE_LIMITED", category: "RATE_LIMIT", exposeMessage: true });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable", code = "SERVICE_UNAVAILABLE") {
    super(message, { statusCode: 503, code, category: "DEPENDENCY", exposeMessage: true });
  }
}

export function createRequestId(): string {
  return `req_${crypto.randomBytes(8).toString("hex")}`;
}

export function captureUnexpectedError(err: unknown, context: Record<string, unknown>): void {
  const hasDsn = Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (!hasDsn) return;
  try {
    // Dynamic require avoids runtime crash if Sentry is uninitialized
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Sentry = require("@sentry/nextjs") as {
      captureException?: (error: unknown, hint?: unknown) => void;
    };
    Sentry.captureException?.(err, { extra: context });
  } catch {
    // Never let telemetry crash a request
  }
}

export function toErrorResponse(
  err: unknown,
  requestId: string
): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        requestId,
        error: err.exposeMessage ? err.message : "An internal error occurred",
        errorCode: err.code,
        category: err.category,
        ...(err.details ? { details: err.details } : {}),
      },
      {
        status: err.statusCode,
        headers: { "x-request-id": requestId },
      }
    );
  }

  captureUnexpectedError(err, { requestId });
  return NextResponse.json(
    {
      success: false,
      requestId,
      error: "Internal server error. Please try again.",
      errorCode: "INTERNAL_ERROR",
      category: "INTERNAL",
    },
    {
      status: 500,
      headers: { "x-request-id": requestId },
    }
  );
}
