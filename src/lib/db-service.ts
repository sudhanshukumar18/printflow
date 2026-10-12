/* =============================================
   PrintFlow — Firestore Database Service
   Production Cloud Database Integration (Firebase Firestore)
   Replaces mock/fake data with persistent cloud database records.
   ============================================= */

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  deleteDoc,
  updateDoc,
  onSnapshot,
  orderBy,
} from "firebase/firestore";
import { db } from "./firebase";
import type { User, UserRole, PrintCenter, PrintOrder, OrderItem, OrderStatus, PaymentStatus, SubscriptionPlan, SubscriptionStatus, PlatformConfig, SubscriptionPayment } from "./types";
import { DEFAULT_PLATFORM_CONFIG } from "./types";
import { slugify, SOLE_ADMIN_EMAIL } from "./multi-shop";
import { calculateTrialExpiry, DEFAULT_SUBSCRIPTION_PLANS } from "./subscription";
import { generatePickupCode, calculateRetentionDeleteAt } from "./utils";

const USERS_COL = "users";
const SHOPS_COL = "shops";
const ORDERS_COL = "orders";
const ORDER_ITEMS_COL = "order_items";
const PLANS_COL = "subscription_plans";
const SUB_PAYMENTS_COL = "subscription_payments";
const CONFIG_COL = "platform_config";
const CONFIG_DOC_ID = "global_settings";
const LOCAL_CONFIG_KEY = "printflow_platform_config";

/**
 * Strips undefined properties so Firestore updateDoc does not throw
 * "Unsupported field value: undefined" error.
 */
function removeUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) {
      clean[key] = obj[key];
    }
  }
  return clean;
}

// ── USER OPERATIONS ──

export async function saveUserToDB(user: User): Promise<User> {
  try {
    const userRef = doc(db, USERS_COL, user.id);
    const now = new Date().toISOString();
    const isAdminUser = user.email?.toLowerCase().trim() === SOLE_ADMIN_EMAIL.toLowerCase();
    const finalRole: UserRole = isAdminUser
      ? "ADMIN"
      : user.role === "ADMIN"
      ? "PRINT_CENTER_OWNER"
      : user.role;

    // Automatic Free Trial Assignment on Sign-In based on platform config (7 or 30 days)
    const config = getCachedPlatformConfig();
    const trialDays = config.growthEngineActive ? (config.trialDurationDays || 7) : 0;
    const planName = trialDays === 30 ? "1-Month (30 Days) Free Starter Trial" : `${trialDays}-Day Free Starter Trial`;
    const planId = trialDays === 30 ? "plan_trial_30d" : "plan_trial_7d";

    const subscriptionStatus: SubscriptionStatus =
      user.subscriptionStatus || (isAdminUser ? "ACTIVE" : trialDays > 0 ? "TRIAL" : "EXPIRED");
    const trialEndsAt =
      user.trialEndsAt || (isAdminUser ? undefined : trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString());
    const subscriptionEndsAt =
      user.subscriptionEndsAt || (isAdminUser ? new Date(Date.now() + 3650 * 86400000).toISOString() : trialEndsAt);
    const subscriptionPlanId = isAdminUser
      ? "admin_unlimited"
      : user.subscriptionPlanId === "admin_unlimited"
      ? planId
      : user.subscriptionPlanId || planId;
    const subscriptionPlanName = isAdminUser
      ? "Platform SuperAdmin"
      : user.subscriptionPlanName === "Platform SuperAdmin"
      ? planName
      : user.subscriptionPlanName || planName;

    const data: User = {
      ...user,
      role: finalRole,
      subscriptionStatus,
      subscriptionPlanId,
      subscriptionPlanName,
      trialEndsAt,
      subscriptionEndsAt,
      lastActiveAt: now,
      updatedAt: now,
      createdAt: user.createdAt || now,
    };

    await setDoc(userRef, data, { merge: true });
    return data;
  } catch (error) {
    console.error("Error saving user to Firestore:", error);
    return user;
  }
}

