"use client";

import React from "react";
import {
  X, Bell, Check, Printer, Clock, PackageCheck, AlertCircle, CheckCircle2, ChevronRight
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatRelativeTime } from "@/lib/utils";
import type { NotificationType } from "@/lib/types";

interface NotificationsPanelProps {
  onClose: () => void;
  onSelectOrder?: (orderId: string) => void;
}

export function NotificationsPanel({ onClose, onSelectOrder }: NotificationsPanelProps) {
  const { user } = useAuth();
  const { getUserNotifications, markNotificationRead } = useOrderStore();

  const userNotifications = user ? getUserNotifications(user.id) : [];
  const unreadCount = userNotifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    userNotifications.forEach((n) => {
      if (!n.read) markNotificationRead(n.id);
    });
  };

  const getNotificationIcon = (type: NotificationType) => {
    switch (type) {
      case "ORDER_READY":
        return <PackageCheck size={18} color="var(--pf-success)" />;
      case "PRINTING_STARTED":
        return <Printer size={18} color="var(--pf-blue-500)" />;
      case "ORDER_ACCEPTED":
        return <Clock size={18} color="var(--pf-blue-600)" />;
      case "PAYMENT_SUCCESSFUL":
        return <CheckCircle2 size={18} color="var(--pf-success)" />;
      case "ORDER_CANCELLED":
        return <AlertCircle size={18} color="var(--pf-error)" />;
      default:
        return <Bell size={18} color="var(--pf-blue-500)" />;
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        justifyContent: "flex-end",
        backgroundColor: "rgba(15, 23, 42, 0.4)",
        backdropFilter: "blur(4px)",
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 420,
          height: "100%",
          background: "white",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-8px 0 32px rgba(0, 0, 0, 0.12)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Panel Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: "var(--pf-radius-sm)",
                background: "rgba(59, 130, 246, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-blue-600)",
              }}
            >
              <Bell size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: "var(--pf-text-primary)" }}>
                Notifications
              </div>
              <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                {unreadCount > 0 ? `${unreadCount} unread update${unreadCount > 1 ? "s" : ""}` : "All caught up"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="pf-btn pf-btn-ghost pf-btn-sm"
                style={{ fontSize: 12, padding: "4px 8px" }}
              >
                <Check size={14} /> Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              className="pf-btn pf-btn-ghost pf-btn-icon"
              style={{ minHeight: 36, minWidth: 36, padding: 6 }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {userNotifications.length === 0 ? (
            <div className="pf-empty" style={{ margin: "auto 0" }}>
              <div className="pf-empty-icon">
                <Bell size={28} />
              </div>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
                No notifications yet
              </h3>
              <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)", maxWidth: 240 }}>
                You will receive real-time alerts when your documents are accepted, printing, and ready for pickup.
              </p>
            </div>
          ) : (
            userNotifications.map((notif) => (
              <div
                key={notif.id}
                onClick={() => {
                  if (!notif.read) markNotificationRead(notif.id);
                  if (notif.orderId && onSelectOrder) {
                    onSelectOrder(notif.orderId);
                    onClose();
                  }
                }}
                className="pf-card-hover"
                style={{
                  padding: 14,
                  borderRadius: "var(--pf-radius-md)",
                  background: notif.read ? "var(--pf-surface)" : "rgba(59, 130, 246, 0.05)",
                  border: `1px solid ${notif.read ? "var(--pf-border-subtle)" : "rgba(59, 130, 246, 0.2)"}`,
                  cursor: notif.orderId ? "pointer" : "default",
                  display: "flex",
                  gap: 12,
                  position: "relative",
                }}
              >
                {!notif.read && (
                  <div
                    style={{
                      position: "absolute",
                      top: 14,
                      right: 14,
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      backgroundColor: "var(--pf-blue-600)",
                    }}
                  />
                )}

                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "var(--pf-radius-sm)",
                    background: "white",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "var(--pf-shadow-sm)",
                    flexShrink: 0,
                  }}
                >
                  {getNotificationIcon(notif.type)}
                </div>

                <div style={{ flex: 1, minWidth: 0, paddingRight: notif.read ? 0 : 12 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: notif.read ? 600 : 700,
                      color: "var(--pf-text-primary)",
                      marginBottom: 2,
                    }}
                  >
                    {notif.title}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--pf-text-secondary)",
                      lineHeight: 1.4,
                      marginBottom: 6,
                    }}
                  >
                    {notif.message}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--pf-text-tertiary)",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Clock size={11} />
                    {formatRelativeTime(notif.createdAt)}
                  </div>
                </div>

                {notif.orderId && (
                  <div
                    style={{
                      alignSelf: "center",
                      color: "var(--pf-text-tertiary)",
                    }}
                  >
                    <ChevronRight size={16} />
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
