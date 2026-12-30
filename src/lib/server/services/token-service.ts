import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../errors/app-error";
import {
  formatTokenDisplayCode,
  getIstDateKey,
  isValidTokenTransition,
} from "@/lib/setu-analytics";
import { slugify } from "@/lib/multi-shop";
import type {
  PublicQueueBoardData,
  SetuToken,
  SetuTokenStatus,
} from "@/lib/types/setu";
import type { TokenIssueInput } from "@/lib/validation/setu";

function sortTokensForDesk(tokens: SetuToken[]): SetuToken[] {
  const rank: Record<SetuTokenStatus, number> = {
    CALLING: 0,
    SERVING: 1,
    WAITING: 2,
    COMPLETED: 3,
    CANCELLED: 4,
  };
  return [...tokens].sort((a, b) => {
    const r = rank[a.status] - rank[b.status];
    if (r !== 0) return r;
    if (a.status === "WAITING" && a.priority !== b.priority) {
      return a.priority ? -1 : 1;
    }
    return a.tokenNumber - b.tokenNumber;
  });
}

export async function listTokensForDay(params: {
  shopId: string;
  dateKey?: string;
}): Promise<SetuToken[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const dateKey = params.dateKey || getIstDateKey();
  const tokens = await queryShopCollectionWithFallback<SetuToken>({
    db,
    collectionName: "tokens",
    shopId: params.shopId,
    limit: 150,
    fallbackLimit: 300,
    indexedQuery: () =>
      db
        .collection("tokens")
        .where("shopId", "==", params.shopId)
        .where("dateKey", "==", dateKey)
        .orderBy("tokenNumber", "asc")
        .limit(150),
    fallbackFilter: (t) => t.dateKey === dateKey,
    fallbackSort: (a, b) => a.tokenNumber - b.tokenNumber,
  });

  return sortTokensForDesk(tokens);
}

