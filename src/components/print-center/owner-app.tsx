"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Printer, Layers, BarChart3,
  Settings, Bell, LogOut, User, Store, Menu, X,
  ShieldCheck, AlertTriangle, Lock, ShieldAlert,
  Sparkles, CheckCircle2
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
import { OrderInspectModal } from "./queue/order-inspect-modal";
import { ClerkOwnerSidebarFooter } from "../auth/clerk-owner-profile";
import { getShopForUser, getAllShops, isUserAdmin } from "@/lib/multi-shop";
import { getDaysRemaining } from "@/lib/subscription";
import type { PrintCenter } from "@/lib/types";
import { OwnerPickupScreen } from "./pickup/owner-pickup-screen";

type OwnerTab = "dashboard" | "queue" | "pickup" | "services" | "analytics" | "settings";
type SettingsSubtab = "profile" | "security" | "shop" | "ordering" | "messaging" | "appearance" | "data" | "support";

export function OwnerApp() {
  const [activeTab, setActiveTab] = useState<OwnerTab>("dashboard");
  const [settingsSubtab, setSettingsSubtab] = useState<SettingsSubtab>("profile");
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

  const renderContent = () => {
    switch (activeTab) {
      case "dashboard":
        return <OwnerDashboard onNavigate={setActiveTab} />;
      case "queue":
        return <OwnerQueue />;
      case "pickup":
        return <OwnerPickupScreen />;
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
    { id: "pickup" as const, label: "Counter Pickup", icon: CheckCircle2, badge: readyPickupCount },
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

      {/* ── Top Slim Trial / Status Banner (Matching Aeonlab Reference) ── */}
      {isTrial ? (
        <div
          style={{
            background: "linear-gradient(90deg, #eff6ff 0%, #eef2ff 100%)",
            borderBottom: "1px solid rgba(199, 210, 254, 0.7)",
            padding: "10px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 13,
            color: "#3730a3",
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                background: "rgba(99, 102, 241, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#4f46e5",
                flexShrink: 0,
              }}
            >
              <Sparkles size={14} />
            </div>
            <span>
              <strong style={{ fontWeight: 700, color: "#1e1b4b" }}>
                {user?.subscriptionPlanName || (daysRemaining > 7 ? "1-Month (30 Days) Free Starter Trial" : "7-Day Free Starter Trial")}
              </strong>
              {" — "}
              Your trial is active ({daysRemaining} day{daysRemaining !== 1 ? "s" : ""} left). Full Xerox queue & POS access enabled.
            </span>
          </div>

          <span
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              padding: "3px 10px",
              borderRadius: 100,
              background: "rgba(99, 102, 241, 0.1)",
              color: "#4338ca",
              letterSpacing: "0.03em",
              flexShrink: 0,
            }}
          >
            {daysRemaining}D REMAINING
          </span>
        </div>
      ) : isExpired ? (
        <div
          style={{
            background: "#fef2f2",
            borderBottom: "1px solid #fecaca",
            padding: "10px 32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 13,
            color: "#991b1b",
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                background: "#fee2e2",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#dc2626",
                flexShrink: 0,
              }}
            >
              <Lock size={14} />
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
              background: "transparent",
              border: "none",
              cursor: "pointer",
              textDecoration: "underline",
              flexShrink: 0,
              padding: 0,
            }}
          >
            Upgrade Plan in Settings →
          </button>
        </div>
      ) : null}

      {/* ── Top Navigation Bar (Clean & Proper, Only Notification Bell on Right) ── */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          padding: "12px 32px",
          minHeight: 64,
          background: "rgba(255, 255, 255, 0.8)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(226, 232, 240, 0.8)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* Mobile hamburger menu toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="pf-btn pf-btn-ghost pf-btn-icon pf-mobile-menu-btn"
            title="Open navigation menu"
          >
            <Menu size={22} />
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* Notifications Button */}
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="pf-btn pf-btn-ghost pf-btn-icon"
            style={{
              position: "relative",
              width: 38,
              height: 38,
              minWidth: 38,
              minHeight: 38,
              borderRadius: 12,
              background: showNotifications ? "rgba(59, 130, 246, 0.1)" : "rgba(255, 255, 255, 0.9)",
              border: "1px solid rgba(226, 232, 240, 0.9)",
              color: showNotifications ? "var(--pf-blue-600)" : "var(--pf-text-secondary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transition: "all 0.15s ease",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
            }}
            title="Notifications"
          >
            <Bell size={19} />
            {unreadNotifs > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: -3,
                  right: -3,
                  minWidth: 17,
                  height: 17,
                  borderRadius: 9999,
                  background: "#ef4444",
                  color: "white",
                  fontSize: 10,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "0 4px",
                  boxShadow: "0 0 0 2px white, 0 2px 6px rgba(239, 68, 68, 0.35)",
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
