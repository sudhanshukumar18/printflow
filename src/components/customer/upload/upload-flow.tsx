"use client";

import React, { useState, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Upload, FileText, Image as ImageIcon, ArrowLeft, ArrowRight,
  CheckCircle, AlertCircle, Trash2, Eye, Plus, ShieldCheck, Layers, Sparkles, X, Pencil,
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatFileSize } from "@/lib/utils";
import { SUPPORTED_FILE_TYPES, SUPPORTED_EXTENSIONS, MAX_FILE_SIZE } from "@/lib/types";
import type { UploadFile, PrintCenter } from "@/lib/types";
import type { EditorToolTab } from "@/components/editor/document-editor";
import {
  saveEditorDraftToIDB,
  toExactArrayBuffer,
} from "@/lib/editor-storage";

const PrintConfigScreen = dynamic(
  () => import("../configuration/print-config-screen").then((m) => m.PrintConfigScreen),
  { ssr: false }
);
const DocumentPreviewModal = dynamic(
  () => import("./document-preview-modal").then((m) => m.DocumentPreviewModal),
  { ssr: false }
);
const DocumentEditor = dynamic(
  () => import("@/components/editor/document-editor").then((m) => m.DocumentEditor),
  { ssr: false }
);

interface UploadFlowProps {
  shop?: PrintCenter | null;
  onBack: () => void;
  onNavigateToOrders?: () => void;
}

type FlowStep = "upload" | "configure" | "checkout";

