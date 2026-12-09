"use client";

import { useEffect } from "react";
import { useUser } from "@clerk/nextjs";
import { signInWithCustomToken, signOut } from "firebase/auth";
import { useAuth } from "@/contexts/auth-context";
import type { UserRole, User, PrintCenter } from "@/lib/types";
import { saveUser, saveShop, getAllShops, getAllUsers, isUserAdmin, slugify } from "@/lib/multi-shop";
import {
  saveUserToDB,
  saveShopToDB,
  getShopForUserFromDB,
} from "@/lib/db-service";
import { auth } from "@/lib/firebase";

import { useClerkConfig } from "./clerk-provider-wrapper";

export function ClerkAuthSync() {
  const { isConfigured } = useClerkConfig();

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
    let cancelled = false;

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

      const trialExpiry = new Date();
      trialExpiry.setDate(trialExpiry.getDate() + 7);

      let resolvedCenterId = existingShop ? existingShop.id : null;
      let starterShopToSync: PrintCenter | null = null;

      // Auto-provision default starter shop for new shop owners without showing onboarding modal
      if (role === "PRINT_CENTER_OWNER" && !existingShop) {
        const ownerDisplayName = clerkUser.fullName || clerkUser.firstName || "Shop Owner";
        const autoShopName = clerkUser.fullName
          ? `${clerkUser.fullName}'s Xerox & Print Center`
          : "QuickPrint Xerox Center";
        const autoSlug = slugify(ownerDisplayName) || `shop-${clerkUser.id.slice(0, 6)}`;
        const starterShop: PrintCenter = {
          id: `center_${clerkUser.id.replace(/[^a-zA-Z0-9]/g, "_")}`,
          ownerId: clerkUser.id,
          name: autoShopName,
          slug: autoSlug,
          address: "Shop Location (Set in Settings)",
          phone: clerkUser.primaryPhoneNumber?.phoneNumber || "+91 98765 43210",
          upiId: "quickprint@okhdfcbank",
          status: "ACTIVE",
          subscriptionStatus: "TRIAL",
          subscriptionPlanName: "7-Day Free Starter Trial",
          trialEndsAt: trialExpiry.toISOString(),
          subscriptionEndsAt: trialExpiry.toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        saveShop(starterShop);
        starterShopToSync = starterShop;
        resolvedCenterId = starterShop.id;

        try {
          if (!localStorage.getItem("printflow_shop_info")) {
            localStorage.setItem(
              "printflow_shop_info",
              JSON.stringify({
                name: autoShopName,
                slug: autoSlug,
                ownerName: ownerDisplayName,
                phone: starterShop.phone,
                address: starterShop.address,
                upiId: starterShop.upiId,
                openTime: "08:30",
                closeTime: "21:00",
              })
            );
          }
        } catch {}
      }

      // Check existing user to preserve subscription or assign 7-Day Free Trial
      const allUsers = getAllUsers();
      const existingUser = allUsers.find((u) => u.id === clerkUser.id || u.email.toLowerCase() === email.toLowerCase());

      const subscriptionStatus =
        existingUser?.subscriptionStatus || (isSoleAdmin ? "ACTIVE" : "TRIAL");
      const trialEndsAt =
        existingUser?.trialEndsAt || (isSoleAdmin ? undefined : trialExpiry.toISOString());
      const subscriptionEndsAt =
        existingUser?.subscriptionEndsAt || (isSoleAdmin ? new Date(Date.now() + 3650 * 86400000).toISOString() : trialExpiry.toISOString());
      const subscriptionPlanId = isSoleAdmin
        ? "admin_unlimited"
        : existingUser?.subscriptionPlanId === "admin_unlimited"
        ? "plan_trial_7d"
        : existingUser?.subscriptionPlanId || "plan_trial_7d";
      const subscriptionPlanName = isSoleAdmin
        ? "Platform SuperAdmin"
        : existingUser?.subscriptionPlanName === "Platform SuperAdmin"
        ? "7-Day Free Starter Trial"
        : existingUser?.subscriptionPlanName || "7-Day Free Starter Trial";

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

      // Update local user state immediately
      saveUser(activeUser);
      setExternalUser(activeUser);

      // Ensure starter or existing shop syncs via /api/shops as well as Firebase auth sync
      const targetShopToSync = starterShopToSync || existingShop || null;

      // Exchange Clerk session for Firebase custom token and persist user/shop
      (async () => {
        try {
          if (!existingShop && role === "PRINT_CENTER_OWNER") {
            const dbExisting = await getShopForUserFromDB(clerkUser.id);
            if (dbExisting && !cancelled) {
              saveShop(dbExisting);
              resolvedCenterId = dbExisting.id;
              activeUser.printCenterId = dbExisting.id;
              saveUser(activeUser);
              setExternalUser(activeUser);
            } else if (starterShopToSync) {
              await saveShopToDB(starterShopToSync);
            }
          } else if (targetShopToSync) {
            await saveShopToDB(targetShopToSync);
          }

          if (auth && auth.currentUser?.uid !== clerkUser.id) {
            const res = await fetch("/api/auth/firebase-token", { method: "POST" });
            if (res.ok) {
              const data = await res.json();
              if (data?.success && data?.token && !cancelled) {
                await signInWithCustomToken(auth, data.token);
              }
            }
          }
          if (!cancelled && auth?.currentUser?.uid === clerkUser.id) {
            if (targetShopToSync) {
              await saveShopToDB(targetShopToSync);
            }
            await saveUserToDB(activeUser);
          }
        } catch (err) {
          console.warn("Firebase auth sync skipped:", err instanceof Error ? err.message : String(err));
        }
      })();
    } else if (isLoaded && !isSignedIn) {
      if (auth?.currentUser) {
        signOut(auth).catch(() => {});
      }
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

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, clerkUser, setExternalUser]);

  return null;
}
