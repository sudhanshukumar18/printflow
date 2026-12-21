import { test, expect } from "@playwright/test";

test.describe("PrintFlow Setu Foundation Smoke & Security Boundaries", () => {
  test("Protected Setu and admin API routes reject unauthenticated callers", async ({ request }) => {
    const membersRes = await request.get("/api/setu/members?shopId=center_001");
    expect(membersRes.status()).toBe(401);

    const migrateRes = await request.post("/api/admin/migrate-shop-members", {
      data: { mode: "dry-run" },
    });
    expect(migrateRes.status()).toBe(401);

    const vaultUploadRes = await request.post("/api/upload/session", {
      data: {
        fileName: "aadhaar.pdf",
        fileSize: 1024,
        contentType: "application/pdf",
        scope: "VAULT",
        shopId: "center_001",
      },
    });
    expect([401, 503]).toContain(vaultUploadRes.status());
  });

  test("Customer storefront route renders store header", async ({ page }) => {
    await page.goto("/?store=quickprint");
    await expect(page.getByText("PrintFlow")).toBeVisible();
  });
});
