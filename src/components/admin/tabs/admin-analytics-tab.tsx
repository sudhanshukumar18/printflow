"use client";

import React, { useMemo } from "react";
import {
  BarChart3,
  TrendingUp,
  CreditCard,
  Store,
  Printer,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  IndianRupee,
  Layers,
  FileText,
} from "lucide-react";
import type { PrintOrder, PrintCenter, User } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface AdminAnalyticsTabProps {
  orders: PrintOrder[];
  shops: PrintCenter[];
  users: User[];
}

export function AdminAnalyticsTab({ orders, shops, users }: AdminAnalyticsTabProps) {
  const metrics = useMemo(() => {
    const totalGmv = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const paidOrders = orders.filter(
      (o) => o.paymentStatus === "PAID" || o.paymentStatus === "PAID_AT_COUNTER"
    );
    const paidGmv = paidOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    const completedOrders = orders.filter(
      (o) => o.status === "COMPLETED" || o.status === "COLLECTED"
    );
    const activeOrders = orders.filter(
      (o) => !["COMPLETED", "COLLECTED", "REJECTED", "CANCELLED"].includes(o.status)
    );

    // Payment method breakdown
    const upiOrders = orders.filter((o) => o.paymentMethod === "UPI");
    const counterOrders = orders.filter(
      (o) => o.paymentMethod === "COUNTER" || o.paymentMethod === "CASH"
    );
    const upiGmv = upiOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const counterGmv = counterOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // Color mode breakdown
    let bwPages = 0;
    let colorPages = 0;
    orders.forEach((o) => {
      const mode = o.printSettings?.colorMode || "BW";
      const p = o.totalPages || 1;
      if (mode === "COLOR") colorPages += p;
      else bwPages += p;
    });

    // Top shops by revenue
    const shopRevenueMap = new Map<string, { name: string; count: number; gmv: number }>();
    shops.forEach((s) => {
      shopRevenueMap.set(s.id, { name: s.name, count: 0, gmv: 0 });
    });

    orders.forEach((o) => {
      const shopId = o.printCenterId || o.shopId || "";
      const existing = shopRevenueMap.get(shopId) || {
        name: o.customerNotes?.slice(0, 15) || shopId || "General Xerox",
        count: 0,
        gmv: 0,
      };
      existing.count += 1;
      existing.gmv += o.totalAmount || 0;
      shopRevenueMap.set(shopId, existing);
    });

    const topShops = Array.from(shopRevenueMap.values())
      .filter((s) => s.count > 0 || s.gmv > 0)
      .sort((a, b) => b.gmv - a.gmv)
      .slice(0, 5);

    return {
      totalGmv,
      paidGmv,
      totalOrders: orders.length,
      completedOrders: completedOrders.length,
      activeOrders: activeOrders.length,
      completionRate:
        orders.length > 0 ? Math.round((completedOrders.length / orders.length) * 100) : 0,
      upiGmv,
      counterGmv,
      upiCount: upiOrders.length,
      counterCount: counterOrders.length,
      bwPages,
      colorPages,
      topShops,
      activeShopsCount: shops.filter((s) => s.status === "ACTIVE").length,
    };
  }, [orders, shops, users]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Analytics Header */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          border: "1px solid #f1f5f9",
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.02)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: "#eff6ff",
              border: "1px solid #dbeafe",
              color: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <BarChart3 size={22} />
          </div>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
              Platform Growth & Order Analytics
            </h2>
            <p style={{ fontSize: 13, color: "#64748b", margin: "2px 0 0" }}>
              Live metrics across Xerox centers, gross merchandise value & queue efficiency.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "#f0fdf4",
              border: "1px solid #dcfce7",
              color: "#16a34a",
              padding: "6px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e" }} />
            <span>Authoritative Cloud Metrics</span>
          </span>
        </div>
      </div>

      {/* Top 4 Key Metric Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
        <div style={{ background: "#ffffff", borderRadius: 16, padding: "20px", border: "1px solid #f1f5f9", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Total Gross Volume</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", marginTop: 6, letterSpacing: "-0.02em" }}>
            ₹{metrics.totalGmv.toLocaleString("en-IN")}
          </div>
          <div style={{ fontSize: 12, color: "#16a34a", marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
            <TrendingUp size={13} />
            <span>₹{metrics.paidGmv.toLocaleString("en-IN")} verified paid</span>
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 16, padding: "20px", border: "1px solid #f1f5f9", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Print Orders Stream</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", marginTop: 6, letterSpacing: "-0.02em" }}>
            {metrics.totalOrders}
          </div>
          <div style={{ fontSize: 12, color: "#2563eb", marginTop: 4 }}>
            {metrics.activeOrders} in-flight • {metrics.completedOrders} completed
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 16, padding: "20px", border: "1px solid #f1f5f9", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Order Fulfillment Rate</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", marginTop: 6, letterSpacing: "-0.02em" }}>
            {metrics.completionRate}%
          </div>
          <div style={{ fontSize: 12, color: "#16a34a", marginTop: 4 }}>
            Completed without cancellation
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 16, padding: "20px", border: "1px solid #f1f5f9", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Active Xerox Centers</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", marginTop: 6, letterSpacing: "-0.02em" }}>
            {metrics.activeShopsCount}
          </div>
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
            {shops.length} total registered
          </div>
        </div>
      </div>

      {/* 2-Column Visual Insight Section */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
        {/* Payment Channels Breakdown */}
        <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #f1f5f9", padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#0f172a" }}>Payment Channel Mix</h3>
            <span style={{ fontSize: 12, color: "#64748b" }}>UPI vs Counter</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span style={{ fontWeight: 600, color: "#4338ca" }}>Direct UPI Online</span>
                <span style={{ fontWeight: 700, color: "#0f172a" }}>
                  ₹{metrics.upiGmv.toLocaleString("en-IN")} ({metrics.upiCount} orders)
                </span>
              </div>
              <div style={{ width: "100%", height: 10, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #6366f1, #4f46e5)",
                    width: `${metrics.totalGmv > 0 ? Math.round((metrics.upiGmv / metrics.totalGmv) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span style={{ fontWeight: 600, color: "#d97706" }}>Pay at Pickup Counter</span>
                <span style={{ fontWeight: 700, color: "#0f172a" }}>
                  ₹{metrics.counterGmv.toLocaleString("en-IN")} ({metrics.counterCount} orders)
                </span>
              </div>
              <div style={{ width: "100%", height: 10, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #f59e0b, #d97706)",
                    width: `${metrics.totalGmv > 0 ? Math.round((metrics.counterGmv / metrics.totalGmv) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Print Color Modes Breakdown */}
        <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #f1f5f9", padding: "22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#0f172a" }}>Printing Volume by Mode</h3>
            <span style={{ fontSize: 12, color: "#64748b" }}>Pages tally</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span style={{ fontWeight: 600, color: "#334155" }}>Black & White (B&W)</span>
                <span style={{ fontWeight: 700, color: "#0f172a" }}>{metrics.bwPages} pages</span>
              </div>
              <div style={{ width: "100%", height: 10, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    borderRadius: 999,
                    background: "#0f172a",
                    width: `${(metrics.bwPages + metrics.colorPages) > 0 ? Math.round((metrics.bwPages / (metrics.bwPages + metrics.colorPages)) * 100) : 80}%`,
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span style={{ fontWeight: 600, color: "#0284c7" }}>Color Prints</span>
                <span style={{ fontWeight: 700, color: "#0f172a" }}>{metrics.colorPages} pages</span>
              </div>
              <div style={{ width: "100%", height: 10, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #38bdf8, #0284c7)",
                    width: `${(metrics.bwPages + metrics.colorPages) > 0 ? Math.round((metrics.colorPages / (metrics.bwPages + metrics.colorPages)) * 100) : 20}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Performing Print Centers */}
      {metrics.topShops.length > 0 && (
        <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #f1f5f9", padding: "22px" }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 16px 0", color: "#0f172a" }}>
            Top Performing Xerox Centers
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {metrics.topShops.map((shop, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "#f8fafc",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: idx === 0 ? "#fef3c7" : "#f1f5f9",
                      color: idx === 0 ? "#b45309" : "#64748b",
                      fontSize: 11,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    #{idx + 1}
                  </span>
                  <span style={{ fontWeight: 600, color: "#0f172a", fontSize: 13 }}>{shop.name}</span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13 }}>₹{shop.gmv.toLocaleString("en-IN")}</div>
                  <div style={{ fontSize: 11, color: "#64748b" }}>{shop.count} orders</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
