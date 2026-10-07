"use client";

import React, { useState, useEffect } from "react";
import { AlertTriangle, Phone, RefreshCw } from "lucide-react";
import type { PlatformConfig } from "@/lib/types";
import { getCachedPlatformConfig, getPlatformConfigFromDB, subscribePlatformConfig } from "@/lib/db-service";

interface MaintenanceScreenProps {
  onAdminBypass?: () => void;
}

export function MaintenanceScreen({ onAdminBypass }: MaintenanceScreenProps) {
  const [config, setConfig] = useState<PlatformConfig>(getCachedPlatformConfig());
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    getPlatformConfigFromDB().then((c) => setConfig(c));
    const unsubscribe = subscribePlatformConfig((latest) => {
      setConfig(latest);
      // If maintenance was turned off, reload or bypass automatically!
      if (!latest.maintenanceModeActive) {
        window.location.reload();
      }
    });
    return () => unsubscribe();
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    const latest = await getPlatformConfigFromDB();
    setConfig(latest);
    if (!latest.maintenanceModeActive) {
      window.location.reload();
    } else {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const cleanPhone = (config.adminWhatsApp || "").replace(/\D/g, "");
  const waLink = cleanPhone ? `https://wa.me/91${cleanPhone.slice(-10)}?text=Hi%20PrintFlow%20Admin,%20checking%20on%20maintenance` : "";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(ellipse at top, #f8fafc 0%, #e2e8f0 100%)",
        padding: "24px 16px",
        fontFamily: "var(--font-geist-sans), -apple-system, sans-serif",
      }}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 520,
          background: "#ffffff",
          borderRadius: 24,
          padding: "48px 36px",
          boxShadow: "0 20px 40px -15px rgba(0, 0, 0, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.04)",
          textAlign: "center",
        }}
      >
        {/* Animated Warning Badge */}
        <div
          style={{
            width: 76,
            height: 76,
            borderRadius: "22px",
            background: "#fffbeb",
            border: "2px solid #fde68a",
            color: "#d97706",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 24,
            boxShadow: "0 8px 24px rgba(217, 119, 6, 0.15)",
          }}
        >
          <AlertTriangle size={38} />
        </div>

        {/* Small Status Pill */}
        <div style={{ marginBottom: 16 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 14px",
              borderRadius: 100,
              background: "#fef3c7",
              color: "#b45309",
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "#d97706",
              }}
            />
            SCHEDULED SYSTEM UPGRADE
          </span>
        </div>

        {/* Main Title */}
        <h1
          style={{
            fontSize: 26,
            fontWeight: 900,
            color: "#0f172a",
            margin: "0 0 12px 0",
            letterSpacing: "-0.02em",
          }}
        >
          Under Scheduled Maintenance
        </h1>

        {/* Dynamic Maintenance Message from Admin */}
        <p
          style={{
            fontSize: 15,
            color: "#475569",
            lineHeight: 1.6,
            margin: "0 0 32px 0",
          }}
        >
          {config.maintenanceMessage ||
            "We are currently upgrading the system. We'll be back shortly!"}
        </p>

        {/* WhatsApp Support Box if available */}
        {cleanPhone && (
          <div
            style={{
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              borderRadius: "14px",
              padding: "16px 20px",
              marginBottom: 24,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              textAlign: "left",
            }}
          >
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#166534", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                URGENT INQUIRIES
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#14532d" }}>
                Admin WhatsApp Support
              </div>
            </div>

            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: "10px",
                  background: "#16a34a",
                  color: "white",
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: "none",
                  boxShadow: "0 2px 6px rgba(22, 163, 74, 0.25)",
                }}
              >
                <Phone size={14} />
                Chat Now
              </a>
            )}
          </div>
        )}

        {/* Refresh Action */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            style={{
              width: "100%",
              padding: "13px",
              borderRadius: "12px",
              background: "#0f172a",
              color: "white",
              fontSize: 14,
              fontWeight: 700,
              border: "none",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.15)",
            }}
          >
            <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""} />
            {isRefreshing ? "Checking System Status..." : "Check Status & Refresh"}
          </button>
        </div>
      </div>
    </div>
  );
}
