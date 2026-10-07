"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X, Printer, QrCode, Sparkles, CheckCircle2,
  Download, MapPin, Phone, CreditCard,
  ShieldCheck, Palette, Copy, Check, Image as ImageIcon,
  ChevronDown, ChevronUp, Layers, Settings2, Info, ArrowRight
} from "lucide-react";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";
import { slugify } from "@/lib/multi-shop";

type StandeeTheme = "sapphire" | "indigo" | "onyx" | "emerald";
type StandeeSize = "A4" | "A5";

interface CounterStandeeModalProps {
  customerUrl: string;
  shopName?: string;
  shopSlug?: string;
  shopAddress?: string;
  shopPhone?: string;
  upiId?: string;
  onClose: () => void;
}

export function CounterStandeeModal({
  customerUrl: initialCustomerUrl,
  shopName: initialShopName,
  shopSlug: initialShopSlug,
  shopAddress: initialShopAddress,
  shopPhone: initialShopPhone,
  upiId: initialUpiId,
  onClose,
}: CounterStandeeModalProps) {
  // Store details with saved fallbacks
  const [name, setName] = useState(initialShopName || DEMO_PRINT_CENTER.name);
  const [slug, setSlug] = useState(() => {
    if (initialShopSlug) return initialShopSlug;
    try {
      const u = new URL(initialCustomerUrl);
      const s = u.searchParams.get("store");
      if (s) return s;
    } catch {}
    return slugify(initialShopName || DEMO_PRINT_CENTER.name);
  });
  const [address, setAddress] = useState(initialShopAddress || DEMO_PRINT_CENTER.address);
  const [phone, setPhone] = useState(initialShopPhone || DEMO_PRINT_CENTER.phone);
  const [upi, setUpi] = useState(initialUpiId || "quickprint@okhdfcbank");

  // Customization controls
  const [theme, setTheme] = useState<StandeeTheme>("sapphire");
  const [size, setSize] = useState<StandeeSize>("A4");
  const [tagline, setTagline] = useState("Zero Waiting Time • High-Speed Xerox & Digital Prints");
  const [showEditDetails, setShowEditDetails] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Load from local storage if props not provided
  useEffect(() => {
    try {
      const saved = localStorage.getItem("printflow_shop_info");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.name && !initialShopName) {
          setName(parsed.name);
          if (!initialShopSlug) setSlug(parsed.slug || slugify(parsed.name));
        }
        if (parsed.address && !initialShopAddress) setAddress(parsed.address);
        if (parsed.phone && !initialShopPhone) setPhone(parsed.phone);
        if (parsed.upiId && !initialUpiId) setUpi(parsed.upiId);
      }
    } catch {}
  }, [initialShopName, initialShopSlug, initialShopAddress, initialShopPhone, initialUpiId]);

  // Derive dynamic live customer URL from slug
  const customerUrl = useMemo(() => {
    try {
      const u = new URL(initialCustomerUrl);
      u.searchParams.set("store", slug || "quickprint");
      return u.toString();
    } catch {
      const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
      return `${origin}/?store=${slug || "quickprint"}`;
    }
  }, [initialCustomerUrl, slug]);

  // Color configurations
  const themeStyles = {
    sapphire: {
      name: "Sapphire",
      primary: "#0284c7",
      secondary: "#0369a1",
      accentBg: "linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)",
      border: "#38bdf8",
      headerGradient: "linear-gradient(135deg, #0284c7 0%, #1d4ed8 100%)",
      badgeBg: "#e0f2fe",
      badgeColor: "#0284c7",
      dotColor: "#0284c7",
      shadow: "rgba(2, 132, 199, 0.3)",
    },
    indigo: {
      name: "Indigo",
      primary: "#6366f1",
      secondary: "#4f46e5",
      accentBg: "linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)",
      border: "#a5b4fc",
      headerGradient: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
      badgeBg: "#ede9fe",
      badgeColor: "#4f46e5",
      dotColor: "#6366f1",
      shadow: "rgba(99, 102, 241, 0.3)",
    },
    onyx: {
      name: "Onyx",
      primary: "#0f172a",
      secondary: "#1e293b",
      accentBg: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)",
      border: "#94a3b8",
      headerGradient: "linear-gradient(135deg, #0f172a 0%, #334155 100%)",
      badgeBg: "#f1f5f9",
      badgeColor: "#0f172a",
      dotColor: "#0f172a",
      shadow: "rgba(15, 23, 42, 0.3)",
    },
    emerald: {
      name: "Emerald",
      primary: "#059669",
      secondary: "#047857",
      accentBg: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)",
      border: "#6ee7b7",
      headerGradient: "linear-gradient(135deg, #059669 0%, #0d9488 100%)",
      badgeBg: "#d1fae5",
      badgeColor: "#059669",
      dotColor: "#059669",
      shadow: "rgba(5, 150, 105, 0.3)",
    },
  };

  const currentTheme = themeStyles[theme];

  // High-res QR code URL (SVG vector for ultra-crisp print quality)
  const qrSvgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(
    customerUrl
  )}&margin=10&format=svg`;

  // Fallback PNG URL in case SVG fails
  const qrPngUrl = `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(
    customerUrl
  )}&margin=10`;

  const handlePrint = () => {
    window.print();
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(customerUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownloadQrPng = async () => {
    try {
      const response = await fetch(qrPngUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${(slug || name || "counter").toLowerCase().replace(/[^a-z0-9]/g, "-")}-qr.png`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(qrPngUrl, "_blank");
    }
  };

  const handleDownloadHtml = () => {
    const standeeEl = document.getElementById("printable-standee-sheet");
    if (!standeeEl) return;

    const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${name} - Counter Standee</title>
  <style>
    @page { size: ${size === "A4" ? "A4" : "A5"} portrait; margin: 8mm; }
    body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; justify-content: center; background: #f8fafc; }
    .standee-container { width: 100%; max-width: ${size === "A4" ? "680px" : "480px"}; }
  </style>
</head>
<body>
  <div class="standee-container">
    ${standeeEl.outerHTML}
  </div>
</body>
</html>`;

    const blob = new Blob([fullHtml], { type: "text/html" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = `${(slug || name || "counter").toLowerCase().replace(/[^a-z0-9]/g, "-")}-standee-${size.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const taglines = [
    "Zero Waiting Time • High-Speed Xerox & Digital Prints",
    "Scan & Upload from Phone • Instant Counter Pickup",
    "Skip the Queue • Fast Document & Color Printing",
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(8px)",
        padding: "16px",
      }}
      onClick={onClose}
    >
      {/* Isolated Print Stylesheet */}
      <style>{`
        @media print {
          @page {
            size: ${size === "A4" ? "A4" : "A5"} portrait;
            margin: 0;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          body * {
            visibility: hidden !important;
          }
          #printable-standee-sheet,
          #printable-standee-sheet * {
            visibility: visible !important;
          }
          #printable-standee-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            height: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 28px !important;
            border: 2px solid #0f172a !important;
            box-shadow: none !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
            z-index: 9999999 !important;
          }
          .pf-standee-modal-shell {
            display: none !important;
          }
        }
        @media (max-width: 860px) {
          .pf-standee-body-grid {
            flex-direction: column !important;
          }
          .pf-standee-sidebar {
            width: 100% !important;
            max-height: 280px !important;
            border-right: none !important;
            border-bottom: 1px solid #e2e8f0 !important;
          }
        }
      `}</style>

      {/* Main Studio Modal Window */}
      <div
        className="pf-animate-in pf-standee-modal-shell"
        style={{
          width: "100%",
          maxWidth: "1160px",
          height: "92vh",
          maxHeight: "860px",
          backgroundColor: "#ffffff",
          borderRadius: "24px",
          boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.35)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div
          style={{
            padding: "16px 24px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#ffffff",
            flexShrink: 0,
            gap: 16,
          }}
        >
          {/* Header Title with Badge */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: "12px",
                background: currentTheme.headerGradient,
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: `0 6px 16px ${currentTheme.shadow}`,
                flexShrink: 0,
              }}
            >
              <QrCode size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17, color: "#0f172a", letterSpacing: "-0.01em" }}>
                Counter Standee Studio
              </div>
              <div style={{ fontSize: 12, color: "#64748b", marginTop: 1 }}>
                Generate high-resolution printable acrylic stands & wall posters for walk-in customers
              </div>
            </div>
          </div>

          {/* Quick Header Actions */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {/* Copy Customer Link */}
            <button
              onClick={handleCopyLink}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
                background: copiedLink ? "#ecfdf5" : "#ffffff",
                color: copiedLink ? "#059669" : "#475569",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Copy customer ordering portal URL"
            >
              {copiedLink ? <Check size={14} color="#059669" /> : <Copy size={14} />}
              <span>{copiedLink ? "Link Copied!" : "Copy Link"}</span>
            </button>

            {/* Download QR PNG */}
            <button
              onClick={handleDownloadQrPng}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
                background: "#ffffff",
                color: "#475569",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Download high-resolution QR image (PNG)"
            >
              <ImageIcon size={14} />
              <span>QR Image</span>
            </button>

            {/* Save HTML */}
            <button
              onClick={handleDownloadHtml}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
                background: "#ffffff",
                color: "#475569",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Save standee as standalone HTML poster"
            >
              <Download size={14} />
              <span>Save File</span>
            </button>

            {/* Primary Print Button */}
            <button
              onClick={handlePrint}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 18px",
                borderRadius: "10px",
                background: currentTheme.headerGradient,
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 800,
                border: "none",
                cursor: "pointer",
                boxShadow: `0 4px 14px ${currentTheme.shadow}`,
                transition: "transform 0.15s ease",
              }}
            >
              <Printer size={16} />
              <span>Print {size} Standee</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              style={{
                width: 36,
                height: 36,
                borderRadius: "10px",
                background: "#f1f5f9",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748b",
                cursor: "pointer",
                transition: "background 0.15s ease",
              }}
              title="Close window"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Studio Body: Two Columns */}
        <div className="pf-standee-body-grid" style={{ display: "flex", flex: 1, minHeight: 0 }}>
          {/* LEFT COLUMN: Controls Sidebar */}
          <div
            className="pf-standee-sidebar"
            style={{
              width: "350px",
              flexShrink: 0,
              backgroundColor: "#f8fafc",
              borderRight: "1px solid #e2e8f0",
              overflowY: "auto",
              padding: "20px 22px",
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            {/* 1. Accent Palette */}
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Palette size={13} color="#64748b" />
                <span>Color Accent</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["sapphire", "indigo", "onyx", "emerald"] as StandeeTheme[]).map((t) => {
                  const item = themeStyles[t];
                  const isSelected = theme === t;
                  return (
                    <button
                      key={t}
                      onClick={() => setTheme(t)}
                      style={{
                        padding: "8px 10px",
                        borderRadius: "10px",
                        border: isSelected ? `2px solid ${item.primary}` : "1px solid #e2e8f0",
                        background: isSelected ? "#ffffff" : "#ffffff",
                        boxShadow: isSelected ? `0 2px 8px ${item.shadow}` : "none",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: "50%",
                          background: item.primary,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: isSelected ? 800 : 600,
                          color: isSelected ? "#0f172a" : "#475569",
                        }}
                      >
                        {item.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Standee Format / Size */}
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Layers size={13} color="#64748b" />
                <span>Print Dimensions</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["A4", "A5"] as StandeeSize[]).map((s) => {
                  const isSelected = size === s;
                  return (
                    <button
                      key={s}
                      onClick={() => setSize(s)}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: isSelected ? `2px solid ${currentTheme.primary}` : "1px solid #e2e8f0",
                        background: isSelected ? currentTheme.badgeBg : "#ffffff",
                        cursor: "pointer",
                        textAlign: "left",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 800,
                          color: isSelected ? currentTheme.primary : "#0f172a",
                        }}
                      >
                        {s} {s === "A4" ? "Poster" : "Stand"}
                      </div>
                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        {s === "A4" ? "210 × 297 mm (Full Sheet)" : "148 × 210 mm (Desk T-Stand)"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Call to Action Tagline */}
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: 8,
                }}
              >
                Headline Tagline
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
                {taglines.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTagline(t)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: "8px",
                      border: tagline === t ? `1.5px solid ${currentTheme.primary}` : "1px solid #e2e8f0",
                      background: tagline === t ? "#ffffff" : "#ffffff",
                      fontSize: 11,
                      color: tagline === t ? currentTheme.primary : "#475569",
                      fontWeight: tagline === t ? 700 : 500,
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Custom tagline..."
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: "8px",
                  border: "1px solid #e2e8f0",
                  fontSize: 12,
                  background: "#ffffff",
                  outline: "none",
                }}
              />
            </div>

            {/* 4. Collapsible Shop Details Editor */}
            <div
              style={{
                borderRadius: "12px",
                border: "1px solid #e2e8f0",
                background: "#ffffff",
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                onClick={() => setShowEditDetails(!showEditDetails)}
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  background: "transparent",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#0f172a",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Settings2 size={15} color="#64748b" />
                  <span>Customize Shop Details</span>
                </div>
                {showEditDetails ? <ChevronUp size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
              </button>

              {showEditDetails && (
                <div style={{ padding: "0 14px 14px 14px", borderTop: "1px solid #f1f5f9", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 11, color: "#94a3b8", paddingTop: 8 }}>
                    Values are synced from Settings. Edit below to override standee text:
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Shop Display Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: 12 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Store Slug (?store={slug})
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(slugify(e.target.value))}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: 12, fontFamily: "monospace" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Counter UPI ID
                    </label>
                    <input
                      type="text"
                      value={upi}
                      onChange={(e) => setUpi(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: 12 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Counter Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: 12 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Phone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: 12 }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 5. Helpful Printing Guide Card */}
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "12px",
                background: "#f1f5f9",
                border: "1px solid #e2e8f0",
                fontSize: 11,
                color: "#64748b",
                lineHeight: 1.45,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Info size={16} color="#0284c7" style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong style={{ color: "#0f172a" }}>Display Pro-Tip:</strong> Print on 250+ GSM cardstock or slide into an A5 acrylic counter T-stand. Walk-in customers can scan and upload files in 5 seconds.
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Live Canvas Preview Area */}
          <div
            style={{
              flex: 1,
              backgroundColor: "#f1f5f9",
              backgroundRepeat: "repeat",
              overflowY: "auto",
              padding: "28px 24px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "flex-start",
            }}
          >
            {/* Canvas Format Badge */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "4px 14px",
                borderRadius: "100px",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                fontSize: 11,
                fontWeight: 700,
                color: "#64748b",
                marginBottom: 20,
                boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
              }}
            >
              <span>{size === "A4" ? "A4 Portrait (210 × 297 mm)" : "A5 Counter T-Stand (148 × 210 mm)"}</span>
              <span style={{ color: "#cbd5e1" }}>•</span>
              <span style={{ color: "#16a34a" }}>High-DPI Vector Print Ready</span>
            </div>

            {/* THE PRINTABLE STANDEE SHEET */}
            <div
              id="printable-standee-sheet"
              style={{
                width: "100%",
                maxWidth: size === "A4" ? "620px" : "480px",
                backgroundColor: "#ffffff",
                borderRadius: "20px",
                padding: size === "A4" ? "36px 36px" : "26px 24px",
                border: `2px solid ${currentTheme.border}`,
                boxShadow: "0 20px 40px -15px rgba(15, 23, 42, 0.15), 0 0 0 1px rgba(0, 0, 0, 0.04)",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                boxSizing: "border-box",
                transition: "all 0.2s ease",
              }}
            >
              {/* Top Brand Pill Banner */}
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 16px",
                    borderRadius: "100px",
                    background: currentTheme.badgeBg,
                    color: currentTheme.badgeColor,
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    marginBottom: 12,
                  }}
                >
                  <Sparkles size={13} />
                  <span>SELF-SERVICE PRINT & XEROX PORTAL</span>
                </div>

                {/* Shop Business Name */}
                <h1
                  style={{
                    fontSize: size === "A4" ? 28 : 22,
                    fontWeight: 900,
                    color: "#0f172a",
                    lineHeight: 1.15,
                    margin: "0 0 6px 0",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {name}
                </h1>

                {/* Tagline / Subtitle */}
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: currentTheme.primary,
                    margin: "0 0 10px 0",
                  }}
                >
                  {tagline}
                </p>

                {/* Shop Location & Support Badges */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    fontSize: 11,
                    color: "#64748b",
                    marginBottom: 16,
                  }}
                >
                  {address && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <MapPin size={12} color="#94a3b8" />
                      <span>{address}</span>
                    </span>
                  )}
                  {phone && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Phone size={12} color="#94a3b8" />
                      <span>{phone}</span>
                    </span>
                  )}
                </div>

                {/* Attention Banner */}
                <div
                  style={{
                    background: currentTheme.headerGradient,
                    color: "#ffffff",
                    padding: "9px 16px",
                    borderRadius: "12px",
                    marginBottom: 18,
                    boxShadow: `0 4px 12px ${currentTheme.shadow}`,
                  }}
                >
                  <div style={{ fontSize: size === "A4" ? 16 : 14, fontWeight: 900, letterSpacing: "0.02em" }}>
                    ⚡ SKIP THE COUNTER QUEUE
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.94, fontWeight: 500, marginTop: 2 }}>
                    Upload documents from your phone • Pick up prints instantly
                  </div>
                </div>
              </div>

              {/* Central High-Contrast QR Code Card */}
              <div
                style={{
                  width: size === "A4" ? 230 : 185,
                  height: size === "A4" ? 230 : 185,
                  margin: "0 auto 14px auto",
                  backgroundColor: "#ffffff",
                  padding: 10,
                  borderRadius: "16px",
                  border: "2px solid #0f172a",
                  boxShadow: "0 8px 24px rgba(0, 0, 0, 0.08)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                }}
              >
                <img
                  src={qrSvgUrl}
                  alt={`QR code for ${name}`}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    imageRendering: "pixelated",
                  }}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = qrPngUrl;
                  }}
                />
              </div>

              {/* Direct Link Below QR Code */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 3 }}>
                  OR VISIT IN PHONE BROWSER:
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 12px",
                    background: "#f1f5f9",
                    borderRadius: "8px",
                    fontSize: 11,
                    fontFamily: "monospace",
                    color: "#0f172a",
                    fontWeight: 700,
                    wordBreak: "break-all",
                  }}
                >
                  <span>{customerUrl}</span>
                </div>
              </div>

              {/* 3 Step-by-Step Instructions */}
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "6px 14px",
                    borderRadius: "8px",
                    background: currentTheme.badgeBg,
                    color: currentTheme.badgeColor,
                    fontSize: 11,
                    fontWeight: 900,
                    letterSpacing: "0.02em",
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span>1. Scan QR</span>
                  <ArrowRight size={12} />
                  <span>2. Upload Files</span>
                  <ArrowRight size={12} />
                  <span>3. Collect Prints at Counter</span>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 8,
                    textAlign: "center",
                  }}
                >
                  {/* Step 1 */}
                  <div
                    style={{
                      padding: "10px 8px",
                      borderRadius: "10px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: currentTheme.primary,
                        color: "white",
                        fontSize: 12,
                        fontWeight: 900,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 6px auto",
                      }}
                    >
                      1
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a", marginBottom: 2 }}>
                      Scan QR
                    </div>
                    <div style={{ fontSize: 10, color: "#64748b", lineHeight: 1.3 }}>
                      Phone Camera / Lens
                    </div>
                  </div>

                  {/* Step 2 */}
                  <div
                    style={{
                      padding: "10px 8px",
                      borderRadius: "10px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: currentTheme.primary,
                        color: "white",
                        fontSize: 12,
                        fontWeight: 900,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 6px auto",
                      }}
                    >
                      2
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a", marginBottom: 2 }}>
                      Upload Files
                    </div>
                    <div style={{ fontSize: 10, color: "#64748b", lineHeight: 1.3 }}>
                      PDF, Docs, Photos
                    </div>
                  </div>

                  {/* Step 3 */}
                  <div
                    style={{
                      padding: "10px 8px",
                      borderRadius: "10px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: currentTheme.primary,
                        color: "white",
                        fontSize: 12,
                        fontWeight: 900,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        margin: "0 auto 6px auto",
                      }}
                    >
                      3
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a", marginBottom: 2 }}>
                      Collect at Counter
                    </div>
                    <div style={{ fontSize: 10, color: "#64748b", lineHeight: 1.3 }}>
                      Show 4-digit PIN
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Counter UPI & Payment Box */}
              <div
                style={{
                  padding: "12px 16px",
                  borderRadius: "12px",
                  border: "1.5px dashed #94a3b8",
                  background: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  fontSize: 11,
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800, color: "#0f172a", fontSize: 12 }}>
                    <CreditCard size={15} color={currentTheme.primary} />
                    <span>UPI ID: <code style={{ color: currentTheme.primary, fontFamily: "monospace", fontSize: 12, background: "#e2e8f0", padding: "2px 6px", borderRadius: 4 }}>{upi}</code></span>
                  </div>
                  <div style={{ fontSize: 10, color: "#64748b", marginTop: 2, paddingLeft: 21 }}>
                    GPay • PhonePe • Paytm • BHIM
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#059669", fontWeight: 700, fontSize: 11 }}>
                  <ShieldCheck size={14} />
                  <span>Auto Document Privacy Purge</span>
                </div>
              </div>

              {/* Printable Sheet Footer */}
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 10,
                  borderTop: "1px solid #f1f5f9",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 10,
                  color: "#94a3b8",
                  fontWeight: 600,
                }}
              >
                <span>Powered by PrintFlow Cloud OS</span>
                <span>Supports: PDF, Word, Photos, Xerox</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
