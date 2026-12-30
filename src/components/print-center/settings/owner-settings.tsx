"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  User, Shield, Store, Globe, MessageSquare,
  Palette, Database, HelpCircle, Save, CheckCircle2,
  Copy, Share2, QrCode, ExternalLink, Printer, KeyRound,
  Download, Trash2, Smartphone, Volume2, Clock, MapPin, Phone,
  HardDrive, ShieldCheck, RefreshCw, FileText, Eye, EyeOff, AlertCircle, Zap,
  Calendar, Crown, Sparkles, Lock, Users
} from "lucide-react";
import { useUser } from "@clerk/nextjs";
import { useClerkConfig } from "@/components/auth/clerk-provider-wrapper";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { formatExpiryDisplay, getSubscriptionPlans } from "@/lib/subscription";
import { formatCurrency } from "@/lib/utils";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";
import { THEMES, ThemeId, applyTheme, getSavedThemeId } from "@/lib/theme";
import { saveShop, slugify, isUserAdmin, SOLE_ADMIN_EMAIL } from "@/lib/multi-shop";
import { saveShopToDB, saveShopToDBWithStatus } from "@/lib/db-service";
import type { PaymentGatewayProvider, PaymentGatewaySettings } from "@/lib/types";

const CounterStandeeModal = dynamic(
  () => import("./counter-standee-modal").then((m) => m.CounterStandeeModal),
  { ssr: false }
);
const CloudStorageManager = dynamic(
  () => import("../../admin/cloud-storage-manager").then((m) => m.CloudStorageManager),
  { ssr: false }
);
const StaffMembersPanel = dynamic(
  () => import("./staff-members-panel").then((m) => m.StaffMembersPanel),
  { ssr: false }
);

type SettingsTab =
  | "profile"
  | "security"
  | "shop"
  | "staff"
  | "ordering"
  | "messaging"
  | "appearance"
  | "retention"
  | "data"
  | "support";

interface OwnerSettingsProps {
  initialTab?: SettingsTab;
}

type ClerkUserHandle = ReturnType<typeof useUser>["user"];

interface SavedShopLocalInfo {
  id?: string;
  slug?: string;
  name?: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  upiId?: string;
  openTime?: string;
  closeTime?: string;
  autoAccept?: boolean;
  allowCustomerPostAcceptEdits?: boolean;
  whatsappAlerts?: boolean;
  soundAlerts?: boolean;
  paymentGateway?: {
    provider?: PaymentGatewayProvider;
    autoAcceptPaidOrders?: boolean;
  };
}

function readSavedShopLocalInfo(): SavedShopLocalInfo {
  if (typeof window === "undefined") return {};
  try {
    const saved = localStorage.getItem("printflow_shop_info");
    if (saved) return JSON.parse(saved) as SavedShopLocalInfo;
  } catch { }
  return {};
}

export function OwnerSettings(props: OwnerSettingsProps) {
  const { isConfigured } = useClerkConfig();
  if (!isConfigured) {
    return <OwnerSettingsBody {...props} clerkUser={null} />;
  }
  return <ClerkBoundOwnerSettings {...props} />;
}

function ClerkBoundOwnerSettings(props: OwnerSettingsProps) {
  const { user: clerkUser } = useUser();
  return <OwnerSettingsBody {...props} clerkUser={clerkUser ?? null} />;
}

