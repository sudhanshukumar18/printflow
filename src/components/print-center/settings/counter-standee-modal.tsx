"use client";

import React, { useState, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Printer,
  QrCode,
  Sparkles,
  Download,
  MapPin,
  Phone,
  CreditCard,
  ShieldCheck,
  Copy,
  Check,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  Settings2,
  Info,
  Maximize2,
  Minimize2,
  Globe,
  Smartphone,
  Upload,
  PackageCheck,
} from "lucide-react";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";
import { slugify, saveShop } from "@/lib/multi-shop";
import { saveShopToDBWithStatus } from "@/lib/db-service";
import { generateQrDataUrl, generateQrSvg } from "@/lib/qr-service";
import { useAuth } from "@/contexts/auth-context";

type StandeeTheme = "sapphire" | "indigo" | "onyx" | "emerald";
type StandeeSize = "A4" | "A5";
type ZoomMode = "fit" | "75" | "100";

interface CounterStandeeModalProps {
  customerUrl: string;
  shopName?: string;
  shopSlug?: string;
  shopAddress?: string;
  shopPhone?: string;
  upiId?: string;
  onClose: () => void;
}

const THEME_CONFIGS: Record<
  StandeeTheme,
  {
    name: string;
    primary: string;
    secondary: string;
    accentSoft: string;
    border: string;
    headerGradient: string;
    badgeBg: string;
    badgeColor: string;
    shadow: string;
    qrDark: string;
  }
> = {
  sapphire: {
    name: "Sapphire",
    primary: "#0284c7",
    secondary: "#0369a1",
    accentSoft: "#f0f9ff",
    border: "#bae6fd",
    headerGradient: "linear-gradient(135deg, #0284c7 0%, #1d4ed8 100%)",
    badgeBg: "#e0f2fe",
    badgeColor: "#0369a1",
    shadow: "rgba(2, 132, 199, 0.28)",
    qrDark: "#0f172a",
  },
  indigo: {
    name: "Indigo",
    primary: "#4f46e5",
    secondary: "#4338ca",
    accentSoft: "#eef2ff",
    border: "#c7d2fe",
    headerGradient: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
    badgeBg: "#e0e7ff",
    badgeColor: "#4338ca",
    shadow: "rgba(79, 70, 229, 0.28)",
    qrDark: "#0f172a",
  },
  onyx: {
    name: "Onyx",
    primary: "#0f172a",
    secondary: "#334155",
    accentSoft: "#f8fafc",
    border: "#cbd5e1",
    headerGradient: "linear-gradient(135deg, #0f172a 0%, #334155 100%)",
    badgeBg: "#f1f5f9",
    badgeColor: "#0f172a",
    shadow: "rgba(15, 23, 42, 0.25)",
    qrDark: "#0f172a",
  },
  emerald: {
    name: "Emerald",
    primary: "#059669",
    secondary: "#047857",
    accentSoft: "#ecfdf5",
    border: "#a7f3d0",
    headerGradient: "linear-gradient(135deg, #059669 0%, #0d9488 100%)",
    badgeBg: "#d1fae5",
    badgeColor: "#047857",
    shadow: "rgba(5, 150, 105, 0.28)",
    qrDark: "#0f172a",
  },
};

const TAGLINE_PRESETS = [
  {
    label: "Speed & Xerox",
    text: "Zero Waiting Time • High-Speed Xerox & Digital Prints",
  },
  {
    label: "Phone Upload",
    text: "Scan & Upload from Phone • Instant Counter Pickup",
  },
  {
    label: "Skip Queue",
    text: "Skip the Queue • Fast Document & Color Printing",
  },
];

const emptySubscribe = () => () => { };

