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
import type { User, UserRole, PrintCenter, PrintOrder, OrderItem, OrderStatus, SubscriptionPlan, SubscriptionStatus } from "./types";
import { slugify, SOLE_ADMIN_EMAIL } from "./multi-shop";
import { calculateTrialExpiry, DEFAULT_SUBSCRIPTION_PLANS } from "./subscription";

const USERS_COL = "users";
const SHOPS_COL = "shops";
const ORDERS_COL = "orders";
const ORDER_ITEMS_COL = "order_items";
const PLANS_COL = "subscription_plans";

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

    // Automatic 7-Day Free Trial Assignment on Sign-In
    const subscriptionStatus: SubscriptionStatus =
      user.subscriptionStatus || (isAdminUser ? "ACTIVE" : "TRIAL");
    const trialEndsAt =
      user.trialEndsAt || (isAdminUser ? undefined : calculateTrialExpiry(7));
    const subscriptionEndsAt =
      user.subscriptionEndsAt || (isAdminUser ? new Date(Date.now() + 3650 * 86400000).toISOString() : trialEndsAt);
    const subscriptionPlanId =
      user.subscriptionPlanId || (isAdminUser ? "admin_unlimited" : "plan_trial_7d");
    const subscriptionPlanName =
      user.subscriptionPlanName || (isAdminUser ? "Platform SuperAdmin" : "7-Day Free Starter Trial");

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

    const data: PrintCenter = {
      ...shop,
      slug: cleanSlug,
      subscriptionStatus: shop.subscriptionStatus || "TRIAL",
      subscriptionPlanId: shop.subscriptionPlanId || "plan_trial_7d",
      subscriptionPlanName: shop.subscriptionPlanName || "7-Day Free Starter Trial",
      trialEndsAt: shop.trialEndsAt || calculateTrialExpiry(7),
      subscriptionEndsAt: shop.subscriptionEndsAt || calculateTrialExpiry(7),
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
      return snap.data() as PrintCenter;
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
      return snap.docs[0].data() as PrintCenter;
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
      return snap.docs[0].data() as PrintCenter;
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
      shops.push(d.data() as PrintCenter);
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

export async function saveOrderToDB(
  order: PrintOrder,
  items: OrderItem[]
): Promise<{ order: PrintOrder; items: OrderItem[] }> {
  try {
    const orderRef = doc(db, ORDERS_COL, order.id);
    await setDoc(orderRef, order, { merge: true });

    // Save items
    const savedItems: OrderItem[] = [];
    for (const item of items) {
      const itemRef = doc(db, ORDER_ITEMS_COL, item.id);
      await setDoc(itemRef, item, { merge: true });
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

export async function updateOrderStatusInDB(orderId: string, status: OrderStatus): Promise<boolean> {
  try {
    const orderRef = doc(db, ORDERS_COL, orderId);
    const updateData: Record<string, any> = {
      status,
      updatedAt: new Date().toISOString(),
    };
    if (status === "ACCEPTED") updateData.acceptedAt = new Date().toISOString();
    if (status === "PRINTING") updateData.printingStartedAt = new Date().toISOString();
    if (status === "QUALITY_CHECK") updateData.qualityCheckedAt = new Date().toISOString();
    if (status === "READY") updateData.readyAt = new Date().toISOString();
    if (status === "COMPLETED") updateData.completedAt = new Date().toISOString();
    if (status === "CANCELLED") updateData.cancelledAt = new Date().toISOString();

    await updateDoc(orderRef, updateData);
    return true;
  } catch (error) {
    console.error("Error updating order status in Firestore:", error);
    return false;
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
    await updateDoc(userRef, {
      ...data,
      updatedAt: new Date().toISOString(),
    });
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
    await updateDoc(shopRef, {
      ...data,
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    console.error("Error updating shop subscription in Firestore:", error);
    return false;
  }
}
