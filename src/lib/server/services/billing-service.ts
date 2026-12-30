import crypto from "crypto";
import { getAdminDb } from "../firebase-admin";
import { queryShopCollectionWithFallback } from "../repositories/firestore-query";
import {
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "../errors/app-error";
import {
  calculateSetuFeeBreakdown,
  reconcileReceiptStatus,
  roundCurrency,
} from "@/lib/setu-logic";
import { getCustomerById } from "../repositories/customer-repo";
import type {
  SetuApplication,
  SetuExpense,
  SetuReceipt,
  SetuTransaction,
} from "@/lib/types/setu";
import type {
  BillingPaymentInput,
  ExpenseCreateInput,
  ReceiptCreateInput,
} from "@/lib/validation/setu";

export async function listShopReceipts(params: {
  shopId: string;
  customerId?: string;
  limit?: number;
}): Promise<SetuReceipt[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  let list = await queryShopCollectionWithFallback<SetuReceipt>({
    db,
    collectionName: "receipts",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () =>
      db
        .collection("receipts")
        .where("shopId", "==", params.shopId)
        .orderBy("createdAt", "desc")
        .limit(cap),
    fallbackSort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
  });

  if (params.customerId) {
    list = list.filter((r) => r.customerId === params.customerId);
  }
  return list;
}

export async function listShopTransactions(params: {
  shopId: string;
  receiptId?: string;
  limit?: number;
}): Promise<SetuTransaction[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  let list = await queryShopCollectionWithFallback<SetuTransaction>({
    db,
    collectionName: "transactions",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () =>
      db
        .collection("transactions")
        .where("shopId", "==", params.shopId)
        .orderBy("createdAt", "desc")
        .limit(cap),
    fallbackSort: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
  });

  if (params.receiptId) {
    list = list.filter((t) => t.receiptId === params.receiptId);
  }
  return list;
}

export async function createSetuReceipt(params: {
  shopId: string;
  input: ReceiptCreateInput;
  actorId: string;
}): Promise<{
  receipt: SetuReceipt;
  initialTransaction?: SetuTransaction;
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const customer = await getCustomerById(params.shopId, params.input.customerId);

  let applicationDoc: SetuApplication | null = null;
  if (params.input.applicationId) {
    const appSnap = await db
      .collection("applications")
      .doc(params.input.applicationId)
      .get();
    if (!appSnap.exists) {
      throw new NotFoundError("Linked application not found");
    }
    const appData = { ...(appSnap.data() as SetuApplication), id: appSnap.id };
    if (appData.shopId !== params.shopId) {
      throw new NotFoundError("Linked application not found");
    }
    applicationDoc = appData;
  }

  const fees = calculateSetuFeeBreakdown({
    govFee: params.input.govFee,
    serviceCharge: params.input.serviceCharge,
    printingCharge: params.input.printingCharge,
    scanningCharge: params.input.scanningCharge,
    otherCharge: params.input.otherCharge,
  });

  if (fees.totalAmount <= 0) {
    throw new ValidationError("Receipt total amount must be greater than zero");
  }

  const initialPayAmount = params.input.initialPayment
    ? roundCurrency(params.input.initialPayment.amount)
    : 0;

  if (initialPayAmount > fees.totalAmount) {
    throw new ValidationError("Initial payment cannot exceed total receipt amount");
  }

  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  const counterRef = db.collection("counters").doc(`rcp_${params.shopId}_${year}`);
  const receiptId = `rcp_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  return await db.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const currentSeq = counterSnap.exists
      ? ((counterSnap.data() as { seq?: number }).seq ?? 0)
      : 0;
    const nextSeq = currentSeq + 1;

    tx.set(
      counterRef,
      {
        id: counterRef.id,
        shopId: params.shopId,
        year,
        seq: nextSeq,
        updatedAt: now,
      },
      { merge: true }
    );

    const receiptNumber = `RCP-${year}-${String(nextSeq).padStart(4, "0")}`;
    const reconciled = reconcileReceiptStatus({
      totalAmount: fees.totalAmount,
      paidAmount: initialPayAmount,
      refundedAmount: 0,
    });

    const receipt: SetuReceipt = {
      id: receiptId,
      shopId: params.shopId,
      receiptNumber,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      applicationId: applicationDoc?.id || null,
      applicationNumber: applicationDoc?.applicationNumber || null,
      orderId: params.input.orderId || null,
      feeBreakdown: {
        govFee: fees.govFee,
        serviceCharge: fees.serviceCharge,
        printingCharge: fees.printingCharge,
        scanningCharge: fees.scanningCharge,
        otherCharge: fees.otherCharge,
      },
      totalAmount: fees.totalAmount,
      paidAmount: initialPayAmount,
      refundedAmount: 0,
      balanceDue: reconciled.balanceDue,
      status: reconciled.status,
      notes: params.input.notes?.trim() || "",
      issuedBy: params.actorId,
      createdAt: now,
      updatedAt: now,
    };

    tx.set(db.collection("receipts").doc(receiptId), receipt);

    let initialTransaction: SetuTransaction | undefined;
    if (params.input.initialPayment && initialPayAmount > 0) {
      const idempHash = crypto
        .createHash("sha256")
        .update(`${params.shopId}:${params.input.initialPayment.idempotencyKey}`)
        .digest("hex")
        .slice(0, 20);
      const txId = `tx_${idempHash}`;
      initialTransaction = {
        id: txId,
        shopId: params.shopId,
        receiptId,
        receiptNumber,
        customerId: customer.id,
        applicationId: applicationDoc?.id || null,
        orderId: params.input.orderId || null,
        type: "PAYMENT",
        amount: initialPayAmount,
        method: params.input.initialPayment.method,
        referenceId: params.input.initialPayment.referenceId?.trim() || null,
        idempotencyKey: params.input.initialPayment.idempotencyKey,
        note: "Initial counter payment",
        recordedBy: params.actorId,
        createdAt: now,
      };
      tx.set(db.collection("transactions").doc(txId), initialTransaction);
    }

    if (applicationDoc) {
      tx.update(db.collection("applications").doc(applicationDoc.id), {
        receiptId,
        govFee: fees.govFee,
        serviceCharge: fees.serviceCharge,
        printingCharge: fees.printingCharge,
        scanningCharge: fees.scanningCharge,
        otherCharge: fees.otherCharge,
        totalAmount: fees.totalAmount,
        paidAmount: reconciled.netCollected,
        balanceDue: reconciled.balanceDue,
        updatedAt: now,
      });
    }

    return { receipt, initialTransaction };
  });
}

export async function recordReceiptTransaction(params: {
  shopId: string;
  input: BillingPaymentInput;
  actorId: string;
}): Promise<{
  receipt: SetuReceipt;
  transaction: SetuTransaction;
  duplicate: boolean;
}> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");
  if (!params.input.receiptId) {
    throw new ValidationError("receiptId is required to record a payment or refund");
  }

  const idempHash = crypto
    .createHash("sha256")
    .update(`${params.shopId}:${params.input.idempotencyKey}`)
    .digest("hex")
    .slice(0, 20);
  const txId = `tx_${idempHash}`;
  const txRef = db.collection("transactions").doc(txId);
  const receiptRef = db.collection("receipts").doc(params.input.receiptId);
  const amount = roundCurrency(params.input.amount);

  return await db.runTransaction(async (tx) => {
    const [existingTxSnap, receiptSnap] = await Promise.all([
      tx.get(txRef),
      tx.get(receiptRef),
    ]);

    if (!receiptSnap.exists) {
      throw new NotFoundError("Receipt not found");
    }
    const receipt = { ...(receiptSnap.data() as SetuReceipt), id: receiptSnap.id };
    if (receipt.shopId !== params.shopId) {
      throw new NotFoundError("Receipt not found");
    }

    // Idempotent duplicate protection
    if (existingTxSnap.exists) {
      const existingTx = { ...(existingTxSnap.data() as SetuTransaction), id: existingTxSnap.id };
      return { receipt, transaction: existingTx, duplicate: true };
    }

    if (params.input.type === "PAYMENT") {
      if (amount > receipt.balanceDue + 0.01) {
        throw new ValidationError(
          `Payment amount ₹${amount} exceeds pending balance ₹${receipt.balanceDue}`,
          "OVERPAYMENT_NOT_ALLOWED"
        );
      }
    } else {
      const refundable = roundCurrency(receipt.paidAmount - receipt.refundedAmount);
      if (amount > refundable + 0.01) {
        throw new ValidationError(
          `Refund amount ₹${amount} exceeds refundable collected amount ₹${refundable}`,
          "REFUND_EXCEEDS_COLLECTED"
        );
      }
    }

    const nextPaid =
      params.input.type === "PAYMENT"
        ? roundCurrency(receipt.paidAmount + amount)
        : receipt.paidAmount;
    const nextRefunded =
      params.input.type === "REFUND"
        ? roundCurrency(receipt.refundedAmount + amount)
        : receipt.refundedAmount;

    const reconciled = reconcileReceiptStatus({
      totalAmount: receipt.totalAmount,
      paidAmount: nextPaid,
      refundedAmount: nextRefunded,
    });

    const now = new Date().toISOString();
    const updatedReceipt: SetuReceipt = {
      ...receipt,
      paidAmount: nextPaid,
      refundedAmount: nextRefunded,
      balanceDue: reconciled.balanceDue,
      status: reconciled.status,
      updatedAt: now,
    };

    const newTx: SetuTransaction = {
      id: txId,
      shopId: params.shopId,
      receiptId: receipt.id,
      receiptNumber: receipt.receiptNumber,
      customerId: receipt.customerId,
      applicationId: receipt.applicationId || params.input.applicationId || null,
      orderId: receipt.orderId || params.input.orderId || null,
      type: params.input.type,
      amount,
      method: params.input.method,
      referenceId: params.input.referenceId?.trim() || null,
      idempotencyKey: params.input.idempotencyKey,
      note: params.input.note?.trim() || undefined,
      recordedBy: params.actorId,
      createdAt: now,
    };

    tx.set(txRef, newTx);
    tx.set(receiptRef, updatedReceipt, { merge: true });

    if (receipt.applicationId) {
      tx.update(db.collection("applications").doc(receipt.applicationId), {
        paidAmount: reconciled.netCollected,
        balanceDue: reconciled.balanceDue,
        updatedAt: now,
      });
    }

    return { receipt: updatedReceipt, transaction: newTx, duplicate: false };
  });
}

export async function listShopExpenses(params: {
  shopId: string;
  limit?: number;
}): Promise<SetuExpense[]> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const cap = Math.min(Math.max(params.limit ?? 60, 1), 100);
  return queryShopCollectionWithFallback<SetuExpense>({
    db,
    collectionName: "expenses",
    shopId: params.shopId,
    limit: cap,
    fallbackLimit: Math.max(cap * 3, 250),
    indexedQuery: () =>
      db
        .collection("expenses")
        .where("shopId", "==", params.shopId)
        .orderBy("date", "desc")
        .limit(cap),
    fallbackSort: (a, b) => (b.date || "").localeCompare(a.date || ""),
  });
}

export async function createShopExpense(params: {
  shopId: string;
  input: ExpenseCreateInput;
  actorId: string;
}): Promise<SetuExpense> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const now = new Date().toISOString();
  const expenseId = `exp_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  const expense: SetuExpense = {
    id: expenseId,
    shopId: params.shopId,
    category: params.input.category,
    amount: roundCurrency(params.input.amount),
    description: params.input.description.trim(),
    date: params.input.date,
    recordedBy: params.actorId,
    createdAt: now,
  };

  await db.collection("expenses").doc(expenseId).set(expense);
  return expense;
}

export async function deleteShopExpense(params: {
  shopId: string;
  expenseId: string;
}): Promise<void> {
  const db = getAdminDb();
  if (!db) throw new ServiceUnavailableError("Database service unavailable");

  const ref = db.collection("expenses").doc(params.expenseId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new NotFoundError("Expense record not found");
  }
  const exp = snap.data() as { shopId?: string };
  if (exp.shopId !== params.shopId) {
    throw new NotFoundError("Expense record not found");
  }
  await ref.delete();
}
