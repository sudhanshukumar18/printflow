"use client";

import React, { useState, useEffect } from "react";
import {
  Settings, Zap, MessageCircle, AlertTriangle, Phone,
  Save, CheckCircle2, RotateCcw, Eye, ExternalLink, ShieldCheck
} from "lucide-react";
import type { PlatformConfig, TrialDurationOption } from "@/lib/types";
import {
  getCachedPlatformConfig,
  getPlatformConfigFromDB,
  savePlatformConfigToDB,
  subscribePlatformConfig,
} from "@/lib/db-service";

interface PlatformSettingsManagerProps {
  showToast?: (message: string) => void;
}

export function PlatformSettingsManager({ showToast }: PlatformSettingsManagerProps) {
  const [config, setConfig] = useState<PlatformConfig>(getCachedPlatformConfig());
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  // Subscribe to live Firestore updates
  useEffect(() => {
    // Initial fetch from DB
    getPlatformConfigFromDB().then((data) => {
      setConfig(data);
    });

    const unsubscribe = subscribePlatformConfig((latest) => {
      setConfig((prev) => {
        // Only override if user doesn't have unsaved local edits
        if (!hasChanges) {
          return latest;
        }
        return prev;
      });
    });

    return () => unsubscribe();
  }, [hasChanges]);

  // Handle duration change
  const handleDurationChange = (option: TrialDurationOption) => {
    const days = option === "30d" ? 30 : 7;
    const label = option === "30d" ? "1 Month (30 Days) Trial" : "7 Days Trial";
    setConfig((prev) => ({
      ...prev,
      trialDuration: option,
      trialDurationDays: days,
      trialDurationLabel: label,
    }));
    setHasChanges(true);
  };

  // Toggle Growth Engine
  const handleToggleGrowthEngine = async () => {
    const nextState = !config.growthEngineActive;
    const updated = {
      ...config,
      growthEngineActive: nextState,
    };
    setConfig(updated);
    // Instant save for toggle
    await savePlatformConfigToDB(updated);
    showToast?.(
      nextState
        ? `Growth Engine enabled: ${config.trialDurationDays}-day free trial active for new signups.`
        : "Growth Engine disabled: New signups will not receive automatic free trial."
    );
  };

  // Toggle Maintenance Mode
  const handleToggleMaintenanceMode = async () => {
    const nextState = !config.maintenanceModeActive;
    const updated = {
      ...config,
      maintenanceModeActive: nextState,
    };
    setConfig(updated);
    // Instant save for toggle
    await savePlatformConfigToDB(updated);
    showToast?.(
      nextState
        ? "⚠️ Maintenance Mode is now ACTIVE. Regular users will see the maintenance screen."
        : "✅ System is ONLINE. Regular users can now access PrintFlow normally."
    );
  };

  // Save all settings to Firestore
  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      await savePlatformConfigToDB(config);
      setHasChanges(false);
      setSaveSuccess(true);
      showToast?.("Platform Configuration saved successfully to Firestore.");
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to save platform configuration:", err);
      showToast?.("Failed to save settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  // Revert back to Firestore values
  const handleReset = async () => {
    const dbConfig = await getPlatformConfigFromDB();
    setConfig(dbConfig);
    setHasChanges(false);
    showToast?.("Reset configuration to server defaults.");
  };

  const cleanPhone = (config.adminWhatsApp || "").replace(/\D/g, "");
  const waLink = cleanPhone ? `https://wa.me/91${cleanPhone.slice(-10)}` : "";

  return (
    <div className="pf-animate-in" style={{ width: "100%", paddingBottom: 40 }}>
      {/* ── Top Header (Matching Screenshot 1) ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: "14px",
              background: "#e0f2fe",
              color: "#0284c7",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 2px 8px rgba(2, 132, 199, 0.12)",
            }}
          >
            <Settings size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", margin: "0 0 4px 0", letterSpacing: "-0.02em" }}>
              Platform Configuration
            </h1>
            <p style={{ fontSize: 13.5, color: "#64748b", margin: 0 }}>
              Manage global rules and contact information for all print shops.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "9px 15px",
              borderRadius: "10px",
              background: "#f1f5f9",
              color: "#475569",
              fontSize: 13,
              fontWeight: 600,
              border: "1px solid #e2e8f0",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <Eye size={15} />
            Preview Maintenance Screen
          </button>

          {hasChanges && (
            <button
              type="button"
              onClick={handleReset}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "9px 14px",
                borderRadius: "10px",
                background: "#ffffff",
                color: "#64748b",
                fontSize: 13,
                fontWeight: 600,
                border: "1px solid #cbd5e1",
                cursor: "pointer",
              }}
            >
              <RotateCcw size={15} />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isSaving}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 20px",
              borderRadius: "10px",
              background: hasChanges ? "#0284c7" : "#0284c7",
              color: "white",
              fontSize: 13.5,
              fontWeight: 700,
              border: "none",
              cursor: isSaving ? "not-allowed" : "pointer",
              boxShadow: "0 4px 14px rgba(2, 132, 199, 0.25)",
              opacity: isSaving ? 0.7 : 1,
              transition: "all 0.15s ease",
            }}
          >
            <Save size={16} />
            {isSaving ? "Saving to Cloud..." : "Save Configuration"}
          </button>
        </div>
      </div>

      {/* Success Banner */}
      {saveSuccess && (
        <div
          className="pf-animate-in"
          style={{
            padding: "12px 18px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            borderRadius: "12px",
            color: "#065f46",
            fontSize: 13.5,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 24,
          }}
        >
          <CheckCircle2 size={18} color="#059669" />
          Settings are synchronized in Firestore and live for all incoming print shops!
        </div>
      )}

      {/* ── Two Column Grid: Growth Engine & Admin WhatsApp (Screenshot 1) ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 24,
          marginBottom: 24,
          alignItems: "stretch",
        }}
      >
        {/* Card 1: Growth Engine */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "18px",
            border: "1px solid #e2e8f0",
            padding: "26px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.02)",
          }}
        >
          <div>
            {/* Lightning Icon Badge */}
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                background: "#f0f9ff",
                border: "1px solid #bae6fd",
                color: "#0284c7",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              <Zap size={22} fill="#0284c7" />
            </div>

            <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: "0 0 6px 0" }}>
              Growth Engine
            </h3>
            <p style={{ fontSize: 13.5, color: "#64748b", margin: "0 0 22px 0", lineHeight: 1.5 }}>
              Enable automatic free trials for all new users. This helps increase signup conversion rates and allows print shops to test features.
            </p>

            {/* Trial Duration Selector */}
            <div style={{ marginBottom: 24 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: 8,
                }}
              >
                TRIAL DURATION
              </label>
              <select
                value={config.trialDuration}
                onChange={(e) => handleDurationChange(e.target.value as TrialDurationOption)}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: "12px",
                  border: "1.5px solid #cbd5e1",
                  background: "#f8fafc",
                  fontSize: 14,
                  fontWeight: 600,
                  color: "#0f172a",
                  outline: "none",
                  cursor: "pointer",
                  transition: "border-color 0.15s ease",
                }}
              >
                <option value="7d">7 Days Trial</option>
                <option value="30d">1 Month (30 Days) Trial</option>
              </select>
            </div>
          </div>

          {/* Bottom Status & Switch */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 18,
              borderTop: "1px solid #f1f5f9",
            }}
          >
            <span
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                color: config.growthEngineActive ? "#059669" : "#94a3b8",
                letterSpacing: "0.04em",
                textTransform: "uppercase",
              }}
            >
              {config.growthEngineActive
                ? `ACTIVE (${config.trialDurationDays} DAYS)`
                : "INACTIVE (NO TRIAL)"}
            </span>

            {/* iOS-Style Switch */}
            <button
              type="button"
              onClick={handleToggleGrowthEngine}
              role="switch"
              aria-checked={config.growthEngineActive}
              style={{
                width: 52,
                height: 28,
                borderRadius: 14,
                background: config.growthEngineActive ? "#0284c7" : "#cbd5e1",
                position: "relative",
                border: "none",
                cursor: "pointer",
                padding: 3,
                transition: "background-color 0.2s ease",
              }}
            >
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  background: "#ffffff",
                  boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)",
                  transform: config.growthEngineActive ? "translateX(24px)" : "translateX(0px)",
                  transition: "transform 0.2s ease",
                }}
              />
            </button>
          </div>
        </div>

        {/* Card 2: Admin WhatsApp */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "18px",
            border: "1px solid #e2e8f0",
            padding: "26px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.02)",
          }}
        >
          <div>
            {/* WhatsApp Icon Badge */}
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "12px",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                color: "#16a34a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              <MessageCircle size={22} />
            </div>

            <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: "0 0 6px 0" }}>
              Admin WhatsApp
            </h3>
            <p style={{ fontSize: 13.5, color: "#64748b", margin: "0 0 22px 0", lineHeight: 1.5 }}>
              This is the primary contact method displayed to print shops when they need support or their subscription is expiring.
            </p>

            {/* WhatsApp Input Field */}
            <div style={{ marginBottom: 20 }}>
              <div style={{ position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    left: 14,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "#16a34a",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Phone size={17} />
                </div>
                <input
                  type="text"
                  value={config.adminWhatsApp || ""}
                  onChange={(e) => {
                    setConfig((prev) => ({ ...prev, adminWhatsApp: e.target.value }));
                    setHasChanges(true);
                  }}
                  placeholder="9699921161"
                  style={{
                    width: "100%",
                    padding: "12px 14px 12px 42px",
                    borderRadius: "12px",
                    border: "1.5px solid #cbd5e1",
                    background: "#f8fafc",
                    fontSize: 15,
                    fontWeight: 600,
                    color: "#0f172a",
                    outline: "none",
                    transition: "border-color 0.15s ease",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Test Link Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 18,
              borderTop: "1px solid #f1f5f9",
            }}
          >
            <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
              Direct Chat Verification
            </span>

            {waLink ? (
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: "#16a34a",
                  textDecoration: "none",
                }}
              >
                Test Link <ExternalLink size={13} />
              </a>
            ) : (
              <span style={{ fontSize: 12, color: "#94a3b8" }}>Enter number</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Maintenance Mode Card (Matching Screenshot 2) ── */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "18px",
          border: config.maintenanceModeActive ? "1.5px solid #f59e0b" : "1px solid #e2e8f0",
          padding: "26px",
          marginBottom: 24,
          boxShadow: config.maintenanceModeActive ? "0 4px 20px rgba(245, 158, 11, 0.1)" : "0 1px 3px rgba(0,0,0,0.02)",
          transition: "all 0.2s ease",
        }}
      >
        {/* Warning Icon Badge */}
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: "12px",
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#d97706",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 16,
          }}
        >
          <AlertTriangle size={22} />
        </div>

        <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: "0 0 6px 0" }}>
          Maintenance Mode
        </h3>
        <p style={{ fontSize: 13.5, color: "#64748b", margin: "0 0 20px 0", lineHeight: 1.5 }}>
          Temporarily lock out all regular users and display a maintenance screen. Only Super Admins can access the system while enabled.
        </p>

        {/* Maintenance Message Textarea */}
        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: "block",
              fontSize: 11,
              fontWeight: 800,
              color: "#64748b",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 8,
            }}
          >
            MAINTENANCE MESSAGE
          </label>
          <textarea
            rows={3}
            value={config.maintenanceMessage || ""}
            onChange={(e) => {
              setConfig((prev) => ({ ...prev, maintenanceMessage: e.target.value }));
              setHasChanges(true);
            }}
            placeholder="We are currently upgrading the system. We'll be back shortly!"
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: "12px",
              border: "1.5px solid #cbd5e1",
              background: "#f8fafc",
              fontSize: 14,
              color: "#0f172a",
              outline: "none",
              resize: "vertical",
              fontFamily: "inherit",
              lineHeight: 1.5,
            }}
          />
        </div>

        {/* Bottom Status & Switch */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 18,
            borderTop: "1px solid #f1f5f9",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: config.maintenanceModeActive ? "#d97706" : "#10b981",
                boxShadow: config.maintenanceModeActive
                  ? "0 0 0 3px rgba(217, 119, 6, 0.25)"
                  : "0 0 0 3px rgba(16, 185, 129, 0.25)",
              }}
            />
            <span
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                color: config.maintenanceModeActive ? "#d97706" : "#059669",
                letterSpacing: "0.04em",
                textTransform: "uppercase",
              }}
            >
              {config.maintenanceModeActive ? "MAINTENANCE ACTIVE (REGULAR USERS LOCKED)" : "SYSTEM ONLINE"}
            </span>
          </div>

          {/* iOS-Style Switch */}
          <button
            type="button"
            onClick={handleToggleMaintenanceMode}
            role="switch"
            aria-checked={config.maintenanceModeActive}
            style={{
              width: 52,
              height: 28,
              borderRadius: 14,
              background: config.maintenanceModeActive ? "#f59e0b" : "#cbd5e1",
              position: "relative",
              border: "none",
              cursor: "pointer",
              padding: 3,
              transition: "background-color 0.2s ease",
            }}
          >
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                background: "#ffffff",
                boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)",
                transform: config.maintenanceModeActive ? "translateX(24px)" : "translateX(0px)",
                transition: "transform 0.2s ease",
              }}
            />
          </button>
        </div>
      </div>

      {/* ── Summary & Cloud Info ── */}
      <div
        style={{
          background: "#f8fafc",
          borderRadius: "14px",
          border: "1px dashed #cbd5e1",
          padding: "16px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ShieldCheck size={20} color="#0284c7" />
          <span style={{ fontSize: 13, color: "#475569" }}>
            Firestore Cloud Sync: <strong>platform_config/global_settings</strong>
            {config.updatedAt && (
              <span style={{ marginLeft: 8, color: "#94a3b8", fontSize: 12 }}>
                (Last updated: {new Date(config.updatedAt).toLocaleTimeString()})
              </span>
            )}
          </span>
        </div>

        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: "6px",
            background: "#e0f2fe",
            color: "#0369a1",
          }}
        >
          {config.trialDurationDays}D TRIAL SELECTED
        </span>
      </div>

      {/* ── Preview Maintenance Screen Modal ── */}
      {showPreviewModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(15, 23, 42, 0.75)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onClick={() => setShowPreviewModal(false)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "24px",
              padding: "40px",
              maxWidth: 500,
              width: "100%",
              textAlign: "center",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              border: "1px solid #e2e8f0",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: "20px",
                background: "#fffbeb",
                border: "2px solid #fde68a",
                color: "#d97706",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 20,
              }}
            >
              <AlertTriangle size={36} />
            </div>

            <div
              style={{
                display: "inline-block",
                padding: "4px 12px",
                borderRadius: 100,
                background: "#fef3c7",
                color: "#b45309",
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                marginBottom: 14,
              }}
            >
              PREVIEW ONLY
            </div>

            <h2 style={{ fontSize: 24, fontWeight: 900, color: "#0f172a", margin: "0 0 10px 0" }}>
              Under Scheduled Maintenance
            </h2>

            <p style={{ color: "#475569", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 28px 0" }}>
              {config.maintenanceMessage || "We are currently upgrading the system. We'll be back shortly!"}
            </p>

            {config.adminWhatsApp && (
              <div
                style={{
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  borderRadius: "14px",
                  padding: "14px 18px",
                  marginBottom: 24,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  color: "#166534",
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                <Phone size={16} />
                WhatsApp Helpline: <strong>+91 {config.adminWhatsApp}</strong>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPreviewModal(false)}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "12px",
                background: "#0f172a",
                color: "white",
                fontSize: 14,
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
              }}
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
