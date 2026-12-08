"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Send,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  resolveAuthorizedAssetUrl,
  submitCustomerResponseClient,
  uploadIssueAttachmentClient,
} from "@/lib/issue-client";
import type {
  IssueAttachment,
  OrderActivityEvent,
  OrderFileVersion,
  OrderIssue,
  PrintOrder,
} from "@/lib/types";
import { formatDate, formatFileSize } from "@/lib/utils";

interface CustomerIssuePanelProps {
  order: PrintOrder;
  issues: OrderIssue[];
  fileVersions: OrderFileVersion[];
  activity: OrderActivityEvent[];
  loading: boolean;
  customerId: string;
  onSyncBundle: (next: {
    order?: Partial<PrintOrder>;
    issues?: OrderIssue[];
    fileVersions?: OrderFileVersion[];
    newActivities?: OrderActivityEvent[];
  }) => void;
}

async function estimateFilePages(file: File): Promise<number> {
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name)) {
    return 1;
  }
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    try {
      const buf = await file.arrayBuffer();
      const text = new TextDecoder("latin1").decode(buf);
      const countRegex = /\/Type\s*\/Pages[^>]*\/Count\s+(\d+)/gi;
      let match: RegExpExecArray | null;
      let maxCount = 0;
      while ((match = countRegex.exec(text)) !== null) {
        const c = parseInt(match[1], 10);
        if (c > maxCount) maxCount = c;
      }
      if (maxCount > 0) return maxCount;
      const pageMatches = text.match(/\/Type\s*\/Page\b/g);
      if (pageMatches && pageMatches.length > 0) return pageMatches.length;
    } catch {
      return 1;
    }
  }
  return 1;
}