function OwnerSettingsBody({
  initialTab = "profile",
  clerkUser,
}: OwnerSettingsProps & { clerkUser: ClerkUserHandle }) {
  const { user: authUser, setExternalUser } = useAuth();
  const {
    status: subscriptionStatus,
    planName: activePlanName,
    daysRemaining,
    isExpired,
    isTrial,
  } = useSubscription();
  const {
    orders,
    documentRetentionPolicy,
    setDocumentRetentionPolicy,
    purgeCompletedDocuments,
    getStorageMetrics,
  } = useOrderStore();

  const userEmail = clerkUser?.primaryEmailAddress?.emailAddress || authUser?.email || "";
  const isPlatformAdmin = Boolean(
    userEmail.toLowerCase().trim() === SOLE_ADMIN_EMAIL.toLowerCase() ||
    (authUser && isUserAdmin(authUser))
  );

  const [selectedTab, setSelectedTab] = useState<SettingsTab>(() => {
    if (initialTab === "data" && !isPlatformAdmin) {
      return "profile";
    }
    return initialTab;
  });

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || !initialTab) return;
      setSelectedTab(initialTab === "data" && !isPlatformAdmin ? "profile" : initialTab);
    });
    return () => {
      cancelled = true;
    };
  }, [initialTab, isPlatformAdmin]);

  const activeTab: SettingsTab =
    selectedTab === "data" && !isPlatformAdmin ? "profile" : selectedTab;
  const setActiveTab = setSelectedTab;

  const [currentTheme, setCurrentTheme] = useState<ThemeId>(() => getSavedThemeId());

  // Profile fields
  const [displayName, setDisplayName] = useState(() => {
    const parsed = readSavedShopLocalInfo();
    if (parsed.ownerName && parsed.ownerName.trim()) {
      return parsed.ownerName.trim();
    }
    return clerkUser?.fullName || clerkUser?.firstName || authUser?.fullName || "sudhanshu kumar";
  });
  const emailAddress = clerkUser?.primaryEmailAddress?.emailAddress || authUser?.email || "aeonslab@gmail.com";
  const [phoneNumber, setPhoneNumber] = useState(() => readSavedShopLocalInfo().phone || "+91 98765 43210");

  // Shop Business details
  const [shopName, setShopName] = useState(() => readSavedShopLocalInfo().name || DEMO_PRINT_CENTER.name);
  const [storeSlug, setStoreSlug] = useState(() => {
    const info = readSavedShopLocalInfo();
    return slugify(info.slug || info.name || DEMO_PRINT_CENTER.name) || "quickprint";
  });
  const [slugTouched, setSlugTouched] = useState(() => Boolean(readSavedShopLocalInfo().slug));
  const [shopAddress, setShopAddress] = useState(() => readSavedShopLocalInfo().address || DEMO_PRINT_CENTER.address);
  const [shopPhone, setShopPhone] = useState(() => readSavedShopLocalInfo().phone || DEMO_PRINT_CENTER.phone);
  const [upiId, setUpiId] = useState(() => readSavedShopLocalInfo().upiId || "quickprint@okhdfcbank");
  const [openTime, setOpenTime] = useState(() => readSavedShopLocalInfo().openTime || "08:30");
  const [closeTime, setCloseTime] = useState(() => readSavedShopLocalInfo().closeTime || "21:00");

  // Online ordering & alerts
  const [autoAccept, setAutoAccept] = useState(() => {
    const val = readSavedShopLocalInfo().autoAccept;
    return typeof val === "boolean" ? val : false;
  });
  const [allowCustomerPostAcceptEdits, setAllowCustomerPostAcceptEdits] = useState(() => {
    const val = readSavedShopLocalInfo().allowCustomerPostAcceptEdits;
    return typeof val === "boolean" ? val : false;
  });
  const [whatsappAlerts, setWhatsappAlerts] = useState(() => {
    const val = readSavedShopLocalInfo().whatsappAlerts;
    return typeof val === "boolean" ? val : true;
  });
  const [soundAlerts, setSoundAlerts] = useState(() => {
    const val = readSavedShopLocalInfo().soundAlerts;
    return typeof val === "boolean" ? val : true;
  });
  const [customerUrl, setCustomerUrl] = useState("http://localhost:3000/?store=quickprint");
  const [linkCopied, setLinkCopied] = useState(false);
  const [showStandeeModal, setShowStandeeModal] = useState(false);

  // Payment Gateway Auto-Verification State
  const [gatewayProvider, setGatewayProvider] = useState<PaymentGatewayProvider>(
    () => readSavedShopLocalInfo().paymentGateway?.provider || "NONE"
  );
  const [autoAcceptPaidOrders, setAutoAcceptPaidOrders] = useState(() => {
    const val = readSavedShopLocalInfo().paymentGateway?.autoAcceptPaidOrders;
    return typeof val === "boolean" ? val : true;
  });
  const [gatewayStatus, setGatewayStatus] = useState<{
    RAZORPAY?: { configured: boolean; webhookSecretConfigured?: boolean };
    CASHFREE?: { configured: boolean; env?: string };
    PHONEPE?: { configured: boolean; env?: string };
  } | null>(null);
  const [webhookCopied, setWebhookCopied] = useState(false);

  // Security / Password State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // Feedback toast
  const [toastMessage, setToastMessage] = useState("");

  useEffect(() => {
    const handleThemeChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ themeId: ThemeId }>;
      if (customEvent.detail?.themeId) {
        setCurrentTheme(customEvent.detail.themeId);
      }
    };
    window.addEventListener("printflow:theme-change", handleThemeChange);
    return () => window.removeEventListener("printflow:theme-change", handleThemeChange);
  }, []);

  const handleSelectTheme = (themeId: ThemeId) => {
    setCurrentTheme(themeId);
    applyTheme(themeId);
    const themeObj = THEMES.find((t) => t.id === themeId);
    showToast(`Applied ${themeObj?.name || themeId} accent theme!`);
  };

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || typeof window === "undefined") return;
      const slug = slugify(storeSlug) || slugify(shopName) || "quickprint";
      setCustomerUrl(`${window.location.origin}/?store=${slug}`);
    });
    return () => {
      cancelled = true;
    };
  }, [storeSlug, shopName]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const parsed = readSavedShopLocalInfo();
      if (!parsed.ownerName && clerkUser?.fullName) {
        setDisplayName(clerkUser.fullName);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [clerkUser]);

  useEffect(() => {
    if (activeTab !== "ordering") return;
    fetch("/api/payments/gateway-status")
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (data?.gateways) setGatewayStatus(data.gateways);
      })
      .catch(() => { });
  }, [activeTab]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const existing = localStorage.getItem("printflow_shop_info");
      const parsed = existing ? JSON.parse(existing) : {};
      const updated = {
        ...parsed,
        ownerName: displayName,
        phone: phoneNumber,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem("printflow_shop_info", JSON.stringify(updated));

      // Also sync printflow_user in localStorage
      try {
        const savedUser = localStorage.getItem("printflow_user");
        const parsedUser = savedUser ? JSON.parse(savedUser) : {};
        const updatedUser = {
          ...parsedUser,
          fullName: displayName,
          phone: phoneNumber,
        };
        localStorage.setItem("printflow_user", JSON.stringify(updatedUser));
      } catch { }

      // Update auth context state immediately
      if (setExternalUser && authUser) {
        setExternalUser({
          ...authUser,
          fullName: displayName,
          phone: phoneNumber,
        });
      }

      // Sync with Clerk user account if signed in
      if (clerkUser && clerkUser.update) {
        try {
          const parts = displayName.trim().split(" ");
          const firstName = parts[0] || displayName;
          const lastName = parts.slice(1).join(" ") || "";
          await clerkUser.update({ firstName, lastName });
        } catch (err) {
          console.warn("Could not sync name to Clerk account:", err);
        }
      }

      // Broadcast update event so all components update instantaneously
      window.dispatchEvent(
        new CustomEvent("printflow:profile-update", {
          detail: { ownerName: displayName, phone: phoneNumber },
        })
      );

      showToast("Profile information saved successfully!");
    } catch {
      showToast("Profile saved locally.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError("");

    if (!newPassword) {
      setPasswordError("Please enter a new password.");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match. Please re-enter.");
      return;
    }

    setPasswordLoading(true);

    try {
      if (clerkUser) {
        if (clerkUser.passwordEnabled && !currentPassword) {
          setPasswordError("Please enter your current password.");
          setPasswordLoading(false);
          return;
        }

        const params: { newPassword: string; currentPassword?: string } = {
          newPassword,
        };
        if (clerkUser.passwordEnabled && currentPassword) {
          params.currentPassword = currentPassword;
        }

        await clerkUser.updatePassword(params);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");
      showToast("Password changed successfully!");
    } catch (err: unknown) {
      console.error("Failed to update password:", err);
      const clerkErr = err as {
        errors?: Array<{ longMessage?: string; message?: string }>;
        message?: string;
      } | null;
      const errMsg =
        clerkErr?.errors?.[0]?.longMessage ||
        clerkErr?.errors?.[0]?.message ||
        clerkErr?.message ||
        "Failed to update password. Please check your current password and try again.";
      setPasswordError(errMsg);
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSaveShopDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const existing = localStorage.getItem("printflow_shop_info");
      const parsed = existing ? JSON.parse(existing) : {};
      const shopSlug = slugify(storeSlug) || slugify(shopName) || "quickprint";
      const shopId = authUser?.printCenterId || parsed.id || "center_001";
      const paymentGateway: PaymentGatewaySettings = {
        provider: gatewayProvider,
        enabled: gatewayProvider !== "NONE",
        autoAcceptPaidOrders,
      };
      const updated = {
        ...parsed,
        id: shopId,
        name: shopName,
        slug: shopSlug,
        address: shopAddress,
        phone: shopPhone,
        upiId,
        openTime,
        closeTime,
        autoAccept,
        allowCustomerPostAcceptEdits,
        whatsappAlerts,
        soundAlerts,
        paymentGateway,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem("printflow_shop_info", JSON.stringify(updated));

      // Sync with global multi-shop registry & Firestore
      const shopRecord = {
        id: shopId,
        ownerId: authUser?.id || "owner_admin",
        name: shopName,
        slug: shopSlug,
        address: shopAddress,
        phone: shopPhone,
        upiId,
        paymentGateway,
        allowCustomerPostAcceptEdits,
        status: "ACTIVE" as const,
        createdAt: parsed.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      saveShop(shopRecord);
      const saveResult = await saveShopToDBWithStatus(shopRecord).catch(() => ({
        shop: shopRecord,
        cloudPersisted: false,
      }));

      if (typeof window !== "undefined") {
        setCustomerUrl(`${window.location.origin}/?store=${shopSlug}`);
      }

      showToast(
        saveResult.cloudPersisted
          ? "Store details saved & synced to cloud!"
          : "Saved locally in browser (sign in via Clerk & configure Firebase Admin on Vercel to share links across devices)."
      );
    } catch {
      showToast("Store settings saved locally.");
    }
  };

  const handleCopyLink = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(customerUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
      showToast("Customer order link copied to clipboard!");
    }
  };

  const handleShareWhatsApp = () => {
    const message = `Hello! You can upload documents and configure your prints at ${shopName} directly from your phone here:\n${customerUrl}\n\nSkip the line and pick up when ready!`;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    window.open(waUrl, "_blank");
  };

  const persistGatewaySettings = (nextProvider: PaymentGatewayProvider, nextAutoAcceptPaid: boolean) => {
    setGatewayProvider(nextProvider);
    setAutoAcceptPaidOrders(nextAutoAcceptPaid);
    try {
      const existing = localStorage.getItem("printflow_shop_info");
      const parsed = existing ? JSON.parse(existing) : {};
      const paymentGateway: PaymentGatewaySettings = {
        provider: nextProvider,
        enabled: nextProvider !== "NONE",
        autoAcceptPaidOrders: nextAutoAcceptPaid,
      };
      const shopSlug = parsed.slug || slugify(shopName);
      const shopId = parsed.id || authUser?.printCenterId || "center_001";
      localStorage.setItem(
        "printflow_shop_info",
        JSON.stringify({ ...parsed, paymentGateway, updatedAt: new Date().toISOString() })
      );
      const shopRecord = {
        id: shopId,
        ownerId: authUser?.id || "owner_admin",
        name: shopName,
        slug: shopSlug,
        address: shopAddress,
        phone: shopPhone,
        upiId,
        paymentGateway,
        status: "ACTIVE" as const,
        createdAt: parsed.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      saveShop(shopRecord);
      saveShopToDB(shopRecord).catch(() => { });
      showToast(
        nextProvider === "NONE"
          ? "Switched to Direct Exact-Amount UPI QR mode"
          : `${nextProvider} auto-verification saved`
      );
    } catch {
      showToast("Payment gateway setting updated locally.");
    }
  };

  const handleExportCSV = () => {
    if (orders.length === 0) {
      showToast("No orders available to export.");
      return;
    }
    const headers = ["Order ID", "Customer Name", "Status", "Total Amount", "Created At"];
    const rows = orders.map((o) => [
      o.id,
      `"${o.customerName || "Customer"}"`,
      o.status,
      o.totalAmount,
      `"${o.createdAt}"`,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `printflow_orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Orders exported to CSV successfully!");
  };

  const navItems = [
    { id: "profile" as const, label: "Profile", icon: User },
    { id: "security" as const, label: "Security", icon: Shield },
    { id: "shop" as const, label: "Print Center", icon: Store },
    { id: "staff" as const, label: "Staff & Roles", icon: Users },
    { id: "ordering" as const, label: "Online Ordering", icon: Globe },
    { id: "messaging" as const, label: "Messaging", icon: MessageSquare },
    { id: "appearance" as const, label: "Appearance", icon: Palette },
    { id: "retention" as const, label: "File Retention", icon: HardDrive },
    ...(isPlatformAdmin
      ? [{ id: "data" as const, label: "Data & Storage (Admin)", icon: Database }]
      : []),
    { id: "support" as const, label: "Support", icon: HelpCircle },
  ];

  const userInitial = (String(displayName || "S").trim().charAt(0) || "S").toUpperCase();

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 48, width: "100%", maxWidth: "100%" }}>
      {/* Page Title & Subtitle + 1-Click Counter Standee Button */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 28, flexWrap: "wrap", gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: "#0f172a", margin: "0 0 4px 0", letterSpacing: "-0.02em" }}>
            Settings
          </h1>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: "var(--pf-accent, #6366f1)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            MANAGE YOUR ACCOUNT AND PREFERENCES
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowStandeeModal(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 18px",
            borderRadius: "12px",
            background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #8b5cf6))",
            color: "white",
            fontSize: 13,
            fontWeight: 700,
            border: "none",
            cursor: "pointer",
            boxShadow: "0 4px 14px var(--pf-accent-shadow, rgba(99, 102, 241, 0.25))",
            transition: "all 0.15s ease",
          }}
        >
          <QrCode size={16} />
          Counter QR Standee 🖨️
        </button>
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <div
          className="pf-animate-in"
          style={{
            padding: "12px 18px",
            background: "linear-gradient(135deg, var(--pf-accent-light, rgba(99, 102, 241, 0.1)), var(--pf-blue-50, #ede9fe))",
            border: "1px solid var(--pf-blue-300, rgba(99, 102, 241, 0.25))",
            borderRadius: "12px",
            color: "var(--pf-accent, #4f46e5)",
            fontSize: 13,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 24,
            boxShadow: "0 4px 12px var(--pf-accent-shadow, rgba(99, 102, 241, 0.08))",
          }}
        >
          <CheckCircle2 size={18} color="var(--pf-accent, #6366f1)" />
          {toastMessage}
        </div>
      )}

      {/* Two Column Layout (Screenshot 3) */}
      <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 32, alignItems: "start" }}>
        {/* Left Column: Navigation Sidebar */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "11px 16px",
                  borderRadius: "12px",
                  border: "none",
                  background: isActive ? "white" : "transparent",
                  color: isActive ? "var(--pf-accent, #6366f1)" : "#64748b",
                  fontWeight: isActive ? 700 : 500,
                  fontSize: 14,
                  cursor: "pointer",
                  textAlign: "left",
                  boxShadow: isActive ? "0 4px 14px rgba(0, 0, 0, 0.05)" : "none",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.color = "#1e293b";
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.color = "#64748b";
                }}
              >
                <Icon size={18} color={isActive ? "var(--pf-accent, #6366f1)" : "#64748b"} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Column: Settings Content Card (Screenshot 3) */}
        <div
          style={{
            background: "white",
            borderRadius: "20px",
            padding: "36px",
            boxShadow: "0 4px 24px rgba(0, 0, 0, 0.04)",
            border: "1px solid rgba(226, 232, 240, 0.8)",
            minHeight: 480,
          }}
        >
          {/* TAB 1: PROFILE + ACTIVE PLAN & EXPIRY */}
          {activeTab === "profile" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
              <form onSubmit={handleSaveProfile}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 28 }}>
                  <User size={20} color="#0f172a" />
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                    Profile Information
                  </h2>
                </div>

                {/* Avatar & User Header */}
                <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 32 }}>
                  <div
                    style={{
                      width: 60,
                      height: 60,
                      borderRadius: "16px",
                      background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 24,
                      fontWeight: 800,
                      boxShadow: "0 8px 20px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
                      overflow: "hidden",
                    }}
                  >
                    {clerkUser?.imageUrl ? (
                      <img src={clerkUser.imageUrl} alt="Avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      userInitial
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
                      {displayName}
                    </div>
                    <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
                      {emailAddress}
                    </div>
                  </div>
                </div>

                {/* Display Name Input */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#0f172a",
                      background: "white",
                      outline: "none",
                    }}
                    required
                  />
                </div>

                {/* Email Address Input */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={emailAddress}
                    disabled
                    style={{
                      width: "100%",
                      padding: "12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#64748b",
                      background: "#f8fafc",
                      cursor: "not-allowed",
                    }}
                  />
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                    Email is managed by your authentication provider.
                  </div>
                </div>

                {/* Phone Number Input */}
                <div style={{ marginBottom: 28 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    style={{
                      width: "100%",
                      padding: "12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#0f172a",
                      background: "white",
                      outline: "none",
                    }}
                  />
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                    This helps the PrintFlow team and your customers assist you better.
                  </div>
                </div>

                {/* Purple Gradient Save Changes Button */}
                <button
                  type="submit"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "12px 24px",
                    borderRadius: "12px",
                    background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #8b5cf6))",
                    color: "white",
                    fontSize: 14,
                    fontWeight: 700,
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 6px 16px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
                    transition: "opacity 0.15s ease",
                  }}
                >
                  <Save size={16} />
                  Save Changes
                </button>
              </form>

              {/* Modern Active Plan & Expiry Card */}
              {(() => {
                const allPlans = getSubscriptionPlans().filter((p) => p.active);
                const matchedPlan =
                  allPlans.find((p) => (p.name || "").toLowerCase() === (activePlanName || "").toLowerCase()) ||
                  (isTrial ? allPlans.find((p) => p.isDefault || p.price === 0) : undefined);

                const expiryIso = isTrial
                  ? authUser?.trialEndsAt || authUser?.subscriptionEndsAt
                  : authUser?.subscriptionEndsAt || authUser?.trialEndsAt;
                const expiryLabel = formatExpiryDisplay(expiryIso);

                const isLifetimeVip = subscriptionStatus === "MANUAL" || activePlanName === "Platform SuperAdmin";
                const cycleDays = isTrial
                  ? matchedPlan?.trialDays || (daysRemaining > 7 ? 30 : 7)
                  : matchedPlan?.interval === "YEARLY"
                    ? 365
                    : 30;
                const safeDaysLeft = Math.max(0, daysRemaining);
                const progressPct = isExpired
                  ? 0
                  : isLifetimeVip
                    ? 100
                    : Math.min(100, Math.max(6, Math.round((safeDaysLeft / Math.max(cycleDays, 1)) * 100)));
                const isUrgentExpiry = !isExpired && !isLifetimeVip && safeDaysLeft <= 3;

                const statusBadge = isExpired
                  ? { label: "Expired · Read-Only", bg: "#fef2f2", border: "#fecaca", text: "#b91c1c", dot: "#ef4444" }
                  : subscriptionStatus === "MANUAL"
                    ? { label: "VIP Active", bg: "#f0fdfa", border: "#99f6e4", text: "#0f766e", dot: "#14b8a6" }
                    : isTrial
                      ? isUrgentExpiry
                        ? { label: "Trial Ending Soon", bg: "#fffbeb", border: "#fde68a", text: "#b45309", dot: "#f59e0b" }
                        : { label: "Free Trial Active", bg: "#eff6ff", border: "#bfdbfe", text: "#1d4ed8", dot: "#3b82f6" }
                      : isUrgentExpiry
                        ? { label: "Expiring Soon", bg: "#fffbeb", border: "#fde68a", text: "#b45309", dot: "#f59e0b" }
                        : { label: "Active", bg: "#ecfdf5", border: "#a7f3d0", text: "#047857", dot: "#10b981" };

                const planRateText = matchedPlan
                  ? matchedPlan.price === 0
                    ? `Free (${matchedPlan.trialDays} days)`
                    : `${formatCurrency(matchedPlan.price)} / ${matchedPlan.interval === "YEARLY" ? "year" : "month"}`
                  : isTrial
                    ? "Free Trial"
                    : "Active Plan";

                const features = matchedPlan?.features?.length
                  ? matchedPlan.features.slice(0, 4)
                  : [
                    "Full Xerox POS & Queue access",
                    "Customer QR storefront & pickup verification",
                    "UPI & counter payment tracking",
                    "Document auto-purge privacy",
                  ];

                return (
                  <div
                    style={{
                      borderTop: "1px solid #e2e8f0",
                      paddingTop: 28,
                      display: "flex",
                      flexDirection: "column",
                      gap: 18,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <Crown size={20} color="#0f172a" />
                        <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                          Subscription &amp; Plan Expiry
                        </h3>
                      </div>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "4px 11px",
                          borderRadius: 999,
                          background: statusBadge.bg,
                          border: `1px solid ${statusBadge.border}`,
                          color: statusBadge.text,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ width: 7, height: 7, borderRadius: "50%", background: statusBadge.dot }} />
                        {statusBadge.label}
                      </span>
                    </div>

                    {/* Light, Clean Current Plan Card */}
                    <div
                      style={{
                        borderRadius: 16,
                        border: isExpired ? "1px solid #fecaca" : "1px solid #e2e8f0",
                        background: "#ffffff",
                        overflow: "hidden",
                        boxShadow: "0 4px 20px rgba(15, 23, 42, 0.04)",
                      }}
                    >
                      <div
                        style={{
                          height: 4,
                          background: isExpired
                            ? "#ef4444"
                            : isUrgentExpiry
                              ? "linear-gradient(90deg, #f59e0b, #ef4444)"
                              : "var(--pf-accent-gradient, linear-gradient(90deg, #6366f1, #8b5cf6))",
                        }}
                      />

                      <div style={{ padding: "22px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
                        {/* Header Row: Plan Identity + Expiry Date */}
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0 }}>
                            <div
                              style={{
                                width: 44,
                                height: 44,
                                borderRadius: 12,
                                background: isExpired ? "#fef2f2" : "var(--pf-accent-light, rgba(99, 102, 241, 0.1))",
                                border: isExpired ? "1px solid #fecaca" : "1px solid rgba(99, 102, 241, 0.18)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: isExpired ? "#dc2626" : "var(--pf-accent, #6366f1)",
                                flexShrink: 0,
                              }}
                            >
                              {isExpired ? <Lock size={20} /> : <Sparkles size={20} />}
                            </div>
                            <div>
                              <div style={{ fontSize: 19, fontWeight: 800, color: "#0f172a", letterSpacing: "-0.02em", lineHeight: 1.25 }}>
                                {activePlanName}
                              </div>
                              <div style={{ fontSize: 13, color: "#64748b", marginTop: 3 }}>
                                {matchedPlan?.description || "Full Xerox queue, counter pickup, and store management."}
                              </div>
                            </div>
                          </div>

                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                              <Calendar size={12} />
                              <span>{isExpired ? "Expired On" : isLifetimeVip ? "Validity" : "Expires On"}</span>
                            </div>
                            <div style={{ fontSize: 18, fontWeight: 900, color: isExpired || isUrgentExpiry ? "#dc2626" : "#0f172a", marginTop: 2 }}>
                              {isLifetimeVip ? "No Expiry" : expiryLabel}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: isExpired || isUrgentExpiry ? "#b91c1c" : "#059669", marginTop: 2 }}>
                              {isExpired
                                ? "Read-only until renewed"
                                : isLifetimeVip
                                  ? "Unlimited access"
                                  : safeDaysLeft === 0
                                    ? "Expires today"
                                    : safeDaysLeft === 1
                                      ? "1 day remaining"
                                      : `${safeDaysLeft} days remaining`}
                            </div>
                          </div>
                        </div>

                        {/* Slim Unified Cycle Summary + Progress Bar */}
                        <div
                          style={{
                            padding: "16px 18px",
                            borderRadius: 12,
                            background: "#f8fafc",
                            border: "1px solid #f1f5f9",
                            display: "flex",
                            flexDirection: "column",
                            gap: 14,
                          }}
                        >
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                Billing Rate
                              </div>
                              <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                {planRateText}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                Access Level
                              </div>
                              <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                {isExpired ? "Read-Only Mode" : isTrial ? "Full Trial Access" : "Full POS Access"}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                Cycle Window
                              </div>
                              <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                {isLifetimeVip
                                  ? "Lifetime / Admin"
                                  : isTrial
                                    ? `${cycleDays}-Day Starter Trial`
                                    : matchedPlan?.interval === "YEARLY"
                                      ? "Annual Billing"
                                      : "Monthly Billing"}
                              </div>
                            </div>
                          </div>

                          {!isLifetimeVip && (
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, fontWeight: 600, color: "#475569", marginBottom: 6 }}>
                                <span>Remaining plan validity</span>
                                <span style={{ fontWeight: 700, color: "#0f172a" }}>
                                  {isExpired ? "0 days left" : `${safeDaysLeft} of ${cycleDays} days (${progressPct}%)`}
                                </span>
                              </div>
                              <div style={{ height: 6, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                                <div
                                  style={{
                                    height: "100%",
                                    width: `${progressPct}%`,
                                    borderRadius: 999,
                                    background: isExpired
                                      ? "#ef4444"
                                      : isUrgentExpiry
                                        ? "linear-gradient(90deg, #f59e0b, #ef4444)"
                                        : "var(--pf-accent-gradient, linear-gradient(90deg, #6366f1, #8b5cf6))",
                                    transition: "width 0.3s ease",
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Included Features Grid (Clean, No Extra Box) */}
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px 24px" }}>
                          {features.map((feat) => (
                            <div key={feat} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 500, color: "#334155" }}>
                              <CheckCircle2 size={16} color="#10b981" style={{ flexShrink: 0 }} />
                              <span>{feat}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 2: SECURITY (Change Password) */}
          {activeTab === "security" && (
            <form onSubmit={handleChangePassword}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 28 }}>
                <Shield size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Change Password
                </h2>
              </div>

              {passwordError && (
                <div
                  style={{
                    padding: "12px 16px",
                    borderRadius: "10px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#b91c1c",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 20,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <AlertCircle size={16} color="#b91c1c" />
                  <span>{passwordError}</span>
                </div>
              )}

              {/* Current Password */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Current Password
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showCurrentPassword ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    style={{
                      width: "100%",
                      padding: "12px 46px 12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#0f172a",
                      background: "white",
                      outline: "none",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                    style={{
                      position: "absolute",
                      right: 14,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#64748b",
                      padding: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    aria-label={showCurrentPassword ? "Hide password" : "Show password"}
                  >
                    {showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  New Password
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    minLength={8}
                    required
                    style={{
                      width: "100%",
                      padding: "12px 46px 12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#0f172a",
                      background: "white",
                      outline: "none",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={{
                      position: "absolute",
                      right: 14,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#64748b",
                      padding: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div style={{ marginBottom: 28 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Confirm New Password
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    minLength={8}
                    required
                    style={{
                      width: "100%",
                      padding: "12px 46px 12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: 14,
                      color: "#0f172a",
                      background: "white",
                      outline: "none",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{
                      position: "absolute",
                      right: 14,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#64748b",
                      padding: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={passwordLoading}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "12px 24px",
                  borderRadius: "12px",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #8b5cf6))",
                  color: "white",
                  fontSize: 14,
                  fontWeight: 700,
                  border: "none",
                  cursor: passwordLoading ? "not-allowed" : "pointer",
                  boxShadow: "0 6px 16px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
                  opacity: passwordLoading ? 0.7 : 1,
                  transition: "opacity 0.15s ease",
                }}
              >
                {passwordLoading ? (
                  <>
                    <RefreshCw size={16} className="pf-spin" />
                    Updating...
                  </>
                ) : (
                  <>
                    <Shield size={16} />
                    Change Password
                  </>
                )}
              </button>
            </form>
          )}

          {/* TAB 3: PRINT CENTER / SHOP */}
          {activeTab === "shop" && (
            <form onSubmit={handleSaveShopDetails}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
                <Store size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Print Center Details
                </h2>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Shop / Xerox Center Name
                  </label>
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setShopName(nextName);
                      if (!slugTouched) {
                        setStoreSlug(slugify(nextName) || "quickprint");
                      }
                    }}
                    style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Counter Contact / Phone
                  </label>
                  <input
                    type="tel"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                    required
                  />
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Store Link Slug (<code style={{ fontFamily: "monospace", fontSize: 12 }}>?store={slugify(storeSlug) || slugify(shopName) || "quickprint"}</code>)
                </label>
                <input
                  type="text"
                  value={storeSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setStoreSlug(e.target.value);
                  }}
                  onBlur={() => setStoreSlug((prev) => slugify(prev) || slugify(shopName) || "quickprint")}
                  placeholder="jitesh"
                  style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14, fontFamily: "monospace" }}
                  required
                />
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                  Customers visiting <strong>{typeof window !== "undefined" ? `${window.location.origin}/?store=${slugify(storeSlug) || slugify(shopName) || "quickprint"}` : `/?store=${slugify(storeSlug) || "quickprint"}`}</strong> will load this shop directly.
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Counter UPI ID (For Direct Payments)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="quickprint@okhdfcbank"
                  style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                />
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                  Customers can scan and pay directly to this UPI address on order completion.
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Physical Shop Address
                </label>
                <input
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                  required
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 28 }}>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Opening Time
                  </label>
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                    style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                    Closing Time
                  </label>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    style={{ width: "100%", padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", fontSize: 14 }}
                  />
                </div>
              </div>

              <button
                type="submit"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "12px 24px",
                  borderRadius: "12px",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #8b5cf6))",
                  color: "white",
                  fontSize: 14,
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 6px 16px var(--pf-accent-shadow, rgba(99, 102, 241, 0.3))",
                }}
              >
                <Save size={16} />
                Save Store Details
              </button>

              {/* Ready-to-Print Counter Standee Banner */}
              <div
                style={{
                  marginTop: 28,
                  padding: 22,
                  borderRadius: "16px",
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.05), rgba(139, 92, 246, 0.08))",
                  border: "2px solid #c7d2fe",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 260, flex: 1 }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "12px",
                      background: "white",
                      border: "1px solid #cbd5e1",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
                      flexShrink: 0,
                    }}
                  >
                    <QrCode size={30} color="#4f46e5" />
                  </div>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                      Ready-to-Print Counter Standee 🖨️
                    </div>
                    <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
                      A4/A5 counter poster with QR code, shop name, address, and counter UPI ID for walk-in customers.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStandeeModal(true)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "11px 20px",
                    borderRadius: "10px",
                    background: "var(--pf-accent, #6366f1)",
                    color: "white",
                    fontSize: 13,
                    fontWeight: 700,
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 4px 12px var(--pf-accent-shadow, rgba(99, 102, 241, 0.25))",
                    whiteSpace: "nowrap",
                  }}
                >
                  <Printer size={16} />
                  Download / Print Counter Standee
                </button>
              </div>
            </form>
          )}

          {/* TAB 4: ONLINE ORDERING & QR STAND */}
          {activeTab === "ordering" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
                <Globe size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Online Ordering & Counter QR
                </h2>
              </div>

              {/* Counter QR Stand Banner */}
              <div
                style={{
                  padding: 24,
                  borderRadius: "16px",
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.05), rgba(139, 92, 246, 0.08))",
                  border: "2px solid #c7d2fe",
                  marginBottom: 28,
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 20 }}>
                  <div
                    onClick={() => setShowStandeeModal(true)}
                    style={{
                      width: 80,
                      height: 80,
                      borderRadius: "12px",
                      background: "white",
                      padding: 6,
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                      flexShrink: 0,
                    }}
                    title="Click to preview printable standee"
                  >
                    <QrCode size={64} color="#4f46e5" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                      Printable Counter Standee (Ready to Print)
                    </div>
                    <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px 0", lineHeight: 1.5 }}>
                      Print an A4/A5 counter poster with your shop logo and live ordering QR code. Place it on your front desk so customers can upload prints directly from their phones.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowStandeeModal(true)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "10px 18px",
                        borderRadius: "10px",
                        background: "var(--pf-accent, #6366f1)",
                        color: "white",
                        fontSize: 13,
                        fontWeight: 700,
                        border: "none",
                        cursor: "pointer",
                        boxShadow: "0 4px 12px var(--pf-accent-shadow, rgba(99, 102, 241, 0.25))",
                      }}
                    >
                      <Printer size={16} />
                      Generate & Print Counter Standee
                    </button>
                  </div>
                </div>
              </div>

              {/* Customer Direct Order Link */}
              <div style={{ marginBottom: 28 }}>
                <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#1e293b", marginBottom: 8 }}>
                  Direct Customer Upload Link
                </label>
                <div style={{ display: "flex", gap: 10 }}>
                  <input
                    type="text"
                    value={customerUrl}
                    readOnly
                    style={{ flex: 1, padding: "12px 16px", borderRadius: "10px", border: "1px solid #e2e8f0", background: "#f8fafc", fontSize: 13 }}
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "10px 16px",
                      borderRadius: "10px",
                      background: linkCopied ? "#16a34a" : "#0f172a",
                      color: "white",
                      fontSize: 13,
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <Copy size={15} />
                    {linkCopied ? "Copied!" : "Copy Link"}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "10px 16px",
                      borderRadius: "10px",
                      background: "#25D366",
                      color: "white",
                      fontSize: 13,
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <Share2 size={15} />
                    Share
                  </button>
                </div>
              </div>

              {/* Auto-Accept Toggle */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "18px 20px",
                  borderRadius: "14px",
                  border: "1px solid #e2e8f0",
                  marginBottom: 24,
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>Auto-Accept Orders</div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    Automatically accept incoming customer print orders into the active queue.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoAccept}
                  onChange={(e) => {
                    setAutoAccept(e.target.checked);
                    showToast(`Auto-accept ${e.target.checked ? "enabled" : "disabled"}`);
                  }}
                  style={{ width: 20, height: 20, cursor: "pointer", accentColor: "var(--pf-accent, #6366f1)" }}
                />
              </div>

              {/* Allow Customer Post-Acceptance Document Editing Toggle */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "18px 20px",
                  borderRadius: "14px",
                  border: "1px solid #e2e8f0",
                  marginBottom: 24,
                }}
              >
                <div style={{ paddingRight: 14 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                    Allow Customer PDF Edits After Acceptance
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    When disabled (recommended), customers can only edit PDFs before acceptance or when resolving a Quick Issue.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allowCustomerPostAcceptEdits}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setAllowCustomerPostAcceptEdits(nextVal);
                    try {
                      const existing = localStorage.getItem("printflow_shop_info");
                      const parsed = existing ? JSON.parse(existing) : {};
                      const updated = { ...parsed, allowCustomerPostAcceptEdits: nextVal };
                      localStorage.setItem("printflow_shop_info", JSON.stringify(updated));
                      const shopId = authUser?.printCenterId || parsed.id || "center_001";
                      const effectiveSlug = slugify(storeSlug) || parsed.slug || slugify(shopName) || "quickprint";
                      saveShop({
                        id: shopId,
                        ownerId: authUser?.id || "owner_admin",
                        name: shopName,
                        slug: effectiveSlug,
                        address: shopAddress,
                        phone: shopPhone,
                        upiId,
                        allowCustomerPostAcceptEdits: nextVal,
                        status: "ACTIVE",
                        createdAt: parsed.createdAt || new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      });
                      saveShopToDB({
                        id: shopId,
                        ownerId: authUser?.id || "owner_admin",
                        name: shopName,
                        slug: effectiveSlug,
                        address: shopAddress,
                        phone: shopPhone,
                        upiId,
                        allowCustomerPostAcceptEdits: nextVal,
                        status: "ACTIVE",
                        createdAt: parsed.createdAt || new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      }).catch(() => {});
                    } catch {}
                    showToast(
                      `Post-acceptance customer edits ${nextVal ? "enabled" : "locked"}`
                    );
                  }}
                  style={{ width: 20, height: 20, cursor: "pointer", accentColor: "var(--pf-accent, #6366f1)" }}
                />
              </div>

              {/* Optional Payment Gateway Auto-Verification */}
              <div
                style={{
                  padding: "20px",
                  borderRadius: "16px",
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Zap size={17} color="var(--pf-accent, #4f46e5)" />
                      <span style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                        Auto-Verification Payment Gateway (Optional)
                      </span>
                    </div>
                    <p style={{ fontSize: 12.5, color: "#64748b", margin: "4px 0 0" }}>
                      Exact-amount <code>upi://pay</code> QR is always enabled for free. Optionally connect Razorpay, Cashfree, or PhonePe so paid orders auto-verify and move straight to the print queue.
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  {(
                    [
                      {
                        id: "NONE" as const,
                        title: "Direct UPI QR Only",
                        desc: "Zero gateway fees • Manual UTR check",
                        configured: true,
                      },
                      {
                        id: "RAZORPAY" as const,
                        title: "Razorpay",
                        desc: "Instant UPI & Webhook auto-verify",
                        configured: Boolean(gatewayStatus?.RAZORPAY?.configured),
                      },
                      {
                        id: "CASHFREE" as const,
                        title: "Cashfree PG",
                        desc: "Instant UPI & Webhook auto-verify",
                        configured: Boolean(gatewayStatus?.CASHFREE?.configured),
                      },
                      {
                        id: "PHONEPE" as const,
                        title: "PhonePe PG",
                        desc: "Instant UPI & X-VERIFY callback",
                        configured: Boolean(gatewayStatus?.PHONEPE?.configured),
                      },
                    ]
                  ).map((item) => {
                    const active = gatewayProvider === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => persistGatewaySettings(item.id, autoAcceptPaidOrders)}
                        style={{
                          padding: "12px 13px",
                          borderRadius: "12px",
                          border: active
                            ? "2px solid var(--pf-accent, #4f46e5)"
                            : "1px solid #e2e8f0",
                          background: "#ffffff",
                          textAlign: "left",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>
                            {item.title}
                          </span>
                          {item.id !== "NONE" && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: item.configured ? "#dcfce7" : "#fef3c7",
                                color: item.configured ? "#15803d" : "#b45309",
                              }}
                            >
                              {item.configured ? "Ready" : "Keys Needed"}
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 11, color: "#64748b" }}>{item.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {gatewayProvider !== "NONE" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "12px 14px",
                        borderRadius: "12px",
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                        cursor: "pointer",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                          Auto-move verified paid orders straight to Print Queue
                        </div>
                        <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                          Skips &ldquo;Waiting for Acceptance&rdquo; and sets status to Accepted immediately upon payment.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoAcceptPaidOrders}
                        onChange={(e) => persistGatewaySettings(gatewayProvider, e.target.checked)}
                        style={{ width: 18, height: 18, accentColor: "var(--pf-accent, #4f46e5)" }}
                      />
                    </label>

                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: "12px",
                        background: "#ffffff",
                        border: "1px solid #e2e8f0",
                        fontSize: 12,
                        color: "#334155",
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                        <AlertCircle size={14} color="#4f46e5" />
                        <span>Server Environment &amp; Webhook Setup ({gatewayProvider})</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748b", lineHeight: 1.5, marginBottom: 8 }}>
                        {gatewayProvider === "RAZORPAY" && (
                          <>Add <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, and <code>RAZORPAY_WEBHOOK_SECRET</code> in your server environment.</>
                        )}
                        {gatewayProvider === "CASHFREE" && (
                          <>Add <code>CASHFREE_APP_ID</code>, <code>CASHFREE_SECRET_KEY</code>, and optional <code>CASHFREE_ENV=production</code> in your server environment.</>
                        )}
                        {gatewayProvider === "PHONEPE" && (
                          <>Add <code>PHONEPE_MERCHANT_ID</code>, <code>PHONEPE_SALT_KEY</code>, <code>PHONEPE_SALT_INDEX</code>, and optional <code>PHONEPE_ENV=production</code> in your server environment.</>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <code
                          style={{
                            flex: 1,
                            padding: "6px 10px",
                            borderRadius: 8,
                            background: "#f1f5f9",
                            fontSize: 11.5,
                            fontFamily: "monospace",
                            color: "#0f172a",
                          }}
                        >
                          {typeof window !== "undefined" ? window.location.origin : "https://your-domain.com"}
                          /api/payments/webhook/{gatewayProvider.toLowerCase()}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${typeof window !== "undefined" ? window.location.origin : ""}/api/payments/webhook/${gatewayProvider.toLowerCase()}`;
                            navigator.clipboard?.writeText(url);
                            setWebhookCopied(true);
                            setTimeout(() => setWebhookCopied(false), 2000);
                          }}
                          style={{
                            padding: "6px 11px",
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            background: webhookCopied ? "#ecfdf5" : "#ffffff",
                            color: webhookCopied ? "#047857" : "#334155",
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          {webhookCopied ? "Copied!" : "Copy Webhook"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: MESSAGING & NOTIFICATIONS */}
          {activeTab === "messaging" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
                <MessageSquare size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Messaging & Notifications
                </h2>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "18px 20px",
                    borderRadius: "14px",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: 40, height: 40, borderRadius: "10px", background: "rgba(37, 211, 102, 0.1)", display: "flex", alignItems: "center", justifyContent: "center", color: "#25D366" }}>
                      <Share2 size={20} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>WhatsApp Pickup Notifications</div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        Generate ready-to-send WhatsApp pickup messages when prints are completed.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={whatsappAlerts}
                    onChange={(e) => {
                      setWhatsappAlerts(e.target.checked);
                      showToast(`WhatsApp alerts ${e.target.checked ? "enabled" : "disabled"}`);
                    }}
                    style={{ width: 20, height: 20, cursor: "pointer", accentColor: "var(--pf-accent, #6366f1)" }}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "18px 20px",
                    borderRadius: "14px",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: 40, height: 40, borderRadius: "10px", background: "var(--pf-accent-light, rgba(99, 102, 241, 0.1))", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--pf-accent, #6366f1)" }}>
                      <Volume2 size={20} />
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>Terminal Sound Chime</div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        Play an audible chime whenever a customer sends a new print order.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={soundAlerts}
                    onChange={(e) => {
                      setSoundAlerts(e.target.checked);
                      showToast(`Sound alerts ${e.target.checked ? "enabled" : "disabled"}`);
                    }}
                    style={{ width: 20, height: 20, cursor: "pointer", accentColor: "var(--pf-accent, #6366f1)" }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: APPEARANCE (5 Accent Color Themes) */}
          {activeTab === "appearance" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <Palette size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Appearance & Accent Color Themes
                </h2>
              </div>
              <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 24px 0" }}>
                Select an accent color theme. Changes apply dynamically across the entire app in real time without requiring a reload.
              </p>

              {/* 5 Themes Grid */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginBottom: 28 }}>
                {THEMES.map((theme) => {
                  const isSelected = currentTheme === theme.id;
                  return (
                    <div
                      key={theme.id}
                      onClick={() => handleSelectTheme(theme.id)}
                      style={{
                        padding: 18,
                        borderRadius: "16px",
                        border: isSelected ? `2.5px solid ${theme.primaryColor}` : "1.5px solid #e2e8f0",
                        background: isSelected ? "rgba(255, 255, 255, 0.98)" : "#f8fafc",
                        boxShadow: isSelected
                          ? `0 8px 24px ${theme.variables["--pf-accent-shadow"] || "rgba(0,0,0,0.12)"}`
                          : "none",
                        cursor: "pointer",
                        transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                        transform: isSelected ? "translateY(-2px)" : "none",
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) {
                          e.currentTarget.style.borderColor = "#cbd5e1";
                          e.currentTarget.style.transform = "translateY(-1px)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) {
                          e.currentTarget.style.borderColor = "#e2e8f0";
                          e.currentTarget.style.transform = "none";
                        }
                      }}
                    >
                      {/* Gradient Swatch Banner */}
                      <div
                        style={{
                          height: 48,
                          borderRadius: "12px",
                          background: theme.gradient,
                          marginBottom: 14,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "flex-end",
                          paddingRight: 12,
                          boxShadow: "0 3px 10px rgba(0,0,0,0.1)",
                        }}
                      >
                        {isSelected && (
                          <div
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: "50%",
                              background: "white",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: theme.primaryColor,
                              boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
                            }}
                          >
                            <CheckCircle2 size={16} />
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
                          {theme.name}
                        </div>
                        {isSelected && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: "2px 8px",
                              borderRadius: 100,
                              background: theme.variables["--pf-accent-light"] || "#f1f5f9",
                              color: theme.primaryColor,
                            }}
                          >
                            ACTIVE
                          </span>
                        )}
                      </div>

                      <p style={{ fontSize: 12, color: "#64748b", margin: 0, lineHeight: 1.45 }}>
                        {theme.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Real-Time Live UI Component Preview */}
              <div
                style={{
                  padding: 24,
                  borderRadius: "16px",
                  border: "1px solid #e2e8f0",
                  background: "#ffffff",
                  boxShadow: "0 4px 18px rgba(0, 0, 0, 0.03)",
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                  Live Component Preview
                </div>
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 16px 0" }}>
                  These UI components respond dynamically to your selected CSS variables.
                </p>

                <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="pf-btn pf-btn-primary"
                    style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
                  >
                    <span>Primary Button</span>
                  </button>

                  <div
                    style={{
                      padding: "8px 18px",
                      borderRadius: "12px",
                      background: "var(--pf-accent-gradient)",
                      color: "white",
                      fontSize: 13,
                      fontWeight: 700,
                      boxShadow: "0 4px 14px var(--pf-accent-shadow)",
                    }}
                  >
                    Active Nav Pill
                  </div>

                  <span
                    className="pf-gradient-text"
                    style={{ fontSize: 20, fontWeight: 900 }}
                  >
                    Gradient Brand Heading
                  </span>

                  <span
                    style={{
                      padding: "4px 12px",
                      borderRadius: 100,
                      background: "var(--pf-accent-light)",
                      color: "var(--pf-accent)",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    Live Status Badge
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: FILE RETENTION SETTINGS (Screen 26) */}
          {activeTab === "retention" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <HardDrive size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Customer File Retention Policy
                </h2>
              </div>
              <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 24px 0" }}>
                Determine how long uploaded customer print files are stored in Firebase Cloud Storage after order collection.
              </p>

              {/* Radio Group Options (Screen 26) */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 28 }}>
                {[
                  { id: "immediate" as const, title: "Immediately after collection", desc: "Files are purged as soon as the customer picks up documents." },
                  { id: "24h" as const, title: "24 hours (default)", desc: "Allows 1 day for customer reprints or queries before auto-deletion." },
                  { id: "3d" as const, title: "3 days", desc: "Keep documents for up to 72 hours after completion." },
                  { id: "7d" as const, title: "7 days", desc: "Store files for 1 week for regular academic or business clients." },
                  { id: "30d" as const, title: "30 days", desc: "Extended retention for archiving monthly bulk jobs." },
                  { id: "never" as const, title: "Never delete automatically", desc: "Files remain in storage until you manually delete or purge them." },
                ].map((opt) => {
                  const isSelected = documentRetentionPolicy === opt.id;
                  return (
                    <label
                      key={opt.id}
                      onClick={() => {
                        setDocumentRetentionPolicy(opt.id);
                        showToast(`Retention policy updated to: ${opt.title}`);
                      }}
                      style={{
                        padding: "16px 20px",
                        borderRadius: 14,
                        border: isSelected ? "2px solid var(--pf-accent, #6366f1)" : "1px solid #e2e8f0",
                        background: isSelected ? "rgba(99, 102, 241, 0.04)" : "#ffffff",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 14,
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <input
                        type="radio"
                        name="retentionPolicy"
                        checked={isSelected}
                        onChange={() => { }}
                        style={{ marginTop: 3, cursor: "pointer", accentColor: "var(--pf-accent, #6366f1)" }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: isSelected ? "var(--pf-accent, #6366f1)" : "#0f172a" }}>
                          {opt.title}
                        </div>
                        <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Storage Metrics & Clean Up Banner */}
              {(() => {
                const metrics = getStorageMetrics();
                const usedMB = (metrics.usedBytes / (1024 * 1024)).toFixed(1);
                const maxMB = (metrics.maxBytes / (1024 * 1024)).toFixed(0);
                const pct = Math.min(100, Math.round((metrics.usedBytes / metrics.maxBytes) * 100));

                return (
                  <div
                    style={{
                      padding: 22,
                      borderRadius: 16,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      marginBottom: 20,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
                        Storage Consumption
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>
                        {usedMB} MB / {maxMB} MB ({pct}%)
                      </span>
                    </div>

                    <div className="pf-progress" style={{ height: 8, borderRadius: 6, marginBottom: 14 }}>
                      <div className="pf-progress-bar" style={{ width: `${Math.max(5, pct)}%` }} />
                    </div>

                    <div style={{ display: "flex", gap: 16, fontSize: 12.5, color: "#64748b", marginBottom: 16 }}>
                      <span>Active customer files: <strong>{metrics.activeFilesCount}</strong></span>
                      <span>Purged archive files: <strong>{metrics.purgedFilesCount}</strong></span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const result = purgeCompletedDocuments();
                        showToast(`Purged ${result.purgedCount} expired files (${(result.freedBytes / (1024 * 1024)).toFixed(2)} MB freed)!`);
                      }}
                      className="pf-btn pf-btn-secondary"
                      style={{ fontSize: 13, fontWeight: 700, gap: 6 }}
                    >
                      <Trash2 size={15} />
                      Clean Up Completed Files Now
                    </button>
                  </div>
                );
              })()}

              {/* Privacy Notice */}
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  fontSize: 12.5,
                  color: "#1e40af",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <ShieldCheck size={20} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Customer Confidentiality:</strong> When an order is collected, PrintFlow automatically calculates a deletion deadline (<code>retentionDeleteAt</code>). Purging past files ensures personal documents, academic tests, and business PDFs are permanently destroyed.
                </div>
              </div>
            </div>
          )}

          {/* TAB: STAFF & ROLE PERMISSIONS */}
          {activeTab === "staff" && (
            <StaffMembersPanel
              shopId={authUser?.printCenterId || readSavedShopLocalInfo().id || "center_001"}
              showToast={showToast}
            />
          )}

          {/* TAB 7: DATA & STORAGE MANAGEMENT (Restricted: Platform Admin Only) */}
          {activeTab === "data" && isPlatformAdmin && (
            <CloudStorageManager showToast={showToast} />
          )}

          {/* TAB 8: SUPPORT */}
          {activeTab === "support" && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24 }}>
                <HelpCircle size={20} color="#0f172a" />
                <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Support & Help
                </h2>
              </div>

              <div style={{ padding: 22, borderRadius: "16px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a", marginBottom: 6 }}>
                  PrintFlow Support Hub
                </div>
                <p style={{ fontSize: 13, color: "#64748b", lineHeight: 1.6, margin: "0 0 16px 0" }}>
                  Need assistance configuring your Xerox printers, custom rate cards, or UPI payments? The PrintFlow engineering team is here to assist you.
                </p>
                <div style={{ display: "flex", gap: 12 }}>
                  <a
                    href="mailto:support@aeonslab.com"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "10px 18px",
                      borderRadius: "10px",
                      background: "var(--pf-accent, #6366f1)",
                      color: "white",
                      fontSize: 13,
                      fontWeight: 700,
                      textDecoration: "none",
                      boxShadow: "0 4px 12px var(--pf-accent-shadow, rgba(99, 102, 241, 0.25))",
                    }}
                  >
                    Email Support
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Standee Modal */}
      {showStandeeModal && (
        <CounterStandeeModal
          customerUrl={customerUrl}
          shopName={shopName}
          shopSlug={slugify(storeSlug) || slugify(shopName)}
          shopAddress={shopAddress}
          shopPhone={shopPhone}
          upiId={upiId}
          onClose={() => setShowStandeeModal(false)}
        />
      )}
    </div>
  );
}
