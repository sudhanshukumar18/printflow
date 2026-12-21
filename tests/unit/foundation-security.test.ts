import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  PERMISSIONS,
  hasPermission,
  assertPermission,
  maskAadhaarDisplay,
} from "@/lib/server/permissions";
import { validateFileMagicBytes } from "@/lib/server/validation/file-signature";
import { redactSensitiveText } from "@/lib/server/logger";
import {
  customerCreateSchema,
  billingPaymentSchema,
  expenseCreateSchema,
  shopMemberInviteSchema,
} from "@/lib/validation/setu";
import { verifyShopOwnership } from "@/lib/server/auth";
import { resolveShopMemberContext } from "@/lib/server/auth/tenant";
import { ForbiddenError, UnauthorizedError } from "@/lib/server/errors/app-error";

// Mock Clerk & Admin DB for deterministic route unit tests without live network
vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(async () => ({ userId: null })),
  currentUser: vi.fn(async () => null),
}));

vi.mock("@/lib/server/firebase-admin", () => ({
  getAdminDb: vi.fn(() => null),
  getAdminAuth: vi.fn(() => null),
  getAdminStorage: vi.fn(() => null),
  isFirebaseAdminConfigured: false,
}));

describe("RBAC Permission Matrix", () => {
  it("grants OWNER full access across staff, billing, and vault", () => {
    expect(hasPermission("OWNER", PERMISSIONS.STAFF_MANAGE)).toBe(true);
    expect(hasPermission("OWNER", PERMISSIONS.BILLING_REFUND)).toBe(true);
    expect(hasPermission("OWNER", PERMISSIONS.VAULT_DELETE)).toBe(true);
  });

  it("permits OPERATOR operational workflows while blocking financial/staff admin actions", () => {
    expect(hasPermission("OPERATOR", PERMISSIONS.CUSTOMER_WRITE)).toBe(true);
    expect(hasPermission("OPERATOR", PERMISSIONS.APPLICATION_WRITE)).toBe(true);
    expect(hasPermission("OPERATOR", PERMISSIONS.VAULT_UPLOAD)).toBe(true);
    expect(hasPermission("OPERATOR", PERMISSIONS.TOKEN_MANAGE)).toBe(true);

    expect(hasPermission("OPERATOR", PERMISSIONS.STAFF_MANAGE)).toBe(false);
    expect(hasPermission("OPERATOR", PERMISSIONS.BILLING_REFUND)).toBe(false);
    expect(hasPermission("OPERATOR", PERMISSIONS.EXPENSE_DELETE)).toBe(false);
    expect(() => assertPermission("OPERATOR", PERMISSIONS.STAFF_MANAGE)).toThrow(ForbiddenError);
  });

  it("permits ACCOUNTANT finance/reports while blocking Vault mutations and staff admin", () => {
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.BILLING_COLLECT)).toBe(true);
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.BILLING_REFUND)).toBe(true);
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.EXPENSE_WRITE)).toBe(true);
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.REPORT_EXPORT)).toBe(true);

    expect(hasPermission("ACCOUNTANT", PERMISSIONS.VAULT_UPLOAD)).toBe(false);
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.APPLICATION_STATUS_UPDATE)).toBe(false);
    expect(hasPermission("ACCOUNTANT", PERMISSIONS.STAFF_MANAGE)).toBe(false);
  });
});

