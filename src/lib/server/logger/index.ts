import pino from "pino";

const REDACT_PATHS = [
  "aadhaar",
  "aadhaarNumber",
  "*.aadhaar",
  "*.aadhaarNumber",
  "password",
  "*.password",
  "token",
  "trackingToken",
  "trackingTokenHash",
  "*.token",
  "*.trackingToken",
  "secret",
  "privateKey",
  "authorization",
  "cookie",
  "*.authorization",
  "*.cookie",
  "fileBytes",
  "documentBytes",
];

const AADHAAR_REGEX = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;

export function redactSensitiveText(input: string): string {
  return input.replace(AADHAAR_REGEX, (match) => {
    const digits = match.replace(/\D/g, "");
    return `XXXX-XXXX-${digits.slice(-4)}`;
  });
}

export const serverLogger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "production" ? "info" : "debug"),
  redact: {
    paths: REDACT_PATHS,
    censor: "[REDACTED]",
  },
  formatters: {
    level(label) {
      return { level: label };
    },
  },
  base: {
    service: "printflow-api",
  },
});

export function getRequestLogger(context: {
  requestId: string;
  route?: string;
  shopId?: string;
  userId?: string;
}) {
  return serverLogger.child(context);
}
