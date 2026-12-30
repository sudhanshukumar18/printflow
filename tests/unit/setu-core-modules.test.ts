import { describe, expect, it } from "vitest";
import {
  buildSetuWhatsAppUrl,
  calculateSetuFeeBreakdown,
  canSafelyDeleteCustomer,
  DEFAULT_SETU_SERVICE_CATALOG,
  isValidApplicationTransition,
  reconcileReceiptStatus,
} from "@/lib/setu-logic";
import {
  applicationCreateSchema,
  billingPaymentSchema,
  customerCreateSchema,
  receiptCreateSchema,
  vaultMetadataSchema,
} from "@/lib/validation/setu";

describe("Setu Application Status State Machine", () => {
  it("allows valid application progression", () => {
    expect(isValidApplicationTransition("DRAFT", "DOCUMENTS_PENDING")).toBe(true);
    expect(isValidApplicationTransition("DOCUMENTS_PENDING", "READY_TO_SUBMIT")).toBe(true);
    expect(isValidApplicationTransition("READY_TO_SUBMIT", "SUBMITTED")).toBe(true);
    expect(isValidApplicationTransition("SUBMITTED", "UNDER_PROCESSING")).toBe(true);
    expect(isValidApplicationTransition("UNDER_PROCESSING", "APPROVED")).toBe(true);
    expect(isValidApplicationTransition("APPROVED", "COMPLETED")).toBe(true);
  });

  it("blocks invalid status jumps and terminal transitions", () => {
    expect(isValidApplicationTransition("DRAFT", "COMPLETED")).toBe(false);
    expect(isValidApplicationTransition("SUBMITTED", "COMPLETED")).toBe(false);
    expect(isValidApplicationTransition("COMPLETED", "DRAFT")).toBe(false);
    expect(isValidApplicationTransition("CANCELLED", "SUBMITTED")).toBe(false);
    expect(isValidApplicationTransition("APPROVED", "APPROVED")).toBe(false);
  });
});

describe("Setu Billing, Reconciliation & Customer Safeguards", () => {
  it("separates government pass-through fees from shop net revenue", () => {
    const breakdown = calculateSetuFeeBreakdown({
      govFee: 100,
      serviceCharge: 50,
      printingCharge: 20,
      scanningCharge: 10,
      otherCharge: 5,
    });
    expect(breakdown.shopRevenue).toBe(85);
    expect(breakdown.totalAmount).toBe(185);
  });

  it("reconciles unpaid, partial, paid, and refunded receipts accurately", () => {
    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 0, refundedAmount: 0 })
    ).toEqual({ netCollected: 0, balanceDue: 170, status: "UNPAID" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 100, refundedAmount: 0 })
    ).toEqual({ netCollected: 100, balanceDue: 70, status: "PARTIAL" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 170, refundedAmount: 0 })
    ).toEqual({ netCollected: 170, balanceDue: 0, status: "PAID" });

    expect(
      reconcileReceiptStatus({ totalAmount: 170, paidAmount: 100, refundedAmount: 100 })
    ).toEqual({ netCollected: 0, balanceDue: 170, status: "REFUNDED" });
  });

  it("prevents customer deletion when active applications remain", () => {
    expect(canSafelyDeleteCustomer(0)).toBe(true);
    expect(canSafelyDeleteCustomer(1)).toBe(false);
  });

  it("builds valid Indian click-to-WhatsApp notification links", () => {
    const url = buildSetuWhatsAppUrl({
      phone: "9876543210",
      shopName: "Jitesh Setu",
      customerName: "Suresh",
      serviceName: "Income Certificate",
      applicationNumber: "SETU-2026-0001",
      template: "COMPLETED",
    });
    expect(url).toContain("https://wa.me/919876543210?text=");
    expect(url).toContain("Income%20Certificate");
  });

  it("ships complete default Indian Setu catalog categories", () => {
    expect(DEFAULT_SETU_SERVICE_CATALOG.length).toBeGreaterThanOrEqual(11);
  });
});

