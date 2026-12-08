"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { QUICK_ISSUE_TEMPLATES, type QuickIssueTemplate } from "@/lib/quick-issues";
import {
  createOrderIssueClient,
  performOwnerIssueActionClient,
  resolveAuthorizedAssetUrl,
} from "@/lib/issue-client";
import type {
  OrderActivityEvent,
  OrderFileVersion,
  OrderIssue,
  PrintOrder,
} from "@/lib/types";
import { formatDate, formatFileSize } from "@/lib/utils";

interface OrderIssueOwnerPanelProps {
  order: PrintOrder;
  issues: OrderIssue[];
  fileVersions: OrderFileVersion[];
  activity: OrderActivityEvent[];
  loading: boolean;
  isReadOnly?: boolean;
  ownerId: string;
  ownerName?: string;
  onSyncBundle: (next: {
    order?: Partial<PrintOrder>;
    issues?: OrderIssue[];
    fileVersions?: OrderFileVersion[];
    newActivities?: OrderActivityEvent[];
  }) => void;
  onPreviewAsset: (asset: {
    name: string;
    url?: string;
    mime?: string;
    storagePath?: string;
  }) => void;
  onCloseParent?: () => void;
}

const ISSUE_STATE_STYLES: Record<
  OrderIssue["status"],
  { label: string; bg: string; color: string; border: string }
> = {
  OPEN: {
    label: "OPEN • Awaiting Customer",
    bg: "#fef3c7",
    color: "#b45309",
    border: "#fcd34d",
  },
  CUSTOMER_RESPONDED: {
    label: "CUSTOMER RESPONDED • Review Now",
    bg: "#ede9fe",
    color: "#6d28d9",
    border: "#c4b5fd",
  },
  RESOLVED: {
    label: "RESOLVED",
    bg: "#dcfce7",
    color: "#15803d",
    border: "#86efac",
  },
  CANCELLED: {
    label: "CANCELLED",
    bg: "#f1f5f9",
    color: "#64748b",
    border: "#cbd5e1",
  },
};