export async function getUserFromDB(userId: string): Promise<User | null> {
  try {
    const userRef = doc(db, USERS_COL, userId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as User;
    }
    return null;
  } catch (error) {
    console.error("Error getting user from Firestore:", error);
    return null;
  }
}

export async function getAllUsersFromDB(): Promise<User[]> {
  try {
    const snap = await getDocs(collection(db, USERS_COL));
    const users: User[] = [];
    snap.forEach((d) => {
      users.push(d.data() as User);
    });
    return users.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error("Error getting all users from Firestore:", error);
    return [];
  }
}

export async function deleteUserFromDB(userId: string): Promise<boolean> {
  try {
    const userRef = doc(db, USERS_COL, userId);
    await deleteDoc(userRef);
    return true;
  } catch (error) {
    console.error("Error deleting user from Firestore:", error);
    return false;
  }
}

export async function updateUserRoleInDB(userId: string, newRole: UserRole): Promise<boolean> {
  try {
    const userRef = doc(db, USERS_COL, userId);
    await updateDoc(userRef, {
      role: newRole,
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    console.error("Error updating user role in Firestore:", error);
    return false;
  }
}

// ── PRINT CENTER / XEROX SHOPS OPERATIONS ──

export async function saveShopToDB(shop: PrintCenter): Promise<PrintCenter> {
  try {
    const shopRef = doc(db, SHOPS_COL, shop.id);
    const now = new Date().toISOString();
    const cleanSlug = slugify(shop.slug || shop.name);

    const config = getCachedPlatformConfig();
    const trialDays = config.growthEngineActive ? (config.trialDurationDays || 7) : 0;
    const planName = trialDays === 30 ? "1-Month (30 Days) Free Starter Trial" : `${trialDays}-Day Free Starter Trial`;
    const planId = trialDays === 30 ? "plan_trial_30d" : "plan_trial_7d";

    const data: PrintCenter = {
      ...shop,
      slug: cleanSlug,
      subscriptionStatus: shop.subscriptionStatus || (trialDays > 0 ? "TRIAL" : "EXPIRED"),
      subscriptionPlanId: shop.subscriptionPlanId || planId,
      subscriptionPlanName: shop.subscriptionPlanName || planName,
      trialEndsAt: shop.trialEndsAt || (trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString()),
      subscriptionEndsAt: shop.subscriptionEndsAt || (trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString()),
      updatedAt: now,
      createdAt: shop.createdAt || now,
    };

    await setDoc(shopRef, data, { merge: true });
    return data;
  } catch (error) {
    console.error("Error saving shop to Firestore:", error);
    return shop;
  }
}

export async function getShopFromDB(shopId: string): Promise<PrintCenter | null> {
  try {
    const shopRef = doc(db, SHOPS_COL, shopId);
    const snap = await getDoc(shopRef);
    if (snap.exists()) {
      return { ...(snap.data() as PrintCenter), id: snap.id };
    }
    return null;
  } catch (error) {
    console.error("Error getting shop from Firestore:", error);
    return null;
  }
}

export async function getShopBySlugFromDB(slug: string): Promise<PrintCenter | null> {
  try {
    const clean = slugify(slug);
    // Direct match
    const q = query(collection(db, SHOPS_COL), where("slug", "==", clean));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return { ...(snap.docs[0].data() as PrintCenter), id: snap.docs[0].id };
    }

    // Fallback: check by ID
    const byId = await getShopFromDB(slug);
    if (byId) return byId;

    return null;
  } catch (error) {
    console.error("Error getting shop by slug from Firestore:", error);
    return null;
  }
}

export async function getShopForUserFromDB(userId: string): Promise<PrintCenter | null> {
  try {
    const q = query(collection(db, SHOPS_COL), where("ownerId", "==", userId));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return { ...(snap.docs[0].data() as PrintCenter), id: snap.docs[0].id };
    }
    return null;
  } catch (error) {
    console.error("Error finding shop for user in Firestore:", error);
    return null;
  }
}

