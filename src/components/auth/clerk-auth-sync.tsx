"use client";

import { useEffect } from "react";
import { useUser } from "@clerk/nextjs";
import { useAuth } from "@/contexts/auth-context";
import type { UserRole, User } from "@/lib/types";
import { saveUser, getAllShops, getAllUsers, isUserAdmin } from "@/lib/multi-shop";
import { saveUserToDB } from "@/lib/db-service";

export function ClerkAuthSync() {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const isConfigured = Boolean(publishableKey) && !publishableKey?.includes("placeholder");

  if (!isConfigured) {
    return null;
  }

  return <ClerkAuthSyncInternal />;
}

function ClerkAuthSyncInternal() {
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const { setExternalUser } = useAuth();

  useEffect(() => {
    if (!isLoaded || !setExternalUser) return;

    if (isSignedIn && clerkUser) {
      const email = clerkUser.primaryEmailAddress?.emailAddress || "";
      const metadataRole = (
        (clerkUser.publicMetadata?.role as string) ||
        (clerkUser.unsafeMetadata?.role as string) ||
        ""
      ).toLowerCase();

      // Check if user is Admin — STRICTLY only sudhanshu18k@gmail.com
      const isSoleAdmin = isUserAdmin({
        id: clerkUser.id,
        email,
        fullName: "",
        role: "PRINT_CENTER_OWNER",
        createdAt: "",
        updatedAt: "",
      });

      let role: UserRole = isSoleAdmin ? "ADMIN" : "PRINT_CENTER_OWNER";
      if (!isSoleAdmin && metadataRole === "customer") {
        role = "CUSTOMER";
      }

      // Check existing shop association (QuickPrint Hub center_001 is linked to aeonslab@gmail.com)
      const allShops = getAllShops();
      const existingShop = allShops.find(
        (s) =>
          s.ownerId === clerkUser.id ||
          (s.id === "center_001" && (email.toLowerCase() === "aeonslab@gmail.com" || email.toLowerCase() === "owner@quickprint.com"))
      );

      const resolvedCenterId = existingShop ? existingShop.id : (role === "PRINT_CENTER_OWNER" ? null : null);

      // Check existing user to preserve subscription or assign 7-Day Free Trial
      const allUsers = getAllUsers();
      const existingUser = allUsers.find((u) => u.id === clerkUser.id || u.email.toLowerCase() === email.toLowerCase());

      const trialExpiry = new Date();
      trialExpiry.setDate(trialExpiry.getDate() + 7);

      const subscriptionStatus =
        existingUser?.subscriptionStatus || (isSoleAdmin ? "ACTIVE" : "TRIAL");
      const trialEndsAt =
        existingUser?.trialEndsAt || (isSoleAdmin ? undefined : trialExpiry.toISOString());
      const subscriptionEndsAt =
        existingUser?.subscriptionEndsAt || (isSoleAdmin ? new Date(Date.now() + 3650 * 86400000).toISOString() : trialExpiry.toISOString());
      const subscriptionPlanId =
        existingUser?.subscriptionPlanId || (isSoleAdmin ? "admin_unlimited" : "plan_trial_7d");
      const subscriptionPlanName =
        existingUser?.subscriptionPlanName || (isSoleAdmin ? "Platform SuperAdmin" : "7-Day Free Starter Trial");

      const activeUser: User = {
        id: clerkUser.id,
        fullName: clerkUser.fullName || clerkUser.firstName || clerkUser.username || (email.toLowerCase() === "aeonslab@gmail.com" ? "AeonsLab" : "Shop Owner"),
        email: email || "aeonslab@gmail.com",
        phone: clerkUser.primaryPhoneNumber?.phoneNumber || "",
        role,
        printCenterId: resolvedCenterId,
        avatarUrl: clerkUser.imageUrl || undefined,
        subscriptionStatus,
        subscriptionPlanId,
        subscriptionPlanName,
        trialEndsAt,
        subscriptionEndsAt,
        lastActiveAt: new Date().toISOString(),
        createdAt: existingUser?.createdAt || (clerkUser.createdAt ? new Date(clerkUser.createdAt).toISOString() : new Date().toISOString()),
        updatedAt: new Date().toISOString(),
      };

      // Register or update in platform user registry (Firestore + local)
      saveUserToDB(activeUser).catch((err) => console.error("Firestore user sync error:", err));
      saveUser(activeUser);
      setExternalUser(activeUser);
    } else if (isLoaded && !isSignedIn) {
      // If we are on customer link (?store= or ?shop=), preserve guest customer state
      const isCustomer = typeof window !== "undefined" && (
        window.location.search.includes("store=") ||
        window.location.search.includes("shop=") ||
        window.location.search.includes("mode=customer")
      );
      if (!isCustomer) {
        setExternalUser(null);
      }
    }
  }, [isLoaded, isSignedIn, clerkUser, setExternalUser]);

  return null;
}
