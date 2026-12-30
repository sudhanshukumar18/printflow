"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  LayoutDashboard, Printer, Layers, BarChart3,
  Settings, Bell, LogOut, User, Store, Menu, X,
  ShieldCheck, AlertTriangle, Lock, ShieldAlert,
  Sparkles, CheckCircle2, WifiOff, Users, Landmark,
  FileCheck2, FolderLock, Wallet, FileStack, Camera,
  Ticket, TrendingUp
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { OwnerDashboard } from "./dashboard/owner-dashboard";
import { SectionErrorBoundary } from "../common/section-error-boundary";
import { ClerkOwnerSidebarFooter } from "../auth/clerk-owner-profile";
import { getShopForUser, getAllShops, isUserAdmin, saveShop, slugify } from "@/lib/multi-shop";
import { getDaysRemaining } from "@/lib/subscription";
import type { PrintCenter } from "@/lib/types";

function PanelTabLoadingSkeleton() {
  return (
    <div
      style={{
        padding: 28,
        borderRadius: 16,
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        color: "#64748b",
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      Loading workspace module...
    </div>
  );
}

const SetuCustomersPanel = dynamic(
  () => import("@/components/setu/setu-customers-panel").then((m) => m.SetuCustomersPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuGovServicesPanel = dynamic(
  () => import("@/components/setu/setu-gov-services-panel").then((m) => m.SetuGovServicesPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuApplicationsPanel = dynamic(
  () => import("@/components/setu/setu-applications-panel").then((m) => m.SetuApplicationsPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuVaultPanel = dynamic(
  () => import("@/components/setu/setu-vault-panel").then((m) => m.SetuVaultPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuBillingPanel = dynamic(
  () => import("@/components/setu/setu-billing-panel").then((m) => m.SetuBillingPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuPdfToolsPanel = dynamic(
  () => import("@/components/setu/setu-pdf-tools-panel").then((m) => m.SetuPdfToolsPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuPhotoStudioPanel = dynamic(
  () => import("@/components/setu/setu-photo-studio-panel").then((m) => m.SetuPhotoStudioPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuTokensPanel = dynamic(
  () => import("@/components/setu/setu-tokens-panel").then((m) => m.SetuTokensPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const SetuReportsPanel = dynamic(
  () => import("@/components/setu/setu-reports-panel").then((m) => m.SetuReportsPanel),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const OwnerQueue = dynamic(
  () => import("./queue/owner-queue").then((m) => m.OwnerQueue),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const OwnerServices = dynamic(
  () => import("./services/owner-services").then((m) => m.OwnerServices),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const OwnerAnalytics = dynamic(
  () => import("./analytics/owner-analytics").then((m) => m.OwnerAnalytics),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const OwnerSettings = dynamic(
  () => import("./settings/owner-settings").then((m) => m.OwnerSettings),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const OwnerPickupScreen = dynamic(
  () => import("./pickup/owner-pickup-screen").then((m) => m.OwnerPickupScreen),
  { ssr: false, loading: () => <PanelTabLoadingSkeleton /> }
);
const NotificationsPanel = dynamic(
  () => import("../notifications/notifications-panel").then((m) => m.NotificationsPanel),
  { ssr: false }
);
const OrderInspectModal = dynamic(
  () => import("./queue/order-inspect-modal").then((m) => m.OrderInspectModal),
  { ssr: false }
);

type OwnerTab =
  | "dashboard"
  | "queue"
  | "pickup"
  | "setu_apps"
  | "setu_customers"
  | "setu_services"
  | "setu_vault"
  | "setu_billing"
  | "setu_pdf_tools"
  | "setu_photo_studio"
  | "setu_tokens"
  | "setu_reports"
  | "services"
  | "analytics"
  | "settings";
type SettingsSubtab = "profile" | "security" | "shop" | "staff" | "ordering" | "messaging" | "appearance" | "data" | "support";

export function OwnerApp() {
  const isOnline = useNetworkStatus();
  const [activeTab, setActiveTab] = useState<OwnerTab>("dashboard");
  const [settingsSubtab, setSettingsSubtab] = useState<SettingsSubtab>("profile");
  const [setuTargetCustomerId, setSetuTargetCustomerId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [inspectingOrderId, setInspectingOrderId] = useState<string | null>(null);
  const [blockedActionToast, setBlockedActionToast] = useState("");
  const { user, isAdmin, switchRole, logout } = useAuth();
  const { orders, getOrderById, getOrderItems, updateOrderStatus, getUnreadCount } = useOrderStore();
  const { status, planName, daysRemaining, isExpired, isTrial, isReadOnly } = useSubscription();

  const [shopName, setShopName] = useState("QuickPrint Hub");


  // Listen for read-only blocked mutation events
  useEffect(() => {
    const handleBlocked = (e: Event) => {
      const action = (e as CustomEvent<{ action?: string }>)?.detail?.action || "This action";
      setBlockedActionToast(`Subscription Expired: ${action} is blocked in read-only mode. Upgrade plan to perform mutations.`);
      setTimeout(() => setBlockedActionToast(""), 5000);
    };
    window.addEventListener("printflow:subscription-blocked", handleBlocked);
    return () => window.removeEventListener("printflow:subscription-blocked", handleBlocked);
  }, []);

  // Determine if active user has Admin privileges — strictly sudhanshu18k@gmail.com
  const userIsAdmin = Boolean(user && isUserAdmin(user));

  // Load active shop name and auto-sync local shop edits to local/cloud registry
  useEffect(() => {
    const syncLocalShopRecord = (parsed: {
      id?: string;
      name?: string;
      slug?: string;
      address?: string;
      phone?: string;
      upiId?: string;
      createdAt?: string;
    }) => {
      if (!parsed?.name || !parsed.name.trim()) return;
      const cleanName = parsed.name.trim();
      const shopId = user?.printCenterId || parsed.id || "center_001";
      const cleanSlug = slugify(parsed.slug || cleanName) || "quickprint";
      const localRecord: PrintCenter = {
        id: shopId,
        ownerId: user?.id || "owner_admin",
        name: cleanName,
        slug: cleanSlug,
        address: parsed.address || "Shop Counter",
        phone: parsed.phone || "+91 98765 00000",
        upiId: parsed.upiId || `${cleanSlug}@upi`,
        status: "ACTIVE",
        createdAt: parsed.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const existing = getAllShops().find((s) => s.id === shopId);
      if (!existing || existing.name !== cleanName || existing.slug !== cleanSlug) {
        saveShop(localRecord);
      }
    };

    const loadShopInfo = () => {
      try {
        const saved = localStorage.getItem("printflow_shop_info");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.name && parsed.name.trim()) {
            setShopName(parsed.name.trim());
            syncLocalShopRecord(parsed);
            return;
          }
        }
        const userShop = getShopForUser(user);
        if (userShop) {
          setShopName(userShop.name);
          return;
        }
      } catch { }
      setShopName("QuickPrint Hub");
    };

    loadShopInfo();

    const handleShopsUpdate = () => loadShopInfo();
    window.addEventListener("printflow:shops-updated", handleShopsUpdate);
    return () => window.removeEventListener("printflow:shops-updated", handleShopsUpdate);
  }, [user]);

  const activeQueueCount = orders.filter((o) =>
    ["ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK"].includes(o.status)
  ).length;

  const readyPickupCount = orders.filter((o) => o.status === "READY").length;

  const unreadNotifs = user ? getUnreadCount(user.id, user.role) : 0;
  const inspectingOrder = inspectingOrderId ? getOrderById(inspectingOrderId) : undefined;
  const activeShopId = user?.printCenterId || getShopForUser(user)?.id || "center_001";
  const activeShopSlug = slugify(getShopForUser(user)?.slug || shopName || activeShopId);

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard":
        return <OwnerDashboard onNavigate={setActiveTab} />;
      case "queue":
        return <OwnerQueue />;
      case "pickup":
        return <OwnerPickupScreen />;
      case "setu_apps":
        return (
          <SectionErrorBoundary
            sectionName="Setu Applications"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuApplicationsPanel
              key={setuTargetCustomerId || "apps_all"}
              shopId={activeShopId}
              shopName={shopName}
              preselectedCustomerId={setuTargetCustomerId}
              onReceiptCreated={() => setActiveTab("setu_billing")}
              onOrderQueued={() => setActiveTab("queue")}
            />
          </SectionErrorBoundary>
        );
      case "setu_pdf_tools":
        return (
          <SectionErrorBoundary
            sectionName="Smart PDF & Document Tools"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuPdfToolsPanel
              shopId={activeShopId}
              onOrderQueued={() => setActiveTab("queue")}
            />
          </SectionErrorBoundary>
        );
      case "setu_photo_studio":
        return (
          <SectionErrorBoundary
            sectionName="Setu Photo Studio"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuPhotoStudioPanel
              shopId={activeShopId}
              onOrderQueued={() => setActiveTab("queue")}
            />
          </SectionErrorBoundary>
        );
      case "setu_customers":
        return (
          <SectionErrorBoundary
            sectionName="Customer Directory"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuCustomersPanel
              shopId={activeShopId}
              onStartApplication={(custId) => {
                setSetuTargetCustomerId(custId);
                setActiveTab("setu_apps");
              }}
              onOpenVaultForCustomer={(custId) => {
                setSetuTargetCustomerId(custId);
                setActiveTab("setu_vault");
              }}
            />
          </SectionErrorBoundary>
        );
      case "setu_services":
        return (
          <SectionErrorBoundary
            sectionName="Government Service Catalog"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuGovServicesPanel shopId={activeShopId} />
          </SectionErrorBoundary>
        );
      case "setu_vault":
        return (
          <SectionErrorBoundary
            sectionName="Citizen Document Vault"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuVaultPanel
              key={setuTargetCustomerId || "vault_all"}
              shopId={activeShopId}
              preselectedCustomerId={setuTargetCustomerId}
            />
          </SectionErrorBoundary>
        );
      case "setu_billing":
        return (
          <SectionErrorBoundary
            sectionName="Setu Billing & Ledger"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuBillingPanel shopId={activeShopId} shopName={shopName} />
          </SectionErrorBoundary>
        );
      case "setu_tokens":
        return (
          <SectionErrorBoundary
            sectionName="Token & Counter Queue"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuTokensPanel shopId={activeShopId} shopSlug={activeShopSlug} />
          </SectionErrorBoundary>
        );
      case "setu_reports":
        return (
          <SectionErrorBoundary
            sectionName="Setu Business Reports"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <SetuReportsPanel shopId={activeShopId} shopName={shopName} />
          </SectionErrorBoundary>
        );
      case "services":
        return <OwnerServices />;
      case "analytics":
        return <OwnerAnalytics />;
      case "settings":
        return (
          <SectionErrorBoundary
            sectionName="Shop Settings"
            resetLabel="Back to Overview"
            onResetAction={() => setActiveTab("dashboard")}
          >
            <OwnerSettings initialTab={settingsSubtab} />
          </SectionErrorBoundary>
        );
    }
  };

  const navItems = [
    { id: "dashboard" as const, label: "Overview", icon: LayoutDashboard, group: "operations" as const },
    { id: "queue" as const, label: "Print Queue", icon: Printer, badge: activeQueueCount, group: "operations" as const },
    { id: "pickup" as const, label: "Counter Pickup", icon: CheckCircle2, badge: readyPickupCount, group: "operations" as const },
    { id: "setu_apps" as const, label: "Applications", icon: FileCheck2, group: "setu" as const },
    { id: "setu_customers" as const, label: "Customers", icon: Users, group: "setu" as const },
    { id: "setu_services" as const, label: "Gov Catalog", icon: Landmark, group: "setu" as const },
    { id: "setu_vault" as const, label: "Doc Vault", icon: FolderLock, group: "setu" as const },
    { id: "setu_billing" as const, label: "Billing & Cash", icon: Wallet, group: "setu" as const },
    { id: "setu_pdf_tools" as const, label: "PDF & Doc Tools", icon: FileStack, group: "setu" as const },
    { id: "setu_photo_studio" as const, label: "Photo Studio", icon: Camera, group: "setu" as const },
    { id: "setu_tokens" as const, label: "Token Queue", icon: Ticket, group: "setu" as const },
    { id: "setu_reports" as const, label: "Setu Reports", icon: TrendingUp, group: "setu" as const },
    { id: "services" as const, label: "Services & Rates", icon: Layers, group: "manage" as const },
    { id: "analytics" as const, label: "Analytics", icon: BarChart3, group: "manage" as const },
    { id: "settings" as const, label: "Settings", icon: Settings, group: "manage" as const },
  ];

  const renderSidebarButton = (item: (typeof navItems)[number]) => {
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => {
          setActiveTab(item.id);
          setMobileMenuOpen(false);
        }}
        className={`pf-sidebar-item ${isActive ? "pf-sidebar-item-active" : ""}`}
      >
        <item.icon size={21} strokeWidth={isActive ? 2.4 : 2} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, letterSpacing: "-0.01em" }}>{item.label}</span>
        {item.badge !== undefined && item.badge > 0 && (
          <span
            style={{
              padding: "3px 10px",
              minWidth: 26,
              textAlign: "center",
              borderRadius: 999,
              background: isActive ? "rgba(255, 255, 255, 0.24)" : "rgba(15, 23, 42, 0.07)",
              border: isActive ? "1px solid rgba(255, 255, 255, 0.28)" : "1px solid rgba(15, 23, 42, 0.06)",
              color: isActive ? "#ffffff" : "#0f172a",
              fontSize: 12,
              fontWeight: 800,
              lineHeight: 1.2,
            }}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const activeNav = navItems.find((item) => item.id === activeTab) || navItems[0];
  const ActiveNavIcon = activeNav.icon;

  return (
    <div className="pf-page pf-page-owner">
      <style>{`
        @media (max-width: 900px) {
          .pf-owner-header-pills {
            display: none !important;
          }
        }
        @media (max-width: 640px) {
          .pf-owner-header-shop {
            display: none !important;
          }
          .pf-owner-header-bar {
            padding: 10px 16px !important;
          }
          .pf-owner-trial-bar {
            padding: 8px 16px !important;
          }
          .pf-owner-alerts-label {
            display: none !important;
          }
        }
      `}</style>
      {/* Desktop / Tablet Sidebar */}
      <aside className={`pf-sidebar ${mobileMenuOpen ? "pf-sidebar-open" : ""}`}>
        {/* Brand & Status */}
        <div style={{ padding: "0 20px 20px 20px", borderBottom: "1px solid var(--pf-border-subtle)", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: "14px",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "white",
                  fontSize: 22,
                  fontWeight: 900,
                  flexShrink: 0,
                  boxShadow: "0 6px 16px var(--pf-accent-shadow, rgba(99, 102, 241, 0.35))",
                }}
              >
                {shopName.charAt(0) || "P"}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 18, color: "#0f172a", lineHeight: 1.2 }}>
                  {shopName}
                </div>
                {/* Subscription Badge in Sidebar */}
                <div style={{ marginTop: 4 }}>
                  {isTrial && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: "100px",
                        background: "#e0f2fe",
                        color: "#0369a1",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        letterSpacing: "0.04em",
                      }}
                    >
                      <span>✨ {daysRemaining > 7 ? "30D" : "7D"} TRIAL</span>
                      <span>({daysRemaining}d left)</span>
                    </span>
                  )}
                  {status === "ACTIVE" && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: "100px",
                        background: "#dcfce7",
                        color: "#15803d",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        letterSpacing: "0.04em",
                      }}
                    >
                      <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#16a34a" }} />
                      ACTIVE PLAN
                    </span>
                  )}
                  {status === "MANUAL" && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: "100px",
                        background: "#ccfbf1",
                        color: "#0f766e",
                        display: "inline-flex",
                        alignItems: "center",
                        letterSpacing: "0.04em",
                      }}
                    >
                      VIP ACCESS
                    </span>
                  )}
                  {isExpired && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: "100px",
                        background: "#fee2e2",
                        color: "#b91c1c",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        letterSpacing: "0.04em",
                      }}
                    >
                      <Lock size={10} />
                      EXPIRED (READ-ONLY)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => setMobileMenuOpen(false)}
              className="pf-btn pf-btn-ghost pf-btn-icon"
              style={{ display: "none" }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Navigation links */}
        <nav style={{ padding: "18px 0", flex: 1, display: "flex", flexDirection: "column" }}>
          <div className="pf-sidebar-section-label">Operations</div>
          {navItems.filter((item) => item.group === "operations").map(renderSidebarButton)}

          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: "1px dashed rgba(203, 213, 225, 0.75)",
            }}
          >
            <div className="pf-sidebar-section-label">Setu Kendra</div>
            {navItems.filter((item) => item.group === "setu").map(renderSidebarButton)}
          </div>

          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: "1px dashed rgba(203, 213, 225, 0.75)",
            }}
          >
            <div className="pf-sidebar-section-label">Shop &amp; Insights</div>
            {navItems.filter((item) => item.group === "manage").map(renderSidebarButton)}
          </div>

          {/* Admin link ONLY appears for users with the admin role */}
          {userIsAdmin && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px dashed rgba(203, 213, 225, 0.75)" }}>
              <div className="pf-sidebar-section-label">Platform Control</div>
              <Link
                href="/admin"
                className="pf-sidebar-item"
                style={{
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.08), rgba(168, 85, 247, 0.14))",
                  border: "1px solid rgba(168, 85, 247, 0.3)",
                  color: "#7e22ce",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                <ShieldCheck size={21} color="#7e22ce" style={{ flexShrink: 0 }} />
                <span style={{ flex: 1 }}>Admin Panel</span>
                <span
                  style={{
                    padding: "3px 8px",
                    borderRadius: 6,
                    background: "linear-gradient(135deg, #7e22ce, #a855f7)",
                    color: "white",
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.04em",
                  }}
                >
                  ADMIN
                </span>
              </Link>
            </div>
          )}
        </nav>

        {/* Quick Live Counter Pulse Card */}
        <div style={{ padding: "0 14px 14px 14px" }}>
          <div
            style={{
              background: "linear-gradient(145deg, #f8fafc 0%, #f1f5f9 100%)",
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              padding: "12px 14px",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab("queue");
                setMobileMenuOpen(false);
              }}
              style={{
                textAlign: "left",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: "9px 10px",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>In Queue</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: "#0f172a", lineHeight: 1.1 }}>
                {activeQueueCount}
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("pickup");
                setMobileMenuOpen(false);
              }}
              style={{
                textAlign: "left",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: "9px 10px",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>Ready</div>
              <div style={{ fontSize: 20, fontWeight: 900, color: readyPickupCount > 0 ? "#059669" : "#0f172a", lineHeight: 1.1 }}>
                {readyPickupCount}
              </div>
            </button>
          </div>
        </div>

        {/* Sidebar Footer: Clerk user profile & popover menu */}
        <div style={{ padding: "16px 16px 0 16px", borderTop: "1px solid var(--pf-border-subtle)" }}>
          <ClerkOwnerSidebarFooter
            onNavigateTab={(tab: OwnerTab) => {
              if (tab === "settings") setSettingsSubtab("profile");
              setActiveTab(tab);
              setMobileMenuOpen(false);
            }}
            onOpenProfile={() => {
              setSettingsSubtab("profile");
              setActiveTab("settings");
              setMobileMenuOpen(false);
            }}
          />
        </div>
      </aside>

      {/* ── Top Slim Trial / Status Banner ── */}
      {isTrial ? (
        <div
          className="pf-owner-trial-bar"
          style={{
            background: "linear-gradient(90deg, rgba(238, 242, 255, 0.95) 0%, rgba(224, 231, 255, 0.72) 55%, rgba(240, 249, 255, 0.95) 100%)",
            borderBottom: "1px solid rgba(199, 210, 254, 0.75)",
            padding: "8px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            fontSize: 12.5,
            color: "#3730a3",
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                background: "rgba(79, 70, 229, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#4f46e5",
                flexShrink: 0,
              }}
            >
              <Sparkles size={13} />
            </div>
            <span style={{ lineHeight: 1.4 }}>
              <strong style={{ fontWeight: 700, color: "#1e1b4b" }}>
                {user?.subscriptionPlanName || (daysRemaining > 7 ? "1-Month (30 Days) Free Starter Trial" : "7-Day Free Starter Trial")}
              </strong>
              {" — "}
              Your trial is active ({daysRemaining} day{daysRemaining !== 1 ? "s" : ""} left). Full Xerox queue &amp; POS access enabled.
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: "3px 10px",
                borderRadius: 100,
                background: "#ffffff",
                border: "1px solid rgba(165, 180, 252, 0.7)",
                color: "#4338ca",
                letterSpacing: "0.04em",
              }}
            >
              {daysRemaining}D REMAINING
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsSubtab("profile");
                setActiveTab("settings");
              }}
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: "4px 11px",
                borderRadius: 8,
                border: "1px solid rgba(79, 70, 229, 0.25)",
                background: "rgba(79, 70, 229, 0.1)",
                color: "#3730a3",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Manage Plan
            </button>
          </div>
        </div>
      ) : isExpired ? (
        <div
          className="pf-owner-trial-bar"
          style={{
            background: "#fef2f2",
            borderBottom: "1px solid #fecaca",
            padding: "8px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            fontSize: 12.5,
            color: "#991b1b",
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                background: "#fee2e2",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#dc2626",
                flexShrink: 0,
              }}
            >
              <Lock size={13} />
            </div>
            <span>
              <strong style={{ fontWeight: 700 }}>Trial Expired (Read-Only)</strong>
              {" — "}
              Your 7-day trial has expired. Past orders are visible, but mutations are locked.
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              color: "#991b1b",
              background: "#ffffff",
              border: "1px solid #fca5a5",
              borderRadius: 8,
              cursor: "pointer",
              flexShrink: 0,
              padding: "4px 10px",
              fontFamily: "inherit",
            }}
          >
            Upgrade Plan in Settings →
          </button>
        </div>
      ) : null}

      {/* ── Top Navigation Bar ── */}
      <header
        className="pf-owner-header-bar"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          padding: "10px 32px",
          minHeight: 62,
          background: "rgba(255, 255, 255, 0.88)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          borderBottom: "1px solid rgba(226, 232, 240, 0.9)",
          boxShadow: "0 1px 8px rgba(15, 23, 42, 0.03)",
        }}
      >
        {/* Left: Mobile menu toggle + Active Workspace Breadcrumb & Live Status */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="pf-btn pf-btn-ghost pf-btn-icon pf-mobile-menu-btn"
            title="Open navigation menu"
          >
            <Menu size={22} />
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: "rgba(15, 23, 42, 0.05)",
                border: "1px solid rgba(226, 232, 240, 0.9)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#0f172a",
                flexShrink: 0,
              }}
            >
              <ActiveNavIcon size={17} strokeWidth={2.2} />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <span
                className="pf-owner-header-shop"
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: "#64748b",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: 180,
                }}
              >
                {shopName}
              </span>
              <span className="pf-owner-header-shop" style={{ color: "#cbd5e1", fontSize: 14, fontWeight: 600 }}>
                /
              </span>
              <span
                style={{
                  fontSize: 14.5,
                  fontWeight: 800,
                  color: "#0f172a",
                  letterSpacing: "-0.01em",
                  whiteSpace: "nowrap",
                }}
              >
                {activeNav.label}
              </span>
            </div>

            <span
              className="pf-owner-header-pills"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 10px",
                borderRadius: 999,
                background: isReadOnly ? "#fef2f2" : "#ecfdf5",
                border: isReadOnly ? "1px solid #fecaca" : "1px solid #a7f3d0",
                color: isReadOnly ? "#b91c1c" : "#047857",
                fontSize: 11.5,
                fontWeight: 700,
                marginLeft: 4,
                whiteSpace: "nowrap",
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: isReadOnly ? "#ef4444" : "#10b981",
                }}
              />
              {isReadOnly ? "Read-Only" : "Live Counter"}
            </span>

            {!isOnline && (
              <span
                className="pf-owner-header-pills"
                title="Internet connection lost. Form drafts remain safe; submissions require server confirmation."
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  color: "#b45309",
                  fontSize: 11.5,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                }}
              >
                <WifiOff size={12} />
                <span>Offline</span>
              </span>
            )}
          </div>
        </div>

        {/* Right: Quick Operational Shortcuts + Notifications */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <div className="pf-owner-header-pills" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => setActiveTab("queue")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                height: 36,
                padding: "0 12px",
                borderRadius: 10,
                border: activeTab === "queue" ? "1px solid rgba(99, 102, 241, 0.35)" : "1px solid #e2e8f0",
                background: activeTab === "queue" ? "rgba(99, 102, 241, 0.08)" : "#ffffff",
                color: activeTab === "queue" ? "#4338ca" : "#334155",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "inherit",
                transition: "all 0.15s ease",
              }}
              title="Open Print Queue"
            >
              <Printer size={14} />
              <span>Queue</span>
              <span
                style={{
                  padding: "1px 7px",
                  borderRadius: 999,
                  background: activeQueueCount > 0 ? "rgba(99, 102, 241, 0.14)" : "#f1f5f9",
                  color: activeQueueCount > 0 ? "#4338ca" : "#64748b",
                  fontSize: 11.5,
                  fontWeight: 800,
                }}
              >
                {activeQueueCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("pickup")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                height: 36,
                padding: "0 12px",
                borderRadius: 10,
                border: activeTab === "pickup" ? "1px solid rgba(16, 185, 129, 0.4)" : "1px solid #e2e8f0",
                background: activeTab === "pickup" ? "rgba(16, 185, 129, 0.08)" : "#ffffff",
                color: activeTab === "pickup" ? "#047857" : "#334155",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                fontFamily: "inherit",
                transition: "all 0.15s ease",
              }}
              title="Open Counter Pickup"
            >
              <CheckCircle2 size={14} color={readyPickupCount > 0 ? "#059669" : undefined} />
              <span>Ready</span>
              <span
                style={{
                  padding: "1px 7px",
                  borderRadius: 999,
                  background: readyPickupCount > 0 ? "#d1fae5" : "#f1f5f9",
                  color: readyPickupCount > 0 ? "#047857" : "#64748b",
                  fontSize: 11.5,
                  fontWeight: 800,
                }}
              >
                {readyPickupCount}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSettingsSubtab("shop");
              setActiveTab("settings");
            }}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: activeTab === "settings" ? "rgba(15, 23, 42, 0.08)" : "#ffffff",
              border: "1px solid #e2e8f0",
              color: "#475569",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            title="Shop Settings"
          >
            <Settings size={16} />
          </button>

          {/* Notifications Button */}
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            style={{
              position: "relative",
              height: 36,
              padding: "0 12px",
              borderRadius: 10,
              background: showNotifications ? "rgba(59, 130, 246, 0.1)" : "#ffffff",
              border: showNotifications ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid #e2e8f0",
              color: showNotifications ? "var(--pf-blue-600)" : "#0f172a",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              cursor: "pointer",
              transition: "all 0.15s ease",
              fontSize: 12.5,
              fontWeight: 700,
              fontFamily: "inherit",
              boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
            }}
            title="Notifications"
          >
            <Bell size={16} />
            <span className="pf-owner-alerts-label">Alerts</span>
            {unreadNotifs > 0 && (
              <span
                style={{
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9999,
                  background: "#ef4444",
                  color: "white",
                  fontSize: 10.5,
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "0 5px",
                  lineHeight: 1,
                }}
              >
                {unreadNotifs > 9 ? "9+" : unreadNotifs}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Notifications Panel */}
      {showNotifications && (
        <NotificationsPanel
          onClose={() => setShowNotifications(false)}
          onSelectOrder={(orderId) => {
            if (getOrderById(orderId)) {
              setInspectingOrderId(orderId);
            } else {
              setActiveTab("queue");
            }
          }}
        />
      )}

      {/* Inspect Modal triggered from Notifications */}
      {inspectingOrder && (
        <OrderInspectModal
          order={inspectingOrder}
          items={getOrderItems(inspectingOrder.id)}
          onClose={() => setInspectingOrderId(null)}
          onUpdateStatus={(orderId, status) => {
            if (isReadOnly) return;
            updateOrderStatus(orderId, status);
          }}
          isReadOnly={isReadOnly}
        />
      )}

      {/* Blocked Action Alert Toast in Read-Only Mode */}
      {blockedActionToast && (
        <div
          className="pf-animate-in"
          style={{
            position: "fixed",
            top: 24,
            right: 24,
            zIndex: 99999,
            background: "#fee2e2",
            border: "1.5px solid #ef4444",
            borderRadius: "14px",
            padding: "14px 20px",
            color: "#991b1b",
            fontSize: 13,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 12,
            boxShadow: "0 10px 25px -5px rgba(239, 68, 68, 0.25)",
            maxWidth: 440,
          }}
        >
          <ShieldAlert size={20} color="#dc2626" style={{ flexShrink: 0 }} />
          <span>{blockedActionToast}</span>
        </div>
      )}


      {/* Main Content Area */}
      <main className="pf-container-wide" style={{ paddingTop: 26, paddingBottom: 60 }}>
        {renderContent()}
      </main>


      {/* Mobile Bottom Bar (visible on narrow screens) */}
      <nav className="pf-bottom-nav pf-glass-nav" style={{ display: "none" }}>
        <div className="pf-bottom-nav-inner">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`pf-bottom-nav-item ${activeTab === item.id ? "pf-bottom-nav-item-active" : ""}`}
              onClick={() => setActiveTab(item.id)}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
