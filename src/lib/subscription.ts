/* =============================================
   PrintFlow — Subscription & 7-Day Free Trial Engine
   Manages SaaS tiers, 7-day trial assignment upon sign-in,
   and SuperAdmin subscription control.
   ============================================= */

import type { SubscriptionPlan, SubscriptionStatus, User, PrintCenter, SubscriptionPayment } from "./types";

export const DEFAULT_TRIAL_DAYS = 7;

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "plan_trial_7d",
    name: "7-Day Free Starter Trial",
    description: "Automatic full-featured access for newly registered Xerox owners.",
    price: 0,
    interval: "MONTHLY",
    trialDays: 7,
    features: [
      "Full Xerox POS & Queue access",
      "Up to 100 print jobs",
      "Customer QR code portal",
      "Document auto-purge privacy",
      "Live order updates",
    ],
    isDefault: true,
    active: true,
    createdAt: "2026-08-01T00:00:00Z",
    updatedAt: "2026-08-01T00:00:00Z",
  },
  {
    id: "plan_pro_monthly",
    name: "Pro Xerox Hub",
    description: "For active print centers handling daily high-volume printing.",
    price: 499,
    interval: "MONTHLY",
    trialDays: 7,
    features: [
      "Unlimited print orders",
      "Custom shop URL & branded QR",
      "UPI & Counter payment tracking",
      "SMS & WhatsApp notifications",
      "Priority customer outreach",
    ],
    isDefault: false,
    active: true,
    createdAt: "2026-08-01T00:00:00Z",
    updatedAt: "2026-08-01T00:00:00Z",
  },
  {
    id: "plan_business_annual",
    name: "Business Annual Hub",
    description: "Best value for established print networks & multi-counter shops.",
    price: 4999,
    interval: "YEARLY",
    trialDays: 14,
    features: [
      "Everything in Pro plan",
      "Multi-counter operator logins",
      "Custom branding & domain",
      "2 Months free included",
      "Dedicated account manager",
    ],
    isDefault: false,
    active: true,
    createdAt: "2026-08-01T00:00:00Z",
    updatedAt: "2026-08-01T00:00:00Z",
  },
];

const PLANS_STORAGE_KEY = "printflow_subscription_plans";

export function getSubscriptionPlans(): SubscriptionPlan[] {
  if (typeof window === "undefined") return DEFAULT_SUBSCRIPTION_PLANS;
  try {
    const raw = localStorage.getItem(PLANS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}

  try {
    localStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(DEFAULT_SUBSCRIPTION_PLANS));
  } catch {}
  return DEFAULT_SUBSCRIPTION_PLANS;
}

export function saveSubscriptionPlan(plan: SubscriptionPlan): SubscriptionPlan {
  const plans = getSubscriptionPlans();
  const existingIdx = plans.findIndex((p) => p.id === plan.id);
  const now = new Date().toISOString();

  let updated: SubscriptionPlan[];
  const finalPlan = { ...plan, updatedAt: now };

  if (finalPlan.isDefault) {
    // If setting as default, unmark other defaults
    plans.forEach((p) => {
      p.isDefault = false;
    });
  }

  if (existingIdx >= 0) {
    updated = [...plans];
    updated[existingIdx] = finalPlan;
  } else {
    updated = [...plans, finalPlan];
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent("printflow:plans-updated", { detail: { plan: finalPlan } })
      );
    } catch {}
  }

  return finalPlan;
}

export function deleteSubscriptionPlan(id: string): boolean {
  const plans = getSubscriptionPlans();
  const filtered = plans.filter((p) => p.id !== id);
  if (filtered.length === plans.length) return false;

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(filtered));
      window.dispatchEvent(
        new CustomEvent("printflow:plans-updated", { detail: { deletedId: id } })
      );
    } catch {}
  }
  return true;
}

export function getDefaultPlan(): SubscriptionPlan {
  const plans = getSubscriptionPlans();
  const defaultPlan = plans.find((p) => p.isDefault && p.active);
  return defaultPlan || plans[0] || DEFAULT_SUBSCRIPTION_PLANS[0];
}

