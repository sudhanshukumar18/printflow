/* =============================================
   PrintFlow — Auth Context
   Client-side authentication state management
   ============================================= */

"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import type { User, UserRole, PrintCenter } from "@/lib/types";
import { DEMO_USERS } from "@/lib/mock-data";
import { isUserAdmin, DEFAULT_ALL_USERS, saveUser, saveShop, slugify } from "@/lib/multi-shop";
import { calculateTrialExpiry } from "@/lib/subscription";
import { getCachedPlatformConfig } from "@/lib/platform-config";
import { useClerkConfig } from "@/components/auth/clerk-provider-wrapper";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, role: UserRole) => Promise<void>;
  logout: () => void;
  switchRole: (role: UserRole) => void;
  setExternalUser?: (user: User | null) => void;
  refreshUser?: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { isConfigured: isClerkActive } = useClerkConfig();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Default to shop owner for root visits, or customer if store link is used
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const search = window.location.search;
        const params = new URLSearchParams(search);
        const isCustomerLink = params.has("store") || params.has("shop") || params.get("mode") === "customer";

        if (isCustomerLink) {
          const savedContact = localStorage.getItem("printflow_customer_contact");
          let contactName = "Guest Customer";
          let contactPhone = "";
          if (savedContact) {
            try {
              const parsed = JSON.parse(savedContact);
              if (parsed.name) contactName = parsed.name;
              if (parsed.phone) contactPhone = parsed.phone;
            } catch {}
          }
          const customerUser: User = {
            id: `customer_guest`,
            fullName: contactName,
            email: "guest@quickprint.com",
            phone: contactPhone,
            role: "CUSTOMER",
            printCenterId: "center_001",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          setUser(customerUser);
          localStorage.setItem("printflow_user", JSON.stringify(customerUser));
        } else if (isClerkActive) {
          const savedUser = localStorage.getItem("printflow_user");
          if (savedUser) {
            try {
              const parsed = JSON.parse(savedUser);
              if (parsed && parsed.id && parsed.id !== "owner_admin") {
                if (isUserAdmin(parsed)) {
                  parsed.role = "ADMIN";
                } else if (parsed.role === "ADMIN") {
                  parsed.role = "PRINT_CENTER_OWNER";
                  try {
                    localStorage.setItem("printflow_user", JSON.stringify(parsed));
                    localStorage.setItem("printflow_user_role", "PRINT_CENTER_OWNER");
                  } catch {}
                }
                setUser(parsed);
              } else {
                setUser(null);
              }
            } catch {
              setUser(null);
            }
          } else {
            setUser(null);
          }
        } else {
          let initialUser: User = DEMO_USERS[1];
          const explicitRole = localStorage.getItem("printflow_user_role");
          if (explicitRole === "ADMIN" && isUserAdmin(DEFAULT_ALL_USERS[0])) {
            initialUser = DEFAULT_ALL_USERS[0];
          }
          if (!isUserAdmin(initialUser) && initialUser.role === "ADMIN") {
            initialUser.role = "PRINT_CENTER_OWNER";
          }
          setUser(initialUser);
          localStorage.setItem("printflow_user", JSON.stringify(initialUser));
        }
      } catch {
        setUser(null);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isClerkActive]);

  const login = useCallback(async (email: string, _password: string) => {
    setIsLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 800));

    // Find user by email or default to customer
    const foundUser = DEFAULT_ALL_USERS.find((u) => u.email.toLowerCase() === email.toLowerCase());
    let loggedInUser: User = foundUser || {
      ...DEMO_USERS[0],
      email,
      fullName: email.split("@")[0],
    };

    if (isUserAdmin(loggedInUser)) {
      loggedInUser = { ...loggedInUser, role: "ADMIN" };
    }

    setUser(loggedInUser);
    localStorage.setItem("printflow_user", JSON.stringify(loggedInUser));
    localStorage.setItem("printflow_user_role", loggedInUser.role);
    setIsLoading(false);
  }, []);

  const signup = useCallback(
    async (name: string, email: string, _password: string, role: UserRole) => {
      setIsLoading(true);
      await new Promise((resolve) => setTimeout(resolve, 800));

      const isAdminUser = isUserAdmin({ email, fullName: name, id: "", role, createdAt: "", updatedAt: "" });
      const config = getCachedPlatformConfig();
      const trialDays = config.growthEngineActive ? (config.trialDurationDays || 7) : 0;
      const planName = trialDays === 30 ? "1-Month (30 Days) Free Starter Trial" : `${trialDays}-Day Free Starter Trial`;
      const planId = trialDays === 30 ? "plan_trial_30d" : "plan_trial_7d";
      const userId = `user_${Date.now()}`;
      const centerId = `center_${Date.now()}`;

      if (role === "PRINT_CENTER_OWNER") {
        const starterShop: PrintCenter = {
          id: centerId,
          ownerId: userId,
          name: `${name}'s Xerox Center`,
          slug: slugify(name) || `shop-${Date.now()}`,
          address: "Shop Location (Set in Settings)",
          phone: "+91 98765 43210",
          upiId: "quickprint@okhdfcbank",
          status: "ACTIVE",
          subscriptionStatus: trialDays > 0 ? "TRIAL" : "EXPIRED",
          subscriptionPlanName: planName,
          trialEndsAt: trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString(),
          subscriptionEndsAt: trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        saveShop(starterShop);
        try {
          if (!localStorage.getItem("printflow_shop_info")) {
            localStorage.setItem(
              "printflow_shop_info",
              JSON.stringify({
                name: starterShop.name,
                slug: starterShop.slug,
                ownerName: name,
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

      const newUser: User = {
        id: userId,
        fullName: name,
        email,
        role: isAdminUser ? "ADMIN" : role === "ADMIN" ? "PRINT_CENTER_OWNER" : role,
        printCenterId: role === "PRINT_CENTER_OWNER" ? centerId : null,
        subscriptionStatus: isAdminUser ? "ACTIVE" : trialDays > 0 ? "TRIAL" : "EXPIRED",
        subscriptionPlanId: isAdminUser ? "admin_unlimited" : planId,
        subscriptionPlanName: isAdminUser ? "Platform SuperAdmin" : planName,
        trialEndsAt: isAdminUser ? undefined : trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString(),
        subscriptionEndsAt: isAdminUser ? new Date(Date.now() + 3650 * 86400000).toISOString() : trialDays > 0 ? calculateTrialExpiry(trialDays) : new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      saveUser(newUser);
      setUser(newUser);
      localStorage.setItem("printflow_user", JSON.stringify(newUser));
      localStorage.setItem("printflow_user_role", newUser.role);
      setIsLoading(false);
    },
    []
  );

  const logout = useCallback(() => {
    setUser(null);
    localStorage.removeItem("printflow_user");
    localStorage.removeItem("printflow_user_role");
  }, []);

  // Switch role helper for testing & admin
  const switchRole = useCallback((role: UserRole) => {
    let targetUser: User;
    if (role === "ADMIN") {
      targetUser = DEFAULT_ALL_USERS[0]; // Admin Super
    } else if (role === "PRINT_CENTER_OWNER") {
      targetUser = DEMO_USERS[1];
    } else {
      targetUser = DEMO_USERS[0];
    }

    setUser(targetUser);
    localStorage.setItem("printflow_user", JSON.stringify(targetUser));
    localStorage.setItem("printflow_user_role", role);
  }, []);

  const setExternalUser = useCallback((newUser: User | null) => {
    let normalized = newUser;
    if (normalized) {
      if (isUserAdmin(normalized)) {
        normalized = { ...normalized, role: "ADMIN" };
      } else if (normalized.role === "ADMIN") {
        normalized = { ...normalized, role: "PRINT_CENTER_OWNER" };
      }
    }
    setUser((prev) => {
      if (!normalized && !prev) return prev;
      if (
        normalized &&
        prev &&
        prev.id === normalized.id &&
        prev.role === normalized.role &&
        prev.printCenterId === normalized.printCenterId &&
        prev.email === normalized.email &&
        prev.fullName === normalized.fullName &&
        prev.subscriptionStatus === normalized.subscriptionStatus
      ) {
        return prev;
      }
      return normalized;
    });
    if (normalized) {
      localStorage.setItem("printflow_user", JSON.stringify(normalized));
      localStorage.setItem("printflow_user_role", normalized.role);
    } else {
      localStorage.removeItem("printflow_user");
      localStorage.removeItem("printflow_user_role");
    }
  }, []);

  const refreshUser = useCallback(() => {
    try {
      const raw = localStorage.getItem("printflow_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isUserAdmin(parsed)) {
          parsed.role = "ADMIN";
        } else if (parsed.role === "ADMIN") {
          parsed.role = "PRINT_CENTER_OWNER";
        }
        setUser(parsed);
      }
    } catch {}
  }, []);

  const isAdmin = Boolean(user && isUserAdmin(user));

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        isAdmin,
        login,
        signup,
        logout,
        switchRole,
        setExternalUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
