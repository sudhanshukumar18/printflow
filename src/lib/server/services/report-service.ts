import { getAdminDb } from "../firebase-admin";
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

  const [custSnap, appSnap, rcpSnap, expSnap, tokSnap] = await Promise.all([
    db
      .collection("customers")
      .where("shopId", "==", params.shopId)
      .where("isDeleted", "==", false)
      .orderBy("updatedAt", "desc")
      .limit(250)
      .get(),
    db
      .collection("applications")
      .where("shopId", "==", params.shopId)
      .orderBy("updatedAt", "desc")
      .limit(250)
      .get(),
    db
      .collection("receipts")
      .where("shopId", "==", params.shopId)
      .orderBy("createdAt", "desc")
      .limit(250)
      .get(),
    db
      .collection("expenses")
      .where("shopId", "==", params.shopId)
      .orderBy("date", "desc")
      .limit(250)
      .get(),
    db
      .collection("tokens")
      .where("shopId", "==", params.shopId)
      .where("dateKey", "==", todayKey)
      .orderBy("tokenNumber", "asc")
      .limit(100)
      .get(),
  ]);

  const customers = custSnap.docs.map((d) => ({ ...(d.data() as SetuCustomer), id: d.id }));
  const applications = appSnap.docs.map((d) => ({ ...(d.data() as SetuApplication), id: d.id }));
  const receipts = rcpSnap.docs.map((d) => ({ ...(d.data() as SetuReceipt), id: d.id }));
  const expenses = expSnap.docs.map((d) => ({ ...(d.data() as SetuExpense), id: d.id }));
  const todayTokens = tokSnap.docs.map((d) => ({ ...(d.data() as SetuToken), id: d.id }));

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
