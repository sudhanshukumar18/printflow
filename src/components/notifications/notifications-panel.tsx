"use client";

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Bell,
  Check,
  Printer,
  Clock,
  PackageCheck,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Trash2,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import { ORDER_STATUS_LABELS, type Notification, type NotificationType, type PrintOrder } from "@/lib/types";

interface NotificationsPanelProps {
  onClose: () => void;
  onSelectOrder?: (orderId: string) => void;
}

type FilterTab = "ALL" | "UNREAD" | "ACTION";

interface GroupedNotificationItem {
  key: string;
  orderId?: string;
  order?: PrintOrder;
  latest: Notification;
  history: Notification[];
  unreadCount: number;
  hasUnread: boolean;
}

const emptySubscribe = () => () => {};

function getBadgeStyle(type: NotificationType, order?: PrintOrder) {
  if (order?.status === "ACTION_REQUIRED" || type === "ACTION_REQUIRED") {
    return { bg: "#fef3c7", color: "#b45309", border: "#fcd34d", label: "Action Required" };
  }
  if (order?.status === "CUSTOMER_RESPONDED" || type === "CUSTOMER_RESPONDED") {
    return { bg: "#ede9fe", color: "#6d28d9", border: "#c4b5fd", label: "Customer Responded" };
  }
  if (type === "ISSUE_RESOLVED") {
    return { bg: "#dcfce7", color: "#15803d", border: "#86efac", label: "Issue Resolved" };
  }
  if (order?.status === "READY" || type === "ORDER_READY") {
    return { bg: "#dcfce7", color: "#15803d", border: "#86efac", label: order?.pickupCode ? `Ready • PIN ${order.pickupCode}` : "Ready for Pickup" };
  }
  if (order?.status === "COLLECTED" || order?.status === "COMPLETED" || type === "ORDER_COMPLETED") {
    return { bg: "#f1f5f9", color: "#475569", border: "#cbd5e1", label: "Collected" };
  }
  if (order?.status === "PRINTING" || type === "PRINTING_STARTED") {
    return { bg: "#ffedd5", color: "#c2410c", border: "#fdba74", label: "Printing" };
  }
  if (order?.status === "ACCEPTED" || type === "ORDER_ACCEPTED") {
    return { bg: "#e0f2fe", color: "#0369a1", border: "#7dd3fc", label: "Accepted" };
  }
  if (order?.status === "CANCELLED" || order?.status === "REJECTED" || type === "ORDER_CANCELLED") {
    return { bg: "#fee2e2", color: "#b91c1c", border: "#fca5a5", label: order?.status === "REJECTED" ? "Rejected" : "Cancelled" };
  }
  if (order && (order.status === "SUBMITTED" || order.status === "ORDER_RECEIVED")) {
    return { bg: "#fef3c7", color: "#b45309", border: "#fcd34d", label: order.paymentStatus === "PENDING" ? "New • Verify UPI" : "New Order" };
  }
  return { bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe", label: "Update" };
}

export function NotificationsPanel({ onClose, onSelectOrder }: NotificationsPanelProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const { user } = useAuth();
  const {
    orders,
    getUserNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
  } = useOrderStore();

  const [filterTab, setFilterTab] = useState<FilterTab>("ALL");
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const isOwnerOrAdmin = user?.role === "PRINT_CENTER_OWNER" || user?.role === "ADMIN";

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const rawNotifications = useMemo(
    () => (user ? getUserNotifications(user.id, user.role) : []),
    [user, getUserNotifications]
  );

  // Group notifications by orderId so per-step updates appear as one clean card per order
  const groupedItems = useMemo<GroupedNotificationItem[]>(() => {
    const map = new Map<string, Notification[]>();
    const orderLookup = new Map<string, PrintOrder>();
    orders.forEach((o) => orderLookup.set(o.id, o));

    rawNotifications.forEach((n) => {
      const key = n.orderId ? `order:${n.orderId}` : `notif:${n.id}`;
      const existing = map.get(key);
      if (existing) {
        existing.push(n);
      } else {
        map.set(key, [n]);
      }
    });

    const groups: GroupedNotificationItem[] = [];
    map.forEach((list, key) => {
      const sorted = [...list].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      const latest = sorted[0];
      const unreadCount = sorted.filter((n) => !n.read).length;
      const order = latest.orderId ? orderLookup.get(latest.orderId) : undefined;
      groups.push({
        key,
        orderId: latest.orderId,
        order,
        latest,
        history: sorted,
        unreadCount,
        hasUnread: unreadCount > 0,
      });
    });

    return groups.sort(
      (a, b) =>
        new Date(b.latest.createdAt).getTime() - new Date(a.latest.createdAt).getTime()
    );
  }, [rawNotifications, orders]);

  const totalUnreadGroups = groupedItems.filter((g) => g.hasUnread).length;

  const isActionNeeded = (g: GroupedNotificationItem) => {
    if (!g.order) return g.hasUnread;
    if (isOwnerOrAdmin) {
      return (
        g.order.status === "SUBMITTED" ||
        g.order.status === "ORDER_RECEIVED" ||
        g.order.status === "CUSTOMER_RESPONDED" ||
        g.order.status === "ACCEPTED" ||
        g.order.status === "READY" ||
        g.order.paymentStatus === "PENDING"
      );
    }
    return (
      g.order.status === "ACTION_REQUIRED" ||
      g.order.status === "READY" ||
      g.order.status === "PRINTING"
    );
  };

  const visibleItems = useMemo(() => {
    if (filterTab === "UNREAD") return groupedItems.filter((g) => g.hasUnread);
    if (filterTab === "ACTION") return groupedItems.filter(isActionNeeded);
    return groupedItems;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedItems, filterTab, isOwnerOrAdmin]);

  const handleMarkAllRead = () => {
    if (!user) return;
    markAllNotificationsRead(user.id, user.role);
  };

  const handleClearAll = () => {
    if (!user) return;
    clearNotifications(user.id, user.role);
  };

  const handleOpenGroup = (group: GroupedNotificationItem) => {
    group.history.forEach((n) => {
      if (!n.read) markNotificationRead(n.id);
    });
    if (group.orderId && onSelectOrder) {
      onSelectOrder(group.orderId);
      onClose();
    }
  };

  const getIcon = (type: NotificationType, order?: PrintOrder) => {
    if (order?.status === "ACTION_REQUIRED" || type === "ACTION_REQUIRED") {
      return <AlertCircle size={18} color="#d97706" />;
    }
    if (order?.status === "CUSTOMER_RESPONDED" || type === "CUSTOMER_RESPONDED") {
      return <Sparkles size={18} color="#7c3aed" />;
    }
    if (type === "ISSUE_RESOLVED") {
      return <CheckCircle2 size={18} color="#16a34a" />;
    }
    if (order?.status === "READY" || type === "ORDER_READY") {
      return <PackageCheck size={18} color="#16a34a" />;
    }
    if (order?.status === "PRINTING" || type === "PRINTING_STARTED") {
      return <Printer size={18} color="#ea580c" />;
    }
    if (order?.status === "ACCEPTED" || type === "ORDER_ACCEPTED") {
      return <Clock size={18} color="#0284c7" />;
    }
    if (order?.status === "COLLECTED" || order?.status === "COMPLETED" || type === "ORDER_COMPLETED") {
      return <CheckCircle2 size={18} color="#475569" />;
    }
    if (order?.status === "CANCELLED" || order?.status === "REJECTED" || type === "ORDER_CANCELLED") {
      return <AlertCircle size={18} color="#dc2626" />;
    }
    if (type === "PAYMENT_SUCCESSFUL") {
      return <CheckCircle2 size={18} color="#16a34a" />;
    }
    return <Sparkles size={18} color="#4f46e5" />;
  };

  const getClearSummary = (group: GroupedNotificationItem): { heading: string; detail: string } => {
    const o = group.order;
    if (!o) {
      return {
        heading: group.latest.title,
        detail: group.latest.message,
      };
    }

    const orderTag = `#${o.orderNumber}`;
    const customerLabel = o.customerName || "Customer";
    const statusLabel = ORDER_STATUS_LABELS[o.status] || group.latest.title;

    if (isOwnerOrAdmin) {
      let actionHint = `${statusLabel}`;
      if (o.status === "SUBMITTED" || o.status === "ORDER_RECEIVED") {
        actionHint =
          o.paymentStatus === "PENDING"
            ? "New UPI order — verify payment & accept"
            : o.paymentStatus === "PAY_AT_COUNTER"
            ? "New Pay-at-Counter order — ready to accept"
            : "New order waiting for acceptance";
      } else if (o.status === "ACTION_REQUIRED") {
        actionHint = "Waiting for customer fix / re-upload";
      } else if (o.status === "CUSTOMER_RESPONDED") {
        actionHint = "Customer submitted a correction — review now";
      } else if (o.status === "ACCEPTED") {
        actionHint = "Accepted — ready to print";
      } else if (o.status === "PRINTING") {
        actionHint = "Currently printing at station";
      } else if (o.status === "READY") {
        actionHint = o.pickupCode
          ? `Ready for customer pickup (PIN ${o.pickupCode})`
          : "Ready for customer pickup";
      } else if (o.status === "COLLECTED" || o.status === "COMPLETED") {
        actionHint = "Handed over and collected";
      }

      return {
        heading: `${orderTag} • ${customerLabel}`,
        detail: actionHint,
      };
    }

    // Customer-facing summary
    let customerDetail = group.latest.message;
    if (o.status === "ACTION_REQUIRED") {
      customerDetail = group.latest.message || "Shop requested an updated file or payment proof.";
    } else if (o.status === "CUSTOMER_RESPONDED") {
      customerDetail = "Your correction was sent and is awaiting shop review.";
    } else if (o.status === "READY") {
      customerDetail = o.pickupCode
        ? `Ready for pickup! Show 4-digit PIN ${o.pickupCode} at the counter.`
        : "Your prints are ready for pickup at the counter.";
    } else if (o.status === "COLLECTED" || o.status === "COMPLETED") {
      customerDetail = "Order collected. Thank you for printing with PrintFlow!";
    } else if (o.status === "PRINTING") {
      customerDetail = "Your documents are currently being printed.";
    } else if (o.status === "ACCEPTED") {
      customerDetail = "Shop accepted your order and queued it for printing.";
    }

    return {
      heading: `Order ${orderTag}`,
      detail: customerDetail,
    };
  };

  if (!isClient) return null;

  const drawerContent = (
    <div
      id="pf-notifications-portal"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        justifyContent: "flex-end",
        backgroundColor: "rgba(15, 23, 42, 0.45)",
        backdropFilter: "blur(5px)",
        WebkitBackdropFilter: "blur(5px)",
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 430,
          height: "100%",
          background: "#ffffff",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-12px 0 40px rgba(15, 23, 42, 0.18)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px 14px",
            borderBottom: "1px solid #e2e8f0",
            background: "#ffffff",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: "var(--pf-accent-light, #eff6ff)",
                  border: "1px solid #dbeafe",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--pf-accent, #2563eb)",
                }}
              >
                <Bell size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16, color: "#0f172a" }}>
                  Notifications
                </div>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  {totalUnreadGroups > 0
                    ? `${totalUnreadGroups} unread order update${totalUnreadGroups > 1 ? "s" : ""}`
                    : groupedItems.length > 0
                    ? `${groupedItems.length} order update${groupedItems.length > 1 ? "s" : ""} • All caught up`
                    : "All caught up"}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {totalUnreadGroups > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "6px 10px",
                    borderRadius: 9,
                    border: "1px solid #e2e8f0",
                    background: "#ffffff",
                    color: "#334155",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                  title="Mark all as read"
                >
                  <Check size={13} color="#16a34a" />
                  <span>Mark read</span>
                </button>
              )}
              {groupedItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    border: "1px solid #e2e8f0",
                    background: "#ffffff",
                    color: "#64748b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                  title="Clear notifications"
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close notifications"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  color: "#475569",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          {groupedItems.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
              {(
                [
                  { id: "ALL" as const, label: `All (${groupedItems.length})` },
                  { id: "UNREAD" as const, label: `Unread (${totalUnreadGroups})` },
                  {
                    id: "ACTION" as const,
                    label: `${isOwnerOrAdmin ? "Needs Action" : "Active"} (${groupedItems.filter(isActionNeeded).length})`,
                  },
                ]
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    style={{
                      padding: "5px 11px",
                      borderRadius: 999,
                      border: active ? "1px solid #bfdbfe" : "1px solid #e2e8f0",
                      background: active ? "#eff6ff" : "#f8fafc",
                      color: active ? "#1d4ed8" : "#64748b",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Grouped Notifications List */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            background: "#f8fafc",
          }}
        >
          {visibleItems.length === 0 ? (
            <div className="pf-empty" style={{ margin: "auto 0" }}>
              <div className="pf-empty-icon">
                <Bell size={28} />
              </div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
                {filterTab === "ALL" ? "No notifications yet" : "Nothing in this view"}
              </h3>
              <p style={{ fontSize: 13, color: "#64748b", maxWidth: 250, margin: 0 }}>
                {filterTab === "ALL"
                  ? "Order arrivals, payment updates, and pickup alerts will be grouped cleanly here."
                  : "Switch to All to see past order updates."}
              </p>
            </div>
          ) : (
            visibleItems.map((group) => {
              const badge = getBadgeStyle(group.latest.type, group.order);
              const { heading, detail } = getClearSummary(group);
              const isExpanded = Boolean(expandedKeys[group.key]);
              const hasHistory = group.history.length > 1;

              return (
                <div
                  key={group.key}
                  onClick={() => handleOpenGroup(group)}
                  style={{
                    padding: "13px 14px",
                    borderRadius: 14,
                    background: group.hasUnread ? "#ffffff" : "#fcfdff",
                    border: group.hasUnread ? "1.5px solid #bfdbfe" : "1px solid #e2e8f0",
                    boxShadow: group.hasUnread ? "0 4px 12px rgba(37, 99, 235, 0.06)" : "0 1px 2px rgba(15, 23, 42, 0.03)",
                    cursor: group.orderId && onSelectOrder ? "pointer" : "default",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", gap: 11, alignItems: "flex-start" }}>
                    {/* Semantic Icon */}
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 11,
                        background: badge.bg,
                        border: `1px solid ${badge.border}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: 1,
                      }}
                    >
                      {getIcon(group.latest.type, group.order)}
                    </div>

                    {/* Content */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: "#0f172a",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {heading}
                          </span>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                            }}
                          >
                            {badge.label}
                          </span>
                        </div>

                        {group.hasUnread && (
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              backgroundColor: "#2563eb",
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </div>

                      <p
                        style={{
                          fontSize: 12.5,
                          color: "#475569",
                          lineHeight: 1.4,
                          margin: "0 0 8px 0",
                        }}
                      >
                        {detail}
                      </p>

                      {/* Metadata & Actions Row */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#94a3b8", fontWeight: 600 }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Clock size={11} />
                            {formatRelativeTime(group.latest.createdAt)}
                          </span>
                          {group.order && (
                            <>
                              <span>•</span>
                              <span style={{ color: "#0f172a", fontWeight: 700 }}>
                                {formatCurrency(group.order.totalAmount)}
                              </span>
                            </>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {hasHistory && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedKeys((prev) => ({ ...prev, [group.key]: !prev[group.key] }));
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                                padding: "2px 8px",
                                borderRadius: 999,
                                border: "1px solid #e2e8f0",
                                background: "#f8fafc",
                                color: "#475569",
                                fontSize: 10.5,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              <span>{group.history.length} updates</span>
                              {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                            </button>
                          )}

                          {group.orderId && onSelectOrder && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 2,
                                fontSize: 11,
                                fontWeight: 700,
                                color: "#2563eb",
                              }}
                            >
                              Open <ChevronRight size={13} />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Expandable Per-Order Step History */}
                      {hasHistory && isExpanded && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            marginTop: 10,
                            paddingTop: 10,
                            borderTop: "1px dashed #e2e8f0",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          {group.history.map((item) => (
                            <div
                              key={item.id}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                fontSize: 11.5,
                                color: "#64748b",
                              }}
                            >
                              <span style={{ fontWeight: 600, color: "#334155" }}>
                                • {item.title}
                              </span>
                              <span style={{ fontSize: 10.5, color: "#94a3b8", flexShrink: 0 }}>
                                {formatRelativeTime(item.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(drawerContent, document.body);
}
