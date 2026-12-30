"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/auth-context";
import { getCachedPlatformConfig } from "@/lib/platform-config";
import { SOLE_ADMIN_EMAIL } from "@/lib/multi-shop";

const emptySubscribe = () => () => {};
const subscribeUrlChange = (cb: () => void) => {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};
const getCustomerModeSnapshot = () => {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return (
    params.has("store") ||
    params.has("shop") ||
    params.get("mode") === "customer"
  );
};

function RouteChunkFallback({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      className="pf-page"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: "32px", fontWeight: 700, marginBottom: 8 }}>
          <span className="pf-gradient-text">PrintFlow</span>
        </div>
        <p style={{ color: "var(--pf-text-tertiary)", fontSize: 14 }}>
          {label}
        </p>
      </div>
    </div>
  );
}

const CustomerApp = dynamic(
  () => import("@/components/customer/customer-app").then((m) => m.CustomerApp),
  { ssr: false, loading: () => <RouteChunkFallback label="Opening print shop..." /> }
);

const OwnerApp = dynamic(
  () => import("@/components/print-center/owner-app").then((m) => m.OwnerApp),
  { ssr: false, loading: () => <RouteChunkFallback label="Loading dashboard..." /> }
);

const AuthScreen = dynamic(
  () => import("@/components/auth/auth-screen").then((m) => m.AuthScreen),
  { ssr: false, loading: () => <RouteChunkFallback label="Preparing sign in..." /> }
);

const MaintenanceScreen = dynamic(
  () => import("@/components/maintenance/maintenance-screen").then((m) => m.MaintenanceScreen),
  { ssr: false }
);

export default function Home() {
  const { user, isLoading } = useAuth();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const isCustomerMode = useSyncExternalStore(
    subscribeUrlChange,
    getCustomerModeSnapshot,
    () => false
  );
  const [platformConfig, setPlatformConfig] = useState(getCachedPlatformConfig());

  useEffect(() => {
    if (typeof window !== "undefined") {
      const handleLocalUpdate = (e: Event) => {
        const customEvent = e as CustomEvent<typeof platformConfig>;
        if (customEvent.detail) {
          setPlatformConfig(customEvent.detail);
        }
      };
      window.addEventListener("printflow:platform-config-updated", handleLocalUpdate);

      // Refresh global config once on idle without blocking initial bundle on Firebase SDK
      const timer = setTimeout(() => {
        void import("@/lib/db-service")
          .then(({ getPlatformConfigFromDB }) => getPlatformConfigFromDB())
          .then((cfg) => setPlatformConfig(cfg))
          .catch(() => {});
      }, 600);

      return () => {
        clearTimeout(timer);
        window.removeEventListener("printflow:platform-config-updated", handleLocalUpdate);
      };
    }
  }, []);

  if (isLoading || !mounted) {
    return <RouteChunkFallback />;
  }

  // Check Maintenance Mode (SuperAdmin strictly aeonslab@gmail.com bypasses maintenance)
  const isSuperAdmin = Boolean(
    user?.email && user.email.toLowerCase().trim() === SOLE_ADMIN_EMAIL.toLowerCase()
  );

  if (platformConfig.maintenanceModeActive && !isSuperAdmin) {
    return <MaintenanceScreen />;
  }

  // When customer opens the link provided by the shop owner (?store=quickprint)
  if (isCustomerMode) {
    return <CustomerApp />;
  }

  // If owner signed out, show the Owner Sign In screen
  if (!user) {
    return <AuthScreen />;
  }

  // Default: ALWAYS show the Print Center Owner Dashboard
  return <OwnerApp />;
}
