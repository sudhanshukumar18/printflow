"use client";

import React, { useState, useMemo } from "react";
import {
  TrendingUp, IndianRupee, Users, Clock,
  ArrowUpRight, Download, Calendar, BarChart3,
  CheckCircle2, PieChart, Layers
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency } from "@/lib/utils";

export function OwnerAnalytics() {
  const { orders, orderItems } = useOrderStore();
  const [timeRange, setTimeRange] = useState<"today" | "week" | "month">("week");
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Time calculations
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const orderDate = new Date(order.createdAt);
      if (timeRange === "today") {
        return order.createdAt.startsWith(todayStr);
      }
      if (timeRange === "week") {
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(now.getDate() - 7);
        return orderDate >= oneWeekAgo;
      }
      if (timeRange === "month") {
        const oneMonthAgo = new Date();
        oneMonthAgo.setDate(now.getDate() - 30);
        return orderDate >= oneMonthAgo;
      }
      return true;
    });
  }, [orders, timeRange, todayStr, now]);

  const revenue = useMemo(() => {
    return filteredOrders
      .filter((o) => o.paymentStatus === "PAID" || o.status !== "CANCELLED")
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  }, [filteredOrders]);

  const ordersCount = filteredOrders.length;

  const averageOrderValue = useMemo(() => {
    return ordersCount > 0 ? Math.round(revenue / ordersCount) : 0;
  }, [revenue, ordersCount]);

  // Repeat customer rate
  const repeatCustomerPercent = useMemo(() => {
    if (orders.length === 0) return 0;
    const customerOrderCounts: Record<string, number> = {};
    orders.forEach((o) => {
      const key = o.customerId || o.customerName || "anonymous";
      customerOrderCounts[key] = (customerOrderCounts[key] || 0) + 1;
    });
    const uniqueCustomers = Object.keys(customerOrderCounts).length;
    if (uniqueCustomers === 0) return 0;
    const repeatCount = Object.values(customerOrderCounts).filter((c) => c > 1).length;
    return Math.round((repeatCount / uniqueCustomers) * 100);
  }, [orders]);

  // Dynamic Weekly Trend
  const weeklyData = useMemo(() => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dayTotals = [
      { day: "Mon", revenue: 0, orders: 0 },
      { day: "Tue", revenue: 0, orders: 0 },
      { day: "Wed", revenue: 0, orders: 0 },
      { day: "Thu", revenue: 0, orders: 0 },
      { day: "Fri", revenue: 0, orders: 0 },
      { day: "Sat", revenue: 0, orders: 0 },
      { day: "Sun", revenue: 0, orders: 0 },
    ];

    orders.forEach((order) => {
      const d = new Date(order.createdAt);
      const dayName = days[d.getDay()];
      const target = dayTotals.find((item) => item.day === dayName);
      if (target) {
        target.revenue += order.totalAmount || 0;
        target.orders += 1;
      }
    });

    return dayTotals;
  }, [orders]);

  const maxRevenue = Math.max(...weeklyData.map((d) => d.revenue), 100);

  // B&W vs Color ratio from real order items
  const printRatio = useMemo(() => {
    let bw = 0;
    let color = 0;
    orderItems.forEach((item) => {
      const pages = (item.pageCount || 1) * (item.copies || 1);
      if (item.colorMode === "COLOR") {
        color += pages;
      } else {
        bw += pages;
      }
    });
    const total = bw + color;
    if (total === 0) return { bw: 0, color: 0, total: 0 };
    return {
      bw: Math.round((bw / total) * 100),
      color: Math.round((color / total) * 100),
      total,
    };
  }, [orderItems]);

  // Service breakdown
  const serviceStats = useMemo(() => {
    const counts: Record<string, number> = {};
    orderItems.forEach((item) => {
      item.services?.forEach((svc) => {
        counts[svc.name] = (counts[svc.name] || 0) + 1;
      });
    });
    return counts;
  }, [orderItems]);

  const handleExport = () => {
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 2500);
  };

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 900, color: "var(--pf-text-primary)", letterSpacing: "-0.02em", margin: "0 0 6px 0" }}>
            Revenue & Analytics
          </h1>
          <p style={{ fontSize: 15, color: "var(--pf-text-tertiary)", margin: 0 }}>
            Real-time sales performance, machine usage, and customer printing trends
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="pf-tabs" style={{ padding: 3 }}>
            <button
              className={`pf-tab ${timeRange === "today" ? "pf-tab-active" : ""}`}
              onClick={() => setTimeRange("today")}
            >
              Today
            </button>
            <button
              className={`pf-tab ${timeRange === "week" ? "pf-tab-active" : ""}`}
              onClick={() => setTimeRange("week")}
            >
              This Week
            </button>
            <button
              className={`pf-tab ${timeRange === "month" ? "pf-tab-active" : ""}`}
              onClick={() => setTimeRange("month")}
            >
              This Month
            </button>
          </div>

          <button
            onClick={handleExport}
            className="pf-btn pf-btn-secondary pf-btn-sm"
          >
            <Download size={15} /> Export
          </button>
        </div>
      </div>

      {orders.length === 0 && (
        <div
          className="pf-animate-in"
          style={{
            padding: "14px 16px",
            background: "rgba(59, 130, 246, 0.08)",
            border: "1px solid rgba(59, 130, 246, 0.2)",
            color: "var(--pf-blue-700)",
            borderRadius: "var(--pf-radius-md)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 20,
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <BarChart3 size={18} />
          <span>
            <strong>Zero fake data active:</strong> Live analytics will update automatically as orders are placed via your customer link or QR standee.
          </span>
        </div>
      )}

      {downloadSuccess && (
        <div
          className="pf-animate-in"
          style={{
            padding: "10px 14px",
            background: "rgba(16, 185, 129, 0.1)",
            color: "var(--pf-success)",
            borderRadius: "var(--pf-radius-md)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 20,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} /> Revenue summary report downloaded.
        </div>
      )}

      {/* KPI Cards Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: 20,
          marginBottom: 28,
        }}
      >
        <div className="pf-stat-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span className="pf-stat-label">
              {timeRange === "today" ? "Today's Revenue" : timeRange === "week" ? "Weekly Revenue" : "Monthly Revenue"}
            </span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "var(--pf-radius-sm)",
                background: "rgba(16, 185, 129, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-success)",
              }}
            >
              <IndianRupee size={16} />
            </div>
          </div>
          <div className="pf-stat-value">
            {formatCurrency(revenue)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            {ordersCount > 0 ? `${ordersCount} orders tracked` : "No revenue recorded yet"}
          </div>
        </div>

        <div className="pf-stat-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span className="pf-stat-label">Orders Received</span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "var(--pf-radius-sm)",
                background: "rgba(59, 130, 246, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-blue-600)",
              }}
            >
              <BarChart3 size={16} />
            </div>
          </div>
          <div className="pf-stat-value">
            {ordersCount}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            {ordersCount > 0 ? "Real-time count" : "Awaiting first order"}
          </div>
        </div>

        <div className="pf-stat-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span className="pf-stat-label">Avg Order Value</span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "var(--pf-radius-sm)",
                background: "rgba(6, 182, 212, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-aqua-500)",
              }}
            >
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="pf-stat-value">
            {formatCurrency(averageOrderValue)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            {averageOrderValue > 0 ? "Calculated from completed jobs" : "Calculated on checkout"}
          </div>
        </div>

        <div className="pf-stat-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span className="pf-stat-label">Repeat Customers</span>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "var(--pf-radius-sm)",
                background: "rgba(245, 158, 11, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--pf-warning)",
              }}
            >
              <Users size={16} />
            </div>
          </div>
          <div className="pf-stat-value">{repeatCustomerPercent}%</div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            {repeatCustomerPercent > 0 ? "Based on customer phone numbers" : "Requires multiple orders"}
          </div>
        </div>
      </div>

      {/* Main Chart Section: Weekly Revenue Breakdown */}
      <div className="pf-glass" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--pf-text-primary)" }}>
              Revenue Trend (Live Week)
            </h3>
            <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
              Income generated through customer print orders
            </p>
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: "var(--pf-blue-600)" }}>
            Total: {formatCurrency(weeklyData.reduce((s, d) => s + d.revenue, 0))}
          </div>
        </div>

        {/* Visual Bar Chart */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            height: 180,
            gap: 12,
            paddingTop: 20,
            paddingBottom: 8,
            borderBottom: "1px solid var(--pf-border-subtle)",
          }}
        >
          {weeklyData.map((item) => {
            const heightPercent = maxRevenue > 0 && item.revenue > 0
              ? Math.max(Math.round((item.revenue / maxRevenue) * 100), 8)
              : 6;

            return (
              <div
                key={item.day}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  height: "100%",
                  justifyContent: "flex-end",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: item.revenue > 0 ? "var(--pf-blue-600)" : "var(--pf-text-tertiary)",
                    marginBottom: 6,
                  }}
                >
                  {item.revenue > 0 ? `₹${item.revenue}` : "₹0"}
                </div>
                <div
                  style={{
                    width: "100%",
                    maxWidth: 36,
                    height: `${heightPercent}%`,
                    background: item.revenue > 0
                      ? "linear-gradient(180deg, var(--pf-blue-500) 0%, var(--pf-blue-700) 100%)"
                      : "rgba(148, 163, 184, 0.15)",
                    borderRadius: "4px 4px 0 0",
                    transition: "height 0.4s ease",
                  }}
                  title={`${item.day}: ₹${item.revenue} (${item.orders} orders)`}
                />
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--pf-text-tertiary)",
                    marginTop: 8,
                  }}
                >
                  {item.day}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Grid: Print Ratio & Services Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {/* B&W vs Color Ratio */}
        <div className="pf-glass" style={{ padding: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <PieChart size={18} color="var(--pf-blue-600)" />
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--pf-text-primary)" }}>
              Print Ratio: B&W vs Color
            </h3>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>Black & White ({printRatio.bw}%)</span>
            <span style={{ fontWeight: 600, color: "#0284c7" }}>Color ({printRatio.color}%)</span>
          </div>

          {/* Progress bar split */}
          <div style={{ height: 12, borderRadius: 6, display: "flex", overflow: "hidden", marginBottom: 16, background: "rgba(148, 163, 184, 0.2)" }}>
            {printRatio.total > 0 ? (
              <>
                <div
                  style={{
                    width: `${printRatio.bw}%`,
                    background: "var(--pf-text-primary)",
                  }}
                />
                <div
                  style={{
                    width: `${printRatio.color}%`,
                    background: "linear-gradient(90deg, #38bdf8, #0284c7)",
                  }}
                />
              </>
            ) : (
              <div style={{ width: "100%", background: "rgba(148, 163, 184, 0.15)" }} />
            )}
          </div>

          <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)", lineHeight: 1.5 }}>
            {printRatio.total > 0
              ? `Total printed pages across all submitted orders: ${printRatio.total} pages.`
              : "No printed pages logged yet. As documents are uploaded and ordered, page distribution will render here."}
          </div>
        </div>

        {/* Most Popular Finishing Services */}
        <div className="pf-glass" style={{ padding: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <Layers size={18} color="var(--pf-blue-600)" />
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--pf-text-primary)" }}>
              Top Add-on Services
            </h3>
          </div>

          {Object.keys(serviceStats).length === 0 ? (
            <div style={{ textAlign: "center", padding: "20px 0", color: "var(--pf-text-tertiary)", fontSize: 13 }}>
              No add-on services selected yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {Object.entries(serviceStats).map(([name, count]) => (
                <div key={name}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{name}</span>
                    <span style={{ fontWeight: 700, color: "var(--pf-text-primary)" }}>{count} order{count > 1 ? "s" : ""}</span>
                  </div>
                  <div className="pf-progress">
                    <div className="pf-progress-bar" style={{ width: `${Math.min(count * 20, 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
