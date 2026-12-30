import type { Firestore, Query } from "firebase-admin/firestore";
import { serverLogger } from "../logger";

export function isFirestoreMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; details?: unknown; message?: unknown };
  const code = rec.code;
  const msg = `${String(rec.message || "")} ${String(rec.details || "")}`.toLowerCase();
  return (
    code === 9 ||
    code === "failed-precondition" ||
    msg.includes("failed_precondition") ||
    msg.includes("requires an index") ||
    msg.includes("composite index")
  );
}

/**
 * Executes a composite-indexed Firestore query inside a shop boundary, and
 * automatically falls back to a single-field `where("shopId", "==", shopId)`
 * scan + in-memory filter/sort whenever composite indexes are missing or still building.
 */
export async function queryShopCollectionWithFallback<T>(params: {
  db: Firestore;
  collectionName: string;
  shopId: string;
  indexedQuery: () => Query;
  fallbackLimit?: number;
  fallbackFilter?: (item: T) => boolean;
  fallbackSort?: (a: T, b: T) => number;
  limit?: number;
}): Promise<T[]> {
  try {
    const snap = await params.indexedQuery().get();
    return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
  } catch (err) {
    if (!isFirestoreMissingIndexError(err)) {
      throw err;
    }

    serverLogger.warn(
      { collection: params.collectionName, shopId: params.shopId },
      "Firestore composite index missing or building; using single-field shopId fallback"
    );

    const cap = Math.min(Math.max(params.fallbackLimit ?? 250, 1), 500);
    const snap = await params.db
      .collection(params.collectionName)
      .where("shopId", "==", params.shopId)
      .limit(cap)
      .get();

    let items = snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
    if (params.fallbackFilter) {
      items = items.filter(params.fallbackFilter);
    }
    if (params.fallbackSort) {
      items.sort(params.fallbackSort);
    }
    if (params.limit && params.limit > 0) {
      items = items.slice(0, params.limit);
    }
    return items;
  }
}
