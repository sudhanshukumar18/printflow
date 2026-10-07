"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { CustomerApp } from "@/components/customer/customer-app";
import { OwnerApp } from "@/components/print-center/owner-app";
import { AuthScreen } from "@/components/auth/auth-screen";
import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { getCachedPlatformConfig, subscribePlatformConfig } from "@/lib/db-service";
import { SOLE_ADMIN_EMAIL } from "@/lib/multi-shop";

export default function Home() {
  const { user, isLoading } = useAuth();
  const [isCustomerMode, setIsCustomerMode] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [platformConfig, setPlatformConfig] = useState(getCachedPlatformConfig());

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const isCustomer =
        params.has("store") ||
        params.has("shop") ||
        params.get("mode") === "customer";
      setIsCustomerMode(isCustomer);
    }

    const unsub = subscribePlatformConfig((cfg) => {
      setPlatformConfig(cfg);
    });
    return () => unsub();
  }, []);

  if (isLoading || !mounted) {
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
            Loading...
          </p>
        </div>
      </div>
    );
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
