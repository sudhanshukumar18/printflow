"use client";

import React, { useState, useMemo } from "react";
import {
  FolderLock,
  Upload,
  Eye,
  Download,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Search,
} from "lucide-react";
import {
  useDeleteVaultDocumentMutation,
  useSetuCustomersQuery,
  useSetuVaultQuery,
  useUploadVaultDocumentMutation,
} from "@/hooks/setu/use-setu-data";
import { VAULT_CATEGORY_META } from "@/lib/setu-logic";
import {
  VAULT_DOCUMENT_CATEGORIES,
  type VaultDocumentCategory,
} from "@/lib/types/setu";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

interface SetuVaultPanelProps {
  shopId: string;
  preselectedCustomerId?: string | null;
}

export function SetuVaultPanel({ shopId, preselectedCustomerId }: SetuVaultPanelProps) {
  const [mountNow] = useState(() => Date.now());
  const [customerFilter, setCustomerFilter] = useState(preselectedCustomerId || "");
  const [categoryFilter, setCategoryFilter] = useState<VaultDocumentCategory | "ALL">("ALL");
  const [searchText, setSearchText] = useState("");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [actionError, setActionError] = useState("");

  // Upload state
  const [uploadCustomerId, setUploadCustomerId] = useState(preselectedCustomerId || "");
  const [category, setCategory] = useState<VaultDocumentCategory>("AADHAAR");
  const [label, setLabel] = useState("");
  const [retentionDays, setRetentionDays] = useState(60);
  const [expiresAt, setExpiresAt] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const { data: documents = [], isLoading, error } = useSetuVaultQuery(shopId, {
    customerId: customerFilter || undefined,
    category: categoryFilter,
  });
  const { data: customers = [] } = useSetuCustomersQuery(shopId);

  const uploadMutation = useUploadVaultDocumentMutation(shopId);
  const deleteMutation = useDeleteVaultDocumentMutation(shopId);

  const filteredDocs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        (d.customerName && d.customerName.toLowerCase().includes(q))
    );
  }, [documents, searchText]);

  const handleCategoryChange = (nextCat: VaultDocumentCategory) => {
    setCategory(nextCat);
    setRetentionDays(VAULT_CATEGORY_META[nextCat]?.defaultRetentionDays ?? 90);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    if (!uploadCustomerId || !file || !consentAccepted) {
      setActionError("Customer, file, and explicit citizen consent are required.");
      return;
    }

    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("customerId", uploadCustomerId);
      fd.set("category", category);
      fd.set("label", label.trim() || VAULT_CATEGORY_META[category].label);
      fd.set("retentionDays", String(retentionDays));
      if (expiresAt) fd.set("expiresAt", expiresAt);
      fd.set("consentAccepted", "true");
      fd.set("file", file);

      await uploadMutation.mutateAsync(fd);
      setShowUploadModal(false);
      setLabel("");
      setExpiresAt("");
      setConsentAccepted(false);
      setFile(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to upload document");
    }
  };

  const handleDelete = async (docId: string, docLabel: string) => {
    setActionError("");
    if (!window.confirm(`Permanently purge "${docLabel}" from private Storage and withdraw consent?`)) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(docId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete document");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Private Citizen Document Vault
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Encrypted-at-rest storage with consent tracking, retention deadlines, and audited downloads. Never exposes public URLs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActionError("");
            setShowUploadModal(true);
          }}
          className="pf-btn pf-btn-primary"
        >
          <Upload size={15} /> Upload Document
        </button>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", minWidth: 240, flex: 1, maxWidth: 320 }}>
          <Search size={15} color="#64748b" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search label, file, or citizen..."
            className="pf-setu-input"
            style={{ paddingLeft: 36 }}
          />
        </div>

        <select
          value={customerFilter}
          onChange={(e) => setCustomerFilter(e.target.value)}
          className="pf-setu-input pf-setu-select"
          style={{ width: "auto", minWidth: 190 }}
        >
          <option value="">All Customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.phone})
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as VaultDocumentCategory | "ALL")}
          className="pf-setu-input pf-setu-select"
          style={{ width: "auto", minWidth: 170 }}
        >
          <option value="ALL">All Categories</option>
          {VAULT_DOCUMENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {VAULT_CATEGORY_META[cat].label}
            </option>
          ))}
        </select>
      </div>

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Failed to load vault")}
        />
      )}

      {isLoading ? (
        <div className="pf-card" style={{ padding: 36, textAlign: "center", color: "#64748b" }}>
          Loading private vault...
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="pf-card" style={{ padding: 0 }}>
          <SetuEmptyState
            icon={<FolderLock size={24} />}
            title="No vault documents stored"
            description="Store reusable Aadhaar, Income/Caste certificates, photos, or marksheets safely with explicit citizen consent."
            action={
              <button type="button" onClick={() => setShowUploadModal(true)} className="pf-btn pf-btn-primary">
                <Upload size={15} /> Upload First Document
              </button>
            }
          />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 14 }}>
          {filteredDocs.map((doc) => {
            const catMeta = VAULT_CATEGORY_META[doc.category];
            const isExpiringSoon =
              doc.expiresAt &&
              new Date(doc.expiresAt).getTime() - mountNow <= 30 * 24 * 60 * 60 * 1000;

            return (
              <div key={doc.id} className="pf-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: catMeta.highSensitivity ? "#fef3c7" : "#eef2ff",
                      color: catMeta.highSensitivity ? "#b45309" : "#4338ca",
                    }}
                  >
                    {catMeta.label}
                  </span>
                  <span style={{ fontSize: 11, color: "#047857", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <ShieldCheck size={12} /> Consent
                  </span>
                </div>

                <div>
                  <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0f172a" }}>{doc.label}</div>
                  <div style={{ fontSize: 12.5, color: "#475569", marginTop: 2 }}>
                    {doc.customerName || doc.customerId} • {(doc.fileSize / 1024).toFixed(0)} KB
                  </div>
                </div>

                {isExpiringSoon && (
                  <div style={{ fontSize: 11.5, color: "#b45309", display: "flex", alignItems: "center", gap: 5, fontWeight: 700 }}>
                    <AlertTriangle size={13} /> Expires: {doc.expiresAt}
                  </div>
                )}

                <div style={{ fontSize: 11, color: "#64748b" }}>
                  Auto-purge after:{" "}
                  {doc.retentionDeleteAt ? new Date(doc.retentionDeleteAt).toLocaleDateString() : "Custom"}
                </div>

                <div style={{ marginTop: "auto", paddingTop: 6, display: "flex", gap: 6 }}>
                  <a
                    href={`/api/setu/vault/${encodeURIComponent(doc.id)}/view?shopId=${encodeURIComponent(shopId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="pf-btn pf-btn-secondary"
                    style={{ flex: 1, fontSize: 12, padding: "6px 8px", textDecoration: "none", justifyContent: "center" }}
                  >
                    <Eye size={13} /> Preview
                  </a>
                  <a
                    href={`/api/setu/vault/${encodeURIComponent(doc.id)}/view?shopId=${encodeURIComponent(shopId)}&download=1`}
                    className="pf-btn pf-btn-secondary"
                    style={{ fontSize: 12, padding: "6px 10px", textDecoration: "none" }}
                    title="Download"
                  >
                    <Download size={13} />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDelete(doc.id, doc.label)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid #fee2e2",
                      background: "#ffffff",
                      color: "#dc2626",
                      cursor: "pointer",
                    }}
                    title="Withdraw consent & delete"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showUploadModal && (
        <SetuModal
          title="Upload Private Vault Document"
          subtitle="Encrypted storage with explicit citizen consent & retention tracking"
          icon={<FolderLock size={18} />}
          maxWidth={490}
          onClose={() => setShowUploadModal(false)}
        >
          <form onSubmit={handleUploadSubmit}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Customer *</label>
                <select
                  value={uploadCustomerId}
                  onChange={(e) => setUploadCustomerId(e.target.value)}
                  required
                  className="pf-setu-input pf-setu-select"
                >
                  <option value="">-- Select Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Category</label>
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value as VaultDocumentCategory)}
                    className="pf-setu-input pf-setu-select"
                  >
                    {VAULT_DOCUMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {VAULT_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="pf-setu-label">Retention Days</label>
                  <select
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="pf-setu-input pf-setu-select"
                  >
                    <option value={30}>30 Days</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                    <option value={180}>180 Days</option>
                    <option value={365}>1 Year</option>
                    <option value={730}>2 Years</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Document Label</label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder={VAULT_CATEGORY_META[category].label}
                    className="pf-setu-input"
                  />
                </div>
                <div>
                  <label className="pf-setu-label">Certificate Expiry (Opt.)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="pf-setu-input"
                  />
                </div>
              </div>

              <div>
                <label className="pf-setu-label">File (PDF, JPG, PNG, WEBP — Max 15 MB) *</label>
                <input
                  type="file"
                  required
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="pf-setu-input"
                  style={{ padding: "8px 10px" }}
                />
              </div>

              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  padding: "11px 13px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: 12.5,
                  color: "#334155",
                  cursor: "pointer",
                  lineHeight: 1.45,
                }}
              >
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  I confirm the citizen explicitly consented to storing this document privately for government service processing.
                </span>
              </label>
            </div>

            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setShowUploadModal(false)} className="pf-btn pf-btn-secondary">
                Cancel
              </button>
              <button
                type="submit"
                disabled={!consentAccepted || !file || uploadMutation.isPending}
                className="pf-btn pf-btn-primary"
              >
                {uploadMutation.isPending ? "Uploading..." : "Upload Securely"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}
    </div>
  );
}