export async function getAllShopsFromDB(): Promise<PrintCenter[]> {
  try {
    const snap = await getDocs(collection(db, SHOPS_COL));
    const shops: PrintCenter[] = [];
    snap.forEach((d) => {
      shops.push({ ...(d.data() as PrintCenter), id: d.id });
    });
    return shops.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error("Error getting all shops from Firestore:", error);
    return [];
  }
}

export async function deleteShopFromDB(shopId: string): Promise<boolean> {
  try {
    const shopRef = doc(db, SHOPS_COL, shopId);
    await deleteDoc(shopRef);
    return true;
  } catch (error) {
    console.error("Error deleting shop from Firestore:", error);
    return false;
  }
}

export async function updateShopStatusInDB(
  shopId: string,
  newStatus: "ACTIVE" | "INACTIVE" | "SUSPENDED"
): Promise<boolean> {
  try {
    const shopRef = doc(db, SHOPS_COL, shopId);
    await updateDoc(shopRef, {
      status: newStatus,
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    console.error("Error updating shop status in Firestore:", error);
    return false;
  }
}

// ── ORDER OPERATIONS ──

export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) return null as unknown as T;
  if (Array.isArray(data)) {
    return data.map(sanitizeForFirestore) as unknown as T;
  }
  if (typeof data === "object" && !(data instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
      if (val !== undefined) {
        clean[key] = sanitizeForFirestore(val);
      }
    }
    return clean as T;
  }
  return data;
}

export async function saveOrderToDB(
  order: PrintOrder,
  items: OrderItem[]
): Promise<{ order: PrintOrder; items: OrderItem[] }> {
  try {
    const cleanOrder = sanitizeForFirestore(order);
    const orderRef = doc(db, ORDERS_COL, order.id);
    await setDoc(orderRef, cleanOrder, { merge: true });

    // Save items
    const savedItems: OrderItem[] = [];
    for (const item of items) {
      const cleanItem = sanitizeForFirestore(item);
      const itemRef = doc(db, ORDER_ITEMS_COL, item.id);
      await setDoc(itemRef, cleanItem, { merge: true });
      savedItems.push(item);
    }

    return { order, items: savedItems };
  } catch (error) {
    console.error("Error saving order to Firestore:", error);
    return { order, items };
  }
}

export async function getAllOrdersFromDB(): Promise<PrintOrder[]> {
  try {
    const snap = await getDocs(collection(db, ORDERS_COL));
    const orders: PrintOrder[] = [];
    snap.forEach((d) => {
      orders.push(d.data() as PrintOrder);
    });
    return orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error("Error getting all orders from Firestore:", error);
    return [];
  }
}

export async function getOrdersForShopFromDB(shopId: string): Promise<PrintOrder[]> {
  try {
    const q = query(collection(db, ORDERS_COL), where("printCenterId", "==", shopId));
    const snap = await getDocs(q);
    const orders: PrintOrder[] = [];
    snap.forEach((d) => {
      orders.push(d.data() as PrintOrder);
    });
    return orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.error("Error getting orders for shop from Firestore:", error);
    return [];
  }
}

export async function updateOrderStatusInDB(
  orderId: string,
  status: OrderStatus,
  extra?: { pickupCode?: string; retentionPolicy?: string }
): Promise<boolean> {
  try {
    const orderRef = doc(db, ORDERS_COL, orderId);
    const now = new Date().toISOString();
    const updateData: Record<string, any> = {
      status,
      updatedAt: now,
    };

    if (status === "ACCEPTED") updateData.acceptedAt = now;
    if (status === "PRINTING") {
      updateData.printingStartedAt = now;
      updateData.printingAt = now;
    }
    if (status === "QUALITY_CHECK") updateData.qualityCheckedAt = now;
    if (status === "READY") {
      updateData.readyAt = now;
      if (extra?.pickupCode) {
        updateData.pickupCode = extra.pickupCode;
      } else {
        const existingDoc = await getDoc(orderRef);
        const existingCode = existingDoc.exists() ? (existingDoc.data() as any)?.pickupCode : null;
        if (!existingCode) {
          updateData.pickupCode = generatePickupCode();
        }
      }
    }
    if (status === "COLLECTED" || status === "COMPLETED") {
      updateData.collectedAt = now;
      updateData.completedAt = now;
      const policy = extra?.retentionPolicy || "24h";
      const deleteAt = calculateRetentionDeleteAt(policy, new Date());
      if (deleteAt) updateData.retentionDeleteAt = deleteAt;
      if (policy === "immediate") {
        updateData.documentPurged = true;
        updateData.documentPurgedAt = now;
      }
    }
    if (status === "REJECTED") updateData.rejectedAt = now;
    if (status === "CANCELLED") updateData.cancelledAt = now;

    await updateDoc(orderRef, updateData);
    return true;
  } catch (error) {
    console.error("Error updating order status in Firestore:", error);
    return false;
  }
}