function readSavedShopInfo(): {
  id?: string;
  name?: string;
  slug?: string;
  address?: string;
  phone?: string;
  upiId?: string;
  createdAt?: string;
} {
  if (typeof window === "undefined") return {};
  try {
    const saved = localStorage.getItem("printflow_shop_info");
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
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
  const { user: authUser } = useAuth();
  const [savedShopFeedback, setSavedShopFeedback] = useState<"idle" | "cloud" | "local">("idle");
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // Store details with saved fallbacks
  const [name, setName] = useState(() => {
    if (initialShopName) return initialShopName;
    return readSavedShopInfo().name || DEMO_PRINT_CENTER.name;
  });
  const [slug, setSlug] = useState(() => {
    if (initialShopSlug) return initialShopSlug;
    try {
      const u = new URL(initialCustomerUrl);
      const s = u.searchParams.get("store");
      if (s) return s;
    } catch { }
    const saved = readSavedShopInfo();
    if (saved.slug) return saved.slug;
    if (saved.name && !initialShopName) return slugify(saved.name);
    return slugify(initialShopName || DEMO_PRINT_CENTER.name);
  });
  const [address, setAddress] = useState(() => {
    if (initialShopAddress) return initialShopAddress;
    return readSavedShopInfo().address || DEMO_PRINT_CENTER.address;
  });
  const [phone, setPhone] = useState(() => {
    if (initialShopPhone) return initialShopPhone;
    return readSavedShopInfo().phone || DEMO_PRINT_CENTER.phone;
  });
  const [upi, setUpi] = useState(() => {
    if (initialUpiId) return initialUpiId;
    return readSavedShopInfo().upiId || "quickprint@okhdfcbank";
  });

  // Customization controls
  const [theme, setTheme] = useState<StandeeTheme>("sapphire");
  const [size, setSize] = useState<StandeeSize>("A4");
  const [tagline, setTagline] = useState(TAGLINE_PRESETS[0].text);
  const [showLocation, setShowLocation] = useState(true);
  const [showSteps, setShowSteps] = useState(true);
  const [showUpiBox, setShowUpiBox] = useState(true);
  const [showEditDetails, setShowEditDetails] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Canvas fit/zoom state
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");
  const [fitScale, setFitScale] = useState(0.76);
  const [sheetHeight, setSheetHeight] = useState(760);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  // Lock page scroll & handle Escape key
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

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

  const currentTheme = THEME_CONFIGS[theme];

  // Generate crisp local SVG & PNG QR codes
  const [localQrPng, setLocalQrPng] = useState<string>("");
  const [localQrSvgDataUrl, setLocalQrSvgDataUrl] = useState<string>("");

  useEffect(() => {
    if (!customerUrl) return;
    let active = true;

    generateQrDataUrl(customerUrl, {
      width: 800,
      margin: 1,
      color: { dark: currentTheme.qrDark, light: "#ffffff" },
    }).then((url) => {
      if (active && url) setLocalQrPng(url);
    });

    generateQrSvg(customerUrl, {
      margin: 1,
      color: { dark: currentTheme.qrDark, light: "#ffffff" },
    }).then((svg) => {
      if (active && svg) {
        setLocalQrSvgDataUrl(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
      }
    });

    return () => {
      active = false;
    };
  }, [customerUrl, currentTheme.qrDark]);

  // Compute responsive fit scale so the entire standee sheet is visible without clipping
  useEffect(() => {
    const updateFitScale = () => {
      const canvas = canvasRef.current;
      const sheet = sheetRef.current;
      if (!canvas || !sheet) return;

      const availW = Math.max(280, canvas.clientWidth - 48);
      const availH = Math.max(300, canvas.clientHeight - 112);
      const naturalW = sheet.offsetWidth || (size === "A4" ? 560 : 440);
      const naturalH = sheet.offsetHeight || (size === "A4" ? 760 : 600);
      setSheetHeight(naturalH);

      const scaleW = availW / naturalW;
      const scaleH = availH / naturalH;
      const computed = Math.min(1, Math.max(0.45, Math.min(scaleW, scaleH)));
      setFitScale(Number(computed.toFixed(3)));
    };

    updateFitScale();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateFitScale) : null;
    if (ro && canvasRef.current) ro.observe(canvasRef.current);
    if (ro && sheetRef.current) ro.observe(sheetRef.current);
    window.addEventListener("resize", updateFitScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateFitScale);
    };
  }, [size, showLocation, showSteps, showUpiBox, tagline, name, address, phone, upi]);

  const activeScale = zoomMode === "fit" ? fitScale : zoomMode === "75" ? 0.75 : 1;

  const qrDisplaySrc =
    localQrSvgDataUrl ||
    localQrPng ||
    `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(customerUrl)}&margin=10`;

  const handlePrint = () => {
    window.print();
  };

  const persistStandeeShopDetails = async () => {
    try {
      const saved = readSavedShopInfo();
      const cleanSlug = slugify(slug || name) || "quickprint";
      const shopId = authUser?.printCenterId || saved.id || "center_001";
      const updatedInfo = {
        ...saved,
        id: shopId,
        name: name.trim() || DEMO_PRINT_CENTER.name,
        slug: cleanSlug,
        address: address.trim() || DEMO_PRINT_CENTER.address,
        phone: phone.trim() || DEMO_PRINT_CENTER.phone,
        upiId: upi.trim() || "quickprint@okhdfcbank",
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem("printflow_shop_info", JSON.stringify(updatedInfo));
      const shopRecord = {
        id: shopId,
        ownerId: authUser?.id || "owner_admin",
        name: updatedInfo.name,
        slug: cleanSlug,
        address: updatedInfo.address,
        phone: updatedInfo.phone,
        upiId: updatedInfo.upiId,
        status: "ACTIVE" as const,
        createdAt: saved.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      saveShop(shopRecord);
      const res = await saveShopToDBWithStatus(shopRecord).catch(() => ({
        shop: shopRecord,
        cloudPersisted: false,
      }));
      setSavedShopFeedback(res.cloudPersisted ? "cloud" : "local");
      setTimeout(() => setSavedShopFeedback("idle"), 2500);
    } catch {}
  };

  const handleCopyLink = () => {
    void persistStandeeShopDetails();
    navigator.clipboard.writeText(customerUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownloadQrPng = async () => {
    const fileName = `${(slug || name || "counter").toLowerCase().replace(/[^a-z0-9]/g, "-")}-qr.png`;
    try {
      if (localQrPng) {
        const a = document.createElement("a");
        a.href = localQrPng;
        a.download = fileName;
        a.click();
        return;
      }
      const fallbackUrl = `https://api.qrserver.com/v1/create-qr-code/?size=800x800&data=${encodeURIComponent(
        customerUrl
      )}&margin=10`;
      const response = await fetch(fallbackUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(qrDisplaySrc, "_blank");
    }
  };

  const handleDownloadHtml = () => {
    const standeeEl = document.getElementById("printable-standee-sheet");
    if (!standeeEl) return;

    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${name} - Counter Standee (${size})</title>
  <style>
    @page { size: ${size} portrait; margin: 8mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      display: flex;
      justify-content: center;
      background: #f8fafc;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .standee-wrap { width: 100%; max-width: ${size === "A4" ? "620px" : "460px"}; }
    @media print {
      body { padding: 0; background: #ffffff; }
      .standee-wrap { max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="standee-wrap">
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

  if (!isClient) return null;

  const sheetNaturalWidth = size === "A4" ? 560 : 440;
  const sheetNaturalMinHeight = size === "A4" ? 760 : 600;

  const modalContent = (
    <div
      id="pf-standee-portal"
      className="pf-standee-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        padding: "18px",
      }}
      onClick={onClose}
    >
      <style>{`
        .pf-standee-canvas-bg {
          background-color: #eef2f6;
          background-image: radial-gradient(#cbd5e1 1.15px, transparent 1.15px);
          background-size: 18px 18px;
        }
        .pf-standee-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          border-radius: 10px;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .pf-standee-btn-secondary {
          padding: 8px 13px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #334155;
        }
        .pf-standee-btn-secondary:hover {
          background: #f8fafc;
          border-color: #cbd5e1;
          color: #0f172a;
        }
        .pf-standee-input {
          width: 100%;
          padding: 8px 11px;
          border-radius: 9px;
          border: 1px solid #dbe2ea;
          font-size: 12.5px;
          color: #0f172a;
          background: #ffffff;
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
          box-sizing: border-box;
        }
        .pf-standee-input:focus {
          border-color: ${currentTheme.primary};
          box-shadow: 0 0 0 3px ${currentTheme.badgeBg};
        }
        @media (max-width: 920px) {
          .pf-standee-body-grid {
            flex-direction: column !important;
          }
          .pf-standee-sidebar {
            width: 100% !important;
            max-height: 270px !important;
            border-right: none !important;
            border-bottom: 1px solid #e2e8f0 !important;
          }
          .pf-standee-header-actions .pf-standee-hide-sm {
            display: none !important;
          }
        }
        @media print {
          @page {
            size: ${size} portrait;
            margin: 8mm;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          body > *:not(#pf-standee-portal) {
            display: none !important;
          }
          .pf-standee-no-print {
            display: none !important;
          }
          .pf-standee-backdrop,
          .pf-standee-modal-shell,
          .pf-standee-body-grid,
          .pf-standee-canvas-bg,
          .pf-standee-zoom-stage,
          .pf-standee-scale-inner {
            position: static !important;
            inset: auto !important;
            display: block !important;
            width: 100% !important;
            height: auto !important;
            max-width: none !important;
            max-height: none !important;
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
            background-image: none !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            transform: none !important;
            backdrop-filter: none !important;
          }
          #printable-standee-sheet {
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Main Studio Modal Window */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Counter Standee Studio"
        className="pf-animate-in pf-standee-modal-shell"
        style={{
          width: "100%",
          maxWidth: "1180px",
          height: "92vh",
          maxHeight: "860px",
          backgroundColor: "#ffffff",
          borderRadius: "22px",
          border: "1px solid rgba(255, 255, 255, 0.25)",
          boxShadow: "0 30px 70px -15px rgba(15, 23, 42, 0.45)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Bar */}
        <div
          className="pf-standee-no-print"
          style={{
            padding: "14px 22px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#ffffff",
            flexShrink: 0,
            gap: 14,
          }}
        >
          {/* Title & Live Status */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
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
              <QrCode size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: 16,
                    color: "#0f172a",
                    letterSpacing: "-0.015em",
                  }}
                >
                  Counter Standee Studio
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: currentTheme.badgeBg,
                    color: currentTheme.badgeColor,
                  }}
                >
                  {size} • {currentTheme.name}
                </span>
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "#64748b",
                  marginTop: 1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                Print-ready QR counter poster &amp; desk T-stand for walk-in customers
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div
            className="pf-standee-header-actions"
            style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}
          >
            <button
              type="button"
              onClick={handleCopyLink}
              className="pf-standee-btn pf-standee-btn-secondary"
              style={{
                background: copiedLink ? "#ecfdf5" : undefined,
                borderColor: copiedLink ? "#86efac" : undefined,
                color: copiedLink ? "#047857" : undefined,
              }}
              title="Copy customer ordering portal URL"
            >
              {copiedLink ? <Check size={14} color="#059669" /> : <Copy size={14} />}
              <span className="pf-standee-hide-sm">{copiedLink ? "Copied!" : "Copy Link"}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadQrPng}
              className="pf-standee-btn pf-standee-btn-secondary"
              title="Download high-resolution QR PNG"
            >
              <ImageIcon size={14} />
              <span className="pf-standee-hide-sm">QR PNG</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="pf-standee-btn pf-standee-btn-secondary"
              title="Save standee as standalone HTML file"
            >
              <Download size={14} />
              <span className="pf-standee-hide-sm">Save HTML</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="pf-standee-btn"
              style={{
                padding: "9px 16px",
                background: currentTheme.headerGradient,
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 700,
                border: "none",
                boxShadow: `0 4px 14px ${currentTheme.shadow}`,
              }}
            >
              <Printer size={15} />
              <span>Print {size}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Counter Standee Studio"
              style={{
                width: 36,
                height: 36,
                borderRadius: "10px",
                background: "#f1f5f9",
                border: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#475569",
                cursor: "pointer",
                marginLeft: 2,
              }}
              title="Close (Esc)"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Studio Body */}
        <div className="pf-standee-body-grid" style={{ display: "flex", flex: 1, minHeight: 0 }}>
          {/* LEFT SIDEBAR: Controls */}
          <div
            className="pf-standee-sidebar pf-standee-no-print"
            style={{
              width: "340px",
              flexShrink: 0,
              backgroundColor: "#f8fafc",
              borderRight: "1px solid #e2e8f0",
              overflowY: "auto",
              padding: "18px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            {/* 1. Color Accent */}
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
                Color Accent
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["sapphire", "indigo", "onyx", "emerald"] as StandeeTheme[]).map((t) => {
                  const item = THEME_CONFIGS[t];
                  const isSelected = theme === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTheme(t)}
                      style={{
                        padding: "9px 11px",
                        borderRadius: "11px",
                        border: isSelected ? `2px solid ${item.primary}` : "1px solid #e2e8f0",
                        background: "#ffffff",
                        boxShadow: isSelected ? `0 3px 10px ${item.shadow}` : "0 1px 2px rgba(0,0,0,0.02)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: "50%",
                            background: item.headerGradient,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: isSelected ? 700 : 600,
                            color: isSelected ? "#0f172a" : "#475569",
                          }}
                        >
                          {item.name}
                        </span>
                      </span>
                      {isSelected && <Check size={13} color={item.primary} strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Print Dimensions */}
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
                Print Dimensions
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["A4", "A5"] as StandeeSize[]).map((s) => {
                  const isSelected = size === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSize(s)}
                      style={{
                        padding: "10px 11px",
                        borderRadius: "11px",
                        border: isSelected ? `2px solid ${currentTheme.primary}` : "1px solid #e2e8f0",
                        background: isSelected ? currentTheme.accentSoft : "#ffffff",
                        cursor: "pointer",
                        textAlign: "left",
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div
                        style={{
                          width: s === "A4" ? 20 : 16,
                          height: s === "A4" ? 28 : 22,
                          borderRadius: 3,
                          border: `1.5px solid ${isSelected ? currentTheme.primary : "#94a3b8"}`,
                          background: "#ffffff",
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            color: isSelected ? currentTheme.primary : "#0f172a",
                          }}
                        >
                          {s} {s === "A4" ? "Poster" : "Stand"}
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 1 }}>
                          {s === "A4" ? "210 × 297 mm" : "148 × 210 mm"}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Headline Tagline */}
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
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {TAGLINE_PRESETS.map((preset) => {
                  const active = tagline === preset.text;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setTagline(preset.text)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "999px",
                        border: active ? `1.5px solid ${currentTheme.primary}` : "1px solid #e2e8f0",
                        background: active ? currentTheme.accentSoft : "#ffffff",
                        fontSize: 11.5,
                        color: active ? currentTheme.primary : "#475569",
                        fontWeight: active ? 700 : 600,
                        cursor: "pointer",
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Write a custom tagline..."
                className="pf-standee-input"
              />
            </div>

            {/* 4. Poster Sections */}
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
                Visible Sections
              </div>
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  padding: "6px 12px",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {[
                  { label: "Address & Phone", checked: showLocation, toggle: () => setShowLocation((v) => !v) },
                  { label: "3-Step Upload Guide", checked: showSteps, toggle: () => setShowSteps((v) => !v) },
                  { label: "Counter UPI Box", checked: showUpiBox, toggle: () => setShowUpiBox((v) => !v) },
                ].map((opt, idx) => (
                  <label
                    key={opt.label}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 0",
                      borderTop: idx > 0 ? "1px solid #f1f5f9" : "none",
                      cursor: "pointer",
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#334155",
                    }}
                  >
                    <span>{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={opt.toggle}
                      style={{ accentColor: currentTheme.primary, width: 15, height: 15, cursor: "pointer" }}
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* 5. Collapsible Shop Details Editor */}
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
                  padding: "11px 13px",
                  background: "transparent",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: "#0f172a",
                }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Settings2 size={15} color="#64748b" />
                  <span>Customize Shop Details</span>
                </span>
                {showEditDetails ? <ChevronUp size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
              </button>

              {showEditDetails && (
                <div
                  style={{
                    padding: "10px 13px 13px 13px",
                    borderTop: "1px solid #f1f5f9",
                    display: "flex",
                    flexDirection: "column",
                    gap: 9,
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Shop Display Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="pf-standee-input"
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Store Slug (?store={slug || "quickprint"})
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(slugify(e.target.value))}
                      className="pf-standee-input"
                      style={{ fontFamily: "monospace" }}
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
                      className="pf-standee-input"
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
                      className="pf-standee-input"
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
                      className="pf-standee-input"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={persistStandeeShopDetails}
                    style={{
                      marginTop: 4,
                      padding: "8px 12px",
                      borderRadius: 9,
                      border: "none",
                      background:
                        savedShopFeedback === "cloud"
                          ? "#059669"
                          : savedShopFeedback === "local"
                            ? "#d97706"
                            : currentTheme.primary,
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {savedShopFeedback === "cloud"
                      ? "Saved & Synced to Cloud!"
                      : savedShopFeedback === "local"
                        ? "Saved Locally (Needs Vercel Cloud Keys)"
                        : "Save Store Link & Info"}
                  </button>
                </div>
              )}
            </div>

            {/* 6. Printing Pro-Tip */}
            <div
              style={{
                padding: "11px 13px",
                borderRadius: "11px",
                background: currentTheme.accentSoft,
                border: `1px solid ${currentTheme.border}`,
                fontSize: 11.5,
                color: "#475569",
                lineHeight: 1.45,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Info size={15} color={currentTheme.primary} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong style={{ color: "#0f172a" }}>Print Tip:</strong> Use 250+ GSM matte cardstock or laminate for an A5 acrylic desk T-stand.
              </div>
            </div>
          </div>

          {/* RIGHT CANVAS: Live Preview Stage */}
          <div
            ref={canvasRef}
            className="pf-standee-canvas-bg"
            style={{
              flex: 1,
              overflow: "auto",
              padding: "18px 24px 28px 24px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              position: "relative",
            }}
          >
            {/* Floating Canvas Toolbar */}
            <div
              className="pf-standee-no-print"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "6px 12px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.92)",
                backdropFilter: "blur(8px)",
                border: "1px solid #e2e8f0",
                boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)",
                marginBottom: 16,
                flexShrink: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
                <span>{size === "A4" ? "A4 Portrait (210 × 297 mm)" : "A5 Counter T-Stand (148 × 210 mm)"}</span>
                <span style={{ color: "#cbd5e1" }}>•</span>
                <span style={{ color: "#059669" }}>Vector Print Ready</span>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 3,
                  background: "#f1f5f9",
                  padding: 3,
                  borderRadius: 999,
                }}
              >
                {(
                  [
                    { id: "fit", label: "Fit" },
                    { id: "75", label: "75%" },
                    { id: "100", label: "100%" },
                  ] as { id: ZoomMode; label: string }[]
                ).map((z) => {
                  const active = zoomMode === z.id;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => setZoomMode(z.id)}
                      style={{
                        padding: "3px 9px",
                        borderRadius: 999,
                        border: "none",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        background: active ? "#ffffff" : "transparent",
                        color: active ? "#0f172a" : "#64748b",
                        boxShadow: active ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                      }}
                    >
                      {z.label}
                    </button>
                  );
                })}
                <span style={{ fontSize: 10.5, color: "#94a3b8", padding: "0 6px 0 3px", fontWeight: 600 }}>
                  {zoomMode === "fit" ? (
                    <Minimize2 size={11} style={{ display: "inline", verticalAlign: "-1px" }} />
                  ) : (
                    <Maximize2 size={11} style={{ display: "inline", verticalAlign: "-1px" }} />
                  )}
                </span>
              </div>
            </div>

            {/* Scaled Stage Wrapper */}
            <div
              className="pf-standee-zoom-stage"
              style={{
                width: sheetNaturalWidth * activeScale,
                height: sheetHeight * activeScale,
                position: "relative",
                flexShrink: 0,
                transition: "width 0.18s ease, height 0.18s ease",
              }}
            >
              <div
                className="pf-standee-scale-inner"
                style={{
                  width: `${sheetNaturalWidth}px`,
                  transform: `scale(${activeScale})`,
                  transformOrigin: "top left",
                  transition: "transform 0.18s ease",
                }}
              >
                {/* THE PRINTABLE STANDEE SHEET */}
                <div
                  ref={sheetRef}
                  id="printable-standee-sheet"
                  style={{
                    width: `${sheetNaturalWidth}px`,
                    minHeight: `${sheetNaturalMinHeight}px`,
                    backgroundColor: "#ffffff",
                    borderRadius: "22px",
                    overflow: "hidden",
                    border: `1.5px solid ${currentTheme.border}`,
                    boxShadow: "0 24px 50px -12px rgba(15, 23, 42, 0.18), 0 0 0 1px rgba(15, 23, 42, 0.03)",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    boxSizing: "border-box",
                  }}
                >
                  {/* Top Colored Header Strip */}
                  <div
                    style={{
                      height: 8,
                      width: "100%",
                      background: currentTheme.headerGradient,
                      flexShrink: 0,
                    }}
                  />

                  {/* Main Sheet Body */}
                  <div
                    style={{
                      flex: 1,
                      padding: size === "A4" ? "26px 32px 22px 32px" : "20px 22px 16px 22px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: size === "A4" ? 16 : 12,
                    }}
                  >
                    {/* 1. Shop Identity Header */}
                    <div>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "4px 13px",
                          borderRadius: "999px",
                          background: currentTheme.badgeBg,
                          color: currentTheme.badgeColor,
                          fontSize: 10.5,
                          fontWeight: 800,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          marginBottom: 10,
                        }}
                      >
                        <Sparkles size={12} />
                        <span>Self-Service Print &amp; Xerox</span>
                      </div>

                      <h1
                        style={{
                          fontSize: size === "A4" ? 30 : 24,
                          fontWeight: 900,
                          color: "#0f172a",
                          lineHeight: 1.1,
                          margin: "0 0 6px 0",
                          letterSpacing: "-0.025em",
                        }}
                      >
                        {name}
                      </h1>

                      {tagline && (
                        <p
                          style={{
                            fontSize: size === "A4" ? 12.5 : 11.5,
                            fontWeight: 600,
                            color: currentTheme.primary,
                            margin: 0,
                            lineHeight: 1.35,
                          }}
                        >
                          {tagline}
                        </p>
                      )}

                      {showLocation && (address || phone) && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 12,
                            flexWrap: "wrap",
                            fontSize: 11,
                            color: "#64748b",
                            marginTop: 8,
                          }}
                        >
                          {address && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <MapPin size={11.5} color="#94a3b8" />
                              <span>{address}</span>
                            </span>
                          )}
                          {phone && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <Phone size={11.5} color="#94a3b8" />
                              <span>{phone}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. Hero CTA Banner */}
                    <div
                      style={{
                        background: currentTheme.headerGradient,
                        color: "#ffffff",
                        padding: size === "A4" ? "11px 18px" : "9px 14px",
                        borderRadius: "14px",
                        boxShadow: `0 6px 18px ${currentTheme.shadow}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: size === "A4" ? 15.5 : 13.5,
                          fontWeight: 900,
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                        }}
                      >
                        Scan to Print • Skip the Counter Queue
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.92, fontWeight: 500, marginTop: 2 }}>
                        Upload PDFs, Docs &amp; Photos from your phone in 5 seconds
                      </div>
                    </div>

                    {/* 3. QR Code Centerpiece with Scanner Viewfinder Frame */}
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                      <div
                        style={{
                          position: "relative",
                          padding: size === "A4" ? 14 : 11,
                          borderRadius: "20px",
                          background: currentTheme.accentSoft,
                          border: `1.5px solid ${currentTheme.border}`,
                        }}
                      >
                        {/* Scanner Corner Brackets */}
                        {[
                          { top: 7, left: 7, borderTop: `3px solid ${currentTheme.primary}`, borderLeft: `3px solid ${currentTheme.primary}`, borderTopLeftRadius: 8 },
                          { top: 7, right: 7, borderTop: `3px solid ${currentTheme.primary}`, borderRight: `3px solid ${currentTheme.primary}`, borderTopRightRadius: 8 },
                          { bottom: 7, left: 7, borderBottom: `3px solid ${currentTheme.primary}`, borderLeft: `3px solid ${currentTheme.primary}`, borderBottomLeftRadius: 8 },
                          { bottom: 7, right: 7, borderBottom: `3px solid ${currentTheme.primary}`, borderRight: `3px solid ${currentTheme.primary}`, borderBottomRightRadius: 8 },
                        ].map((corner, idx) => (
                          <div
                            key={idx}
                            style={{
                              position: "absolute",
                              width: 18,
                              height: 18,
                              pointerEvents: "none",
                              ...corner,
                            }}
                          />
                        ))}

                        <div
                          style={{
                            width: size === "A4" ? 210 : 168,
                            height: size === "A4" ? 210 : 168,
                            backgroundColor: "#ffffff",
                            padding: 10,
                            borderRadius: "12px",
                            boxShadow: "0 8px 20px rgba(15, 23, 42, 0.08)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <img
                            src={qrDisplaySrc}
                            alt={`QR code for ${name}`}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "contain",
                              display: "block",
                            }}
                          />
                        </div>
                      </div>

                      {/* Direct Browser URL Pill */}
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "5px 12px",
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          borderRadius: "999px",
                          fontSize: 11,
                          color: "#334155",
                          fontWeight: 600,
                          maxWidth: "100%",
                        }}
                      >
                        <Globe size={12} color={currentTheme.primary} style={{ flexShrink: 0 }} />
                        <span
                          style={{
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            fontWeight: 700,
                            color: "#0f172a",
                            wordBreak: "break-all",
                          }}
                        >
                          {customerUrl}
                        </span>
                      </div>
                    </div>

                    {/* 4. Clean 3-Step Horizontal Flow */}
                    {showSteps && (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(3, 1fr)",
                          gap: 8,
                          textAlign: "center",
                        }}
                      >
                        {[
                          {
                            num: "1",
                            icon: Smartphone,
                            title: "Scan QR",
                            desc: "Phone Camera / Lens",
                          },
                          {
                            num: "2",
                            icon: Upload,
                            title: "Upload Files",
                            desc: "PDF, Docs, Photos",
                          },
                          {
                            num: "3",
                            icon: PackageCheck,
                            title: "Collect Prints",
                            desc: "Show 4-digit PIN",
                          },
                        ].map((step) => {
                          const StepIcon = step.icon;
                          return (
                            <div
                              key={step.num}
                              style={{
                                padding: size === "A4" ? "11px 8px" : "9px 6px",
                                borderRadius: "12px",
                                background: "#f8fafc",
                                border: "1px solid #e2e8f0",
                              }}
                            >
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 4,
                                  padding: "3px 8px",
                                  borderRadius: "999px",
                                  background: currentTheme.badgeBg,
                                  color: currentTheme.badgeColor,
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  marginBottom: 5,
                                }}
                              >
                                <span>{step.num}</span>
                                <StepIcon size={11} />
                              </div>
                              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>
                                {step.title}
                              </div>
                              <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                                {step.desc}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 5. Bottom UPI & Privacy Strip */}
                    {showUpiBox && (
                      <div
                        style={{
                          padding: "10px 14px",
                          borderRadius: "12px",
                          border: `1px solid ${currentTheme.border}`,
                          background: currentTheme.accentSoft,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 8,
                          textAlign: "left",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              fontWeight: 800,
                              color: "#0f172a",
                              fontSize: 11.5,
                            }}
                          >
                            <CreditCard size={14} color={currentTheme.primary} />
                            <span>UPI:</span>
                            <code
                              style={{
                                color: currentTheme.badgeColor,
                                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                fontSize: 11.5,
                                background: "#ffffff",
                                border: `1px solid ${currentTheme.border}`,
                                padding: "2px 7px",
                                borderRadius: 6,
                              }}
                            >
                              {upi}
                            </code>
                          </div>
                          <div style={{ fontSize: 9.5, color: "#64748b", marginTop: 2, paddingLeft: 20 }}>
                            GPay • PhonePe • Paytm • BHIM
                          </div>
                        </div>

                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 9px",
                            borderRadius: 999,
                            background: "#ecfdf5",
                            border: "1px solid #a7f3d0",
                            color: "#047857",
                            fontWeight: 700,
                            fontSize: 10.5,
                          }}
                        >
                          <ShieldCheck size={13} />
                          <span>Auto Privacy Purge</span>
                        </div>
                      </div>
                    )}

                    {/* 6. Sheet Footer */}
                    <div
                      style={{
                        paddingTop: 8,
                        borderTop: "1px solid #f1f5f9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontSize: 10,
                        color: "#94a3b8",
                        fontWeight: 600,
                      }}
                    >
                      <span>Powered by PrintFlow</span>
                      <span>PDF • Word • Images • Xerox</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