/**
 * Calculates trial expiration date from now (default 7 days).
 */
export function calculateTrialExpiry(days: number = DEFAULT_TRIAL_DAYS): string {
  const target = new Date();
  target.setDate(target.getDate() + days);
  return target.toISOString();
}

/**
 * Evaluates the real-time effective subscription status.
 * If trial period or subscription period has elapsed, marks as EXPIRED.
 */
export function evaluateSubscriptionStatus(item: {
  subscriptionStatus?: SubscriptionStatus;
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
}): SubscriptionStatus {
  const rawStatus = item.subscriptionStatus || "TRIAL";

  if (rawStatus === "MANUAL" || rawStatus === "LOCKED" || rawStatus === "PENDING") {
    return rawStatus;
  }

  const now = Date.now();

  if (rawStatus === "ACTIVE") {
    if (item.subscriptionEndsAt) {
      const expTime = new Date(item.subscriptionEndsAt).getTime();
      if (!isNaN(expTime) && expTime < now) {
        return "EXPIRED";
      }
    }
    return "ACTIVE";
  }

  // TRIAL check
  if (rawStatus === "TRIAL") {
    const trialDate = item.trialEndsAt || item.subscriptionEndsAt;
    if (trialDate) {
      const expTime = new Date(trialDate).getTime();
      if (!isNaN(expTime) && expTime < now) {
        return "EXPIRED";
      }
    }
    return "TRIAL";
  }

  return rawStatus;
}

/**
 * Formats date into readable string, e.g. "15 Oct 2026"
 */
export function formatExpiryDisplay(dateStr?: string): string {
  if (!dateStr) return "N/A";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "N/A";
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "N/A";
  }
}

/**
 * Calculates remaining days until expiration.
 */
export function getDaysRemaining(dateStr?: string): number {
  if (!dateStr) return 0;
  try {
    const expTime = new Date(dateStr).getTime();
    if (isNaN(expTime)) return 0;
    const diffMs = expTime - Date.now();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  } catch {
    return 0;
  }
}

/**
 * Checks if subscription/trial is expiring soon (<= 3 days and >= 0 days)
 */
export function isExpiringSoon(dateStr?: string, thresholdDays: number = 3): boolean {
  if (!dateStr) return false;
  const days = getDaysRemaining(dateStr);
  return days > 0 && days <= thresholdDays;
}

// ── SUBSCRIPTION PAYMENTS STORAGE ──

const SUB_PAYMENTS_STORAGE_KEY = "printflow_subscription_payments";

export const DEFAULT_SUBSCRIPTION_PAYMENTS: SubscriptionPayment[] = [
  {
    id: "sub_pay_aeons_01",
    shopId: "shop_aeons_hub_01",
    shopName: "Aeons Print Hub",
    userId: "user_aeons_owner",
    userEmail: "aeonslab@gmail.com",
    userName: "Sudhanshu Kumar",
    planId: "plan_pro_monthly",
    planName: "Pro Xerox Hub",
    billingCycle: "MONTHLY",
    paymentMethod: "UPI",
    amount: 499,
    paymentDate: new Date().toISOString().split("T")[0],
    referenceId: "UPI9823471029",
    status: "PAID",
    createdAt: new Date().toISOString(),
  },
];

export function getSubscriptionPayments(): SubscriptionPayment[] {
  if (typeof window === "undefined") return DEFAULT_SUBSCRIPTION_PAYMENTS;
  try {
    const raw = localStorage.getItem(SUB_PAYMENTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return DEFAULT_SUBSCRIPTION_PAYMENTS;
}

export function saveSubscriptionPayment(payment: SubscriptionPayment): SubscriptionPayment[] {
  const current = getSubscriptionPayments();
  const updated = [payment, ...current.filter((p) => p.id !== payment.id)];
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SUB_PAYMENTS_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(
        new CustomEvent("printflow:sub-payments-updated", { detail: { payment } })
      );
    } catch {}
  }
  return updated;
}