export async function updateOrderPaymentStatusInDB(
  orderId: string,
  paymentStatus: PaymentStatus,
  details?: {
    upiRefNumber?: string;
    upiApp?: string;
    verifiedBy?: string;
    advanceToStatus?: OrderStatus;
  }
): Promise<boolean> {
  try {
    const orderRef = doc(db, ORDERS_COL, orderId);
    const now = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      paymentStatus,
      updatedAt: now,
      "payment.status": paymentStatus,
    };

    if (paymentStatus === "PAID" || paymentStatus === "PAID_AT_COUNTER") {
      updateData.paymentVerifiedAt = now;
      updateData["payment.verifiedAt"] = now;
      if (details?.verifiedBy) {
        updateData.paymentVerifiedBy = details.verifiedBy;
        updateData["payment.verifiedBy"] = details.verifiedBy;
      }
    }
    if (details?.upiRefNumber) {
      updateData.upiRefNumber = details.upiRefNumber;
      updateData["payment.utr"] = details.upiRefNumber;
    }
    if (details?.upiApp) {
      updateData.upiApp = details.upiApp;
      updateData["payment.upiApp"] = details.upiApp;
    }
    if (details?.advanceToStatus) {
      updateData.status = details.advanceToStatus;
      if (details.advanceToStatus === "ACCEPTED") updateData.acceptedAt = now;
      if (details.advanceToStatus === "PRINTING") {
        updateData.printingStartedAt = now;
        updateData.printingAt = now;
      }
    }

    await updateDoc(orderRef, updateData);
    return true;
  } catch (error) {
    console.error("Error updating payment status in Firestore:", error);
    return false;
  }
}

export async function getOrderByIdOrNumber(orderRef: string): Promise<PrintOrder | null> {
  try {
    // 1. Direct ID lookup
    const directDoc = await getDoc(doc(db, ORDERS_COL, orderRef));
    if (directDoc.exists()) {
      return { ...(directDoc.data() as PrintOrder), id: directDoc.id };
    }

    // 2. Lookup by orderNumber
    const q1 = query(collection(db, ORDERS_COL), where("orderNumber", "==", orderRef));
    const snap1 = await getDocs(q1);
    if (!snap1.empty) {
      return { ...(snap1.docs[0].data() as PrintOrder), id: snap1.docs[0].id };
    }

    // 3. Lookup by orderId
    const q2 = query(collection(db, ORDERS_COL), where("orderId", "==", orderRef));
    const snap2 = await getDocs(q2);
    if (!snap2.empty) {
      return { ...(snap2.docs[0].data() as PrintOrder), id: snap2.docs[0].id };
    }

    return null;
  } catch (error) {
    console.error("Error looking up order in Firestore:", error);
    return null;
  }
}

// ── REALTIME FIRESTORE SUBSCRIPTIONS ──

export function subscribeToAllOrders(callback: (orders: PrintOrder[]) => void): () => void {
  try {
    const ordersCol = collection(db, ORDERS_COL);
    const unsubscribe = onSnapshot(
      ordersCol,
      (snapshot) => {
        const orders: PrintOrder[] = [];
        snapshot.forEach((d) => {
          orders.push(d.data() as PrintOrder);
        });
        orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        callback(orders);
      },
      (error) => {
        console.error("Error subscribing to all orders:", error);
      }
    );
    return unsubscribe;
  } catch (error) {
    console.error("Error creating order subscription:", error);
    return () => {};
  }
}