export function CustomerIssuePanel({
  order,
  issues,
  fileVersions,
  activity,
  loading,
  customerId,
  onSyncBundle,
}: CustomerIssuePanelProps) {
  const activeIssue =
    issues.find((i) => i.issueId === order.activeIssueId) ||
    issues.find((i) => i.status === "OPEN" || i.status === "CUSTOMER_RESPONDED") ||
    null;

  const pastIssues = issues.filter(
    (i) => !activeIssue || i.issueId !== activeIssue.issueId
  );

  const [uploadKind, setUploadKind] = useState<"CORRECTED_FILE" | "PAYMENT_PROOF">(
    () => (activeIssue?.category === "PAYMENT" ? "PAYMENT_PROOF" : "CORRECTED_FILE")
  );
  const [responseText, setResponseText] = useState("");
  const [utrRef, setUtrRef] = useState("");
  const [stagedAttachments, setStagedAttachments] = useState<IssueAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveUploadKind: "CORRECTED_FILE" | "PAYMENT_PROOF" =
    activeIssue?.category === "PAYMENT"
      ? "PAYMENT_PROOF"
      : activeIssue?.category === "FILE"
        ? "CORRECTED_FILE"
        : uploadKind;

  const currentAttachments = [
    ...(activeIssue?.attachments || []),
    ...stagedAttachments.filter(
      (s) =>
        !(activeIssue?.attachments || []).some(
          (a) => a.attachmentId === s.attachmentId
        )
    ),
  ];

  const handleUploadFile = async (file: File) => {
    if (!activeIssue || uploading) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setFailedFile(null);
    setUploading(true);
    setUploadProgress(5);
    setUploadingFileName(file.name);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const pageCount =
        effectiveUploadKind === "CORRECTED_FILE"
          ? await estimateFilePages(file)
          : 1;

      const res = await uploadIssueAttachmentClient({
        order,
        issueId: activeIssue.issueId,
        file,
        kind: effectiveUploadKind,
        pageCount,
        customerId,
        onProgress: (pct) => setUploadProgress(pct),
        signal: controller.signal,
      });

      setStagedAttachments((prev) => [...prev, res.attachment]);

      const nextVersions = res.fileVersion
        ? [...fileVersions, res.fileVersion]
        : fileVersions;

      onSyncBundle({
        order: res.order,
        issues: issues.map((i) =>
          i.issueId === res.issue.issueId ? res.issue : i
        ),
        fileVersions: nextVersions,
        newActivities: [res.activity],
      });

      setSuccessMsg(
        res.fileVersion
          ? `Uploaded "${file.name}" (${res.fileVersion.label}) — click "Send Response" to notify the shop.`
          : `Uploaded payment proof "${file.name}" — click "Send Response" to notify the shop.`
      );
    } catch (err: unknown) {
      setFailedFile(file);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Upload interrupted. Please retry."
      );
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadingFileName(null);
      abortControllerRef.current = null;
    }
  };

  const handleCancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  const handleSendResponse = async () => {
    if (!activeIssue || submitting || uploading) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (
      !responseText.trim() &&
      !utrRef.trim() &&
      currentAttachments.length === 0
    ) {
      setErrorMsg(
        "Please upload a corrected file/screenshot or write a brief response before sending."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitCustomerResponseClient({
        order,
        issueId: activeIssue.issueId,
        message: responseText.trim() || undefined,
        upiRefNumber: utrRef.trim() || undefined,
        attachments: currentAttachments,
        expectedVersion: activeIssue.version,
        customerId,
      });

      onSyncBundle({
        order: res.order,
        issues: issues.map((i) =>
          i.issueId === res.issue.issueId ? res.issue : i
        ),
        newActivities: [res.activity],
      });

      setResponseText("");
      setUtrRef("");
      setStagedAttachments([]);
      setSuccessMsg(
        "Your correction was sent to the print shop on this same order!"
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not send response. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAsset = async (
    storagePath?: string,
    fileUrl?: string
  ) => {
    const url = await resolveAuthorizedAssetUrl({
      order,
      storagePath,
      fileUrl,
      download: false,
    });
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 16 }}>
      {/* ACTIVE ISSUE / ACTION REQUIRED CARD */}
      {activeIssue && (
        <div
          className="pf-animate-in"
          style={{
            background:
              activeIssue.status === "OPEN"
                ? "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)"
                : "linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)",
            border:
              activeIssue.status === "OPEN"
                ? "2px solid #f59e0b"
                : "2px solid #8b5cf6",
            borderRadius: 18,
            padding: 18,
            boxShadow: "0 10px 26px rgba(15, 23, 42, 0.08)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {activeIssue.status === "OPEN" ? (
                <AlertTriangle size={20} color="#d97706" />
              ) : (
                <Clock size={20} color="#6d28d9" />
              )}
              <h2
                style={{
                  fontSize: 16.5,
                  fontWeight: 900,
                  margin: 0,
                  color: activeIssue.status === "OPEN" ? "#92400e" : "#4c1d95",
                }}
              >
                {activeIssue.status === "OPEN"
                  ? "Action Required – Please Fix Your Order"
                  : "Correction Sent – Awaiting Shop Review"}
              </h2>
            </div>

            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: "3px 10px",
                borderRadius: 999,
                background: "#ffffff",
                color: activeIssue.status === "OPEN" ? "#b45309" : "#6d28d9",
                border:
                  activeIssue.status === "OPEN"
                    ? "1px solid #fcd34d"
                    : "1px solid #c4b5fd",
              }}
            >
              {activeIssue.status === "OPEN" ? "OPEN" : "CUSTOMER RESPONDED"}
            </span>
          </div>

          <div
            style={{
              background: "#ffffff",
              borderRadius: 12,
              padding: 14,
              border: "1px solid rgba(15, 23, 42, 0.08)",
              marginBottom: 12,
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
              &lt;{activeIssue.title}&gt;
            </div>
            <p style={{ fontSize: 13, color: "#334155", margin: 0, lineHeight: 1.5 }}>
              {activeIssue.message}
            </p>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
              Requested {formatDate(activeIssue.createdAt)} • Same Order #{order.orderNumber} (no new order needed)
            </div>
          </div>

          {activeIssue.ownerReviewedAt && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                background: "#ecfdf5",
                border: "1px solid #86efac",
                color: "#15803d",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <CheckCircle2 size={15} />
              <span>
                Shop owner reviewed your response at {formatDate(activeIssue.ownerReviewedAt)}
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                fontSize: 12,
                marginBottom: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span>{errorMsg}</span>
              {failedFile && (
                <button
                  type="button"
                  onClick={() => void handleUploadFile(failedFile)}
                  className="pf-btn pf-btn-secondary pf-btn-sm"
                  style={{ fontSize: 11.5 }}
                >
                  Retry Upload
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 10,
                background: "#f0fdf4",
                border: "1px solid #86efac",
                color: "#15803d",
                fontSize: 12,
                fontWeight: 600,
                marginBottom: 10,
              }}
            >
              {successMsg}
            </div>
          )}

          {/* Upload Area */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: 12,
              padding: 14,
              border: "1px solid #e2e8f0",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {activeIssue.category === "CUSTOM" && (
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setUploadKind("CORRECTED_FILE")}
                  className={`pf-option ${effectiveUploadKind === "CORRECTED_FILE" ? "pf-option-active" : ""}`}
                  style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                >
                  Corrected Document
                </button>
                <button
                  type="button"
                  onClick={() => setUploadKind("PAYMENT_PROOF")}
                  className={`pf-option ${effectiveUploadKind === "PAYMENT_PROOF" ? "pf-option-active" : ""}`}
                  style={{ flex: 1, fontSize: 12, padding: "7px 10px" }}
                >
                  Payment Screenshot
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept={
                effectiveUploadKind === "PAYMENT_PROOF"
                  ? "image/png,image/jpeg,image/webp,application/pdf"
                  : ".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
              }
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUploadFile(file);
                }
                e.target.value = "";
              }}
            />

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={uploading || submitting}
                onClick={() => fileInputRef.current?.click()}
                className="pf-btn pf-btn-secondary"
                style={{ fontWeight: 700, fontSize: 13, gap: 6 }}
              >
                {effectiveUploadKind === "PAYMENT_PROOF" ? (
                  <ImageIcon size={15} />
                ) : (
                  <Upload size={15} />
                )}
                <span>
                  {effectiveUploadKind === "PAYMENT_PROOF"
                    ? "Upload Payment Proof"
                    : "Upload Corrected File"}
                </span>
              </button>
              <span style={{ fontSize: 11.5, color: "#64748b" }}>
                Original files stay preserved as V1.
              </span>
            </div>

            {/* Live Upload Progress */}
            {uploading && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#1d4ed8",
                    marginBottom: 6,
                  }}
                >
                  <span>Uploading {uploadingFileName}... {uploadProgress}%</span>
                  <button
                    type="button"
                    onClick={handleCancelUpload}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#dc2626",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                    }}
                  >
                    <X size={12} /> Cancel
                  </button>
                </div>
                <div style={{ height: 6, background: "#dbeafe", borderRadius: 999, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${uploadProgress}%`,
                      background: "#2563eb",
                      transition: "width 0.15s ease",
                    }}
                  />
                </div>
              </div>
            )}

            {/* Attached Files for this Issue */}
            {currentAttachments.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {currentAttachments.map((att) => (
                  <div
                    key={att.attachmentId}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 9,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <FileText size={14} color="#2563eb" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
                          {att.fileName}
                          {att.versionNumber ? ` (V${att.versionNumber})` : ""}
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          {formatFileSize(att.fileSize)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOpenAsset(att.storagePath, att.fileUrl)}
                      className="pf-btn pf-btn-ghost pf-btn-sm"
                      style={{ fontSize: 11.5, gap: 4 }}
                    >
                      <Eye size={12} /> View
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(activeIssue.category === "PAYMENT" ||
              activeIssue.category === "CUSTOM") && (
              <input
                type="text"
                className="pf-input"
                value={utrRef}
                onChange={(e) => setUtrRef(e.target.value)}
                placeholder="Optional UPI / UTR reference number (e.g. 412988102394)"
                style={{ fontSize: 12.5 }}
              />
            )}

            <textarea
              rows={2}
              className="pf-input"
              value={responseText}
              onChange={(e) => setResponseText(e.target.value)}
              placeholder="Add a message for the shop owner (optional if file attached)..."
              style={{ fontSize: 12.5, resize: "vertical" }}
            />

            <button
              type="button"
              disabled={submitting || uploading}
              onClick={() => void handleSendResponse()}
              className="pf-btn pf-btn-primary pf-btn-full"
              style={{ fontWeight: 800, gap: 6 }}
            >
              {submitting ? (
                <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
              ) : (
                <Send size={15} />
              )}
              <span>{submitting ? "Sending Response..." : "Send Response"}</span>
            </button>
          </div>
        </div>
      )}

      {/* FILE VERSION HISTORY */}
      {fileVersions.length > 0 && (
        <div className="pf-glass pf-animate-in" style={{ padding: 18 }}>
          <h3
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: "var(--pf-text-tertiary)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 10,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <FileCheck2 size={13} />
            FILE VERSIONS ({fileVersions.length})
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {fileVersions.map((ver) => (
              <div
                key={ver.versionId}
                style={{
                  padding: "9px 12px",
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "2px 7px",
                      borderRadius: 6,
                      background: "#0f172a",
                      color: "#ffffff",
                      fontFamily: "monospace",
                    }}
                  >
                    {ver.label}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
                      {ver.fileName}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>
                      {formatDate(ver.uploadedAt)}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 9px",
                    borderRadius: 999,
                    background: ver.isActivePrintSource ? "#dcfce7" : "#f1f5f9",
                    color: ver.isActivePrintSource ? "#15803d" : "#475569",
                  }}
                >
                  {ver.isActivePrintSource
                    ? ver.versionNumber === 1
                      ? "Original (Active)"
                      : "Approved (Active)"
                    : ver.reviewStatus === "PENDING_REVIEW"
                      ? "Pending Review"
                      : "Saved Version"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ISSUE HISTORY & ACTIVITY TIMELINE */}
      {(pastIssues.length > 0 || activity.length > 0 || loading) && (
        <div className="pf-glass pf-animate-in" style={{ padding: 18 }}>
          <h3
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: "var(--pf-text-tertiary)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <History size={13} />
              ISSUE HISTORY &amp; ACTIVITY TIMELINE
            </span>
            {loading && <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />}
          </h3>

          {pastIssues.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12, paddingBottom: 10, borderBottom: "1px dashed #e2e8f0" }}>
              {pastIssues.map((iss) => (
                <div
                  key={iss.issueId}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    fontSize: 12,
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong>{iss.title}</strong>: {iss.message}
                  </div>
                  <span style={{ fontWeight: 700, color: "#15803d" }}>{iss.status}</span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {activity.map((ev) => (
              <div
                key={ev.activityId}
                style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12 }}
              >
                <Sparkles
                  size={13}
                  color={ev.actorRole === "OWNER" ? "#d97706" : "#2563eb"}
                  style={{ marginTop: 2, flexShrink: 0 }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, color: "var(--pf-text-primary)" }}>
                    {ev.message}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--pf-text-tertiary)" }}>
                    {formatDate(ev.timestamp)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
