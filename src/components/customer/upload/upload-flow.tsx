"use client";

import React, { useState, useRef, useCallback } from "react";
import {
  Upload, X, FileText, Image as ImageIcon, ArrowLeft, ArrowRight,
  File, CheckCircle, AlertCircle, Trash2,
} from "lucide-react";
import { useOrderStore } from "@/contexts/order-store-context";
import { formatFileSize } from "@/lib/utils";
import { SUPPORTED_FILE_TYPES, SUPPORTED_EXTENSIONS, MAX_FILE_SIZE } from "@/lib/types";
import { PrintConfigScreen } from "../configuration/print-config-screen";

interface UploadFlowProps {
  onBack: () => void;
}

type FlowStep = "upload" | "configure" | "checkout";

export function UploadFlow({ onBack }: UploadFlowProps) {
  const [step, setStep] = useState<FlowStep>("upload");
  const [isDragging, setIsDragging] = useState(false);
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

  const simulateUpload = useCallback((fileId: string) => {
    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 25 + 10;
      if (progress >= 100) {
        clearInterval(interval);
        const mockPageCount = Math.floor(Math.random() * 50) + 1;
        setUploadComplete(fileId, `doc_${Date.now()}`, mockPageCount);
      } else {
        setUploadProgress(fileId, Math.min(progress, 95));
      }
    }, 400);
  }, [setUploadProgress, setUploadComplete]);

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
        if (fileId) simulateUpload(fileId);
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
        simulateUpload(f.id);
      }
    });
  }, [uploadFiles, simulateUpload]);

  const allUploaded = uploadFiles.length > 0 && uploadFiles.every((f) => f.status === "success");

  const getFileIcon = (type: string) => {
    if (type.startsWith("image/")) return <ImageIcon size={20} style={{ color: "var(--pf-blue-500)" }} />;
    return <FileText size={20} style={{ color: "var(--pf-blue-500)" }} />;
  };

  if (step === "configure") {
    return <PrintConfigScreen onBack={() => setStep("upload")} onCheckout={() => setStep("checkout")} />;
  }

  if (step === "checkout") {
    return (
      <div style={{ paddingTop: 8 }}>
        <PrintConfigScreen onBack={() => setStep("configure")} onCheckout={() => {}} isCheckout />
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
          style={{ display: "none" }}
          onChange={handleFileSelect}
        />
      </div>

      {/* Uploaded Files */}
      {uploadFiles.length > 0 && (
        <div className="pf-animate-in pf-animate-in-delay-1">
          <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--pf-text-secondary)", marginBottom: 12 }}>
            {uploadFiles.length} file{uploadFiles.length !== 1 ? "s" : ""} selected
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {uploadFiles.map((file) => (
              <div
                key={file.id}
                className="pf-glass-sm"
                style={{ padding: 14 }}
                data-file-name={file.name}
                data-file-id={file.id}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: "var(--pf-radius-md)",
                    background: "rgba(59, 130, 246, 0.06)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0,
                  }}>
                    {file.status === "success" ? (
                      <CheckCircle size={20} style={{ color: "var(--pf-success)" }} />
                    ) : file.status === "error" ? (
                      <AlertCircle size={20} style={{ color: "var(--pf-error)" }} />
                    ) : (
                      getFileIcon(file.type)
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {file.name}
                    </p>
                    <div style={{ display: "flex", gap: 8, fontSize: 12, color: "var(--pf-text-tertiary)", marginTop: 2 }}>
                      <span>{formatFileSize(file.size)}</span>
                      {file.pageCount && (
                        <>
                          <span>•</span>
                          <span>{file.pageCount} pages</span>
                        </>
                      )}
                    </div>

                    {/* Progress Bar */}
                    {file.status === "uploading" && (
                      <div className="pf-progress" style={{ marginTop: 8 }}>
                        <div className="pf-progress-bar" style={{ width: `${file.progress}%` }} />
                      </div>
                    )}
                  </div>

                  <button
                    className="pf-btn pf-btn-ghost pf-btn-icon"
                    onClick={() => removeUploadFile(file.id)}
                    style={{ flexShrink: 0 }}
                  >
                    <Trash2 size={16} style={{ color: "var(--pf-text-tertiary)" }} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Continue Button */}
          <button
            className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
            style={{ marginTop: 20 }}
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
    </div>
  );
}