export function subscribeToShopOrders(
  shopId: string,
  callback: (orders: PrintOrder[]) => void
): () => void {
  try {
    const q = query(collection(db, ORDERS_COL), where("printCenterId", "==", shopId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const orders: PrintOrder[] = [];
        snapshot.forEach((d) => {
          orders.push(d.data() as PrintOrder);
        });
        orders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        callback(orders);
      },
      (error) => {
        console.error("Error subscribing to shop orders:", error);
      }
    );
    return unsubscribe;
  } catch (error) {
    console.error("Error creating shop order subscription:", error);
    return () => {};
  }
}

// ── PURGE LEGACY FAKE DEMO DATA ──

export function purgeLegacyDemoData(): void {
  if (typeof window === "undefined") return;

  try {
    // Clean old shops with fake IDs
    const rawShops = localStorage.getItem("printflow_all_shops");
    if (rawShops) {
      const parsed = JSON.parse(rawShops);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (s: PrintCenter) =>
            s.id !== "center_002" &&
            s.id !== "center_003" &&
            !s.name.includes("Balaji") &&
            !s.name.includes("Campus")
        );
        localStorage.setItem("printflow_all_shops", JSON.stringify(cleaned));
      }
    }

    // Clean old users with fake IDs
    const rawUsers = localStorage.getItem("printflow_all_users");
    if (rawUsers) {
      const parsed = JSON.parse(rawUsers);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(
          (u: User) =>
            u.id !== "owner_shree" &&
            u.id !== "owner_campus" &&
            u.id !== "customer_guest" &&
            u.email !== "ramesh@balajixerox.com" &&
            u.email !== "priya@campusprints.in" &&
            u.email !== "customer@printflow.com"
        );
        localStorage.setItem("printflow_all_users", JSON.stringify(cleaned));
      }
    }
  } catch (err) {
    console.warn("Could not purge legacy fake data:", err);
  }
}

// ── SUBSCRIPTION PLANS & STATUS DB OPERATIONS ──

export async function saveSubscriptionPlanToDB(plan: SubscriptionPlan): Promise<SubscriptionPlan> {
  try {
    const planRef = doc(db, PLANS_COL, plan.id);
    const now = new Date().toISOString();
    const data: SubscriptionPlan = {
      ...plan,
      updatedAt: now,
      createdAt: plan.createdAt || now,
    };
    await setDoc(planRef, data, { merge: true });
    return data;
  } catch (error) {
    console.error("Error saving subscription plan to Firestore:", error);
    return plan;
  }
}

export async function getAllSubscriptionPlansFromDB(): Promise<SubscriptionPlan[]> {
  try {
    const snap = await getDocs(collection(db, PLANS_COL));
    if (snap.empty) {
      // Seed default plans into Firestore if empty
      for (const p of DEFAULT_SUBSCRIPTION_PLANS) {
        await setDoc(doc(db, PLANS_COL, p.id), p);
      }
      return DEFAULT_SUBSCRIPTION_PLANS;
    }
    const plans: SubscriptionPlan[] = [];
    snap.forEach((d) => {
      plans.push(d.data() as SubscriptionPlan);
    });
    return plans.sort((a, b) => a.price - b.price);
  } catch (error) {
    console.error("Error getting subscription plans from Firestore:", error);
    return DEFAULT_SUBSCRIPTION_PLANS;
  }
}

export async function deleteSubscriptionPlanFromDB(planId: string): Promise<boolean> {
  try {
    const planRef = doc(db, PLANS_COL, planId);
    await deleteDoc(planRef);
    return true;
  } catch (error) {
    console.error("Error deleting subscription plan from Firestore:", error);
    return false;
  }
}

export async function updateUserSubscriptionInDB(
  userId: string,
  data: Partial<User>
): Promise<boolean> {
  try {
    const userRef = doc(db, USERS_COL, userId);
    await updateDoc(
      userRef,
      removeUndefined({
        ...data,
        updatedAt: new Date().toISOString(),
      })
    );
    return true;
  } catch (error) {
    console.error("Error updating user subscription in Firestore:", error);
    return false;
  }
}

