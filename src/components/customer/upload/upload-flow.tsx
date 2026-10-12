"use client";

import React, { useState, useRef, useCallback } from "react";
import {
  Upload, X, FileText, Image as ImageIcon, ArrowLeft, ArrowRight,
  File, CheckCircle, AlertCircle, Trash2, Eye, Plus,
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatFileSize } from "@/lib/utils";
import { SUPPORTED_FILE_TYPES, SUPPORTED_EXTENSIONS, MAX_FILE_SIZE } from "@/lib/types";
import type { UploadFile } from "@/lib/types";
import { PrintConfigScreen } from "../configuration/print-config-screen";
import { DocumentPreviewModal } from "./document-preview-modal";

interface UploadFlowProps {
  onBack: () => void;
  onNavigateToOrders?: () => void;
}

type FlowStep = "upload" | "configure" | "checkout";

export function UploadFlow({ onBack, onNavigateToOrders }: UploadFlowProps) {
  const [step, setStep] = useState<FlowStep>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [previewingFile, setPreviewingFile] = useState<UploadFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { uploadFiles, addUploadFile, removeUploadFile, setUploadProgress, setUploadComplete } = useOrderStore();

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
    Array.from(files).forEach((file) => {
      const error = validateFile(file);
      if (error) {
        alert(error);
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
          onBack={() => setStep("configure")}
          onCheckout={() => {}}
          onNavigateToOrders={onNavigateToOrders}
          isCheckout
        />
      </div>
    );
  }

  return (
    <div style={{ paddingTop: 8, paddingBottom: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <button className="pf-btn pf-btn-ghost pf-btn-icon" onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Upload Documents</h1>
          <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
            PDF, DOC, DOCX, PPT, PPTX, JPG, PNG
          </p>
        </div>
      </div>

      {/* Upload Zone */}
      <div
        className={`pf-upload-zone ${isDragging ? "pf-upload-zone-active" : ""} pf-animate-in`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        style={{ marginBottom: 20 }}
      >
        <div style={{
          width: 56, height: 56, borderRadius: "var(--pf-radius-xl)",
          background: "rgba(59, 130, 246, 0.08)",
          display: "flex", alignItems: "center", justifyContent: "center",
          marginBottom: 4,
        }}>
          <Upload size={24} style={{ color: "var(--pf-blue-500)" }} />
        </div>
        <p style={{ fontSize: 15, fontWeight: 600, color: "var(--pf-text-primary)" }}>
          Tap to select files
        </p>
        <p style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
          or drag and drop here
        </p>
        <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", marginTop: 4 }}>
          Max 50 MB per file
        </p>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png"
          onChange={handleFileSelect}
        />
      </div>

      {/* Uploaded Files */}
      {uploadFiles.length > 0 && (
        <div className="pf-animate-in pf-animate-in-delay-1">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--pf-text-secondary)" }}>
              {uploadFiles.length} {uploadFiles.length === 1 ? "file" : "files"} selected
            </h2>
            <span
              className="pf-badge pf-badge-blue"
              style={{ padding: "4px 10px", fontSize: 13, fontWeight: 700 }}
            >
              {uploadFiles.reduce((sum, f) => sum + (f.pageCount || 1), 0)} pages total
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {uploadFiles.map((file) => (
              <div
                key={file.id}
                className="pf-glass-sm"
                style={{ padding: 14 }}
                data-file-name={file.name}
                data-file-id={file.id}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "var(--pf-radius-md)",
                      background: "rgba(59, 130, 246, 0.06)",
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
                        fontWeight: 600,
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
                        color: "var(--pf-text-tertiary)",
                        marginTop: 2,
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

                  {/* Actions: Preview & Remove */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <button
                      className="pf-btn pf-btn-secondary pf-btn-sm"
                      onClick={() => setPreviewingFile(file)}
                      style={{ padding: "6px 10px", fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}
                      title="Preview Document"
                    >
                      <Eye size={14} />
                      Preview
                    </button>
                    <button
                      className="pf-btn pf-btn-ghost pf-btn-icon"
                      onClick={() => removeUploadFile(file.id)}
                      title="Remove file"
                    >
                      <Trash2 size={16} style={{ color: "var(--pf-text-tertiary)" }} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Add More Files Button */}
          <button
            className="pf-btn pf-btn-secondary pf-btn-full"
            style={{ marginTop: 12 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus size={16} />
            + Add More Files
          </button>

          {/* Continue Button */}
          <button
            className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
            style={{ marginTop: 12 }}
            disabled={!allUploaded}
            onClick={() => setStep("configure")}
          >
            {allUploaded ? (
              <>
                Configure Print <ArrowRight size={18} />
              </>
            ) : (
              "Uploading..."
            )}
          </button>
        </div>
      )}

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        file={previewingFile}
        isOpen={Boolean(previewingFile)}
        onClose={() => setPreviewingFile(null)}
      />
    </div>
  );
}
