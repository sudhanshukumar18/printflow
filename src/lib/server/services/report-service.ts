import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import { ServiceUnavailableError } from "../errors/app-error";
import { computeSetuAnalyticsReport, getIstDateKey } from "@/lib/setu-analytics";
import type {
  SetuAnalyticsReport,
  SetuApplication,
  SetuCustomer,
  SetuExpense,
  SetuReceipt,
  SetuReportRange,
  SetuToken,
} from "@/lib/types/setu";

export async function generateShopSetuReport(params: {
  shopId: string;
  range: SetuReportRange;
}): Promise<{
  report: SetuAnalyticsReport;
  exportRows: {
    applications: SetuApplication[];
    receipts: SetuReceipt[];
    expenses: SetuExpense[];
  };
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const todayKey = getIstDateKey();

  const [customers, applications, receipts, expenses, todayTokens] = await Promise.all([
    queryShopCollectionWithFallback<SetuCustomer>({
      db,
      collectionName: "customers",
      shopId: params.shopId,
      limit: 250,
      fallbackLimit: 400,
      indexedQuery: () =>
        db
          .collection("customers")
          .where("shopId", "==", params.shopId)
          .where("isDeleted", "==", false)
          .orderBy("updatedAt", "desc")
          .limit(250),
      fallbackFilter: (c) => c.isDeleted !== true,
      fallbackSort: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
    }),
    queryShopCollectionWithFallback<SetuApplication>({
      db,
      collectionName: "applications",
      shopId: params.shopId,
      limit: 250,
      fallbackLimit: 400,
      indexedQuery: () =>
        db
          .collection("applications")
          .where("shopId", "==", params.shopId)
          .orderBy("updatedAt", "desc")
          .limit(250),
      fallbackSort: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
    }),
    queryShopCollectionWithFallback<SetuReceipt>({
      db,
      collectionName: "receipts",
      shopId: params.shopId,
      limit: 250,
      fallbackLimit: 400,
      indexedQuery: () =>
        db
          .collection("receipts")
          .where("shopId", "==", params.shopId)
          .orderBy("createdAt", "desc")
          .limit(250),
      fallbackSort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
    }),
    queryShopCollectionWithFallback<SetuExpense>({
      db,
      collectionName: "expenses",
      shopId: params.shopId,
      limit: 250,
      fallbackLimit: 400,
      indexedQuery: () =>
        db
          .collection("expenses")
          .where("shopId", "==", params.shopId)
          .orderBy("date", "desc")
          .limit(250),
      fallbackSort: (a, b) => (b.date || "").localeCompare(a.date || ""),
    }),
    queryShopCollectionWithFallback<SetuToken>({
      db,
      collectionName: "tokens",
      shopId: params.shopId,
      limit: 100,
      fallbackLimit: 250,
      indexedQuery: () =>
        db
          .collection("tokens")
          .where("shopId", "==", params.shopId)
          .where("dateKey", "==", todayKey)
          .orderBy("tokenNumber", "asc")
          .limit(100),
      fallbackFilter: (t) => t.dateKey === todayKey,
      fallbackSort: (a, b) => a.tokenNumber - b.tokenNumber,
    }),
  ]);

  const report = computeSetuAnalyticsReport({
    customers,
    applications,
    receipts,
    expenses,
    todayTokens,
    range: params.range,
  });

  return {
    report,
    exportRows: {
      applications,
      receipts,
      expenses,
    },
  };
}
