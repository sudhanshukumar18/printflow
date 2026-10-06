"use client";

import React, { useState, useEffect } from "react";
import { Store, Globe, Phone, MapPin, Sparkles, CheckCircle2, QrCode, ArrowRight, X } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { saveShop, slugify, getAllShops } from "@/lib/multi-shop";
import { saveShopToDB } from "@/lib/db-service";
import { calculateTrialExpiry } from "@/lib/subscription";
import type { PrintCenter } from "@/lib/types";

interface ShopOnboardingModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onCompleted: (shop: PrintCenter) => void;
  forceRequired?: boolean;
}

export function ShopOnboardingModal({
  isOpen,
  onClose,
  onCompleted,
  forceRequired = false,
}: ShopOnboardingModalProps) {
  const { user, setExternalUser } = useAuth();

  const [shopName, setShopName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [upiId, setUpiId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  // Update slug automatically when shopName changes (unless manually edited)
  useEffect(() => {
    if (!slugManuallyEdited && shopName.trim()) {
      setSlug(slugify(shopName));
    }
  }, [shopName, slugManuallyEdited]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !slug.trim()) return;

    setIsSubmitting(true);

    const cleanSlug = slugify(slug);
    const newShopId = `center_${Date.now()}`;
    const ownerId = user?.id || `owner_${Date.now()}`;

    const newShop: PrintCenter = {
      id: newShopId,
      ownerId,
      name: shopName.trim(),
      slug: cleanSlug,
      address: address.trim() || "Shop Counter, Main Market",
      phone: phone.trim() || "+91 98765 00000",
      upiId: upiId.trim() || `${cleanSlug}@upi`,
      status: "ACTIVE",
      subscriptionStatus: "TRIAL",
      subscriptionPlanId: "plan_trial_7d",
      subscriptionPlanName: "7-Day Free Starter Trial",
      trialEndsAt: calculateTrialExpiry(7),
      subscriptionEndsAt: calculateTrialExpiry(7),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Save to Firestore cloud database and local repository
    await saveShopToDB(newShop);
    const saved = saveShop(newShop);

    // Save as active shop info for owner
    try {
      localStorage.setItem(
        "printflow_shop_info",
        JSON.stringify({
          id: saved.id,
          name: saved.name,
          slug: saved.slug,
          address: saved.address,
          phone: saved.phone,
          upiId: saved.upiId,
          ownerName: user?.fullName || "Shop Owner",
        })
      );
    } catch {}

    // Link user to this center
    if (user && setExternalUser) {
      setExternalUser({
        ...user,
        printCenterId: saved.id,
      });
    }

    setIsSubmitting(false);
    onCompleted(saved);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(8px)",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        overflowY: "auto",
      }}
    >
      <div
        className="pf-animate-in"
        style={{
          background: "white",
          borderRadius: "24px",
          width: "100%",
          maxWidth: "580px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          overflow: "hidden",
          position: "relative",
          border: "1px solid rgba(226, 232, 240, 0.8)",
        }}
      >
        {/* Top Header Banner */}
        <div
          style={{
            background: "linear-gradient(135deg, #4f46e5, #7c3aed)",
            padding: "28px 32px",
            color: "white",
            position: "relative",
          }}
        >
          {!forceRequired && onClose && (
            <button
              onClick={onClose}
              type="button"
              style={{
                position: "absolute",
                top: 20,
                right: 20,
                background: "rgba(255, 255, 255, 0.15)",
                border: "none",
                borderRadius: "50%",
                width: 32,
                height: 32,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "white",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          )}

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "4px 12px",
              borderRadius: "100px",
              background: "rgba(255, 255, 255, 0.2)",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            <Sparkles size={14} /> Xerox Shop Setup
          </div>

          <h2 style={{ fontSize: 24, fontWeight: 900, margin: "0 0 6px 0", letterSpacing: "-0.02em" }}>
            Set Up Your Xerox & Print Center
          </h2>
          <p style={{ margin: 0, fontSize: 14, opacity: 0.9, lineHeight: 1.4 }}>
            Create your unique customer ordering portal. Customers can upload documents, choose Xerox settings, and pay directly.
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: "28px 32px" }}>
          {/* Shop Name */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
              Xerox / Print Shop Name <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <div style={{ position: "relative" }}>
              <Store
                size={18}
                color="#64748b"
                style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                type="text"
                required
                placeholder="e.g. Sri Balaji Xerox & Digital Prints"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "12px 14px 12px 42px",
                  borderRadius: "12px",
                  border: "1.5px solid #cbd5e1",
                  fontSize: 15,
                  fontWeight: 600,
                  outline: "none",
                  transition: "border-color 0.15s ease",
                }}
                onFocus={(e) => (e.target.style.borderColor = "#6366f1")}
                onBlur={(e) => (e.target.style.borderColor = "#cbd5e1")}
              />
            </div>
          </div>

          {/* Store Slug / Customer URL */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
              Unique Store Link (Slug) <span style={{ color: "#ef4444" }}>*</span>
            </label>
            <div style={{ position: "relative" }}>
              <Globe
                size={18}
                color="#64748b"
                style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                type="text"
                required
                placeholder="e.g. balaji-xerox"
                value={slug}
                onChange={(e) => {
                  setSlug(slugify(e.target.value));
                  setSlugManuallyEdited(true);
                }}
                style={{
                  width: "100%",
                  padding: "12px 14px 12px 42px",
                  borderRadius: "12px",
                  border: "1.5px solid #cbd5e1",
                  fontSize: 14,
                  outline: "none",
                }}
              />
            </div>

            {/* Live URL Preview */}
            <div
              style={{
                marginTop: 8,
                padding: "8px 12px",
                background: "#f1f5f9",
                borderRadius: "8px",
                fontSize: 12,
                color: "#475569",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span style={{ fontWeight: 600, color: "#6366f1" }}>Your Customer Link:</span>
              <code style={{ fontFamily: "monospace", color: "#0f172a" }}>
                {origin}/?store={slug || "your-shop-slug"}
              </code>
            </div>
          </div>

          {/* Phone / WhatsApp & UPI ID */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                Phone / WhatsApp <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <Phone
                  size={16}
                  color="#64748b"
                  style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  type="tel"
                  required
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px 10px 36px",
                    borderRadius: "10px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
                UPI ID (For Counter Payments)
              </label>
              <div style={{ position: "relative" }}>
                <QrCode
                  size={16}
                  color="#64748b"
                  style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }}
                />
                <input
                  type="text"
                  placeholder="shop@okhdfcbank"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px 10px 36px",
                    borderRadius: "10px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Physical Address */}
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#1e293b", marginBottom: 6 }}>
              Shop Location / Counter Address
            </label>
            <div style={{ position: "relative" }}>
              <MapPin
                size={18}
                color="#64748b"
                style={{ position: "absolute", left: 14, top: 14 }}
              />
              <textarea
                rows={2}
                placeholder="Shop 3, Main Market Gate, Opp. College Campus"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 14px 10px 42px",
                  borderRadius: "12px",
                  border: "1.5px solid #cbd5e1",
                  fontSize: 14,
                  outline: "none",
                  resize: "none",
                }}
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }}>
            {!forceRequired && onClose && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: "12px 20px",
                  borderRadius: "12px",
                  background: "#f1f5f9",
                  color: "#475569",
                  fontWeight: 600,
                  fontSize: 14,
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !shopName.trim()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "14px 28px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #4f46e5, #7c3aed)",
                color: "white",
                fontWeight: 800,
                fontSize: 15,
                border: "none",
                cursor: isSubmitting ? "not-allowed" : "pointer",
                boxShadow: "0 8px 20px rgba(99, 102, 241, 0.35)",
                transition: "transform 0.15s ease",
              }}
            >
              <span>{isSubmitting ? "Creating Center..." : "Launch Xerox Center"}</span>
              <ArrowRight size={18} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