describe("Tenant Isolation & Fail-Closed Auth", () => {
  it("fails closed in verifyShopOwnership when Admin DB is unavailable (never leaks center_001)", async () => {
    const allowedCenter001 = await verifyShopOwnership("user_random_123", "center_001", false);
    const allowedSubstring = await verifyShopOwnership("user_random", "center_user_random_999", false);
    expect(allowedCenter001).toBe(false);
    expect(allowedSubstring).toBe(false);
  });

  it("throws UnauthorizedError when resolveShopMemberContext receives null authCtx", async () => {
    await expect(
      resolveShopMemberContext({ authCtx: null, shopId: "shop_a" })
    ).rejects.toThrow(UnauthorizedError);
  });

  it("rejects unauthenticated GET/POST calls to /api/setu/members with 401", async () => {
    const { GET, POST } = await import("@/app/api/setu/members/route");
    const resGet = await GET(new Request("http://localhost:3000/api/setu/members?shopId=shop_a"));
    expect(resGet.status).toBe(401);

    const resPost = await POST(
      new Request("http://localhost:3000/api/setu/members", {
        method: "POST",
        body: JSON.stringify({
          shopId: "shop_a",
          email: "staff@example.com",
          name: "Staff One",
          role: "OPERATOR",
        }),
      })
    );
    expect(resPost.status).toBe(401);
  });

  it("rejects upload session when signing secret is unconfigured or extension is unsafe", async () => {
    const prevUploadSecret = process.env.UPLOAD_SIGNING_SECRET;
    const prevClerkSecret = process.env.CLERK_SECRET_KEY;
    delete process.env.UPLOAD_SIGNING_SECRET;
    delete process.env.CLERK_SECRET_KEY;

    const { POST } = await import("@/app/api/upload/session/route");
    const resMissingSecret = await POST(
      new Request("http://localhost:3000/api/upload/session", {
        method: "POST",
        body: JSON.stringify({
          fileName: "doc.pdf",
          fileSize: 1000,
          contentType: "application/pdf",
        }),
      })
    );
    expect(resMissingSecret.status).toBe(503);

    process.env.UPLOAD_SIGNING_SECRET = "unit_test_secret_value_123456";
    const resBadExt = await POST(
      new Request("http://localhost:3000/api/upload/session", {
        method: "POST",
        body: JSON.stringify({
          fileName: "malware.exe",
          fileSize: 1000,
          contentType: "application/pdf",
        }),
      })
    );
    expect(resBadExt.status).toBe(400);

    const resVaultNoAuth = await POST(
      new Request("http://localhost:3000/api/upload/session", {
        method: "POST",
        body: JSON.stringify({
          fileName: "aadhaar.pdf",
          fileSize: 1000,
          contentType: "application/pdf",
          scope: "VAULT",
          shopId: "shop_a",
        }),
      })
    );
    expect(resVaultNoAuth.status).toBe(401);

    process.env.UPLOAD_SIGNING_SECRET = prevUploadSecret;
    process.env.CLERK_SECRET_KEY = prevClerkSecret;
  });

  it("rejects /api/internal/jobs/maintenance without valid CRON_SECRET", async () => {
    const prevCron = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "super_secure_cron_secret";
    const { POST } = await import("@/app/api/internal/jobs/maintenance/route");

    const resWrong = await POST(
      new Request("http://localhost:3000/api/internal/jobs/maintenance", {
        method: "POST",
        headers: { authorization: "Bearer wrong_secret" },
      })
    );
    expect(resWrong.status).toBe(403);
    process.env.CRON_SECRET = prevCron;
  });
});

describe("File Signature & Aadhaar Privacy Guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("verifies magic bytes cleanly and blocks disguised binaries", () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // MZ executable header

    expect(validateFileMagicBytes(pdfBytes).detectedKind).toBe("PDF");
    expect(validateFileMagicBytes(pngBytes).detectedKind).toBe("PNG");
    expect(validateFileMagicBytes(exeBytes).valid).toBe(false);
    expect(
      validateFileMagicBytes(pdfBytes, { allowedKinds: ["JPEG", "PNG"] }).valid
    ).toBe(false);
  });

  it("masks Aadhaar digits and redacts 12-digit numbers in logs", () => {
    expect(maskAadhaarDisplay("1234 5678 9012")).toBe("XXXX-XXXX-9012");
    expect(redactSensitiveText("Customer ID 4455 6677 8899 uploaded")).toBe(
      "Customer ID XXXX-XXXX-8899 uploaded"
    );
  });

  it("validates Zod schemas cleanly and rejects full 12-digit Aadhaar input", () => {
    const badCustomer = customerCreateSchema.safeParse({
      shopId: "shop_1",
      name: "Jitesh",
      phone: "9876543210",
      aadhaarLast4: "123456789012",
    });
    expect(badCustomer.success).toBe(false);

    const goodCustomer = customerCreateSchema.safeParse({
      shopId: "shop_1",
      name: "Jitesh",
      phone: "+91 98765-43210",
      aadhaarLast4: "9012",
      consentAccepted: true,
    });
    expect(goodCustomer.success).toBe(true);

    expect(
      shopMemberInviteSchema.safeParse({
        shopId: "shop_1",
        email: "OP@EXAMPLE.COM",
        name: "Ramesh",
        role: "OPERATOR",
      }).success
    ).toBe(true);

    expect(
      billingPaymentSchema.safeParse({
        shopId: "shop_1",
        idempotencyKey: "pay_req_12345678",
        customerId: "cust_1",
        amount: 170,
        method: "UPI",
      }).success
    ).toBe(true);

    expect(
      expenseCreateSchema.safeParse({
        shopId: "shop_1",
        category: "PAPER",
        amount: 450,
        description: "A4 75 GSM Ream",
        date: "2026-12-20",
      }).success
    ).toBe(true);
  });
});
