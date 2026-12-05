"use client";

import React, { useState } from "react";
import { AlertTriangle, Search, Plus, RefreshCw, Smartphone, Clock } from "lucide-react";
import type { User, PrintCenter } from "@/lib/types";
import { isExpiringSoon, getDaysRemaining, formatExpiryDisplay } from "@/lib/subscription";

interface AdminExpiringTabProps {
  usersList: User[];
  shopsList: PrintCenter[];
  onQuickExtend: (user: User, days: number) => void;
  onOpenAssignModal: (user: User) => void;
  onOpenOutreachModal: (user: User) => void;
}

export function AdminExpiringTab({
  usersList,
  shopsList,
  onQuickExtend,
  onOpenAssignModal,
  onOpenOutreachModal,
}: AdminExpiringTabProps) {
  const [expiringSearchQuery, setExpiringSearchQuery] = useState("");

  const expiringUsers = usersList.filter((u) => {
    const expiry = u.subscriptionEndsAt || u.trialEndsAt;
    if (!expiry) return false;
    return isExpiringSoon(expiry, 7);
  });

  const filteredExpiringUsers = expiringUsers.filter((u) => {
    const q = expiringSearchQuery.toLowerCase().trim();
    if (!q) return true;
    const shop = shopsList.find((s) => s.ownerId === u.id || s.id === u.printCenterId);
    return (
      u.fullName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      shop?.name?.toLowerCase().includes(q) ||
      shop?.slug?.toLowerCase().includes(q)
    );
  });

  return (
    <div
      style={{
        background: "#ffffff",
        borderRadius: 16,
        border: "1px solid #f1f5f9",
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
      }}
    >
      {/* Integrated Header Bar */}
      <div
        style={{
          padding: "16px 20px",
          borderBottom: "1px solid #f1f5f9",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          background: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "#fffbeb",
              border: "1px solid #fef3c7",
              color: "#d97706",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AlertTriangle size={17} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, color: "#0f172a", margin: 0, letterSpacing: "-0.01em" }}>
                Expiring Within 7 Days
              </h2>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#b45309",
                  background: "#fef3c7",
                  padding: "2px 7px",
                  borderRadius: 999,
                }}
              >
                {filteredExpiringUsers.length}
              </span>
            </div>
            <p style={{ margin: "2px 0 0 0", fontSize: 12.5, color: "#64748b" }}>
              Accounts approaching trial end or renewal. Extend or renew with 1 click.
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <div style={{ position: "relative", minWidth: 260 }}>
          <Search
            size={14}
            style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
          />
          <input
            type="text"
            value={expiringSearchQuery}
            onChange={(e) => setExpiringSearchQuery(e.target.value)}
            placeholder="Search user, email, shop..."
            style={{
              width: "100%",
              padding: "8px 12px 8px 34px",
              borderRadius: 9,
              border: "1px solid #e2e8f0",
              background: "#f8fafc",
              fontSize: 12.5,
              outline: "none",
            }}
          />
        </div>
      </div>

      {filteredExpiringUsers.length === 0 ? (
        <div style={{ padding: "48px 24px", textAlign: "center", color: "#64748b" }}>
          <Clock size={36} color="#cbd5e1" style={{ margin: "0 auto 12px" }} />
          <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>No Accounts Expiring Soon</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>
            All active Xerox center trials and subscriptions have more than 7 days remaining.
          </div>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f8fafc", borderBottom: "1px solid #f1f5f9", color: "#64748b", fontSize: 12, fontWeight: 600 }}>
                <th style={{ padding: "12px 18px" }}>Shop & Owner</th>
                <th style={{ padding: "12px 18px" }}>Plan Details</th>
                <th style={{ padding: "12px 18px" }}>Expires In</th>
                <th style={{ padding: "12px 18px", textAlign: "right" }}>Quick Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpiringUsers.map((u) => {
                const shop = shopsList.find((s) => s.ownerId === u.id || s.id === u.printCenterId);
                const expiry = u.subscriptionEndsAt || u.trialEndsAt || "";
                const daysLeft = getDaysRemaining(expiry);

                return (
                  <tr
                    key={u.id}
                    style={{ borderBottom: "1px solid #f8fafc" }}
                  >
                    <td style={{ padding: "14px 18px" }}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{shop?.name || u.fullName}</div>
                      <div style={{ fontSize: 12, color: "#64748b" }}>{u.email}</div>
                    </td>
                    <td style={{ padding: "14px 18px" }}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{u.subscriptionPlanName || "Starter Plan"}</div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>{formatExpiryDisplay(expiry)}</div>
                    </td>
                    <td style={{ padding: "14px 18px" }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: daysLeft <= 1 ? "#fee2e2" : "#fef3c7",
                          color: daysLeft <= 1 ? "#b91c1c" : "#b45309",
                        }}
                      >
                        {daysLeft <= 0 ? "Expires Today" : `${daysLeft} days remaining`}
                      </span>
                    </td>
                    <td style={{ padding: "14px 18px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => onQuickExtend(u, 7)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 8,
                            background: "#f1f5f9",
                            border: "none",
                            fontSize: 12,
                            fontWeight: 600,
                            color: "#334155",
                            cursor: "pointer",
                          }}
                        >
                          +7 Days
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAssignModal(u)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "6px 12px",
                            borderRadius: 8,
                            background: "#0f172a",
                            border: "none",
                            fontSize: 12,
                            fontWeight: 600,
                            color: "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <RefreshCw size={11} />
                          <span>Renew</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenOutreachModal(u)}
                          style={{
                            padding: "6px 8px",
                            borderRadius: 8,
                            background: "#f0fdf4",
                            border: "1px solid #bbf7d0",
                            color: "#16a34a",
                            cursor: "pointer",
                          }}
                        >
                          <Smartphone size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