describe("Setu Phase 3 Zod Validation Schemas", () => {
  it("enforces explicit citizen consent in vault metadata", () => {
    expect(
      vaultMetadataSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        category: "AADHAAR",
        label: "Aadhaar Front",
        consentAccepted: false,
      }).success
    ).toBe(false);

    expect(
      vaultMetadataSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        category: "AADHAAR",
        label: "Aadhaar Front",
        consentAccepted: true,
        retentionDays: 60,
      }).success
    ).toBe(true);
  });

  it("requires idempotency key on billing transactions and rejects malformed Aadhaar", () => {
    expect(
      billingPaymentSchema.safeParse({
        shopId: "center_001",
        receiptId: "rcp_1",
        customerId: "cust_1",
        idempotencyKey: "short",
        amount: 50,
        method: "CASH",
      }).success
    ).toBe(false);

    expect(
      customerCreateSchema.safeParse({
        shopId: "center_001",
        name: "Test Citizen",
        phone: "9876543210",
        aadhaarLast4: "123456789012",
      }).success
    ).toBe(false);

    expect(
      applicationCreateSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        serviceId: "gsvc_1",
      }).success
    ).toBe(true);

    expect(
      receiptCreateSchema.safeParse({
        shopId: "center_001",
        customerId: "cust_1",
        govFee: 34,
        serviceCharge: 66,
      }).success
    ).toBe(true);
  });
});