export function UploadFlow({ shop, onBack, onNavigateToOrders }: UploadFlowProps) {
  const [step, setStep] = useState<FlowStep>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewingFile, setPreviewingFile] = useState<UploadFile | null>(null);
  const [editingSession, setEditingSession] = useState<{
    documentId: string;
    uploadId: string;
    fileName: string;
    bytes: Uint8Array;
    initialTab: EditorToolTab;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    uploadFiles,
    printConfig,
    addUploadFile,
    removeUploadFile,
    setUploadProgress,
    setUploadComplete,
    replaceUploadFileWithEdited,
  } = useOrderStore();

  const isPdfUpload = (file: UploadFile) =>
    file.name.toLowerCase().endsWith(".pdf") ||
    file.type === "application/pdf";

  const openFileInEditor = async (
    file: UploadFile,
    initialTab: EditorToolTab = "selection"
  ) => {
    try {
      const buf = await file.file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const docId = file.documentId || file.id;
      await saveEditorDraftToIDB({
        documentId: docId,
        uploadId: file.id,
        originalFilename: file.name,
        currentFilename: file.name,
        originalBytes: toExactArrayBuffer(bytes),
        pageCount: file.pageCount || 1,
        pageSelection: printConfig.pageSelection,
        customPageRange: printConfig.customPageRange,
        returnUrl: "/",
      });
      setEditingSession({
        documentId: docId,
        uploadId: file.id,
        fileName: file.name,
        bytes,
        initialTab,
      });
    } catch {
      setUploadError(`Unable to open "${file.name}" in the Document Editor.`);
    }
  };

  const validateFile = (file: File): string | null => {
    if (!SUPPORTED_FILE_TYPES.includes(file.type) && !SUPPORTED_EXTENSIONS.some(ext => file.name.toLowerCase().endsWith(ext))) {
      return `${file.name} is not a supported file type.`;
    }
    if (file.size > MAX_FILE_SIZE) {
      return `${file.name} is too large. Maximum size is 50 MB.`;
    }
    return null;
  };

  const countDocumentPages = async (file: File): Promise<number> => {
    if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|tiff)$/i.test(file.name)) {
      return 1;
    }

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      try {
        const buffer = await file.arrayBuffer();
        const text = new TextDecoder("latin1").decode(buffer);

        // Method 1: Check root /Pages /Count
        const countRegex = /\/Type\s*\/Pages[^>]*\/Count\s+(\d+)/gi;
        let match: RegExpExecArray | null;
        let maxCount = 0;
        while ((match = countRegex.exec(text)) !== null) {
          const c = parseInt(match[1], 10);
          if (c > maxCount) maxCount = c;
        }
        if (maxCount > 0) return maxCount;

        // Method 2: Count all leaf page objects /Type /Page
        const pageMatches = text.match(/\/Type\s*\/Page\b/g);
        if (pageMatches && pageMatches.length > 0) {
          return pageMatches.length;
        }

        return 1;
      } catch (err) {
        console.warn("Could not parse PDF page count, defaulting to 1:", err);
        return 1;
      }
    }

    return 1;
  };

  const simulateUpload = useCallback(
    (fileId: string, fileObj?: File) => {
      let progress = 0;
      const interval = setInterval(async () => {
        progress += Math.random() * 35 + 25;
        if (progress >= 100) {
          clearInterval(interval);
          let realPages = 1;
          if (fileObj) {
            realPages = await countDocumentPages(fileObj);
          }
          setUploadComplete(fileId, `doc_${Date.now()}`, Math.max(1, realPages));
        } else {
          setUploadProgress(fileId, Math.min(progress, 95));
        }
      }, 200);
    },
    [setUploadProgress, setUploadComplete]
  );

  const handleFiles = useCallback((files: FileList | File[]) => {
    setUploadError(null);
    Array.from(files).forEach((file) => {
      const error = validateFile(file);
      if (error) {
        setUploadError(error);
        return;
      }
      addUploadFile(file);
      // Simulate upload after a tick
      setTimeout(() => {
        const uploadFile = document.querySelector(`[data-file-name="${file.name}"]`);
        const fileId = uploadFile?.getAttribute("data-file-id") || "";
        if (fileId) simulateUpload(fileId, file);
      }, 100);
    });
  }, [addUploadFile, simulateUpload]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  }, [handleFiles]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(e.target.files);
      // Start uploads
      e.target.value = "";
    }
  };

  // Simulate upload for newly added files
  React.useEffect(() => {
    uploadFiles.forEach((f) => {
      if (f.status === "idle") {
        simulateUpload(f.id, f.file);
      }
    });
  }, [uploadFiles, simulateUpload]);

  const allUploaded = uploadFiles.length > 0 && uploadFiles.every((f) => f.status === "success");

  const getFileIcon = (type: string) => {
    if (type.startsWith("image/")) return <ImageIcon size={20} style={{ color: "var(--pf-blue-500)" }} />;
    return <FileText size={20} style={{ color: "var(--pf-blue-500)" }} />;
  };

  if (step === "configure") {
    return (
      <PrintConfigScreen
        shop={shop}
        onBack={() => setStep("upload")}
        onCheckout={() => setStep("checkout")}
        onNavigateToOrders={onNavigateToOrders}
      />
    );
  }

  if (step === "checkout") {
    return (
      <div style={{ paddingTop: 8 }}>
        <PrintConfigScreen
          shop={shop}
          onBack={() => setStep("configure")}
          onCheckout={() => {}}
          onNavigateToOrders={onNavigateToOrders}
          isCheckout
        />
      </div>
    );
  }

  const totalPages = uploadFiles.reduce((sum, f) => sum + (f.pageCount || 1), 0);

  return (
    <div className="pf-upload-page" style={{ paddingTop: 8, paddingBottom: 32, maxWidth: 720, margin: "0 auto", width: "100%" }}>
      <style>{`
        .pf-upload-trust-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
          margin-top: 16px;
        }
        .pf-upload-file-row {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .pf-upload-file-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .pf-upload-action-bar {
          display: flex;
          gap: 10px;
          margin-top: 16px;
        }
        @media (max-width: 600px) {
          .pf-upload-trust-grid {
            grid-template-columns: 1fr;
          }
          .pf-upload-file-row {
            flex-wrap: wrap;
          }
          .pf-upload-file-actions {
            width: 100%;
            justify-content: flex-end;
            padding-top: 8px;
            border-top: 1px solid rgba(226, 232, 240, 0.7);
          }
          .pf-upload-action-bar {
            flex-direction: column-reverse;
            position: sticky;
            bottom: 76px;
            z-index: 15;
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            padding: 12px;
            border-radius: 16px;
            border: 1px solid rgba(226, 232, 240, 0.9);
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
          }
        }
      `}</style>

      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png"
        onChange={handleFileSelect}
        style={{ display: "none" }}
      />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            className="pf-btn pf-btn-ghost pf-btn-icon"
            onClick={onBack}
            aria-label="Go back"
            style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(255,255,255,0.85)", border: "1px solid #e2e8f0" }}
          >
            <ArrowLeft size={19} />
          </button>
          <div>
            <h1 style={{ fontSize: 21, fontWeight: 800, color: "#0f172a", margin: 0, letterSpacing: "-0.02em" }}>
              Upload Documents
            </h1>
            <p style={{ fontSize: 12.5, color: "#64748b", margin: "2px 0 0 0" }}>
              PDF, Word, PowerPoint, or images up to 50 MB
            </p>
          </div>
        </div>

        {/* Compact 3-Step Flow Pill */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 10px",
            borderRadius: 999,
            background: "rgba(255, 255, 255, 0.9)",
            border: "1px solid #e2e8f0",
            fontSize: 11.5,
            fontWeight: 700,
            color: "#64748b",
          }}
        >
          <span style={{ color: "var(--pf-accent, #4f46e5)", fontWeight: 800 }}>1. Upload</span>
          <span>→</span>
          <span>2. Settings</span>
          <span>→</span>
          <span>3. Pay</span>
        </div>
      </div>

      {/* Inline Validation Error */}
      {uploadError && (
        <div
          className="pf-animate-in"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "11px 14px",
            borderRadius: 12,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            style={{ background: "transparent", border: "none", color: "#b91c1c", cursor: "pointer", padding: 4, display: "flex" }}
            aria-label="Dismiss error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        role="button"
        tabIndex={0}
        className={`pf-upload-zone ${isDragging ? "pf-upload-zone-active" : ""} pf-animate-in`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        style={{
          marginBottom: 18,
          background: isDragging ? "var(--pf-accent-light, rgba(99, 102, 241, 0.08))" : "rgba(255, 255, 255, 0.9)",
          border: isDragging
            ? "2px solid var(--pf-accent, #6366f1)"
            : "2px dashed rgba(148, 163, 184, 0.55)",
          borderRadius: 20,
          padding: uploadFiles.length > 0 ? "22px 18px" : "34px 20px",
          boxShadow: "0 8px 30px -12px rgba(15, 23, 42, 0.08)",
        }}
      >
        <div
          style={{
            width: uploadFiles.length > 0 ? 48 : 60,
            height: uploadFiles.length > 0 ? 48 : 60,
            borderRadius: 16,
            background: "var(--pf-accent-light, rgba(99, 102, 241, 0.1))",
            border: "1px solid rgba(99, 102, 241, 0.16)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--pf-accent, #6366f1)",
          }}
        >
          <Upload size={uploadFiles.length > 0 ? 22 : 26} strokeWidth={2.2} />
        </div>

        <div>
          <p style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", margin: "0 0 4px 0" }}>
            {uploadFiles.length > 0 ? "Add more documents" : "Tap to choose files to print"}
          </p>
          <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
            or drag &amp; drop PDFs, docs, slides, or photos here
          </p>
        </div>

        {/* Supported format chips */}
        {uploadFiles.length === 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 2 }}>
            {["PDF", "DOCX", "PPTX", "JPG / PNG", "Max 50 MB"].map((tag) => (
              <span
                key={tag}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#475569",
                  background: "#f1f5f9",
                  border: "1px solid #e2e8f0",
                  padding: "3px 9px",
                  borderRadius: 999,
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          className="pf-btn pf-btn-primary"
          style={{
            marginTop: 4,
            minHeight: 44,
            padding: "10px 20px",
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Plus size={17} />
          <span>{uploadFiles.length > 0 ? "Select More Files" : "Browse Device Files"}</span>
        </button>
      </div>

      {/* Reassurance Strip (Shown before files are added) */}
      {uploadFiles.length === 0 && (
        <div className="pf-upload-trust-grid pf-animate-in">
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(255, 255, 255, 0.85)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <Layers size={18} color="var(--pf-accent, #6366f1)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>Auto Page Count</div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>Instant page &amp; price preview</div>
            </div>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(255, 255, 255, 0.85)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <Sparkles size={18} color="#0284c7" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>Multi-File Batch</div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>Different settings per file</div>
            </div>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(255, 255, 255, 0.85)",
              border: "1px solid #e2e8f0",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <ShieldCheck size={18} color="#059669" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>Private &amp; Auto-Purged</div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>Deleted after collection</div>
            </div>
          </div>
        </div>
      )}

      {/* Uploaded Files */}
      {uploadFiles.length > 0 && (
        <div className="pf-animate-in pf-animate-in-delay-1">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
              gap: 8,
            }}
          >
            <h2 style={{ fontSize: 14, fontWeight: 800, color: "#334155", margin: 0 }}>
              {uploadFiles.length} {uploadFiles.length === 1 ? "document" : "documents"} ready
            </h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {uploadFiles.filter((f) => f.status === "success" && isPdfUpload(f)).length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstPdf = uploadFiles.find(
                      (f) => f.status === "success" && isPdfUpload(f)
                    );
                    if (firstPdf) void openFileInEditor(firstPdf, "merge");
                  }}
                  style={{
                    padding: "5px 11px",
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 999,
                    border: "1px solid #fecdd3",
                    background: "#fff1f2",
                    color: "#be123c",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    cursor: "pointer",
                  }}
                >
                  <Layers size={13} />
                  <span>Merge PDFs</span>
                </button>
              )}
              <span
                className="pf-badge pf-badge-blue"
                style={{ padding: "5px 12px", fontSize: 12.5, fontWeight: 800 }}
              >
                {totalPages} {totalPages === 1 ? "page" : "pages"} total
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {uploadFiles.map((file) => (
              <div
                key={file.id}
                className="pf-glass-sm"
                style={{
                  padding: 14,
                  background: "rgba(255, 255, 255, 0.94)",
                  border: "1px solid #e2e8f0",
                  borderRadius: 14,
                }}
                data-file-name={file.name}
                data-file-id={file.id}
              >
                <div className="pf-upload-file-row">
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: file.status === "success" ? "#ecfdf5" : "rgba(59, 130, 246, 0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {file.status === "success" ? (
                      <CheckCircle size={20} style={{ color: "var(--pf-success)" }} />
                    ) : file.status === "error" ? (
                      <AlertCircle size={20} style={{ color: "var(--pf-error)" }} />
                    ) : (
                      getFileIcon(file.type)
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: "#0f172a",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        margin: 0,
                      }}
                    >
                      {file.name}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 12,
                        color: "#64748b",
                        marginTop: 3,
                        fontWeight: 500,
                      }}
                    >
                      <span>{file.pageCount || 1} {file.pageCount === 1 ? "page" : "pages"}</span>
                      <span>•</span>
                      <span>{formatFileSize(file.size)}</span>
                    </div>

                    {/* Progress Bar */}
                    {file.status === "uploading" && (
                      <div className="pf-progress" style={{ marginTop: 8 }}>
                        <div className="pf-progress-bar" style={{ width: `${file.progress}%` }} />
                      </div>
                    )}
                  </div>

                  {/* Actions: Edit PDF, Preview & Remove */}
                  <div className="pf-upload-file-actions">
                    {file.status === "success" && isPdfUpload(file) && (
                      <button
                        type="button"
                        className="pf-btn pf-btn-secondary pf-btn-sm"
                        onClick={() => void openFileInEditor(file, "selection")}
                        style={{
                          minHeight: 38,
                          padding: "6px 12px",
                          fontSize: 12.5,
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          borderColor: "#fecdd3",
                          background: "#fff1f2",
                          color: "#be123c",
                        }}
                        title="Rotate, reorder, merge, split, number pages or add watermark"
                      >
                        <Pencil size={13} />
                        <span>Edit PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                      onClick={() => setPreviewingFile(file)}
                      style={{ minHeight: 38, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}
                      title="Preview Document"
                    >
                      <Eye size={14} />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      className="pf-btn pf-btn-ghost pf-btn-icon"
                      onClick={() => removeUploadFile(file.id)}
                      title="Remove file"
                      aria-label={`Remove ${file.name}`}
                      style={{ width: 38, height: 38, borderRadius: 10 }}
                    >
                      <Trash2 size={16} style={{ color: "#64748b" }} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Mobile Sticky / Desktop Row Action Bar */}
          <div className="pf-upload-action-bar">
            <button
              type="button"
              className="pf-btn pf-btn-secondary"
              style={{ minHeight: 48, flex: 1, fontSize: 14, fontWeight: 700 }}
              onClick={() => fileInputRef.current?.click()}
            >
              <Plus size={16} />
              Add More Files
            </button>

            <button
              type="button"
              className="pf-btn pf-btn-primary"
              style={{ minHeight: 48, flex: 1.5, fontSize: 15, fontWeight: 800 }}
              disabled={!allUploaded}
              onClick={() => setStep("configure")}
            >
              {allUploaded ? (
                <>
                  Configure Print <ArrowRight size={18} />
                </>
              ) : (
                "Preparing files..."
              )}
            </button>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        file={previewingFile}
        isOpen={Boolean(previewingFile)}
        onClose={() => setPreviewingFile(null)}
      />

      {/* Full-Screen Advanced PDF Editor Overlay */}
      {editingSession && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100020,
            background: "#f8fafc",
          }}
        >
          <DocumentEditor
            documentId={editingSession.documentId}
            draftUploadId={editingSession.uploadId}
            initialFileName={editingSession.fileName}
            initialBytes={editingSession.bytes}
            initialToolTab={editingSession.initialTab}
            initialPrintConfig={{
              pageSelection: printConfig.pageSelection,
              customPageRange: printConfig.customPageRange,
              copies: printConfig.copies,
            }}
            fullPageHref={`/editor/${encodeURIComponent(editingSession.documentId)}`}
            onSaveDraft={(payload) => {
              const editedFile = new File(
                [toExactArrayBuffer(payload.pdfBytes)],
                payload.fileName,
                { type: "application/pdf" }
              );
              replaceUploadFileWithEdited(
                editingSession.uploadId,
                editedFile,
                payload.pageCount,
                {
                  pageSelection: payload.pageSelection,
                  customPageRange: payload.customPageRange,
                  selectedPageCount: payload.selectedPageCount,
                }
              );
            }}
            onClose={() => setEditingSession(null)}
          />
        </div>
      )}
    </div>
  );
}
