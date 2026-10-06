"use client";

import { useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/auth-context";
import { evaluateSubscriptionStatus, getDaysRemaining, isExpiringSoon } from "@/lib/subscription";
import type { SubscriptionStatus } from "@/lib/types";

export function useSubscription() {
  const { user } = useAuth();

  const status: SubscriptionStatus = useMemo(() => {
    if (!user) return "TRIAL";
    if (user.role === "ADMIN") return "ACTIVE";
    return evaluateSubscriptionStatus({
      subscriptionStatus: user.subscriptionStatus,
      trialEndsAt: user.trialEndsAt,
      subscriptionEndsAt: user.subscriptionEndsAt,
    });
  }, [user]);

  const daysRemaining = useMemo(() => {
    if (!user) return 7;
    return getDaysRemaining(user.trialEndsAt || user.subscriptionEndsAt);
  }, [user]);

  const isExpired = status === "EXPIRED" || status === "LOCKED";
  const isTrial = status === "TRIAL";
  const isActive = status === "ACTIVE" || status === "MANUAL";
  const isReadOnly = isExpired;

  /**
   * Guards mutations in read-only mode.
   * If expired, triggers a blocked alert event and returns false.
   */
  const checkCanMutate = useCallback(
    (actionName: string = "This action"): boolean => {
      if (user?.role === "ADMIN") return true;
      if (isReadOnly) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("printflow:subscription-blocked", {
              detail: { action: actionName },
            })
          );
        }
        return false;
      }
      return true;
    },
    [user, isReadOnly]
  );

  return {
    status,
    planName: user?.subscriptionPlanName || (isTrial ? "7-Day Free Starter Trial" : "Standard Plan"),
    daysRemaining,
    isExpired,
    isTrial,
    isActive,
    isReadOnly,
    checkCanMutate,
  };
}