export async function updateShopSubscriptionInDB(
  shopId: string,
  data: Partial<PrintCenter>
): Promise<boolean> {
  try {
    const shopRef = doc(db, SHOPS_COL, shopId);
    await updateDoc(
      shopRef,
      removeUndefined({
        ...data,
        updatedAt: new Date().toISOString(),
      })
    );
    return true;
  } catch (error) {
    console.error("Error updating shop subscription in Firestore:", error);
    return false;
  }
}

// ── PLATFORM CONFIGURATION & ADMIN SETTINGS OPERATIONS ──

export function getCachedPlatformConfig(): PlatformConfig {
  if (typeof window === "undefined") return DEFAULT_PLATFORM_CONFIG;
  try {
    const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PLATFORM_CONFIG, ...parsed };
    }
  } catch {}
  return DEFAULT_PLATFORM_CONFIG;
}

export async function getPlatformConfigFromDB(): Promise<PlatformConfig> {
  try {
    const configRef = doc(db, CONFIG_COL, CONFIG_DOC_ID);
    const snap = await getDoc(configRef);
    if (snap.exists()) {
      const data = snap.data() as PlatformConfig;
      const merged = { ...DEFAULT_PLATFORM_CONFIG, ...data };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(merged));
        } catch {}
      }
      return merged;
    }
  } catch (error) {
    console.error("Error fetching platform config from Firestore:", error);
  }
  return getCachedPlatformConfig();
}

export async function savePlatformConfigToDB(config: Partial<PlatformConfig>): Promise<PlatformConfig> {
  const current = getCachedPlatformConfig();
  const updated: PlatformConfig = {
    ...current,
    ...config,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent("printflow:platform-config-updated", { detail: updated })
      );
    } catch {}
  }

  try {
    const configRef = doc(db, CONFIG_COL, CONFIG_DOC_ID);
    await setDoc(configRef, updated, { merge: true });
  } catch (error) {
    console.error("Error saving platform config to Firestore:", error);
  }

  return updated;
}

export function subscribePlatformConfig(callback: (config: PlatformConfig) => void): () => void {
  // Call immediately with cached config
  callback(getCachedPlatformConfig());

  try {
    const configRef = doc(db, CONFIG_COL, CONFIG_DOC_ID);
    const unsubscribe = onSnapshot(configRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data() as PlatformConfig;
        const merged = { ...DEFAULT_PLATFORM_CONFIG, ...data };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(merged));
          } catch {}
        }
        callback(merged);
      }
    });

    const handleLocalUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<PlatformConfig>;
      if (customEvent.detail) {
        callback(customEvent.detail);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("printflow:platform-config-updated", handleLocalUpdate);
    }

    return () => {
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("printflow:platform-config-updated", handleLocalUpdate);
      }
    };
  } catch (error) {
    console.warn("Could not subscribe to Firestore platform config listener:", error);
    return () => {};
  }
}

// ── SUBSCRIPTION PAYMENTS (ADMIN LEDGER) ──

export async function saveSubscriptionPaymentToDB(payment: SubscriptionPayment): Promise<boolean> {
  try {
    const paymentRef = doc(db, SUB_PAYMENTS_COL, payment.id);
    await setDoc(paymentRef, removeUndefined(payment));
    return true;
  } catch (error) {
    console.warn("Error saving subscription payment to Firestore (saved locally):", error);
    return false;
  }
}

export async function getSubscriptionPaymentsFromDB(): Promise<SubscriptionPayment[]> {
  try {
    const colRef = collection(db, SUB_PAYMENTS_COL);
    const snapshot = await getDocs(colRef);
    const payments: SubscriptionPayment[] = [];
    snapshot.forEach((d) => {
      payments.push(d.data() as SubscriptionPayment);
    });
    payments.sort(
      (a, b) => new Date(b.createdAt || b.paymentDate).getTime() - new Date(a.createdAt || a.paymentDate).getTime()
    );
    return payments;
  } catch (error) {
    console.warn("Error fetching subscription payments from Firestore:", error);
    return [];
  }
}

