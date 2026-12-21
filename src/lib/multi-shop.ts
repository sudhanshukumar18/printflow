/* =============================================
   PrintFlow — Multi-Shop & User Management Engine
   Handles shop isolation, user registry, admin capabilities,
   and persistent multi-tenant Xerox center operations.
   ============================================= */

import type { PrintCenter, User, UserRole, PrintOrder } from "./types";
import { DEMO_PRINT_CENTER, DEMO_USERS } from "./mock-data";

export const DEFAULT_SHOPS: PrintCenter[] = [
  {
    id: "center_001",
    ownerId: "admin_super",
    name: "QuickPrint Hub",
    slug: "quickprint",
    address: "Shop 12, University Road, Near Gate 3",
    phone: "+91 98765 12345",
    upiId: "quickprint@okhdfcbank",
    status: "ACTIVE",
    subscriptionStatus: "ACTIVE",
    subscriptionPlanName: "Platform SuperAdmin",
    subscriptionEndsAt: "2036-12-31T23:59:59Z",
    createdAt: "2026-08-15T10:00:00Z",
    updatedAt: "2026-08-15T10:00:00Z",
  },
];

export const SOLE_ADMIN_EMAIL = "aeonslab@gmail.com";

export const DEFAULT_ALL_USERS: User[] = [
  {
    id: "admin_super",
    fullName: "AeonsLab",
    email: SOLE_ADMIN_EMAIL,
    phone: "+91 98765 12345",
    role: "ADMIN",
    printCenterId: "center_001",
    subscriptionStatus: "ACTIVE",
    subscriptionPlanId: "admin_unlimited",
    subscriptionPlanName: "Platform SuperAdmin",
    subscriptionEndsAt: "2036-12-31T23:59:59Z",
    lastActiveAt: new Date().toISOString(),
    createdAt: "2026-08-01T08:00:00Z",
    updatedAt: "2026-08-01T08:00:00Z",
  },
];

const SHOPS_KEY = "printflow_all_shops";
const USERS_KEY = "printflow_all_users";

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

// ── Check Admin Privileges: ONLY aeonslab@gmail.com is Admin ──
export function isUserAdmin(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  return user.email.trim().toLowerCase() === SOLE_ADMIN_EMAIL.toLowerCase();
}

// ── Shops Repository ──
export function getAllShops(): PrintCenter[] {
  if (typeof window === "undefined") return DEFAULT_SHOPS;

  try {
    const raw = localStorage.getItem(SHOPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}

  // Seed default shops if not present
  try {
    localStorage.setItem(SHOPS_KEY, JSON.stringify(DEFAULT_SHOPS));
  } catch {}
  return DEFAULT_SHOPS;
}

export function getShopById(id: string): PrintCenter | undefined {
  const shops = getAllShops();
  return shops.find((s) => s.id === id);
}

function stripPossessiveToken(value: string): string {
  return value.replace(/'s\b/gi, "").replace(/s\b/gi, (m, offset, str) => {
    // Only strip trailing 's' on a single first-token check when comparing possessive forms like jiteshs -> jitesh
    const prev = offset > 0 ? str[offset - 1] : "";
    return prev && /[a-z0-9]/i.test(prev) ? m : m;
  });
}

function normalizeSlugStem(value: string): string {
  return slugify(value.replace(/['’]s\b/gi, ""));
}

function matchesTokenOrStem(candidateSlug: string, targetSlug: string): boolean {
  if (!candidateSlug || !targetSlug) return false;
  if (candidateSlug === targetSlug) return true;
  if (
    candidateSlug.startsWith(`${targetSlug}-`) ||
    candidateSlug.split("-")[0] === targetSlug
  ) {
    return true;
  }
  const candFirst = candidateSlug.split("-")[0] || "";
  const targFirst = targetSlug.split("-")[0] || "";
  if (
    candFirst === `${targFirst}s` ||
    targFirst === `${candFirst}s`
  ) {
    // Match "jitesh" <-> "jiteshs-xerox-center" cleanly without opening unrelated shops
    return (
      targetSlug === targFirst ||
      candidateSlug === `${targFirst}s-${candidateSlug.slice(targFirst.length + 2)}` ||
      candFirst === `${targFirst}s`
    );
  }
  return false;
}

export function matchShopBySlug(shops: PrintCenter[], slug: string): PrintCenter | undefined {
  const clean = slugify(slug);
  const stemClean = normalizeSlugStem(slug);
  if (!clean) return undefined;

  // 1. Exact slug or document ID match
  const exactSlug = shops.find(
    (s) => slugify(s.slug || "") === clean || s.id === slug
  );
  if (exactSlug) return exactSlug;

  // 2. Exact slugified shop name match (e.g. name: "jitesh's Xerox Center" -> "jiteshs-xerox-center")
  const exactName = shops.find((s) => slugify(s.name || "") === clean);
  if (exactName) return exactName;

  // 3. Possessive-normalized exact match (e.g. "jitesh-xerox-center" <-> "jiteshs-xerox-center")
  const stemExact = shops.find(
    (s) =>
      normalizeSlugStem(s.slug || "") === stemClean ||
      normalizeSlugStem(s.name || "") === stemClean
  );
  if (stemExact) return stemExact;

  // 4. Prefix / first-word token match (e.g. "jitesh" -> "jiteshs-xerox-center" or "jitesh-xerox-center")
  const prefixMatches = shops.filter((s) => {
    const sSlug = slugify(s.slug || "");
    const sName = slugify(s.name || "");
    const sNameStem = normalizeSlugStem(s.name || "");
    return (
      matchesTokenOrStem(sSlug, clean) ||
      matchesTokenOrStem(sName, clean) ||
      matchesTokenOrStem(sNameStem, stemClean)
    );
  });
  if (prefixMatches.length >= 1) {
    return prefixMatches[0];
  }

  return undefined;
}

void stripPossessiveToken;

export function getShopBySlug(slug: string): PrintCenter | undefined {
  const shops = getAllShops();
  return matchShopBySlug(shops, slug);
}

export function getShopForUser(user: User | null): PrintCenter | undefined {
  if (!user) return undefined;
  const shops = getAllShops();
  if (user.printCenterId) {
    const matched = shops.find((s) => s.id === user.printCenterId);
    if (matched) return matched;
  }
  return shops.find((s) => s.ownerId === user.id);
}

export function saveShop(shop: PrintCenter): PrintCenter {
  const shops = getAllShops();
  const existingIdx = shops.findIndex((s) => s.id === shop.id);
  const now = new Date().toISOString();

  let updatedShops: PrintCenter[];
  const finalShop: PrintCenter = {
    ...shop,
    slug: slugify(shop.slug || shop.name),
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    updatedShops = [...shops];
    updatedShops[existingIdx] = finalShop;
  } else {
    updatedShops = [...shops, finalShop];
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SHOPS_KEY, JSON.stringify(updatedShops));
      window.dispatchEvent(
        new CustomEvent("printflow:shops-updated", { detail: { shop: finalShop } })
      );
    } catch {}
  }

  return finalShop;
}

export function deleteShop(id: string): boolean {
  const shops = getAllShops();
  const filtered = shops.filter((s) => s.id !== id);
  if (filtered.length === shops.length) return false;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SHOPS_KEY, JSON.stringify(filtered));
      window.dispatchEvent(
        new CustomEvent("printflow:shops-updated", { detail: { deletedId: id } })
      );
    } catch {}
  }
  return true;
}

