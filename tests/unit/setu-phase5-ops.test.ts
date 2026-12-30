import { describe, expect, it } from "vitest";
import {
  buildCsvFromRows,
  computeSetuAnalyticsReport,
  escapeCsvCell,
  formatTokenDisplayCode,
  generateSetuBusinessSummaryPdf,
  getIstDateKey,
  isValidTokenTransition,
} from "@/lib/setu-analytics";
import {
  notificationLogCreateSchema,
  tokenActionSchema,
  tokenIssueSchema,
} from "@/lib/validation/setu";
import type {
  SetuApplication,
  SetuCustomer,
  SetuExpense,
  SetuReceipt,
  SetuToken,
} from "@/lib/types/setu";

describe("Setu Token State Machine & Helpers", () => {
  it("enforces valid walk-in token state transitions", () => {
    expect(isValidTokenTransition("WAITING", "CALLING")).toBe(true);
    expect(isValidTokenTransition("CALLING", "SERVING")).toBe(true);
    expect(isValidTokenTransition("SERVING", "COMPLETED")).toBe(true);
    expect(isValidTokenTransition("COMPLETED", "WAITING")).toBe(false);
    expect(isValidTokenTransition("CANCELLED", "CALLING")).toBe(false);
    expect(isValidTokenTransition("WAITING", "WAITING")).toBe(false);
  });

  it("formats priority vs regular display codes and IST date keys", () => {
    expect(formatTokenDisplayCode(4, false)).toBe("T-04");
    expect(formatTokenDisplayCode(12, true)).toBe("P-12");
    expect(getIstDateKey(new Date("2026-12-30T18:45:00.000Z"))).toBe("2026-12-31");
  });
});