describe("Setu Core API Routes Reject Unauthenticated Callers", () => {
  it("rejects anonymous access across all Setu Phase 3 endpoints (401)", async () => {
    const customersRoute = await import("@/app/api/setu/customers/route");
    const servicesRoute = await import("@/app/api/setu/services/route");
    const applicationsRoute = await import("@/app/api/setu/applications/route");
    const appStatusRoute = await import("@/app/api/setu/applications/status/route");
    const vaultRoute = await import("@/app/api/setu/vault/route");
    const vaultViewRoute = await import("@/app/api/setu/vault/[docId]/view/route");
    const billingRoute = await import("@/app/api/setu/billing/route");
    const txRoute = await import("@/app/api/setu/billing/transactions/route");
    const expensesRoute = await import("@/app/api/setu/expenses/route");

    const jsonPost = (url: string, payload: Record<string, unknown>) =>
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

    const jsonPatch = (url: string, payload: Record<string, unknown>) =>
      new Request(url, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

    const vaultFormData = new FormData();
    vaultFormData.set("shopId", "center_001");
    vaultFormData.set("customerId", "cust_1");
    vaultFormData.set("category", "AADHAAR");
    vaultFormData.set("label", "Aadhaar Front");
    vaultFormData.set("consentAccepted", "true");
    vaultFormData.set("retentionDays", "60");
    vaultFormData.set(
      "file",
      new File([new TextEncoder().encode("%PDF-1.4\n")], "aadhaar.pdf", {
        type: "application/pdf",
      })
    );

    const responses = await Promise.all([
      customersRoute.GET(new Request("http://localhost:3000/api/setu/customers?shopId=center_001")),
      customersRoute.POST(
        jsonPost("http://localhost:3000/api/setu/customers", {
          shopId: "center_001",
          name: "Ramesh Patil",
          phone: "9876543210",
          consentAccepted: true,
        })
      ),
      customersRoute.PATCH(
        jsonPatch("http://localhost:3000/api/setu/customers", {
          shopId: "center_001",
          customerId: "cust_1",
          name: "Ramesh Patil",
        })
      ),
      customersRoute.DELETE(
        new Request("http://localhost:3000/api/setu/customers?shopId=center_001&customerId=cust_1", {
          method: "DELETE",
        })
      ),
      servicesRoute.GET(new Request("http://localhost:3000/api/setu/services?shopId=center_001")),
      servicesRoute.POST(
        jsonPost("http://localhost:3000/api/setu/services", {
          action: "SEED_DEFAULTS",
          shopId: "center_001",
        })
      ),
      servicesRoute.PATCH(
        jsonPatch("http://localhost:3000/api/setu/services", {
          shopId: "center_001",
          serviceId: "gsvc_1",
          active: true,
        })
      ),
      applicationsRoute.GET(
        new Request("http://localhost:3000/api/setu/applications?shopId=center_001")
      ),
      applicationsRoute.POST(
        jsonPost("http://localhost:3000/api/setu/applications", {
          shopId: "center_001",
          customerId: "cust_1",
          serviceId: "gsvc_1",
        })
      ),
      applicationsRoute.PATCH(
        jsonPatch("http://localhost:3000/api/setu/applications", {
          shopId: "center_001",
          applicationId: "app_1",
          operatorNotes: "Verified scan",
        })
      ),
      appStatusRoute.POST(
        jsonPost("http://localhost:3000/api/setu/applications/status", {
          shopId: "center_001",
          applicationId: "app_1",
          toStatus: "SUBMITTED",
        })
      ),
      vaultRoute.GET(new Request("http://localhost:3000/api/setu/vault?shopId=center_001")),
      vaultRoute.POST(
        new Request("http://localhost:3000/api/setu/vault", {
          method: "POST",
          body: vaultFormData,
        })
      ),
      vaultRoute.DELETE(
        new Request("http://localhost:3000/api/setu/vault?shopId=center_001&docId=vdoc_1", {
          method: "DELETE",
        })
      ),
      vaultViewRoute.GET(
        new Request("http://localhost:3000/api/setu/vault/vdoc_1/view?shopId=center_001"),
        { params: Promise.resolve({ docId: "vdoc_1" }) }
      ),
      billingRoute.GET(new Request("http://localhost:3000/api/setu/billing?shopId=center_001")),
      billingRoute.POST(
        jsonPost("http://localhost:3000/api/setu/billing", {
          shopId: "center_001",
          customerId: "cust_1",
          govFee: 34,
          serviceCharge: 66,
        })
      ),
      txRoute.POST(
        jsonPost("http://localhost:3000/api/setu/billing/transactions", {
          shopId: "center_001",
          receiptId: "rcp_1",
          customerId: "cust_1",
          idempotencyKey: "key_12345678",
          amount: 50,
          method: "CASH",
        })
      ),
      expensesRoute.GET(new Request("http://localhost:3000/api/setu/expenses?shopId=center_001")),
      expensesRoute.POST(
        jsonPost("http://localhost:3000/api/setu/expenses", {
          shopId: "center_001",
          category: "PAPER",
          amount: 500,
          description: "A4 paper bundle",
          date: "2026-12-30",
        })
      ),
      expensesRoute.DELETE(
        new Request("http://localhost:3000/api/setu/expenses?shopId=center_001&expenseId=exp_1", {
          method: "DELETE",
        })
      ),
    ]);

    for (const r of responses) {
      expect(r.status).toBe(401);
    }
  });
});

describe("Firestore Missing-Index Fallback & Dependency Error Handling", () => {
  it("falls back to single-field shopId scan when composite index throws code 9", async () => {
    const {
      isFirestoreMissingIndexError,
      queryShopCollectionWithFallback,
    } = await import("@/lib/server/repositories/firestore-query");

    expect(
      isFirestoreMissingIndexError(
        Object.assign(new Error("9 FAILED_PRECONDITION: The query requires an index"), { code: 9 })
      )
    ).toBe(true);
    expect(isFirestoreMissingIndexError(new Error("Some unrelated crash"))).toBe(false);

    const mockDocs = [
      { id: "c1", data: () => ({ shopId: "s1", name: "Old", isDeleted: false, updatedAt: "2026-01-01" }) },
      { id: "c2", data: () => ({ shopId: "s1", name: "Deleted", isDeleted: true, updatedAt: "2026-02-01" }) },
      { id: "c3", data: () => ({ shopId: "s1", name: "New", isDeleted: false, updatedAt: "2026-03-01" }) },
    ];

    const fakeDb = {
      collection: () => ({
        where: () => ({
          limit: () => ({
            get: async () => ({ docs: mockDocs }),
          }),
        }),
      }),
    } as unknown as import("firebase-admin/firestore").Firestore;

    const results = await queryShopCollectionWithFallback<{
      id: string;
      name: string;
      isDeleted: boolean;
      updatedAt: string;
    }>({
      db: fakeDb,
      collectionName: "customers",
      shopId: "s1",
      limit: 10,
      indexedQuery: () =>
        ({
          get: async () => {
            throw Object.assign(new Error("FAILED_PRECONDITION: The query requires an index"), {
              code: 9,
            });
          },
        }) as unknown as import("firebase-admin/firestore").Query,
      fallbackFilter: (c) => c.isDeleted !== true,
      fallbackSort: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    });

    expect(results.map((r) => r.name)).toEqual(["New", "Old"]);
  });

  it("maps Firebase Admin credential & availability errors to structured 503 responses", async () => {
    const { toErrorResponse } = await import("@/lib/server/errors/app-error");

    const authErrRes = toErrorResponse(
      Object.assign(new Error("16 UNAUTHENTICATED: invalid grant"), { code: 16 }),
      "req_test_auth"
    );
    expect(authErrRes.status).toBe(503);
    const authJson = (await authErrRes.json()) as { errorCode: string };
    expect(authJson.errorCode).toBe("FIREBASE_ADMIN_AUTH_ERROR");

    const unavailRes = toErrorResponse(
      Object.assign(new Error("14 UNAVAILABLE: DNS lookup failed"), { code: 14 }),
      "req_test_unavail"
    );
    expect(unavailRes.status).toBe(503);
    const unavailJson = (await unavailRes.json()) as { errorCode: string };
    expect(unavailJson.errorCode).toBe("FIRESTORE_UNAVAILABLE");
  });
});
