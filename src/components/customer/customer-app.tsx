"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { Home, FileText, Plus, User, Bell, AlertCircle, Store } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { CustomerHome } from "./home/customer-home";
import { getShopBySlug, getAllShops, matchShopBySlug, saveShop, slugify } from "@/lib/multi-shop";
import { getShopBySlugFromDB, getAllShopsFromDB, purgeLegacyDemoData } from "@/lib/db-service";
import type { PrintCenter } from "@/lib/types";

const CustomerOrders = dynamic(
  () => import("./orders/customer-orders").then((m) => m.CustomerOrders),
  { ssr: false }
);
const UploadFlow = dynamic(
  () => import("./upload/upload-flow").then((m) => m.UploadFlow),
  { ssr: false }
);
const CustomerProfile = dynamic(
  () => import("./profile/customer-profile").then((m) => m.CustomerProfile),
  { ssr: false }
);
const NotificationsPanel = dynamic(
  () => import("../notifications/notifications-panel").then((m) => m.NotificationsPanel),
  { ssr: false }
);

type Tab = "home" | "orders" | "upload" | "profile";

export function CustomerApp() {
  const [activeTab, setActiveTab] = useState<Tab>("home");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const { user } = useAuth();
  const { getUnreadCount } = useOrderStore();

  const [currentShop, setCurrentShop] = useState<PrintCenter | null>(null);
  const [requestedStoreSlug, setRequestedStoreSlug] = useState<string | null>(null);
  const [isResolvingShop, setIsResolvingShop] = useState(true);
  const [storeNotFoundSlug, setStoreNotFoundSlug] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const applyResolvedShop = (shop: PrintCenter) => {
      if (cancelled) return;
      setCurrentShop(shop);
      setStoreNotFoundSlug(null);
      setIsResolvingShop(false);
      saveShop(shop);
      try {
        localStorage.setItem("printflow_target_center_id", shop.id);
      } catch {}
      window.dispatchEvent(new CustomEvent("printflow:target-shop-updated", { detail: shop }));
    };

    const resolveShop = async () => {
      purgeLegacyDemoData();
      const params = new URLSearchParams(window.location.search);
      const storeSlug = (params.get("store") || params.get("shop") || "").trim();
      setRequestedStoreSlug(storeSlug || null);

      if (storeSlug) {
        // Optimistic immediate resolution from local cache if present on this device
        const localHit = getShopBySlug(storeSlug);
        if (localHit) {
          applyResolvedShop(localHit);
        }

        try {
          const dbShop = await getShopBySlugFromDB(storeSlug);
          if (dbShop) {
            applyResolvedShop(dbShop);
            return;
          }
        } catch {}

        if (localHit) {
          return;
        }

        // Check active shop info saved locally on this device
        try {
          const rawInfo = localStorage.getItem("printflow_shop_info");
          if (rawInfo) {
            const parsed = JSON.parse(rawInfo) as {
              id?: string;
              name?: string;
              slug?: string;
              address?: string;
              phone?: string;
              upiId?: string;
            };
            if (parsed.name || parsed.slug) {
              const localCandidate: PrintCenter = {
                id: parsed.id || `center_${slugify(parsed.slug || parsed.name || storeSlug)}`,
                ownerId: "local_owner",
                name: parsed.name || storeSlug,
                slug: slugify(parsed.slug || parsed.name || storeSlug),
                address: parsed.address || "Shop Counter",
                phone: parsed.phone || "+91 98765 00000",
                upiId: parsed.upiId || `${slugify(storeSlug)}@upi`,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              const matchedLocalInfo = matchShopBySlug([localCandidate], storeSlug);
              if (matchedLocalInfo) {
                applyResolvedShop(matchedLocalInfo);
                return;
              }
            }
          }
        } catch {}

        if (!cancelled) {
          setStoreNotFoundSlug(storeSlug);
          setIsResolvingShop(false);
        }
        return;
      }

      // No explicit ?store= parameter: show local primary shop first, then refresh from DB
      const all = getAllShops();
      const defaultShop = all.find((s) => s.id === "center_001") || all[0];
      if (defaultShop) {
        applyResolvedShop(defaultShop);
      }
      try {
        const allDb = await getAllShopsFromDB();
        const primary = allDb.find((s) => s.id === "center_001") || allDb[0];
        if (primary) {
          applyResolvedShop(primary);
          return;
        }
      } catch {}

      if (!defaultShop && !cancelled) {
        setIsResolvingShop(false);
      }
    };

    resolveShop();
    return () => {
      cancelled = true;
    };
  }, []);

  const unreadCount = user ? getUnreadCount(user.id, user.role) : 0;

  const renderContent = () => {
    switch (activeTab) {
      case "home":
        return (
          <CustomerHome
            onNavigate={(tab) => {
              if (tab !== "orders") setSelectedOrderId(null);
              setActiveTab(tab);
            }}
            onSelectOrder={(order) => {
              setSelectedOrderId(order.id);
              setActiveTab("orders");
            }}
          />
        );
      case "orders":
        return (
          <CustomerOrders
            initialOrderId={selectedOrderId}
            onClearInitialOrder={() => setSelectedOrderId(null)}
          />
        );
      case "upload":
        return (
          <UploadFlow
            shop={currentShop}
            onBack={() => setActiveTab("home")}
            onNavigateToOrders={() => {
              setSelectedOrderId(null);
              setActiveTab("orders");
            }}
          />
        );
      case "profile":
        return <CustomerProfile />;
    }
  };

  const isSuspended = currentShop?.status === "SUSPENDED";

  return (
    <div className="pf-page">
      {/* Top Bar */}
      <div style={{
        position: "sticky", top: 0, zIndex: 30,
        padding: "12px 16px",
        background: "rgba(255, 255, 255, 0.9)",
        backdropFilter: "blur(12px)",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        borderBottom: "1px solid rgba(0, 0, 0, 0.04)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20, fontWeight: 800 }} className="pf-gradient-text">
            PrintFlow
          </span>
          <span
            className="pf-badge"
            style={{
              fontSize: 12,
              fontWeight: 700,
              background: isSuspended ? "#fee2e2" : "#eff6ff",
              color: isSuspended ? "#dc2626" : "#2563eb",
              border: isSuspended ? "1px solid #fecaca" : "1px solid #dbeafe",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Store size={13} />
            {currentShop
              ? currentShop.name
              : isResolvingShop
                ? "Loading store..."
                : requestedStoreSlug
                  ? `Store: ${requestedStoreSlug}`
                  : "QuickPrint Hub"}
          </span>
        </div>

        <button
          className="pf-btn pf-btn-ghost pf-btn-icon"
          onClick={() => setShowNotifications(!showNotifications)}
          style={{ position: "relative" }}
        >
          <Bell size={20} />
          {unreadCount > 0 && <div className="pf-notif-dot" />}
        </button>
      </div>

      {/* Explicit Store Not Found Banner */}
      {storeNotFoundSlug && !currentShop && (
        <div
          style={{
            padding: "12px 16px",
            background: "#fffbeb",
            borderBottom: "1px solid #fde68a",
            color: "#92400e",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={16} color="#d97706" />
            <span>
              Store &ldquo;{storeNotFoundSlug}&rdquo; could not be found. Ask the shop owner to save their Store Slug in{" "}
              <strong>Settings → Print Center</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const all = getAllShops();
              const fallback = all.find((s) => s.id === "center_001") || all[0];
              if (fallback) {
                setCurrentShop(fallback);
                setStoreNotFoundSlug(null);
                localStorage.setItem("printflow_target_center_id", fallback.id);
              }
            }}
            style={{
              padding: "5px 12px",
              borderRadius: 8,
              border: "1px solid #fcd34d",
              background: "#ffffff",
              color: "#92400e",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Open Default Store
          </button>
        </div>
      )}

      {/* Suspended Shop Banner */}
      {isSuspended && (
        <div
          style={{
            padding: "10px 16px",
            background: "#fef2f2",
            borderBottom: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <AlertCircle size={16} color="#dc2626" />
          <span>Notice: {currentShop?.name} is currently offline and not accepting new print jobs.</span>
        </div>
      )}

      {/* Notifications Panel */}
      {showNotifications && (
        <NotificationsPanel
          onClose={() => setShowNotifications(false)}
          onSelectOrder={(orderId) => {
            setSelectedOrderId(orderId || null);
            setActiveTab("orders");
          }}
        />
      )}

      {/* Content */}
      <div className="pf-container" style={activeTab === "upload" ? { paddingBottom: 24, maxWidth: 1080 } : undefined}>
        {renderContent()}
      </div>

      {/* Bottom Navigation - Only rendered for main browsing tabs (Home, Orders, Profile) */}
      {activeTab !== "upload" && (
        <nav className="pf-bottom-nav pf-glass-nav">
          <div className="pf-bottom-nav-inner">
            <button
              className={`pf-bottom-nav-item ${activeTab === "home" ? "pf-bottom-nav-item-active" : ""}`}
              onClick={() => setActiveTab("home")}
            >
              <Home size={22} />
              <span>Home</span>
            </button>

            <button
              className={`pf-bottom-nav-item ${activeTab === "orders" ? "pf-bottom-nav-item-active" : ""}`}
              onClick={() => setActiveTab("orders")}
            >
              <FileText size={22} />
              <span>Orders</span>
            </button>

            <div className="pf-bottom-nav-upload">
              <button
                className="pf-bottom-nav-upload-btn"
                onClick={() => setActiveTab("upload")}
                aria-label="Upload document"
                disabled={isSuspended}
                style={{ opacity: isSuspended ? 0.5 : 1, cursor: isSuspended ? "not-allowed" : "pointer" }}
              >
                <Plus size={24} />
              </button>
            </div>

            <button
              className={`pf-bottom-nav-item ${activeTab === "profile" ? "pf-bottom-nav-item-active" : ""}`}
              onClick={() => setActiveTab("profile")}
            >
              <User size={22} />
              <span>Profile</span>
            </button>

            <button
              className={`pf-bottom-nav-item`}
              onClick={() => setShowNotifications(true)}
              style={{ position: "relative" }}
            >
              <Bell size={22} />
              <span>Alerts</span>
              {unreadCount > 0 && (
                <div style={{
                  position: "absolute", top: 2, right: 14,
                  width: 16, height: 16, borderRadius: "50%",
                  background: "var(--pf-error)", color: "white",
                  fontSize: 9, fontWeight: 700,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {unreadCount}
                </div>
              )}
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