export function toggleShopStatus(id: string): "ACTIVE" | "SUSPENDED" | null {
  const shops = getAllShops();
  const shop = shops.find((s) => s.id === id);
  if (!shop) return null;

  const newStatus = shop.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  saveShop({
    ...shop,
    status: newStatus,
  });
  return newStatus;
}

// ── Users Repository ──
export function getAllUsers(): User[] {
  if (typeof window === "undefined") return DEFAULT_ALL_USERS;

  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}

  // Seed default users if not present
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(DEFAULT_ALL_USERS));
  } catch {}
  return DEFAULT_ALL_USERS;
}

export function getUserById(id: string): User | undefined {
  const users = getAllUsers();
  return users.find((u) => u.id === id);
}

export function saveUser(user: User): User {
  const users = getAllUsers();
  const existingIdx = users.findIndex((u) => u.id === user.id);
  const now = new Date().toISOString();

  const finalUser: User = {
    ...user,
    updatedAt: now,
  };

  let updatedUsers: User[];
  if (existingIdx >= 0) {
    updatedUsers = [...users];
    updatedUsers[existingIdx] = finalUser;
  } else {
    updatedUsers = [...users, finalUser];
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(updatedUsers));
      window.dispatchEvent(
        new CustomEvent("printflow:users-updated", { detail: { user: finalUser } })
      );
    } catch {}
  }

  return finalUser;
}

export function deleteUser(id: string): boolean {
  const users = getAllUsers();
  const filtered = users.filter((u) => u.id !== id);
  if (filtered.length === users.length) return false;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(filtered));
      window.dispatchEvent(
        new CustomEvent("printflow:users-updated", { detail: { deletedId: id } })
      );
    } catch {}
  }
  return true;
}

export function updateUserRole(id: string, newRole: UserRole): boolean {
  const users = getAllUsers();
  const user = users.find((u) => u.id === id);
  if (!user) return false;

  saveUser({
    ...user,
    role: newRole,
  });
  return true;
}

// ── Metrics Aggregator for Admin ──
export function getPlatformMetrics(orders: PrintOrder[] = []) {
  const shops = getAllShops();
  const users = getAllUsers();

  const activeShops = shops.filter((s) => s.status === "ACTIVE").length;
  const suspendedShops = shops.filter((s) => s.status === "SUSPENDED").length;

  const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const completedOrders = orders.filter((o) =>
    ["COLLECTED", "COMPLETED"].includes(o.status)
  ).length;
  const activeOrders = orders.filter((o) =>
    ["SUBMITTED", "ORDER_RECEIVED", "PAYMENT_PENDING", "ACCEPTED", "PRINTING", "QUALITY_CHECK", "READY"].includes(o.status)
  ).length;

  const ownersCount = users.filter((u) => u.role === "PRINT_CENTER_OWNER").length;
  const customersCount = users.filter((u) => u.role === "CUSTOMER").length;
  const adminsCount = users.filter((u) => u.role === "ADMIN").length;

  return {
    totalShops: shops.length,
    activeShops,
    suspendedShops,
    totalUsers: users.length,
    ownersCount,
    customersCount,
    adminsCount,
    totalOrders: orders.length,
    activeOrders,
    completedOrders,
    totalRevenue,
  };
}
