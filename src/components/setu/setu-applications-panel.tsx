"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  FileCheck2,
  Plus,
  Search,
  Clock,
  CheckCircle2,
  X,
  MessageCircle,
  IndianRupee,
  FolderLock,
  ExternalLink,
  ArrowRight,
  Upload,
  Printer,
  Archive,
} from "lucide-react";
import {
  useCreateApplicationMutation,
  useCreateReceiptMutation,
  useLogNotificationMutation,
  usePatchApplicationMutation,
  useSetuApplicationDetailQuery,
  useSetuApplicationsQuery,
  useSetuCustomersQuery,
  useSetuGovServicesQuery,
  useSetuNotificationLogsQuery,
  useSetuVaultQuery,
  useTransitionApplicationStatusMutation,
  useUploadVaultDocumentMutation,
} from "@/hooks/setu/use-setu-data";
import {
  ALLOWED_APPLICATION_TRANSITIONS,
  APPLICATION_STATUS_META,
  buildSetuWhatsAppUrl,
  calculateSetuFeeBreakdown,
} from "@/lib/setu-logic";
import { APPLICATION_STATUS_VALUES } from "@/lib/validation/setu";
import {
  clearNonSensitiveDraft,
  loadNonSensitiveDraft,
  saveNonSensitiveDraft,
} from "@/lib/offline-drafts";
import { formatCurrency } from "@/lib/utils";
import type { SetuApplicationStatus } from "@/lib/types/setu";
import dynamic from "next/dynamic";
import { SetuEmptyState, SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

const SetuPackageGeneratorModal = dynamic(
  () => import("./setu-package-modal").then((m) => m.SetuPackageGeneratorModal),
  { ssr: false }
);

interface SetuApplicationsPanelProps {
  shopId: string;
  shopName: string;
  preselectedCustomerId?: string | null;
  onReceiptCreated?: (receiptId: string) => void;
  onOrderQueued?: (orderNumber: string) => void;
}

export function SetuApplicationsPanel({
  shopId,
  shopName,
  preselectedCustomerId,
  onReceiptCreated,
  onOrderQueued,
}: SetuApplicationsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<SetuApplicationStatus | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(Boolean(preselectedCustomerId));
  const [showPackageModal, setShowPackageModal] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchStatusMsg, setBatchStatusMsg] = useState("");
  const [actionError, setActionError] = useState("");

  // Create form state
  const [customerId, setCustomerId] = useState(preselectedCustomerId || "");
  const [serviceId, setServiceId] = useState("");
  const [initialStatus, setInitialStatus] = useState<
    "DRAFT" | "DOCUMENTS_PENDING" | "READY_TO_SUBMIT"
  >("DOCUMENTS_PENDING");
  const [portalRefInput, setPortalRefInput] = useState("");
  const [printingCharge, setPrintingCharge] = useState(0);
  const [scanningCharge, setScanningCharge] = useState(0);
  const [otherCharge, setOtherCharge] = useState(0);
  const [operatorNotes, setOperatorNotes] = useState("");

  // Detail state
  const [transitionNote, setTransitionNote] = useState("");
  const [portalRefDrafts, setPortalRefDrafts] = useState<Record<string, string>>({});
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certConsent, setCertConsent] = useState(true);

  const { data: applications = [], isLoading, error } = useSetuApplicationsQuery(shopId, {
    status: statusFilter,
  });
  const { data: customers = [] } = useSetuCustomersQuery(shopId);
  const { data: services = [] } = useSetuGovServicesQuery(shopId);
  const { data: detailData } = useSetuApplicationDetailQuery(shopId, selectedAppId);

  const detailApp = detailData?.application;
  const detailHistory = detailData?.history || [];

  const { data: customerVaultDocs = [] } = useSetuVaultQuery(shopId, {
    customerId: detailApp?.customerId || undefined,
  });

  const createMutation = useCreateApplicationMutation(shopId);
  const patchMutation = usePatchApplicationMutation(shopId);
  const transitionMutation = useTransitionApplicationStatusMutation(shopId);
  const createReceiptMutation = useCreateReceiptMutation(shopId);
  const uploadVaultMutation = useUploadVaultDocumentMutation(shopId);
  const logNotificationMutation = useLogNotificationMutation(shopId);
  const { data: notificationLogs = [] } = useSetuNotificationLogsQuery(
    shopId,
    selectedAppId || undefined
  );

  const activeServices = useMemo(
    () => services.filter((s) => s.active),
    [services]
  );

  const chosenService = useMemo(
    () => services.find((s) => s.id === serviceId) || null,
    [services, serviceId]
  );

  const feePreview = useMemo(() => {
    return calculateSetuFeeBreakdown({
      govFee: chosenService?.govFee ?? 0,
      serviceCharge: chosenService?.serviceCharge ?? 0,
      printingCharge,
      scanningCharge,
      otherCharge,
    });
  }, [chosenService, printingCharge, scanningCharge, otherCharge]);

  const draftKey = `setu_app_create_${shopId}`;

  const openCreateModal = () => {
    setActionError("");
    if (!preselectedCustomerId) {
      const saved = loadNonSensitiveDraft<{
        customerId?: string;
        serviceId?: string;
        portalRefInput?: string;
        operatorNotes?: string;
      }>(draftKey);
      if (saved) {
        if (saved.customerId) setCustomerId(saved.customerId);
        if (saved.serviceId) setServiceId(saved.serviceId);
        if (saved.portalRefInput) setPortalRefInput(saved.portalRefInput);
        if (saved.operatorNotes) setOperatorNotes(saved.operatorNotes);
      }
    }
    setShowCreateModal(true);
  };

  useEffect(() => {
    if (!showCreateModal) return;
    saveNonSensitiveDraft(draftKey, {
      customerId,
      serviceId,
      portalRefInput,
      operatorNotes,
    });
  }, [showCreateModal, customerId, serviceId, portalRefInput, operatorNotes, draftKey]);

  const currentDetailPortalRef = detailApp
    ? (portalRefDrafts[detailApp.id] ?? (detailApp.portalReferenceNumber || ""))
    : "";

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter(
      (a) =>
        a.applicationNumber.toLowerCase().includes(q) ||
        a.customerName.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        (a.portalReferenceNumber && a.portalReferenceNumber.toLowerCase().includes(q))
    );
  }, [applications, searchQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    if (!customerId || !serviceId) {
      setActionError("Please select both a customer and a government service.");
      return;
    }
    try {
      const res = await createMutation.mutateAsync({
        shopId,
        customerId,
        serviceId,
        initialStatus,
        portalReferenceNumber: portalRefInput.trim() || undefined,
        printingCharge,
        scanningCharge,
        otherCharge,
        operatorNotes: operatorNotes.trim() || undefined,
        linkedDocIds: [],
      });
      clearNonSensitiveDraft(draftKey);
      setShowCreateModal(false);
      setSelectedAppId(res.application.id);
      setPortalRefInput("");
      setOperatorNotes("");
      setPrintingCharge(0);
      setScanningCharge(0);
      setOtherCharge(0);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to create application");
    }
  };

  const handleToggleChecklistItem = async (
    name: string,
    nextStatus: "PENDING" | "PROVIDED" | "VERIFIED",
    vaultDocId?: string | null
  ) => {
    if (!detailApp) return;
    setActionError("");
    try {
      await patchMutation.mutateAsync({
        shopId,
        applicationId: detailApp.id,
        checklistUpdates: [{ name, status: nextStatus, vaultDocId }],
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update checklist");
    }
  };

  const handleTransition = async (toStatus: SetuApplicationStatus) => {
    if (!detailApp) return;
    setActionError("");
    try {
      await transitionMutation.mutateAsync({
        shopId,
        applicationId: detailApp.id,
        toStatus,
        portalReferenceNumber: currentDetailPortalRef.trim() || undefined,
        note: transitionNote.trim() || undefined,
      });
      setTransitionNote("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to transition status");
    }
  };

  const handleSaveReferenceAndNotes = async () => {
    if (!detailApp) return;
    setActionError("");
    try {
      await patchMutation.mutateAsync({
        shopId,
        applicationId: detailApp.id,
        portalReferenceNumber: currentDetailPortalRef.trim() || null,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save reference number");
    }
  };

  const handleUploadCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailApp || !certFile) return;
    setActionError("");
    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("customerId", detailApp.customerId);
      fd.set("applicationId", detailApp.id);
      fd.set("category", "CERTIFICATE_OUTPUT");
      fd.set("label", `${detailApp.serviceName} Certificate (${detailApp.applicationNumber})`);
      fd.set("consentAccepted", String(certConsent));
      fd.set("retentionDays", "365");
      fd.set("file", certFile);
      await uploadVaultMutation.mutateAsync(fd);
      setCertFile(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to upload certificate");
    }
  };

  const handleGenerateReceipt = async () => {
    if (!detailApp) return;
    setActionError("");
    try {
      const res = await createReceiptMutation.mutateAsync({
        shopId,
        customerId: detailApp.customerId,
        applicationId: detailApp.id,
        govFee: detailApp.govFee,
        serviceCharge: detailApp.serviceCharge,
        printingCharge: detailApp.printingCharge,
        scanningCharge: detailApp.scanningCharge,
        otherCharge: detailApp.otherCharge,
        notes: `Receipt for ${detailApp.serviceName} (${detailApp.applicationNumber})`,
      });
      onReceiptCreated?.(res.receipt.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to generate receipt");
    }
  };

  const toggleBatchSelect = (appId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  };

  const handleBulkPrint = async (mode: "ZIP" | "SEND_TO_QUEUE") => {
    if (selectedBatchIds.size === 0) return;
    setActionError("");
    setBatchStatusMsg("");
    setBatchBusy(true);
    try {
      const res = await fetch("/api/setu/applications/batch-print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId,
          applicationIds: Array.from(selectedBatchIds),
          paperSize: "A4",
          includeCoverSheet: true,
          mode,
        }),
      });
      if (mode === "ZIP") {
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error || "Failed to generate batch ZIP");
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Setu_Batch_Packages_${new Date().toISOString().slice(0, 10)}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setBatchStatusMsg(`Downloaded batch ZIP for ${selectedBatchIds.size} application(s).`);
      } else {
        const j = (await res.json()) as {
          success?: boolean;
          error?: string;
          enqueuedOrders?: Array<{ orderNumber: string }>;
          failed?: Array<{ applicationId: string; error: string }>;
        };
        if (!res.ok || !j.success) {
          throw new Error(j.error || "Failed to send batch to Print Queue");
        }
        const okCount = j.enqueuedOrders?.length || 0;
        setBatchStatusMsg(
          `Enqueued ${okCount} application package(s) into Print Queue${j.failed?.length ? ` (${j.failed.length} skipped)` : ""}.`
        );
        if (okCount > 0 && j.enqueuedOrders?.[0]) {
          onOrderQueued?.(j.enqueuedOrders[0].orderNumber);
        }
      }
      setSelectedBatchIds(new Set());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Batch operation failed");
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Setu Government Applications
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            Manage citizen applications, document checklists, portal references, certificates &amp; WhatsApp updates.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="pf-btn pf-btn-primary"
        >
          <Plus size={16} /> New Application
        </button>
      </div>

      {/* Filters & Search */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ position: "relative", maxWidth: 420 }}>
          <Search size={16} color="#64748b" style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)" }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search SETU-#, customer name, service, or portal ref..."
            className="pf-setu-input"
            style={{ paddingLeft: 38 }}
          />
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(["ALL", ...APPLICATION_STATUS_VALUES] as const).map((st) => {
            const active = statusFilter === st;
            const label = st === "ALL" ? "All" : APPLICATION_STATUS_META[st].label;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  border: active ? "1px solid #4f46e5" : "1px solid #e2e8f0",
                  background: active ? "#eef2ff" : "#ffffff",
                  color: active ? "#4338ca" : "#475569",
                  cursor: "pointer",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {(actionError || error) && (
        <SetuErrorBanner
          message={actionError || (error instanceof Error ? error.message : "Failed to load applications")}
        />
      )}

      {batchStatusMsg && (
        <div style={{ padding: "11px 14px", borderRadius: 12, background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#047857", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
          <CheckCircle2 size={16} />
          <span>{batchStatusMsg}</span>
        </div>
      )}

      {selectedBatchIds.size > 0 && (
        <div className="pf-card" style={{ padding: "10px 14px", background: "#eef2ff", border: "1px solid #c7d2fe", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: "#3730a3" }}>
            {selectedBatchIds.size} application(s) selected for bulk printing
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={batchBusy} onClick={() => void handleBulkPrint("ZIP")} className="pf-btn pf-btn-secondary pf-btn-sm">
              <Archive size={14} /> {batchBusy ? "Building..." : "Download Packages ZIP"}
            </button>
            <button type="button" disabled={batchBusy} onClick={() => void handleBulkPrint("SEND_TO_QUEUE")} className="pf-btn pf-btn-primary pf-btn-sm">
              <Printer size={14} /> {batchBusy ? "Queueing..." : "Bulk Send to Print Queue"}
            </button>
          </div>
        </div>
      )}

      {/* List + Inspector */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedAppId ? "minmax(300px, 1fr) minmax(360px, 1.25fr)" : "1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        <div className="pf-card" style={{ padding: 0, overflow: "hidden" }}>
          {isLoading ? (
            <div style={{ padding: 36, textAlign: "center", color: "#64748b", fontSize: 13 }}>
              Loading applications...
            </div>
          ) : filteredApps.length === 0 ? (
            <SetuEmptyState
              icon={<FileCheck2 size={24} />}
              title="No applications found"
              description="Create a new government application to automatically load required KYC checklists and calculate citizen receipts."
              action={
                <button type="button" onClick={openCreateModal} className="pf-btn pf-btn-primary">
                  <Plus size={15} /> Create Application
                </button>
              }
            />
          ) : (
            <div>
              {filteredApps.map((app, idx) => {
                const st = APPLICATION_STATUS_META[app.status];
                const isSelected = app.id === selectedAppId;
                return (
                  <div
                    key={app.id}
                    className="pf-setu-row"
                    onClick={() => setSelectedAppId(app.id)}
                    style={{
                      padding: "14px 18px",
                      borderBottom: idx < filteredApps.length - 1 ? "1px solid #f1f5f9" : "none",
                      borderLeft: isSelected ? "3px solid #6366f1" : "3px solid transparent",
                      background: isSelected ? "#f5f3ff" : "#ffffff",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <input
                        type="checkbox"
                        checked={selectedBatchIds.has(app.id)}
                        onChange={() => toggleBatchSelect(app.id)}
                        onClick={(e) => e.stopPropagation()}
                        title="Select for batch package printing"
                        style={{ flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: "#4338ca" }}>
                            {app.applicationNumber}
                          </span>
                          <span style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                            {app.serviceName}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 3 }}>
                          {app.customerName} ({app.customerPhone})
                          {app.portalReferenceNumber ? ` • Ref: ${app.portalReferenceNumber}` : ""}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <span
                        style={{
                          display: "inline-block",
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: st.bg,
                          color: st.color,
                          border: `1px solid ${st.border}`,
                        }}
                      >
                        {st.label}
                      </span>
                      <div style={{ fontSize: 12, fontWeight: 700, color: app.balanceDue > 0 ? "#c2410c" : "#047857", marginTop: 4 }}>
                        {app.balanceDue > 0 ? `Due ${formatCurrency(app.balanceDue)}` : "Paid"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Application Detail Inspector */}
        {detailApp && (
          <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#4338ca" }}>{detailApp.applicationNumber}</div>
                <h3 style={{ margin: "2px 0", fontSize: 17, fontWeight: 800, color: "#0f172a" }}>
                  {detailApp.serviceName}
                </h3>
                <div style={{ fontSize: 12.5, color: "#475569" }}>
                  Applicant: <strong>{detailApp.customerName}</strong> ({detailApp.customerPhone})
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                style={{ border: "none", background: "#f1f5f9", borderRadius: 8, padding: 6, cursor: "pointer", color: "#64748b" }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Fee & Receipt Strip */}
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 12.5, color: "#334155" }}>
                Total: <strong>{formatCurrency(detailApp.totalAmount)}</strong> (Gov {formatCurrency(detailApp.govFee)} + Shop{" "}
                {formatCurrency(detailApp.totalAmount - detailApp.govFee)}) • Due:{" "}
                <strong style={{ color: detailApp.balanceDue > 0 ? "#c2410c" : "#047857" }}>
                  {formatCurrency(detailApp.balanceDue)}
                </strong>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setShowPackageModal(true)}
                  className="pf-btn pf-btn-secondary"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                >
                  <Printer size={13} /> Package &amp; Print
                </button>
                {!detailApp.receiptId ? (
                  <button
                    type="button"
                    onClick={() => void handleGenerateReceipt()}
                    disabled={createReceiptMutation.isPending}
                    className="pf-btn pf-btn-primary"
                    style={{ fontSize: 12, padding: "6px 12px" }}
                  >
                    <IndianRupee size={13} /> {createReceiptMutation.isPending ? "Creating..." : "Generate Receipt"}
                  </button>
                ) : (
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "#047857", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <CheckCircle2 size={14} /> Receipt Linked
                  </span>
                )}
              </div>
            </div>

            {/* Portal Reference Number */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                Government Portal Application / Token Reference No.
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={currentDetailPortalRef}
                  onChange={(e) =>
                    setPortalRefDrafts((prev) => ({
                      ...prev,
                      [detailApp.id]: e.target.value,
                    }))
                  }
                  placeholder="e.g. MAHA-2026-9918273"
                  style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
                <button
                  type="button"
                  onClick={() => void handleSaveReferenceAndNotes()}
                  disabled={patchMutation.isPending}
                  className="pf-btn pf-btn-secondary"
                  style={{ fontSize: 12.5, padding: "8px 12px" }}
                >
                  Save Ref
                </button>
              </div>
            </div>

            {/* Document Checklist */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8, textTransform: "uppercase" }}>
                Document Checklist
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {detailApp.documentChecklist.map((item) => (
                  <div
                    key={item.name}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 700, color: "#0f172a" }}>{item.name}</span>
                      {item.required && (
                        <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: "#b91c1c" }}>REQ</span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {customerVaultDocs.length > 0 && (
                        <select
                          value={item.vaultDocId || ""}
                          onChange={(e) =>
                            void handleToggleChecklistItem(
                              item.name,
                              e.target.value ? "VERIFIED" : item.status,
                              e.target.value || null
                            )
                          }
                          style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5, maxWidth: 140 }}
                        >
                          <option value="">Link Vault Doc...</option>
                          {customerVaultDocs.map((vd) => (
                            <option key={vd.id} value={vd.id}>
                              {vd.label} ({vd.category})
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        value={item.status}
                        onChange={(e) =>
                          void handleToggleChecklistItem(
                            item.name,
                            e.target.value as "PENDING" | "PROVIDED" | "VERIFIED",
                            item.vaultDocId
                          )
                        }
                        style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5, fontWeight: 700 }}
                      >
                        <option value="PENDING">Pending</option>
                        <option value="PROVIDED">Provided</option>
                        <option value="VERIFIED">Verified</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Issued Certificate Upload / Secure View */}
            <div style={{ padding: 12, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#334155", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <FolderLock size={14} /> Final Certificate / Receipt PDF
                </span>
                {detailApp.certificateDocId && (
                  <a
                    href={`/api/setu/vault/${encodeURIComponent(detailApp.certificateDocId)}/view?shopId=${encodeURIComponent(shopId)}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: 12, fontWeight: 700, color: "#4338ca", display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none" }}
                  >
                    View Issued Cert <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <form onSubmit={handleUploadCertificate} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                  style={{ fontSize: 12, flex: 1 }}
                />
                <label style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 4, color: "#475569" }}>
                  <input type="checkbox" checked={certConsent} onChange={(e) => setCertConsent(e.target.checked)} /> Consent
                </label>
                <button
                  type="submit"
                  disabled={!certFile || !certConsent || uploadVaultMutation.isPending}
                  className="pf-btn pf-btn-secondary"
                  style={{ fontSize: 12, padding: "6px 10px" }}
                >
                  <Upload size={13} /> {uploadVaultMutation.isPending ? "Uploading..." : "Upload"}
                </button>
              </form>
            </div>

            {/* Status Transitions */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                Advance Application Status
              </div>
              <input
                type="text"
                value={transitionNote}
                onChange={(e) => setTransitionNote(e.target.value)}
                placeholder="Optional note recorded in timeline..."
                style={{ width: "100%", padding: "7px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12.5, marginBottom: 8 }}
              />
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {ALLOWED_APPLICATION_TRANSITIONS[detailApp.status].length === 0 ? (
                  <span style={{ fontSize: 12, color: "#64748b" }}>This application is in a final state.</span>
                ) : (
                  ALLOWED_APPLICATION_TRANSITIONS[detailApp.status].map((nextSt) => {
                    const meta = APPLICATION_STATUS_META[nextSt];
                    return (
                      <button
                        key={nextSt}
                        type="button"
                        disabled={transitionMutation.isPending}
                        onClick={() => void handleTransition(nextSt)}
                        style={{
                          padding: "6px 10px",
                          borderRadius: 8,
                          border: `1px solid ${meta.border}`,
                          background: meta.bg,
                          color: meta.color,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <ArrowRight size={12} /> {meta.label}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Click-to-WhatsApp Templates (Zero Cost) */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
                WhatsApp Customer Update
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    { key: "RECEIVED", label: "Received" },
                    { key: "DOCS_PENDING", label: "Docs Missing" },
                    { key: "SUBMITTED", label: "Submitted" },
                    { key: "APPROVED", label: "Approved" },
                    { key: "COMPLETED", label: "Cert Ready" },
                    ...(detailApp.balanceDue > 0 ? [{ key: "PAYMENT_REMINDER" as const, label: "Pay Reminder" }] : []),
                  ] as const
                ).map((tpl) => (
                  <a
                    key={tpl.key}
                    href={buildSetuWhatsAppUrl({
                      phone: detailApp.customerPhone,
                      shopName,
                      customerName: detailApp.customerName,
                      serviceName: detailApp.serviceName,
                      applicationNumber: detailApp.applicationNumber,
                      template: tpl.key,
                      portalRef: detailApp.portalReferenceNumber,
                      balanceDue: detailApp.balanceDue,
                    })}
                    onClick={() => {
                      logNotificationMutation.mutate({
                        shopId,
                        customerId: detailApp.customerId,
                        customerName: detailApp.customerName,
                        phone: detailApp.customerPhone,
                        applicationId: detailApp.id,
                        applicationNumber: detailApp.applicationNumber,
                        template: tpl.key,
                        messagePreview: `WhatsApp ${tpl.label} update for ${detailApp.serviceName} (${detailApp.applicationNumber})`,
                      });
                    }}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      borderRadius: 8,
                      border: "1px solid #bbf7d0",
                      background: "#f0fdf4",
                      color: "#15803d",
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    <MessageCircle size={13} /> {tpl.label}
                  </a>
                ))}
              </div>
              {notificationLogs.length > 0 && (
                <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 11.5, color: "#475569" }}>
                  <strong>Outreach Log:</strong>{" "}
                  {notificationLogs
                    .slice(0, 3)
                    .map((n) => `${n.template} (${new Date(n.createdAt).toLocaleDateString()})`)
                    .join(" • ")}
                </div>
              )}
            </div>

            {/* Immutable Status Timeline */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8, textTransform: "uppercase" }}>
                Status Timeline
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {detailHistory.map((h) => (
                  <div key={h.id} style={{ fontSize: 12, color: "#334155", display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <div>
                      <strong>{APPLICATION_STATUS_META[h.toStatus]?.label || h.toStatus}</strong>
                      {h.note ? ` — ${h.note}` : ""}
                    </div>
                    <span style={{ color: "#94a3b8", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <Clock size={11} /> {new Date(h.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Application Modal */}
      {showCreateModal && (
        <SetuModal
          title="Create Setu Application"
          subtitle="Auto-loads document checklist & fee breakdown"
          icon={<FileCheck2 size={18} />}
          maxWidth={540}
          onClose={() => setShowCreateModal(false)}
        >
          <form onSubmit={handleCreateSubmit}>
            <div className="pf-setu-modal-body">
              <div>
                <label className="pf-setu-label">Select Customer *</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                  className="pf-setu-input pf-setu-select"
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="pf-setu-label">Select Government Service *</label>
                <select
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  required
                  className="pf-setu-input pf-setu-select"
                >
                  <option value="">-- Choose Service (Load Gov Catalog if empty) --</option>
                  {activeServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Gov {formatCurrency(s.govFee)} + Shop {formatCurrency(s.serviceCharge)})
                    </option>
                  ))}
                </select>
              </div>

              {chosenService && (
                <div style={{ padding: "10px 12px", borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 12.5, color: "#334155" }}>
                  <strong>Auto-Loaded Required Docs:</strong> {chosenService.requiredDocuments.join(", ")}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="pf-setu-label">Initial Stage</label>
                  <select
                    value={initialStatus}
                    onChange={(e) =>
                      setInitialStatus(e.target.value as "DRAFT" | "DOCUMENTS_PENDING" | "READY_TO_SUBMIT")
                    }
                    className="pf-setu-input pf-setu-select"
                  >
                    <option value="DOCUMENTS_PENDING">Documents Pending</option>
                    <option value="READY_TO_SUBMIT">Ready to Submit</option>
                    <option value="DRAFT">Draft</option>
                  </select>
                </div>

                <div>
                  <label className="pf-setu-label">Portal Reference (Optional)</label>
                  <input
                    type="text"
                    value={portalRefInput}
                    onChange={(e) => setPortalRefInput(e.target.value)}
                    placeholder="Application ID if known"
                    className="pf-setu-input"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <div>
                  <label className="pf-setu-label">Print Charge (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={printingCharge}
                    onChange={(e) => setPrintingCharge(Number(e.target.value) || 0)}
                    className="pf-setu-input"
                  />
                </div>
                <div>
                  <label className="pf-setu-label">Scan Charge (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={scanningCharge}
                    onChange={(e) => setScanningCharge(Number(e.target.value) || 0)}
                    className="pf-setu-input"
                  />
                </div>
                <div>
                  <label className="pf-setu-label">Other Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={otherCharge}
                    onChange={(e) => setOtherCharge(Number(e.target.value) || 0)}
                    className="pf-setu-input"
                  />
                </div>
              </div>

              <div>
                <label className="pf-setu-label">Operator Notes</label>
                <textarea
                  rows={2}
                  value={operatorNotes}
                  onChange={(e) => setOperatorNotes(e.target.value)}
                  placeholder="Missing signatures, applicant instructions..."
                  className="pf-setu-input"
                  style={{ minHeight: 72, resize: "vertical" }}
                />
              </div>

              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "linear-gradient(135deg, #eef2ff 0%, #f5f3ff 100%)",
                  border: "1px solid #c7d2fe",
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: "#3730a3",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>Estimated Customer Total</span>
                <span style={{ fontSize: 16 }}>{formatCurrency(feePreview.totalAmount)}</span>
              </div>
            </div>

            <div className="pf-setu-modal-footer">
              <button type="button" onClick={() => setShowCreateModal(false)} className="pf-btn pf-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={createMutation.isPending} className="pf-btn pf-btn-primary">
                {createMutation.isPending ? "Creating..." : "Create Application"}
              </button>
            </div>
          </form>
        </SetuModal>
      )}

      {showPackageModal && detailApp && (
        <SetuPackageGeneratorModal
          shopId={shopId}
          application={detailApp}
          vaultDocs={customerVaultDocs}
          onClose={() => setShowPackageModal(false)}
          onOrderQueued={(orderNumber) => {
            setBatchStatusMsg(`Application Package sent to Print Queue as Order #${orderNumber}`);
            onOrderQueued?.(orderNumber);
          }}
        />
      )}
    </div>
  );
}
