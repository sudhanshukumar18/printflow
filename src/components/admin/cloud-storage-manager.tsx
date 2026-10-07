"use client";

import React, { useState } from "react";
import {
  HardDrive, ShieldCheck, Database, RefreshCw, FileText,
  Download, CheckCircle2, Shield
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";

interface CloudStorageManagerProps {
  showToast?: (message: string) => void;
}

export function CloudStorageManager({ showToast: externalShowToast }: CloudStorageManagerProps) {
  const {
    orders,
    documentRetentionPolicy,
    setDocumentRetentionPolicy,
    purgeCompletedDocuments,
    getStorageMetrics,
  } = useOrderStore();

  const [localToast, setLocalToast] = useState("");

  const showToast = (msg: string) => {
    if (externalShowToast) {
      externalShowToast(msg);
    } else {
      setLocalToast(msg);
      setTimeout(() => setLocalToast(""), 3000);
    }
  };

  const metrics = getStorageMetrics();
  const usedMB = (metrics.usedBytes / (1024 * 1024)).toFixed(1);
  const totalMB = 5120; // 5 GB
  const percentUsed = Math.min(100, Math.max(0.2, (metrics.usedBytes / metrics.maxBytes) * 100)).toFixed(1);

  const handlePurgeNow = () => {
    const res = purgeCompletedDocuments();
    if (res.purgedCount > 0) {
      const freedMB = (res.freedBytes / (1024 * 1024)).toFixed(1);
      showToast(`Cleaned ${res.purgedCount} completed order file(s) and freed ~${freedMB} MB!`);
    } else {
      showToast("All completed order documents are already clean. Storage is optimal!");
    }
  };

  const handleExportCSV = () => {
    if (orders.length === 0) {
      showToast("No orders available to export.");
      return;
    }
    const headers = ["Order ID", "Customer Name", "Status", "Total Amount", "Created At"];
    const rows = orders.map((o) => [
      o.id,
      `"${o.customerName || "Customer"}"`,
      o.status,
      o.totalAmount,
      `"${o.createdAt}"`,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `printflow_orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Orders exported to CSV successfully!");
  };

  return (
    <div>
      {/* Toast Alert */}
      {localToast && (
        <div
          className="pf-animate-in"
          style={{
            padding: "12px 18px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            borderRadius: "12px",
            color: "#059669",
            fontSize: 13,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 20,
          }}
        >
          <CheckCircle2 size={18} color="#059669" />
          {localToast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <Database size={20} color="#0f172a" />
        <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
          Cloud Storage & Document Retention
        </h2>
      </div>
      <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 24px 0" }}>
        Monitor your Firebase Cloud Storage capacity, configure automated document cleanup for customer privacy, and export order history.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        {/* Storage Usage Card (Firebase 5GB Free Tier) */}
        <div
          style={{
            padding: 24,
            borderRadius: "16px",
            border: "1px solid #e2e8f0",
            background: "linear-gradient(135deg, #ffffff, #f8fafc)",
            boxShadow: "0 2px 8px rgba(0, 0, 0, 0.02)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "12px",
                  background: "rgba(99, 102, 241, 0.1)",
                  color: "#6366f1",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <HardDrive size={22} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                  Firebase Cloud Storage Capacity
                </div>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  Connected to bucket: <code>printflow-31f9a.firebasestorage.app</code>
                </div>
              </div>
            </div>

            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: "4px 10px",
                borderRadius: 100,
                background: "#dcfce7",
                color: "#16a34a",
              }}
            >
              5 GB FREE TIER ACTIVE
            </span>
          </div>

          {/* Progress Bar */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 700, color: "#0f172a" }}>
                {usedMB} MB used <span style={{ color: "#64748b", fontWeight: 500 }}>of 5,120 MB (5.0 GB)</span>
              </span>
              <span style={{ fontWeight: 700, color: "#6366f1" }}>
                {percentUsed}%
              </span>
            </div>
            <div style={{ width: "100%", height: 10, borderRadius: 100, background: "#e2e8f0", overflow: "hidden" }}>
              <div
                style={{
                  width: `${percentUsed}%`,
                  minWidth: 8,
                  height: "100%",
                  background: "linear-gradient(135deg, #6366f1, #7c3aed)",
                  borderRadius: 100,
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, paddingTop: 14, borderTop: "1px dashed #e2e8f0" }}>
            <div style={{ padding: "10px 14px", background: "white", borderRadius: "10px", border: "1px solid #f1f5f9" }}>
              <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Active Customer Files</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                {metrics.activeFilesCount} document{metrics.activeFilesCount !== 1 ? "s" : ""}
              </div>
            </div>
            <div style={{ padding: "10px 14px", background: "white", borderRadius: "10px", border: "1px solid #f1f5f9" }}>
              <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Purged & Cleaned Files</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#059669", marginTop: 2 }}>
                {metrics.purgedFilesCount} cleaned (0 MB used)
              </div>
            </div>
          </div>
        </div>

        {/* Auto-Cleanup & Document Retention Policy Card */}
        <div
          style={{
            padding: 24,
            borderRadius: "16px",
            border: "1px solid #e2e8f0",
            background: "white",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <ShieldCheck size={20} color="#059669" />
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
              Automatic Document Cleanup (Privacy & Storage Optimization)
            </div>
          </div>
          <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 18px 0", lineHeight: 1.5 }}>
            Customer Xerox papers, student notes, and ID documents only need to be stored until printed and collected.
            Auto-cleanup deletes completed PDF files automatically, ensuring customer data privacy and guaranteeing your <strong>5 GB free storage never fills up</strong>.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
            {[
              {
                id: "immediate" as const,
                title: "Immediate (Upon Pickup / Delivery)",
                desc: "Delete PDF files immediately the moment the order is marked Completed / Collected.",
              },
              {
                id: "24h" as const,
                title: "24 Hours After Collection (Recommended)",
                desc: "Retain documents for 24 hours in case customer asks to reprint, then automatically purge.",
              },
              {
                id: "48h" as const,
                title: "48 Hours After Collection",
                desc: "Retain documents for 2 days before purging.",
              },
              {
                id: "7d" as const,
                title: "7 Days After Collection",
                desc: "Retain documents for 1 week before purging.",
              },
              {
                id: "manual" as const,
                title: "Keep Indefinitely (Manual Cleanup Only)",
                desc: "Files are retained until you manually click the purge button below.",
              },
            ].map((policy) => {
              const isSelected = documentRetentionPolicy === policy.id;
              return (
                <label
                  key={policy.id}
                  onClick={() => {
                    setDocumentRetentionPolicy(policy.id);
                    showToast(`Updated retention policy to: ${policy.title}`);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    padding: "12px 16px",
                    borderRadius: "12px",
                    border: isSelected ? "1.5px solid #6366f1" : "1px solid #e2e8f0",
                    background: isSelected ? "rgba(99, 102, 241, 0.04)" : "#ffffff",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <input
                    type="radio"
                    name="retentionPolicy"
                    checked={isSelected}
                    onChange={() => {}}
                    style={{ marginTop: 3, accentColor: "#6366f1" }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                      {policy.title}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                      {policy.desc}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 16, borderTop: "1px solid #f1f5f9", flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Need to reclaim storage space immediately?
            </div>
            <button
              type="button"
              onClick={handlePurgeNow}
              className="pf-btn pf-btn-secondary pf-btn-sm"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontWeight: 700,
                fontSize: 13,
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                cursor: "pointer",
              }}
            >
              <RefreshCw size={14} />
              Purge Completed Documents Now
            </button>
          </div>
        </div>

        {/* Export & Device Cache Options */}
        <div style={{ padding: 20, borderRadius: "16px", border: "1px solid #e2e8f0", background: "white", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>Export Orders to CSV</div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              Download all current and historical order records and totals for accounting and bookkeeping.
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "10px 18px",
              borderRadius: "10px",
              background: "#0f172a",
              color: "white",
              fontSize: 13,
              fontWeight: 700,
              border: "none",
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
            }}
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </div>
    </div>
  );
}