export async function issueSetuToken(params: {
  shopId: string;
  input: TokenIssueInput;
  actorId: string;
}): Promise<SetuToken> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const dateKey = getIstDateKey();
  const counterRef = db.collection("counters").doc(`tok_${params.shopId}_${dateKey}`);
  const tokenId = `tok_${dateKey.replace(/-/g, "")}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const now = new Date().toISOString();

  // Check current waiting length for wait-time estimate
  const waitingList = await queryShopCollectionWithFallback<SetuToken>({
    db,
    collectionName: "tokens",
    shopId: params.shopId,
    limit: 60,
    fallbackLimit: 250,
    indexedQuery: () =>
      db
        .collection("tokens")
        .where("shopId", "==", params.shopId)
        .where("dateKey", "==", dateKey)
        .where("status", "==", "WAITING")
        .orderBy("tokenNumber", "asc")
        .limit(60),
    fallbackFilter: (t) => t.dateKey === dateKey && t.status === "WAITING",
    fallbackSort: (a, b) => a.tokenNumber - b.tokenNumber,
  });

  const estimatedWaitMins = params.input.priority
    ? Math.max(2, Math.min(10, waitingList.length * 2))
    : Math.max(5, (waitingList.length + 1) * 5);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const currentSeq = snap.exists ? ((snap.data() as { seq?: number }).seq ?? 0) : 0;
    const nextSeq = currentSeq + 1;

    tx.set(
      counterRef,
      {
        id: counterRef.id,
        shopId: params.shopId,
        dateKey,
        seq: nextSeq,
        updatedAt: now,
      },
      { merge: true }
    );

    const token: SetuToken = {
      id: tokenId,
      shopId: params.shopId,
      dateKey,
      tokenNumber: nextSeq,
      displayCode: formatTokenDisplayCode(nextSeq, params.input.priority),
      customerName: params.input.customerName.trim(),
      customerPhone: params.input.customerPhone?.trim() || undefined,
      serviceName: params.input.serviceName.trim(),
      counterNumber: params.input.counterNumber,
      status: "WAITING",
      priority: params.input.priority,
      estimatedWaitMins,
      calledAt: null,
      completedAt: null,
      createdBy: params.actorId,
      createdAt: now,
      updatedAt: now,
    };

    tx.set(db.collection("tokens").doc(tokenId), token);
    return token;
  });
}

export async function callNextWaitingToken(params: {
  shopId: string;
  counterNumber: number;
}): Promise<{ calledToken: SetuToken | null; completedPreviousId: string | null }> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const dateKey = getIstDateKey();
  const todayTokens = await listTokensForDay({ shopId: params.shopId, dateKey });

  const currentlyOnCounter = todayTokens.find(
    (t) =>
      t.counterNumber === params.counterNumber &&
      (t.status === "CALLING" || t.status === "SERVING")
  );
  const waitingQueue = todayTokens
    .filter((t) => t.status === "WAITING")
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority ? -1 : 1;
      return a.tokenNumber - b.tokenNumber;
    });

  const nextToken = waitingQueue[0] || null;
  if (!nextToken && !currentlyOnCounter) {
    return { calledToken: null, completedPreviousId: null };
  }

  const now = new Date().toISOString();
  return await db.runTransaction(async (tx) => {
    let completedPreviousId: string | null = null;
    if (currentlyOnCounter) {
      const prevRef = db.collection("tokens").doc(currentlyOnCounter.id);
      const prevSnap = await tx.get(prevRef);
      if (prevSnap.exists) {
        const prevData = prevSnap.data() as SetuToken;
        if (prevData.status === "CALLING" || prevData.status === "SERVING") {
          tx.update(prevRef, {
            status: "COMPLETED",
            completedAt: now,
            updatedAt: now,
          });
          completedPreviousId = prevRef.id;
        }
      }
    }

    let calledToken: SetuToken | null = null;
    if (nextToken) {
      const nextRef = db.collection("tokens").doc(nextToken.id);
      const nextSnap = await tx.get(nextRef);
      if (nextSnap.exists) {
        const live = { ...(nextSnap.data() as SetuToken), id: nextSnap.id };
        if (live.status !== "WAITING") {
          throw new ConflictError("Next token was just claimed by another counter");
        }
        calledToken = {
          ...live,
          status: "CALLING",
          counterNumber: params.counterNumber,
          calledAt: now,
          updatedAt: now,
        };
        tx.set(nextRef, calledToken, { merge: true });
      }
    }

    return { calledToken, completedPreviousId };
  });
}

export async function updateSetuTokenStatus(params: {
  shopId: string;
  tokenId: string;
  status: SetuTokenStatus;
  counterNumber?: number;
}): Promise<SetuToken> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const ref = db.collection("tokens").doc(params.tokenId);
  const now = new Date().toISOString();

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new NotFoundError("Token not found");
    }
    const existing = { ...(snap.data() as SetuToken), id: snap.id };
    if (existing.shopId !== params.shopId) {
      throw new NotFoundError("Token not found");
    }

    if (!isValidTokenTransition(existing.status, params.status)) {
      throw new ValidationError(
        `Cannot transition token from ${existing.status} to ${params.status}`
      );
    }

    const updated: SetuToken = {
      ...existing,
      status: params.status,
      ...(params.counterNumber ? { counterNumber: params.counterNumber } : {}),
      calledAt:
        params.status === "CALLING" || params.status === "SERVING"
          ? existing.calledAt || now
          : existing.calledAt || null,
      completedAt:
        params.status === "COMPLETED" ? existing.completedAt || now : existing.completedAt || null,
      updatedAt: now,
    };

    tx.set(ref, updated, { merge: true });
    return updated;
  });
}

/**
 * Public TV / lobby queue display board reader.
 * Strictly strips all customer phone numbers and PII — only token display codes, service names,
 * and counter numbers leave the server.
 */
export async function getPublicShopQueueBoard(
  slugOrShopId: string
): Promise<PublicQueueBoardData | null> {
  const db = getAdminDb();
  if (!db) return null;

  const cleanSlug = slugify(slugOrShopId);
  const shopsSnap = await db.collection("shops").limit(100).get();
  const matchedShopDoc = shopsSnap.docs.find((d) => {
    const s = d.data() as { slug?: string; name?: string };
    return (
      d.id === slugOrShopId ||
      (s.slug && slugify(s.slug) === cleanSlug) ||
      (s.name && slugify(s.name) === cleanSlug)
    );
  });

  if (!matchedShopDoc) {
    return null;
  }

  const shopId = matchedShopDoc.id;
  const shopData = matchedShopDoc.data() as { name?: string; slug?: string };
  const dateKey = getIstDateKey();

  const tokens = await listTokensForDay({ shopId, dateKey });

  const countersServing = tokens
    .filter(
      (t): t is SetuToken & { status: "CALLING" | "SERVING" } =>
        t.status === "CALLING" || t.status === "SERVING"
    )
    .map((t) => ({
      counterNumber: t.counterNumber,
      displayCode: t.displayCode,
      serviceName: t.serviceName,
      status: t.status,
    }));

  const waitingTokens = tokens.filter((t) => t.status === "WAITING");
  const waitingList = waitingTokens.slice(0, 12).map((t) => ({
    displayCode: t.displayCode,
    serviceName: t.serviceName,
    priority: t.priority,
    estimatedWaitMins: t.estimatedWaitMins,
  }));

  const completedToday = tokens.filter((t) => t.status === "COMPLETED").length;

  return {
    shopName: shopData.name || "Setu Kendra",
    shopSlug: slugify(shopData.slug || shopData.name || shopId),
    dateKey,
    countersServing,
    waitingList,
    stats: {
      waitingCount: waitingTokens.length,
      servingCount: countersServing.length,
      completedToday,
    },
    updatedAt: new Date().toISOString(),
  };
}
