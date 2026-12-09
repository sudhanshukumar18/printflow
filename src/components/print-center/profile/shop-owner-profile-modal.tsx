"use client";

import React, { useState, useEffect } from "react";
import {
  X, User, Store, ShieldCheck, Phone, MapPin,
  Clock, CreditCard, Save, CheckCircle2, ExternalLink,
  Sparkles, KeyRound, Mail, AlertCircle
} from "lucide-react";
import { useUser, useClerk } from "@clerk/nextjs";
import { useClerkConfig } from "@/components/auth/clerk-provider-wrapper";
import { useAuth } from "@/contexts/auth-context";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";

interface ShopOwnerProfileModalProps {
  onClose: () => void;
  onNavigateSettings?: () => void;
}

type ClerkUserHandle = ReturnType<typeof useUser>["user"];

interface SavedModalShopInfo {
  name?: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  upiId?: string;
  openTime?: string;
  closeTime?: string;
}

function readSavedModalShopInfo(): SavedModalShopInfo {
  if (typeof window === "undefined") return {};
  try {
    const saved = localStorage.getItem("printflow_shop_info");
    if (saved) return JSON.parse(saved) as SavedModalShopInfo;
  } catch {}
  return {};
}

export function ShopOwnerProfileModal(props: ShopOwnerProfileModalProps) {
  const { isConfigured } = useClerkConfig();
  if (!isConfigured) {
    return <ShopOwnerProfileModalBody {...props} clerkUser={null} openClerkProfile={null} />;
  }
  return <ClerkBoundShopOwnerProfileModal {...props} />;
}

function ClerkBoundShopOwnerProfileModal(props: ShopOwnerProfileModalProps) {
  const { user: clerkUser } = useUser();
  const clerk = useClerk();
  return (
    <ShopOwnerProfileModalBody
      {...props}
      clerkUser={clerkUser ?? null}
      openClerkProfile={() => {
        if (clerk && clerk.openUserProfile) {
          clerk.openUserProfile();
        }
      }}
    />
  );
}