export function OrderIssueOwnerPanel({
  order,
  issues,
  fileVersions,
  activity,
  loading,
  isReadOnly = false,
  ownerId,
  ownerName,
  onSyncBundle,
  onPreviewAsset,
  onCloseParent,
}: OrderIssueOwnerPanelProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<QuickIssueTemplate>(
    QUICK_ISSUE_TEMPLATES[0]
  );
  const [customTitle, setCustomTitle] = useState(QUICK_ISSUE_TEMPLATES[0].title);
  const [draftMessage, setDraftMessage] = useState(
    QUICK_ISSUE_TEMPLATES[0].defaultMessage
  );
  const [showFollowUpComposer, setShowFollowUpComposer] = useState(false);
  const [resolutionNote, setResolutionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const activeIssue =
    issues.find((i) => i.issueId === order.activeIssueId) ||
    issues.find((i) => i.status === "OPEN" || i.status === "CUSTOMER_RESPONDED") ||
    null;

  const pastIssues = issues.filter(
    (i) => !activeIssue || i.issueId !== activeIssue.issueId
  );

  const canFlagIssue = ![
    "PRINTING",
    "QUALITY_CHECK",
    "READY",
    "COLLECTED",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
  ].includes(order.status);

  const handleSelectTemplate = (tpl: QuickIssueTemplate) => {
    setSelectedTemplate(tpl);
    setCustomTitle(tpl.title);
    setDraftMessage(tpl.defaultMessage);
    setActionError(null);
  };

  const handleSendIssueRequest = async () => {
    if (submitting || isReadOnly) return;
    if (activeIssue?.status === "OPEN") {
      setActionError(
        "An open issue is already awaiting customer response. Resolve or cancel it first."
      );
      return;
    }

    const title = customTitle.trim() || selectedTemplate.title;
    const message = draftMessage.trim();
    if (!message) {
      setActionError("Please enter a message explaining what the customer needs to fix.");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await createOrderIssueClient({
        order,
        type: selectedTemplate.type,
        category: selectedTemplate.category,
        title,
        message,
        ownerId,
        ownerName,
      });

      const updatedIssues = [
        res.issue,
        ...issues.map((i) =>
          activeIssue &&
          activeIssue.status === "CUSTOMER_RESPONDED" &&
          i.issueId === activeIssue.issueId
            ? {
                ...i,
                status: "RESOLVED" as const,
                resolutionNote: "Follow-up correction requested by shop.",
                resolvedAt: res.issue.createdAt,
              }
            : i
        ),
      ];

      onSyncBundle({
        order: res.order,
        issues: updatedIssues,
        fileVersions: res.fileVersions,
        newActivities: res.activities,
      });

      setShowFollowUpComposer(false);
      setActionSuccess(
        `Sent "${title}" request to customer. Order status moved to Action Required.`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to send issue request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerAction = async (
    action: "MARK_REVIEWED" | "APPROVE_VERSION" | "RESOLVE" | "CANCEL",
    opts?: { versionId?: string; acceptOrder?: boolean }
  ) => {
    const targetIssue = activeIssue || issues[0];
    if (!targetIssue || submitting || isReadOnly) return;

    setSubmitting(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await performOwnerIssueActionClient({
        order,
        issueId: targetIssue.issueId,
        action,
        versionId: opts?.versionId,
        resolutionNote: action === "RESOLVE" ? resolutionNote.trim() : undefined,
        acceptOrder: Boolean(opts?.acceptOrder),
        expectedVersion: targetIssue.version,
        ownerId,
        ownerName,
      });

      const mergedVersionsMap = new Map<string, OrderFileVersion>();
      fileVersions.forEach((v) => mergedVersionsMap.set(v.versionId, v));
      res.updatedVersions.forEach((v) => mergedVersionsMap.set(v.versionId, v));

      onSyncBundle({
        order: res.order,
        issues: issues.map((i) =>
          i.issueId === res.issue.issueId ? res.issue : i
        ),
        fileVersions: Array.from(mergedVersionsMap.values()).sort(
          (a, b) => a.versionNumber - b.versionNumber
        ),
        newActivities: res.activities,
      });

      if (action === "APPROVE_VERSION") {
        setActionSuccess("Approved selected file version as the active print source.");
      } else if (action === "MARK_REVIEWED") {
        setActionSuccess("Marked customer response as reviewed.");
      } else if (action === "CANCEL") {
        setActionSuccess("Issue request cancelled.");
      } else if (opts?.acceptOrder) {
        setActionSuccess("Issue resolved and order accepted into print queue!");
        setResolutionNote("");
        onCloseParent?.();
      } else {
        setActionSuccess("Issue marked resolved.");
        setResolutionNote("");
      }
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to update issue."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAuthorizedAsset = async (
    fileName: string,
    storagePath?: string,
    fileUrl?: string,
    mime?: string
  ) => {
    const url = await resolveAuthorizedAssetUrl({
      order,
      storagePath,
      fileUrl,
      download: false,
    });
    onPreviewAsset({
      name: fileName,
      url: url || undefined,
      mime,
      storagePath,
    });
  };

  const handleDownloadAuthorizedAsset = async (
    fileName: string,
    storagePath?: string,
    fileUrl?: string
  ) => {
    const url = await resolveAuthorizedAssetUrl({
      order,
      storagePath,
      fileUrl,
      download: true,
    });
    if (!url) {
      setActionError(`Could not resolve download link for "${fileName}".`);
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const fileTemplates = QUICK_ISSUE_TEMPLATES.filter((t) => t.category === "FILE");
  const paymentTemplates = QUICK_ISSUE_TEMPLATES.filter(
    (t) => t.category === "PAYMENT"
  );
  const customTemplate = QUICK_ISSUE_TEMPLATES.find(
    (t) => t.category === "CUSTOM"
  )!;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* FILE VERSION MANAGEMENT TABLE */}
      {fileVersions.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: "#64748b",
              letterSpacing: "0.07em",
              textTransform: "uppercase",
              marginBottom: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <FileCheck2 size={12} />
              File Versions ({fileVersions.length})
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: "none", letterSpacing: 0 }}>
              Original V1 is always preserved
            </span>
          </div>

          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              overflow: "hidden",
            }}
          >
            {fileVersions.map((ver, idx) => {
              const isActiveSource = ver.isActivePrintSource;
              const badge = isActiveSource
                ? {
                    text: ver.versionNumber === 1 ? "Original • Active Print" : "Active Print Source",
                    bg: "#dcfce7",
                    color: "#15803d",
                    border: "#86efac",
                  }
                : ver.versionNumber === 1
                  ? {
                      text: "Original",
                      bg: "#f1f5f9",
                      color: "#475569",
                      border: "#cbd5e1",
                    }
                  : ver.reviewStatus === "PENDING_REVIEW"
                    ? {
                        text: "Latest • Needs Review",
                        bg: "#fef3c7",
                        color: "#b45309",
                        border: "#fcd34d",
                      }
                    : {
                        text: "Approved",
                        bg: "#eff6ff",
                        color: "#1d4ed8",
                        border: "#bfdbfe",
                      };

              return (
                <div
                  key={ver.versionId}
                  style={{
                    padding: "10px 14px",
                    borderTop: idx > 0 ? "1px solid #f1f5f9" : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    background: isActiveSource ? "rgba(240, 253, 244, 0.45)" : "#ffffff",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        padding: "3px 8px",
                        borderRadius: 7,
                        background: "#0f172a",
                        color: "#ffffff",
                        fontFamily: "monospace",
                        flexShrink: 0,
                      }}
                    >
                      {ver.label}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#0f172a",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ver.fileName}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                        {formatFileSize(ver.fileSize || 0)} • {ver.pageCount || 1}{" "}
                        {ver.pageCount === 1 ? "page" : "pages"} •{" "}
                        {formatDate(ver.uploadedAt)}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: "3px 8px",
                        borderRadius: 999,
                        background: badge.bg,
                        color: badge.color,
                        border: `1px solid ${badge.border}`,
                      }}
                    >
                      {badge.text}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenAuthorizedAsset(
                          ver.fileName,
                          ver.storagePath,
                          ver.fileUrl,
                          ver.mimeType
                        )
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 9px",
                        borderRadius: 8,
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                        color: "#334155",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Eye size={12} /> Preview
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadAuthorizedAsset(
                          ver.fileName,
                          ver.storagePath,
                          ver.fileUrl
                        )
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 9px",
                        borderRadius: 8,
                        border: "1px solid transparent",
                        background: "#f1f5f9",
                        color: "#334155",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Download size={12} /> Download
                    </button>
                    {!isReadOnly && !isActiveSource && activeIssue && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void handleOwnerAction("APPROVE_VERSION", {
                            versionId: ver.versionId,
                          })
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: "1px solid #86efac",
                          background: "#ecfdf5",
                          color: "#15803d",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: submitting ? "not-allowed" : "pointer",
                        }}
                      >
                        <Check size={12} /> Set Active Print
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* REQUEST CUSTOMER ACTION / QUICK ISSUES */}
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: "#64748b",
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            marginBottom: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ShieldAlert size={12} />
            Request Customer Action (Without Rejecting Order)
          </span>
          {loading && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, textTransform: "none" }}>
              <Loader2 size={11} style={{ animation: "spin 1s linear infinite" }} /> Syncing...
            </span>
          )}
        </div>

        {actionError && (
          <div
            style={{
              marginBottom: 10,
              padding: "10px 12px",
              borderRadius: 10,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>{actionError}</span>
          </div>
        )}

        {actionSuccess && (
          <div
            style={{
              marginBottom: 10,
              padding: "10px 12px",
              borderRadius: 10,
              background: "#f0fdf4",
              border: "1px solid #86efac",
              color: "#15803d",
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* Active Issue Card (OPEN or CUSTOMER_RESPONDED) */}
        {activeIssue && (
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              background:
                activeIssue.status === "CUSTOMER_RESPONDED"
                  ? "#faf5ff"
                  : "#fffbeb",
              border:
                activeIssue.status === "CUSTOMER_RESPONDED"
                  ? "1.5px solid #c4b5fd"
                  : "1.5px solid #fcd34d",
              marginBottom: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
                  {activeIssue.title}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    padding: "3px 9px",
                    borderRadius: 999,
                    background: ISSUE_STATE_STYLES[activeIssue.status].bg,
                    color: ISSUE_STATE_STYLES[activeIssue.status].color,
                    border: `1px solid ${ISSUE_STATE_STYLES[activeIssue.status].border}`,
                  }}
                >
                  {ISSUE_STATE_STYLES[activeIssue.status].label}
                </span>
              </div>
              <span style={{ fontSize: 11, color: "#64748b" }}>
                Sent {formatDate(activeIssue.createdAt)}
              </span>
            </div>

            <p style={{ fontSize: 12.5, color: "#334155", margin: "0 0 10px", lineHeight: 1.5 }}>
              {activeIssue.message}
            </p>

            {/* Customer Response Section */}
            {activeIssue.customerResponse ? (
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid #ddd6fe",
                  borderRadius: 12,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#6d28d9" }}>
                    Customer Response
                  </span>
                  <span style={{ fontSize: 11, color: "#64748b" }}>
                    {formatDate(activeIssue.customerResponse.respondedAt)}
                  </span>
                </div>

                {activeIssue.customerResponse.message && (
                  <p style={{ fontSize: 12.5, color: "#0f172a", margin: "0 0 8px", fontStyle: "italic" }}>
                    &ldquo;{activeIssue.customerResponse.message}&rdquo;
                  </p>
                )}

                {activeIssue.customerResponse.upiRefNumber && (
                  <div
                    style={{
                      display: "inline-block",
                      fontSize: 11.5,
                      fontFamily: "monospace",
                      background: "#fef3c7",
                      color: "#78350f",
                      border: "1px solid #fcd34d",
                      padding: "3px 9px",
                      borderRadius: 7,
                      marginBottom: 8,
                    }}
                  >
                    Submitted UTR: <strong>{activeIssue.customerResponse.upiRefNumber}</strong>
                  </div>
                )}

                {activeIssue.customerResponse.attachments.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {activeIssue.customerResponse.attachments.map((att) => (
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
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <FileText size={14} color="#4f46e5" />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
                              {att.fileName}
                              {att.versionNumber ? ` (V${att.versionNumber})` : ""}
                            </div>
                            <div style={{ fontSize: 11, color: "#64748b" }}>
                              {att.kind === "PAYMENT_PROOF"
                                ? "Payment Screenshot / Proof"
                                : "Corrected Print File"}{" "}
                              • {formatFileSize(att.fileSize)}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAuthorizedAsset(
                                att.fileName,
                                att.storagePath,
                                att.fileUrl,
                                att.mimeType
                              )
                            }
                            style={{
                              padding: "5px 9px",
                              borderRadius: 7,
                              border: "1px solid #e2e8f0",
                              background: "#ffffff",
                              color: "#334155",
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <Eye size={12} /> Preview
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDownloadAuthorizedAsset(
                                att.fileName,
                                att.storagePath,
                                att.fileUrl
                              )
                            }
                            style={{
                              padding: "5px 9px",
                              borderRadius: 7,
                              border: "1px solid transparent",
                              background: "#e2e8f0",
                              color: "#1e293b",
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <Download size={12} /> Download
                          </button>
                          {att.kind === "CORRECTED_FILE" && att.versionId && !isReadOnly && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                void handleOwnerAction("APPROVE_VERSION", {
                                  versionId: att.versionId,
                                })
                              }
                              style={{
                                padding: "5px 9px",
                                borderRadius: 7,
                                border: "1px solid #86efac",
                                background: "#ecfdf5",
                                color: "#15803d",
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <Check size={12} /> Approve for Print
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeIssue.ownerReviewedAt && (
                  <div style={{ fontSize: 11, color: "#059669", fontWeight: 700, marginTop: 8 }}>
                    ✓ Reviewed by shop at {formatDate(activeIssue.ownerReviewedAt)}
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 9,
                  background: "rgba(255,255,255,0.7)",
                  border: "1px dashed #fbbf24",
                  fontSize: 12,
                  color: "#92400e",
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Clock size={13} />
                <span>Waiting for customer to upload corrected file or response.</span>
              </div>
            )}

            {/* Resolution controls */}
            {!isReadOnly && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input
                  type="text"
                  className="pf-input"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Optional resolution note (e.g., V2 approved for printing)"
                  style={{ fontSize: 12.5, padding: "8px 11px", background: "#ffffff" }}
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {activeIssue.status === "CUSTOMER_RESPONDED" &&
                    !activeIssue.ownerReviewedAt && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleOwnerAction("MARK_REVIEWED")}
                        style={{
                          padding: "7px 12px",
                          borderRadius: 9,
                          border: "1px solid #c4b5fd",
                          background: "#ffffff",
                          color: "#6d28d9",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Mark Reviewed
                      </button>
                    )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void handleOwnerAction("RESOLVE", {
                        versionId: activeIssue.customerResponse?.attachments.find(
                          (a) => a.kind === "CORRECTED_FILE" && a.versionId
                        )?.versionId,
                      })
                    }
                    style={{
                      padding: "7px 12px",
                      borderRadius: 9,
                      border: "1px solid #86efac",
                      background: "#ffffff",
                      color: "#15803d",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Check size={13} /> Mark Resolved
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void handleOwnerAction("RESOLVE", {
                        acceptOrder: true,
                        versionId: activeIssue.customerResponse?.attachments.find(
                          (a) => a.kind === "CORRECTED_FILE" && a.versionId
                        )?.versionId,
                      })
                    }
                    style={{
                      padding: "7px 14px",
                      borderRadius: 9,
                      border: "none",
                      background: "linear-gradient(135deg, #16a34a, #059669)",
                      color: "#ffffff",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <CheckCircle2 size={13} /> Resolve &amp; Accept Order
                  </button>

                  {activeIssue.status === "CUSTOMER_RESPONDED" && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setShowFollowUpComposer((v) => !v)}
                      style={{
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "1px solid #fcd34d",
                        background: "#fffbeb",
                        color: "#b45309",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {showFollowUpComposer
                        ? "Hide Follow-up"
                        : "Request 2nd Correction"}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleOwnerAction("CANCEL")}
                    style={{
                      padding: "7px 12px",
                      borderRadius: 9,
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      color: "#64748b",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <XCircle size={13} /> Cancel Issue
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quick Issues Composer (visible when no OPEN issue or owner toggled follow-up) */}
        {canFlagIssue &&
          !isReadOnly &&
          (!activeIssue ||
            (activeIssue.status === "CUSTOMER_RESPONDED" &&
              showFollowUpComposer)) && (
            <div
              style={{
                padding: 16,
                borderRadius: 14,
                background: "#ffffff",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  color: "#0f172a",
                  marginBottom: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <MessageSquarePlus size={15} color="#2563eb" />
                <span>Quick Issues</span>
              </div>

              {/* File Issues */}
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 6 }}>
                  File Issues
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {fileTemplates.map((tpl) => {
                    const active = selectedTemplate.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: active ? "1.5px solid #2563eb" : "1px solid #e2e8f0",
                          background: active ? "#eff6ff" : "#f8fafc",
                          color: active ? "#1d4ed8" : "#334155",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {tpl.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Payment Issues + Custom */}
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 6 }}>
                  Payment &amp; Custom Issues
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {[...paymentTemplates, customTemplate].map((tpl) => {
                    const active = selectedTemplate.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: active ? "1.5px solid #d97706" : "1px solid #e2e8f0",
                          background: active ? "#fffbeb" : "#f8fafc",
                          color: active ? "#b45309" : "#334155",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {tpl.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable Title & Message Preview */}
              {selectedTemplate.category === "CUSTOM" && (
                <input
                  type="text"
                  className="pf-input"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Issue title (e.g., Margin adjustment needed)"
                  style={{ fontSize: 12.5, marginBottom: 8, padding: "8px 11px" }}
                />
              )}

              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 5 }}>
                Customer Message Preview (Editable)
              </label>
              <textarea
                rows={3}
                className="pf-input"
                value={draftMessage}
                onChange={(e) => setDraftMessage(e.target.value)}
                placeholder="Write clear instructions for the customer..."
                style={{ fontSize: 12.5, padding: "9px 11px", resize: "vertical", marginBottom: 10 }}
              />

              <button
                type="button"
                disabled={submitting || !draftMessage.trim()}
                onClick={() => void handleSendIssueRequest()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "9px 16px",
                  borderRadius: 10,
                  border: "none",
                  background: "linear-gradient(135deg, #d97706, #ea580c)",
                  color: "#ffffff",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: submitting || !draftMessage.trim() ? "not-allowed" : "pointer",
                  opacity: submitting || !draftMessage.trim() ? 0.65 : 1,
                }}
              >
                {submitting ? (
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                ) : (
                  <Send size={14} />
                )}
                <span>
                  {submitting ? "Sending Request..." : "Send Request to Customer"}
                </span>
              </button>
            </div>
          )}
      </div>

      {/* ISSUE HISTORY & ACTIVITY TIMELINE */}
      {(pastIssues.length > 0 || activity.length > 0) && (
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: "#64748b",
              letterSpacing: "0.07em",
              textTransform: "uppercase",
              marginBottom: 8,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <History size={12} />
            <span>Issue History &amp; Activity Timeline ({activity.length})</span>
          </div>

          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {pastIssues.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingBottom: 8, borderBottom: "1px dashed #e2e8f0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>
                  Previous Issues ({pastIssues.length})
                </div>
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
                      <strong style={{ color: "#0f172a" }}>{iss.title}</strong>
                      <span style={{ color: "#64748b" }}> — {iss.message}</span>
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: ISSUE_STATE_STYLES[iss.status].bg,
                        color: ISSUE_STATE_STYLES[iss.status].color,
                      }}
                    >
                      {iss.status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {activity.map((ev) => (
                <div
                  key={ev.activityId}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 9,
                    fontSize: 12,
                  }}
                >
                  <Sparkles
                    size={13}
                    color={
                      ev.actorRole === "CUSTOMER"
                        ? "#2563eb"
                        : ev.actorRole === "OWNER"
                          ? "#059669"
                          : "#64748b"
                    }
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontWeight: 700, color: "#0f172a" }}>
                      {ev.message}
                    </span>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                      {formatDate(ev.timestamp)} • {ev.actorName || ev.actorRole}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