describe("Setu Analytics Aggregation, CSV Injection Guard & PDF Report", () => {
  it("separates shop net revenue from government pass-through and computes profit", async () => {
    const nowIso = "2026-12-30T08:00:00.000Z";
    const customers: SetuCustomer[] = [
      {
        id: "cust_1",
        shopId: "center_001",
        name: "Suresh",
        phone: "9876543210",
        phoneNormalized: "9876543210",
        consentAccepted: true,
        isDeleted: false,
        createdBy: "u1",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    const applications: SetuApplication[] = [
      {
        id: "app_1",
        shopId: "center_001",
        applicationNumber: "SETU-2026-0001",
        customerId: "cust_1",
        customerName: "Suresh",
        customerPhone: "9876543210",
        serviceId: "gsvc_1",
        serviceName: "Income Certificate",
        serviceCategory: "INCOME_CERTIFICATE",
        status: "COMPLETED",
        documentChecklist: [],
        linkedDocIds: [],
        govFee: 34,
        serviceCharge: 66,
        printingCharge: 20,
        scanningCharge: 10,
        otherCharge: 0,
        totalAmount: 130,
        paidAmount: 130,
        balanceDue: 0,
        createdBy: "u1",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    const receipts: SetuReceipt[] = [
      {
        id: "rcp_1",
        shopId: "center_001",
        receiptNumber: "RCP-2026-0001",
        customerId: "cust_1",
        customerName: "Suresh",
        customerPhone: "9876543210",
        feeBreakdown: {
          govFee: 34,
          serviceCharge: 66,
          printingCharge: 20,
          scanningCharge: 10,
          otherCharge: 0,
        },
        totalAmount: 130,
        paidAmount: 130,
        refundedAmount: 0,
        balanceDue: 0,
        status: "PAID",
        issuedBy: "u1",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    const expenses: SetuExpense[] = [
      {
        id: "exp_1",
        shopId: "center_001",
        category: "PAPER",
        amount: 40,
        description: "Paper pack",
        date: "2026-12-30",
        recordedBy: "u1",
        createdAt: nowIso,
      },
    ];
    const todayTokens: SetuToken[] = [
      {
        id: "tok_1",
        shopId: "center_001",
        dateKey: "2026-12-30",
        tokenNumber: 1,
        displayCode: "T-01",
        customerName: "Suresh",
        serviceName: "Income Certificate",
        counterNumber: 1,
        status: "WAITING",
        priority: false,
        estimatedWaitMins: 5,
        createdBy: "u1",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    const report = computeSetuAnalyticsReport({
      customers,
      applications,
      receipts,
      expenses,
      todayTokens,
      range: "30D",
      nowMs: new Date("2026-12-30T10:00:00.000Z").getTime(),
    });

    expect(report.kpis.govFeePassThrough).toBe(34);
    expect(report.kpis.serviceRevenue).toBe(66);
    expect(report.kpis.printingRevenue).toBe(30);
    expect(report.kpis.shopNetRevenue).toBe(96);
    expect(report.kpis.totalExpenses).toBe(40);
    expect(report.kpis.estimatedNetProfit).toBe(56);
    expect(report.kpis.completionRatePercent).toBe(100);
    expect(report.kpis.waitingTokensToday).toBe(1);

    const pdfBytes = await generateSetuBusinessSummaryPdf({
      shopName: "Jitesh Setu Kendra",
      report,
    });
    expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe("%PDF-");
  });

  it("neutralizes spreadsheet formula injection cleanly in CSV exports", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe(`"'=CMD('calc')"`);
    expect(escapeCsvCell("+1234")).toBe(`"'+1234"`);
    expect(buildCsvFromRows(["Name", "Fee"], [["Ramesh", 100]])).toBe(
      '"Name","Fee"\r\n"Ramesh","100"'
    );
  });
});

describe("Phase 5 Zod Schemas & API Auth Guards", () => {
  it("validates token, call-next, and notification schemas", () => {
    expect(
      tokenIssueSchema.safeParse({
        shopId: "center_001",
        customerName: "Anita",
        serviceName: "Caste Certificate",
      }).success
    ).toBe(true);

    expect(
      tokenActionSchema.safeParse({
        action: "CALL_NEXT",
        shopId: "center_001",
        counterNumber: 1,
      }).success
    ).toBe(true);

    expect(
      notificationLogCreateSchema.safeParse({
        shopId: "center_001",
        customerName: "Anita",
        phone: "9876543210",
        template: "COMPLETED",
        messagePreview: "Certificate ready",
      }).success
    ).toBe(true);
  });

  it("rejects anonymous access across protected Phase 5 routes (401) and validates public endpoint query", async () => {
    const tokensRoute = await import("@/app/api/setu/tokens/route");
    const publicQueueRoute = await import("@/app/api/setu/tokens/public/route");
    const notifRoute = await import("@/app/api/setu/notifications/route");
    const reportsRoute = await import("@/app/api/setu/reports/route");

    const responses = await Promise.all([
      tokensRoute.GET(new Request("http://localhost:3000/api/setu/tokens?shopId=center_001")),
      tokensRoute.POST(
        new Request("http://localhost:3000/api/setu/tokens", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            customerName: "Anita",
            serviceName: "Caste Certificate",
          }),
        })
      ),
      tokensRoute.PATCH(
        new Request("http://localhost:3000/api/setu/tokens", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "CALL_NEXT",
            shopId: "center_001",
            counterNumber: 1,
          }),
        })
      ),
      notifRoute.GET(
        new Request("http://localhost:3000/api/setu/notifications?shopId=center_001")
      ),
      notifRoute.POST(
        new Request("http://localhost:3000/api/setu/notifications", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            customerName: "Anita",
            phone: "9876543210",
            template: "COMPLETED",
            messagePreview: "Ready",
          }),
        })
      ),
      reportsRoute.GET(
        new Request("http://localhost:3000/api/setu/reports?shopId=center_001&range=30D")
      ),
    ]);

    for (const r of responses) {
      expect(r.status).toBe(401);
    }

    const badPublic = await publicQueueRoute.GET(
      new Request("http://localhost:3000/api/setu/tokens/public")
    );
    expect(badPublic.status).toBe(400);
  });
});