function ShopOwnerProfileModalBody({
  onClose,
  onNavigateSettings,
  clerkUser,
  openClerkProfile,
}: ShopOwnerProfileModalProps & {
  clerkUser: ClerkUserHandle;
  openClerkProfile: (() => void) | null;
}) {
  const { user: authUser, setExternalUser } = useAuth();

  const [activeTab, setActiveTab] = useState<"business" | "clerk">("business");

  // Shop Business Profile State
  const [shopName, setShopName] = useState(() => readSavedModalShopInfo().name || DEMO_PRINT_CENTER.name);
  const [ownerName, setOwnerName] = useState(
    () =>
      readSavedModalShopInfo().ownerName ||
      clerkUser?.fullName ||
      clerkUser?.firstName ||
      authUser?.fullName ||
      "Shop Owner"
  );
  const [shopPhone, setShopPhone] = useState(() => readSavedModalShopInfo().phone || DEMO_PRINT_CENTER.phone);
  const [shopAddress, setShopAddress] = useState(() => readSavedModalShopInfo().address || DEMO_PRINT_CENTER.address);
  const [upiId, setUpiId] = useState(() => readSavedModalShopInfo().upiId || "quickprint@okhdfcbank");
  const [openTime, setOpenTime] = useState(() => readSavedModalShopInfo().openTime || "08:30");
  const [closeTime, setCloseTime] = useState(() => readSavedModalShopInfo().closeTime || "21:00");
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const saved = readSavedModalShopInfo();
      if (!saved.ownerName && clerkUser?.fullName) {
        setOwnerName(clerkUser.fullName);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [clerkUser]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const shopData = {
      name: shopName,
      ownerName,
      phone: shopPhone,
      address: shopAddress,
      upiId,
      openTime,
      closeTime,
      updatedAt: new Date().toISOString(),
    };

    localStorage.setItem("printflow_shop_info", JSON.stringify(shopData));

    try {
      const savedUser = localStorage.getItem("printflow_user");
      const parsedUser = savedUser ? JSON.parse(savedUser) : {};
      const updatedUser = {
        ...parsedUser,
        fullName: ownerName,
        phone: shopPhone,
      };
      localStorage.setItem("printflow_user", JSON.stringify(updatedUser));
    } catch {}

    if (setExternalUser && authUser) {
      setExternalUser({
        ...authUser,
        fullName: ownerName,
        phone: shopPhone,
      });
    }

    if (clerkUser && clerkUser.update) {
      try {
        const parts = ownerName.trim().split(" ");
        const firstName = parts[0] || ownerName;
        const lastName = parts.slice(1).join(" ") || "";
        await clerkUser.update({ firstName, lastName });
      } catch {}
    }

    window.dispatchEvent(
      new CustomEvent("printflow:profile-update", {
        detail: { ownerName, phone: shopPhone },
      })
    );

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleOpenClerkProfile = () => {
    onClose();
    if (openClerkProfile) {
      openClerkProfile();
    } else if (onNavigateSettings) {
      onNavigateSettings();
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(6px)",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 580,
          backgroundColor: "white",
          borderRadius: "var(--pf-radius-2xl)",
          boxShadow: "var(--pf-shadow-xl)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: "90vh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "linear-gradient(135deg, rgba(37, 99, 235, 0.04), rgba(59, 130, 246, 0.08))",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "var(--pf-radius-lg)",
                background: "linear-gradient(135deg, var(--pf-blue-500), var(--pf-blue-600))",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "white",
                boxShadow: "0 4px 12px rgba(37, 99, 235, 0.25)",
              }}
            >
              <Store size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
                Owner & Print Center Profile
              </h2>
              <p style={{ fontSize: 12, color: "var(--pf-text-secondary)", margin: "2px 0 0" }}>
                Manage your shop identity, UPI payments & Clerk authentication
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="pf-btn pf-btn-ghost pf-btn-icon"
            style={{ borderRadius: "50%" }}
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tabs Bar */}
        <div
          style={{
            display: "flex",
            borderBottom: "1px solid var(--pf-border-subtle)",
            background: "var(--pf-bg-secondary)",
            padding: "4px 16px 0",
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab("business")}
            style={{
              padding: "10px 16px",
              fontSize: 13,
              fontWeight: activeTab === "business" ? 700 : 500,
              color: activeTab === "business" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
              borderBottom: activeTab === "business" ? "2px solid var(--pf-blue-600)" : "2px solid transparent",
              background: "none",
              borderTop: "none",
              borderLeft: "none",
              borderRight: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Store size={16} />
            Shop & Business Details
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("clerk")}
            style={{
              padding: "10px 16px",
              fontSize: 13,
              fontWeight: activeTab === "clerk" ? 700 : 500,
              color: activeTab === "clerk" ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
              borderBottom: activeTab === "clerk" ? "2px solid var(--pf-blue-600)" : "2px solid transparent",
              background: "none",
              borderTop: "none",
              borderLeft: "none",
              borderRight: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <ShieldCheck size={16} />
            Clerk Account & Security
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: 24, overflowY: "auto", flex: 1 }}>
          {activeTab === "business" ? (
            <form onSubmit={handleSave}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Shop / Xerox Center Name
                  </label>
                  <input
                    className="pf-input"
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Owner Display Name
                  </label>
                  <input
                    className="pf-input"
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Counter Contact / Phone
                  </label>
                  <input
                    className="pf-input"
                    type="tel"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    placeholder="+91 98765 12345"
                    required
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Counter UPI ID (For Direct Payments)
                  </label>
                  <input
                    className="pf-input"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="shop@okhdfcbank"
                  />
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                  Physical Shop Address
                </label>
                <input
                  className="pf-input"
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  placeholder="Shop No, Street, Landmark"
                  required
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Opening Time
                  </label>
                  <input
                    className="pf-input"
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--pf-text-secondary)" }}>
                    Closing Time
                  </label>
                  <input
                    className="pf-input"
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                  />
                </div>
              </div>

              {saveSuccess && (
                <div
                  style={{
                    padding: "10px 14px",
                    background: "rgba(34, 197, 94, 0.1)",
                    border: "1px solid rgba(34, 197, 94, 0.2)",
                    borderRadius: "var(--pf-radius-md)",
                    color: "var(--pf-success)",
                    fontSize: 13,
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 16,
                  }}
                >
                  <CheckCircle2 size={16} />
                  Shop and business profile updated successfully!
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8 }}>
                {onNavigateSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateSettings();
                    }}
                    className="pf-btn pf-btn-ghost pf-btn-sm"
                    style={{ fontSize: 12, color: "var(--pf-blue-600)" }}
                  >
                    Open Full Store Settings →
                  </button>
                )}
                <div style={{ display: "flex", gap: 10, marginLeft: "auto" }}>
                  <button
                    type="button"
                    onClick={onClose}
                    className="pf-btn pf-btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="pf-btn pf-btn-primary"
                    style={{ display: "flex", alignItems: "center", gap: 6 }}
                  >
                    <Save size={16} />
                    Save Profile
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div>
              {/* Clerk Account Overview Card */}
              <div
                style={{
                  padding: 20,
                  borderRadius: "var(--pf-radius-xl)",
                  background: "var(--pf-bg-secondary)",
                  border: "1px solid var(--pf-border-subtle)",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      background: "var(--pf-blue-600)",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 20,
                      fontWeight: 700,
                      boxShadow: "0 4px 12px rgba(37, 99, 235, 0.25)",
                    }}
                  >
                    {clerkUser?.imageUrl ? (
                      <img
                        src={clerkUser.imageUrl}
                        alt="Avatar"
                        style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                      />
                    ) : (
                      clerkUser?.firstName?.charAt(0) || clerkUser?.fullName?.charAt(0) || "A"
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "var(--pf-text-primary)" }}>
                      {clerkUser?.fullName || clerkUser?.firstName || "Aeonlab"}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--pf-text-secondary)", display: "flex", alignItems: "center", gap: 6 }}>
                      <Mail size={13} />
                      {clerkUser?.primaryEmailAddress?.emailAddress || "aeonslab@gmail.com"}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 100,
                          background: "rgba(34, 197, 94, 0.12)",
                          color: "var(--pf-success)",
                        }}
                      >
                        ✓ Clerk Authenticated
                      </span>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 12,
                    fontSize: 12,
                    paddingTop: 12,
                    borderTop: "1px solid var(--pf-border-subtle)",
                  }}
                >
                  <div>
                    <span style={{ color: "var(--pf-text-tertiary)" }}>Account ID:</span>{" "}
                    <code style={{ fontSize: 11, background: "rgba(0,0,0,0.04)", padding: "1px 4px", borderRadius: 4 }}>
                      {clerkUser?.id ? clerkUser.id.substring(0, 14) + "..." : "usr_clerk"}
                    </code>
                  </div>
                  <div>
                    <span style={{ color: "var(--pf-text-tertiary)" }}>Role:</span>{" "}
                    <span style={{ fontWeight: 600 }}>Print Center Owner</span>
                  </div>
                </div>
              </div>

              {/* Clerk Management Action Card */}
              <div
                style={{
                  padding: 18,
                  borderRadius: "var(--pf-radius-lg)",
                  border: "1px dashed var(--pf-blue-300)",
                  background: "rgba(59, 130, 246, 0.03)",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <KeyRound size={22} color="var(--pf-blue-600)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <h4 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "var(--pf-text-primary)" }}>
                      Account Security & Password
                    </h4>
                    <p style={{ fontSize: 12, color: "var(--pf-text-secondary)", margin: "4px 0 12px" }}>
                      Update your password, enable two-factor authentication (2FA), manage connected Google accounts, and inspect active browser sessions.
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenClerkProfile}
                      className="pf-btn pf-btn-primary pf-btn-sm"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <ExternalLink size={14} />
                      Open Clerk Security Manager
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={onClose}
                  className="pf-btn pf-btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
