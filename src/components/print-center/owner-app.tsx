"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Printer, Layers, BarChart3,
  Settings, Bell, LogOut, User, Store, Menu, X,
  ShieldCheck, AlertTriangle, Lock, ShieldAlert
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { useSubscription } from "@/hooks/use-subscription";
import { OwnerDashboard } from "./dashboard/owner-dashboard";
import { OwnerQueue } from "./queue/owner-queue";
import { OwnerServices } from "./services/owner-services";
import { OwnerAnalytics } from "./analytics/owner-analytics";
import { OwnerSettings } from "./settings/owner-settings";
import { NotificationsPanel } from "../notifications/notifications-panel";
import { ClerkOwnerSidebarFooter } from "../auth/clerk-owner-profile";
import { ShopOnboardingModal } from "./onboarding/shop-onboarding-modal";
import { getShopForUser, getAllShops, isUserAdmin } from "@/lib/multi-shop";
import { getDaysRemaining } from "@/lib/subscription";
import type { PrintCenter } from "@/lib/types";

type OwnerTab = "dashboard" | "queue" | "services" | "analytics" | "settings";
type SettingsSubtab = "profile" | "security" | "shop" | "ordering" | "messaging" | "appearance" | "data" | "support";

export function OwnerApp() {
  const [activeTab, setActiveTab] = useState<OwnerTab>("dashboard");
  const [settingsSubtab, setSettingsSubtab] = useState<SettingsSubtab>("profile");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [blockedActionToast, setBlockedActionToast] = useState("");
  const { user, isAdmin, switchRole, logout } = useAuth();
  const { orders, getUnreadCount } = useOrderStore();
  const { status, planName, daysRemaining, isExpired, isTrial, isReadOnly } = useSubscription();

  const [shopName, setShopName] = useState("QuickPrint Hub");
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Listen for read-only blocked mutation events
  useEffect(() => {
    const handleBlocked = (e: any) => {
      const action = e?.detail?.action || "This action";
      setBlockedActionToast(`Subscription Expired: ${action} is blocked in read-only mode. Upgrade plan to perform mutations.`);
      setTimeout(() => setBlockedActionToast(""), 5000);
    };
    window.addEventListener("printflow:subscription-blocked", handleBlocked);
    return () => window.removeEventListener("printflow:subscription-blocked", handleBlocked);
  }, []);

  // Determine if active user has Admin privileges — strictly sudhanshu18k@gmail.com
  const userIsAdmin = Boolean(user && isUserAdmin(user));

  // Load active shop name
  useEffect(() => {
    const loadShopInfo = () => {
      try {
        const saved = localStorage.getItem("printflow_shop_info");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.name && parsed.name.trim()) {
            setShopName(parsed.name.trim());
            return;
          }
        }
        const userShop = getShopForUser(user);
        if (userShop) {
          setShopName(userShop.name);
          return;
        }
      } catch {}
      setShopName("QuickPrint Hub");
    };

    loadShopInfo();

    // Check if new user needs shop onboarding
    if (user && user.role === "PRINT_CENTER_OWNER" && !user.printCenterId) {
      const allShops = getAllShops();
      const existing = allShops.find((s) => s.ownerId === user.id);
      if (!existing) {
        setShowOnboarding(true);
      }
    }

    const handleShopsUpdate = () => loadShopInfo();
    window.addEventListener("printflow:shops-updated", handleShopsUpdate);
    return () => window.removeEventListener("printflow:shops-updated", handleShopsUpdate);
  }, [user]);

  const activeQueueCount = orders.filter((o) =>
    ["ORDER_RECEIVED", "ACCEPTED", "PRINTING", "QUALITY_CHECK"].includes(o.status)
  ).length;

  const unreadNotifs = user ? getUnreadCount(user.id) : 0;

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard":
        return <OwnerDashboard onNavigate={setActiveTab} />;
      case "queue":
        return <OwnerQueue />;
      case "services":
        return <OwnerServices />;
      case "analytics":
        return <OwnerAnalytics />;
      case "settings":
        return <OwnerSettings initialTab={settingsSubtab} />;
    }
  };

  const navItems = [
    { id: "dashboard" as const, label: "Overview", icon: LayoutDashboard },
    { id: "queue" as const, label: "Print Queue", icon: Printer, badge: activeQueueCount },
    { id: "services" as const, label: "Services & Rates", icon: Layers },
    { id: "analytics" as const, label: "Analytics", icon: BarChart3 },
    { id: "settings" as const, label: "Settings", icon: Settings },
  ];

  return (
    <div className="pf-page pf-page-owner">
      {/* Desktop / Tablet Sidebar */}
      <aside className={`pf-sidebar ${mobileMenuOpen ? "pf-sidebar-open" : ""}`}>
        {/* Brand & Status (Matching Screenshot 1) */}
        <div style={{ padding: "0 24px 20px 24px", borderBottom: "1px solid var(--pf-border-subtle)", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "14px",
                  background: "var(--pf-accent-gradient, linear-gradient(135deg, #6366f1, #7c3aed))",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "white",
                  fontSize: 22,
                  fontWeight: 900,
                  boxShadow: "0 6px 16px var(--pf-accent-shadow, rgba(99, 102, 241, 0.35))",
                }}
              >
                {shopName.charAt(0) || "P"}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 17, color: "#0f172a" }}>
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
                      <span>✨ 7D TRIAL</span>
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
        <nav style={{ padding: "16px 0", flex: 1 }}>
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`pf-sidebar-item ${activeTab === item.id ? "pf-sidebar-item-active" : ""}`}
            >
              <item.icon size={19} />
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span
                  style={{
                    padding: "2px 8px",
                    borderRadius: 100,
                    background: activeTab === item.id ? "var(--pf-blue-600)" : "rgba(59, 130, 246, 0.15)",
                    color: activeTab === item.id ? "white" : "var(--pf-blue-600)",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}

          {/* Admin link ONLY appears for users with the admin role */}
          {userIsAdmin && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px dashed rgba(226, 232, 240, 0.9)", paddingLeft: 12, paddingRight: 12 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6, paddingLeft: 8 }}>
                Platform Control
              </div>
              <Link
                href="/admin"
                className="pf-sidebar-item"
                style={{
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.08), rgba(168, 85, 247, 0.14))",
                  border: "1px solid rgba(168, 85, 247, 0.3)",
                  color: "#7e22ce",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  textDecoration: "none",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  transition: "all 0.15s ease",
                }}
              >
                <ShieldCheck size={19} color="#7e22ce" />
                <span style={{ flex: 1 }}>Admin Panel</span>
                <span
                  style={{
                    padding: "2px 7px",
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

      {/* Top Bar (for Mobile & Desktop notifications) */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          padding: "12px 24px",
          background: "rgba(240, 244, 248, 0.8)",
          backdropFilter: "blur(16px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(0, 0, 0, 0.04)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="pf-btn pf-btn-ghost pf-btn-icon"
            style={{ display: "none" }}
          >
            <Menu size={22} />
          </button>

          <span style={{ fontSize: 16, fontWeight: 700, color: "var(--pf-text-primary)" }}>
            {shopName} • Live Terminal
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="pf-btn pf-btn-ghost pf-btn-icon"
            style={{ position: "relative" }}
            title="Notifications"
          >
            <Bell size={20} />
            {unreadNotifs > 0 && <div className="pf-notif-dot" />}
          </button>
        </div>
      </header>

      {/* Notifications Panel */}
      {showNotifications && (
        <NotificationsPanel onClose={() => setShowNotifications(false)} />
      )}

      {/* Shop Onboarding Modal for New Xerox Owners */}
      {showOnboarding && (
        <ShopOnboardingModal
          isOpen={showOnboarding}
          onClose={() => setShowOnboarding(false)}
          onCompleted={(newShop: PrintCenter) => {
            setShopName(newShop.name);
            setShowOnboarding(false);
          }}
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

      {/* Top Expiration / Trial Banner */}
      {isExpired ? (
        <div
          style={{
            background: "linear-gradient(90deg, #fef2f2 0%, #fff1f2 100%)",
            borderBottom: "1.5px solid #fecaca",
            padding: "12px 24px",
            fontSize: 13,
            color: "#991b1b",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                padding: "3px 10px",
                borderRadius: "6px",
                background: "#fee2e2",
                color: "#b91c1c",
                fontWeight: 900,
                fontSize: 11,
                letterSpacing: "0.05em",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Lock size={12} />
              TRIAL EXPIRED • READ-ONLY MODE
            </span>
            <span style={{ fontWeight: 600 }}>
              Your 7-day free trial has expired. You can view all past orders, but mutations (accepting/printing jobs, changing services) are locked.
            </span>
          </div>

          <Link
            href="/admin"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 14px",
              borderRadius: "8px",
              background: "#b91c1c",
              color: "#ffffff",
              fontSize: 12,
              fontWeight: 800,
              textDecoration: "none",
            }}
          >
            <span>Activate Plan / Contact Admin</span>
          </Link>
        </div>
      ) : isTrial ? (
        <div
          style={{
            background: "linear-gradient(90deg, #eff6ff 0%, #ecfdf5 100%)",
            borderBottom: "1px solid #bfdbfe",
            padding: "9px 24px",
            fontSize: 13,
            color: "#1e40af",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                padding: "2px 8px",
                borderRadius: "100px",
                background: "#dbeafe",
                fontWeight: 800,
                fontSize: 11,
                color: "#1d4ed8",
                letterSpacing: "0.04em",
              }}
            >
              7-DAY FREE TRIAL
            </span>
            <span style={{ fontWeight: 600 }}>
              Enjoy full Xerox platform features — {daysRemaining} days remaining on your trial.
            </span>
          </div>
          <span style={{ fontSize: 12, color: "#059669", fontWeight: 700 }}>
            Plan: {planName}
          </span>
        </div>
      ) : null}

      {/* Main Content Area */}
      <main className="pf-container-wide" style={{ paddingTop: 20 }}>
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
