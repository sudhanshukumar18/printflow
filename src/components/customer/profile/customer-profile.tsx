"use client";

import React, { useState, useEffect } from "react";
import {
  User, Phone, Store, LogOut,
  Bell, CheckCircle2, Sparkles, Clock, MapPin, Edit2, Save, X
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatCurrency } from "@/lib/utils";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";

export function CustomerProfile() {
  const { user, switchRole } = useAuth();
  const { getCustomerOrders } = useOrderStore();

  const customerOrders = user ? getCustomerOrders(user.id) : [];
  const completedOrders = customerOrders.filter((o) =>
    ["COLLECTED", "COMPLETED"].includes(o.status)
  );
  const activeOrders = customerOrders.filter(
    (o) => !["COLLECTED", "COMPLETED", "CANCELLED", "REJECTED"].includes(o.status)
  );
  const totalSpent = customerOrders
    .filter((o) => o.paymentStatus === "PAID" || o.paymentStatus === "PAID_AT_COUNTER")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  // Customer contact state (Name & Phone only)
  const [customerName, setCustomerName] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_customer_contact");
        const parsed = saved ? JSON.parse(saved) : null;
        if (parsed?.name) return parsed.name as string;
      } catch {}
    }
    return user?.fullName || "Guest Customer";
  });
  const [customerPhone, setCustomerPhone] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("printflow_customer_contact");
        const parsed = saved ? JSON.parse(saved) : null;
        if (parsed?.phone) return parsed.phone as string;
      } catch {}
    }
    return user?.phone || "";
  });
  const [isEditing, setIsEditing] = useState(false);
  const [savedContactMsg, setSavedContactMsg] = useState(false);

  const [notificationToggle, setNotificationToggle] = useState(true);
  const [whatsappAlerts, setWhatsappAlerts] = useState(true);
  const [showSavedMsg, setShowSavedMsg] = useState(false);

  const handleSavePref = () => {
    setShowSavedMsg(true);
    setTimeout(() => setShowSavedMsg(false), 2500);
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;

    if (typeof window !== "undefined") {
      localStorage.setItem(
        "printflow_customer_contact",
        JSON.stringify({ name: customerName.trim(), phone: customerPhone.trim() })
      );
    }

    setIsEditing(false);
    setSavedContactMsg(true);
    setTimeout(() => setSavedContactMsg(false), 2500);
  };

  return (
    <div className="pf-animate-in" style={{ paddingBottom: 32 }}>
      {/* Customer Account Card */}
      <div
        className="pf-glass"
        style={{
          padding: 24,
          marginBottom: 20,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -20,
            right: -20,
            width: 120,
            height: 120,
            borderRadius: "50%",
            background: "linear-gradient(135deg, var(--pf-blue-400), var(--pf-aqua-400))",
            opacity: 0.15,
            filter: "blur(20px)",
            pointerEvents: "none",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: "50%",
                background: "linear-gradient(135deg, var(--pf-blue-500), var(--pf-aqua-500))",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "white",
                fontSize: 22,
                fontWeight: 700,
                boxShadow: "0 6px 16px rgba(37, 99, 235, 0.25)",
                flexShrink: 0,
              }}
            >
              {customerName.charAt(0) || "C"}
            </div>

            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2
                  style={{
                    fontSize: 18,
                    fontWeight: 700,
                    color: "var(--pf-text-primary)",
                  }}
                >
                  {customerName}
                </h2>
                <span className="pf-badge pf-badge-blue" style={{ fontSize: 11 }}>
                  Customer
                </span>
              </div>

              {customerPhone ? (
                <p
                  style={{
                    fontSize: 13,
                    color: "var(--pf-text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 4,
                  }}
                >
                  <Phone size={13} color="var(--pf-blue-600)" />
                  {customerPhone}
                </p>
              ) : (
                <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginTop: 4 }}>
                  No phone saved • Used for pickup SMS
                </p>
              )}
            </div>
          </div>

          <button
            onClick={() => setIsEditing(!isEditing)}
            className="pf-btn pf-btn-ghost pf-btn-sm"
            style={{ fontSize: 12, gap: 4 }}
          >
            <Edit2 size={13} /> {isEditing ? "Cancel" : "Edit"}
          </button>
        </div>

        {/* Inline Edit Form for Name & Phone Number */}
        {isEditing && (
          <form
            onSubmit={handleSaveContact}
            className="pf-animate-in"
            style={{
              marginTop: 16,
              paddingTop: 16,
              borderTop: "1px solid var(--pf-border-subtle)",
            }}
          >
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
                Your Name
              </label>
              <input
                type="text"
                className="pf-input"
                placeholder="e.g. Arjun Mehta"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 4 }}>
                Mobile / WhatsApp Number (For Pickup Alert)
              </label>
              <input
                type="tel"
                className="pf-input"
                placeholder="+91 98765 43210"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
            </div>

            <button type="submit" className="pf-btn pf-btn-primary pf-btn-sm pf-btn-full">
              <Save size={14} /> Save Details
            </button>
          </form>
        )}

        {savedContactMsg && (
          <div
            className="pf-animate-in"
            style={{
              marginTop: 12,
              padding: "8px 12px",
              background: "rgba(16, 185, 129, 0.1)",
              color: "var(--pf-success)",
              borderRadius: "var(--pf-radius-sm)",
              fontSize: 12,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <CheckCircle2 size={14} /> Name & phone updated for future orders!
          </div>
        )}

        {/* Stats Row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 12,
            marginTop: 20,
            paddingTop: 16,
            borderTop: "1px solid var(--pf-border-subtle)",
          }}
        >
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--pf-blue-600)" }}>
              {customerOrders.length}
            </div>
            <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 500 }}>
              Total Orders
            </div>
          </div>

          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--pf-pending)" }}>
              {activeOrders.length}
            </div>
            <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 500 }}>
              Active
            </div>
          </div>

          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--pf-success)" }}>
              {formatCurrency(totalSpent)}
            </div>
            <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)", fontWeight: 500 }}>
              Spent
            </div>
          </div>
        </div>
      </div>

      {/* Connected Print Center Information */}
      <div className="pf-section-title">Connected Xerox Center</div>
      <div className="pf-glass" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "var(--pf-radius-md)",
              background: "rgba(59, 130, 246, 0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--pf-blue-600)",
              flexShrink: 0,
            }}
          >
            <Store size={24} />
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <h3 style={{ fontWeight: 700, fontSize: 16, color: "var(--pf-text-primary)" }}>
                {DEMO_PRINT_CENTER.name}
              </h3>
              <span className="pf-badge pf-badge-green" style={{ fontSize: 11 }}>
                ● Open & Accepting Orders
              </span>
            </div>

            <div
              style={{
                fontSize: 13,
                color: "var(--pf-text-secondary)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 6,
              }}
            >
              <MapPin size={14} color="var(--pf-blue-600)" />
              {DEMO_PRINT_CENTER.address}
            </div>

            <div
              style={{
                fontSize: 13,
                color: "var(--pf-text-secondary)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 4,
              }}
            >
              <Phone size={14} color="var(--pf-blue-600)" />
              {DEMO_PRINT_CENTER.phone}
            </div>

            <div
              style={{
                fontSize: 12,
                color: "var(--pf-text-tertiary)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginTop: 6,
                paddingTop: 8,
                borderTop: "1px dashed var(--pf-border-subtle)",
              }}
            >
              <Clock size={13} />
              Operating Hours: 8:30 AM – 9:00 PM • Fast Counter Collection
            </div>
          </div>
        </div>
      </div>

      {/* Preferences Section */}
      <div className="pf-section-title">Preferences & Alerts</div>
      <div className="pf-glass" style={{ padding: 18, marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Bell size={18} color="var(--pf-text-secondary)" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }}>Push Notifications</div>
              <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                Alert when print order is accepted & ready
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={notificationToggle}
            onChange={(e) => {
              setNotificationToggle(e.target.checked);
              handleSavePref();
            }}
            style={{ width: 18, height: 18, accentColor: "var(--pf-blue-600)", cursor: "pointer" }}
          />
        </div>

        <div className="pf-divider" style={{ margin: "12px 0" }} />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sparkles size={18} color="var(--pf-text-secondary)" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }}>SMS / WhatsApp Ready Ping</div>
              <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
                Instant pickup notification with PIN code
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={whatsappAlerts}
            onChange={(e) => {
              setWhatsappAlerts(e.target.checked);
              handleSavePref();
            }}
            style={{ width: 18, height: 18, accentColor: "var(--pf-blue-600)", cursor: "pointer" }}
          />
        </div>

        {showSavedMsg && (
          <div
            style={{
              marginTop: 12,
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              color: "var(--pf-success)",
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={14} /> Preferences updated
          </div>
        )}
      </div>

      <div
        style={{
          textAlign: "center",
          marginTop: 24,
          fontSize: 12,
          color: "var(--pf-text-tertiary)",
        }}
      >
        PrintFlow • Digital Xerox & Print Ordering
      </div>
    </div>
  );
}
