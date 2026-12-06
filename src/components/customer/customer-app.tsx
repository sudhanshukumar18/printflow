"use client";

import React, { useState, useEffect } from "react";
import { Home, FileText, Plus, User, Bell, AlertCircle, Store } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { CustomerHome } from "./home/customer-home";
import { CustomerOrders } from "./orders/customer-orders";
import { UploadFlow } from "./upload/upload-flow";
import { CustomerProfile } from "./profile/customer-profile";
import { NotificationsPanel } from "../notifications/notifications-panel";
import { getShopBySlug, getAllShops } from "@/lib/multi-shop";
import { getShopBySlugFromDB, getAllShopsFromDB, purgeLegacyDemoData } from "@/lib/db-service";
import type { PrintCenter } from "@/lib/types";

type Tab = "home" | "orders" | "upload" | "profile";

export function CustomerApp() {
  const [activeTab, setActiveTab] = useState<Tab>("home");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const { user } = useAuth();
  const { getUnreadCount } = useOrderStore();

  const [currentShop, setCurrentShop] = useState<PrintCenter | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const resolveShop = async () => {
      purgeLegacyDemoData();
      const params = new URLSearchParams(window.location.search);
      const storeSlug = params.get("store") || params.get("shop");

      if (storeSlug) {
        try {
          const dbShop = await getShopBySlugFromDB(storeSlug);
          if (dbShop) {
            setCurrentShop(dbShop);
            localStorage.setItem("printflow_target_center_id", dbShop.id);
            return;
          }
        } catch {}

        const found = getShopBySlug(storeSlug);
        if (found) {
          setCurrentShop(found);
          localStorage.setItem("printflow_target_center_id", found.id);
          return;
        }
      }

      // Fallback to first real shop from database or local
      try {
        const allDb = await getAllShopsFromDB();
        const primary = allDb.find((s) => s.id === "center_001") || allDb[0];
        if (primary) {
          setCurrentShop(primary);
          localStorage.setItem("printflow_target_center_id", primary.id);
          return;
        }
      } catch {}

      const all = getAllShops();
      const defaultShop = all.find((s) => s.id === "center_001") || all[0];
      if (defaultShop) {
        setCurrentShop(defaultShop);
        localStorage.setItem("printflow_target_center_id", defaultShop.id);
      }
    };

    resolveShop();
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
            {currentShop ? currentShop.name : "QuickPrint Hub"}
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
