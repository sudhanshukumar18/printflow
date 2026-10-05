"use client";

import React from "react";
import { X, Printer, QrCode, Store, Sparkles, CheckCircle2 } from "lucide-react";
import { DEMO_PRINT_CENTER } from "@/lib/mock-data";

interface CounterStandeeModalProps {
  customerUrl: string;
  onClose: () => void;
}

export function CounterStandeeModal({ customerUrl, onClose }: CounterStandeeModalProps) {
  const [shopName, setShopName] = React.useState(DEMO_PRINT_CENTER.name);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("printflow_shop_info");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.name) setShopName(parsed.name);
      }
    } catch {}
  }, []);

  const handlePrint = () => {
    window.print();
  };


  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(6px)",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="pf-animate-in"
        style={{
          width: "100%",
          maxWidth: 480,
          backgroundColor: "white",
          borderRadius: "var(--pf-radius-2xl)",
          boxShadow: "var(--pf-shadow-xl)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Actions */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--pf-border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#f8fafc",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <QrCode size={18} color="var(--pf-blue-600)" />
            <span style={{ fontWeight: 700, fontSize: 14 }}>
              Shop Counter Standee
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              onClick={handlePrint}
              className="pf-btn pf-btn-primary pf-btn-sm"
              style={{ gap: 6 }}
            >
              <Printer size={15} /> Print Standee
            </button>
            <button
              onClick={onClose}
              className="pf-btn pf-btn-ghost pf-btn-icon"
              style={{ minHeight: 32, minWidth: 32, padding: 4 }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Standee Sheet Card */}
        <div
          style={{
            padding: 32,
            textAlign: "center",
            background: "linear-gradient(180deg, #f0fdf4 0%, #ffffff 40%, #eff6ff 100%)",
            margin: 16,
            borderRadius: "var(--pf-radius-xl)",
            border: "2px solid var(--pf-blue-300)",
            boxShadow: "0 8px 24px rgba(59, 130, 246, 0.12)",
          }}
        >
          {/* Shop Brand Badge */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              background: "white",
              borderRadius: 100,
              boxShadow: "var(--pf-shadow-sm)",
              marginBottom: 16,
            }}
          >
            <Store size={16} color="var(--pf-blue-600)" />
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--pf-text-primary)" }}>
              {shopName}
            </span>
          </div>

          <h2
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: "var(--pf-text-primary)",
              lineHeight: 1.2,
              marginBottom: 6,
            }}
          >
            Skip The Queue!
          </h2>

          <p
            style={{
              fontSize: 13,
              color: "var(--pf-text-secondary)",
              maxWidth: 320,
              margin: "0 auto 20px auto",
              lineHeight: 1.4,
            }}
          >
            Scan with your phone camera to upload documents, choose print settings, and get notified when ready.
          </p>

          {/* Large Stylized QR Code Box */}
          <div
            style={{
              width: 200,
              height: 200,
              margin: "0 auto 20px auto",
              background: "white",
              padding: 14,
              borderRadius: "var(--pf-radius-xl)",
              boxShadow: "0 8px 30px rgba(0, 0, 0, 0.08)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            {/* Embedded high-contrast SVG QR Code pattern */}
            <svg viewBox="0 0 100 100" width="100%" height="100%">
              {/* Corner position markers */}
              <rect x="5" y="5" width="26" height="26" rx="4" fill="#0f172a" />
              <rect x="9" y="9" width="18" height="18" rx="2" fill="white" />
              <rect x="13" y="13" width="10" height="10" rx="1" fill="#2563eb" />

              <rect x="69" y="5" width="26" height="26" rx="4" fill="#0f172a" />
              <rect x="73" y="9" width="18" height="18" rx="2" fill="white" />
              <rect x="77" y="13" width="10" height="10" rx="1" fill="#2563eb" />

              <rect x="5" y="69" width="26" height="26" rx="4" fill="#0f172a" />
              <rect x="9" y="73" width="18" height="18" rx="2" fill="white" />
              <rect x="13" y="77" width="10" height="10" rx="1" fill="#2563eb" />

              {/* Data matrix dots */}
              <rect x="36" y="8" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="46" y="8" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="56" y="8" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="36" y="18" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="46" y="18" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="56" y="18" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="36" y="26" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="56" y="26" width="5" height="5" rx="1" fill="#0f172a" />

              <rect x="8" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="18" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="28" y="36" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="38" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="48" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="58" y="36" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="68" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="78" y="36" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="88" y="36" width="5" height="5" rx="1" fill="#0f172a" />

              <rect x="8" y="46" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="22" y="46" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="36" y="46" width="8" height="8" rx="2" fill="#0284c7" />
              <rect x="56" y="46" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="72" y="46" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="86" y="46" width="5" height="5" rx="1" fill="#2563eb" />

              <rect x="8" y="58" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="22" y="58" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="38" y="58" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="50" y="58" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="64" y="58" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="80" y="58" width="5" height="5" rx="1" fill="#0f172a" />

              <rect x="36" y="70" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="48" y="70" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="60" y="70" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="72" y="70" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="84" y="70" width="5" height="5" rx="1" fill="#0f172a" />

              <rect x="36" y="82" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="48" y="82" width="5" height="5" rx="1" fill="#2563eb" />
              <rect x="64" y="82" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="76" y="82" width="5" height="5" rx="1" fill="#0f172a" />
              <rect x="88" y="82" width="5" height="5" rx="1" fill="#0f172a" />
            </svg>
          </div>

          {/* Simple 3-step Instructions */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 8,
              textAlign: "center",
              marginBottom: 16,
            }}
          >
            <div style={{ padding: "8px 4px", background: "white", borderRadius: "var(--pf-radius-sm)", boxShadow: "var(--pf-shadow-sm)" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "var(--pf-blue-600)" }}>1</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--pf-text-secondary)" }}>Scan QR</div>
            </div>
            <div style={{ padding: "8px 4px", background: "white", borderRadius: "var(--pf-radius-sm)", boxShadow: "var(--pf-shadow-sm)" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "var(--pf-blue-600)" }}>2</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--pf-text-secondary)" }}>Upload File</div>
            </div>
            <div style={{ padding: "8px 4px", background: "white", borderRadius: "var(--pf-radius-sm)", boxShadow: "var(--pf-shadow-sm)" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "var(--pf-blue-600)" }}>3</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--pf-text-secondary)" }}>Pick Up</div>
            </div>
          </div>

          <div style={{ fontSize: 12, color: "var(--pf-text-tertiary)", wordBreak: "break-all" }}>
            {customerUrl}
          </div>
        </div>
      </div>
    </div>
  );
}
