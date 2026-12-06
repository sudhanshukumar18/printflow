"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import type { UploadFile } from "@/lib/types";
import { formatFileSize } from "@/lib/utils";

const emptySubscribe = () => () => {};

interface DocumentPreviewModalProps {
  file: UploadFile | null;
  isOpen: boolean;
  onClose: () => void;
}

export function DocumentPreviewModal({ file, isOpen, onClose }: DocumentPreviewModalProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !file?.file) {
      return;
    }
    const createdUrl = URL.createObjectURL(file.file);
    const frameId = requestAnimationFrame(() => {
      setObjectUrl(createdUrl);
      setCurrentPage(1);
    });
    return () => {
      cancelAnimationFrame(frameId);
      URL.revokeObjectURL(createdUrl);
      setObjectUrl(null);
    };
  }, [isOpen, file]);

  if (!isClient || !isOpen || !file) return null;

  const totalPages = file.pageCount || 1;
  const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const fileUrl = objectUrl || file.fileUrl || null;

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="pf-glass pf-animate-in"
        style={{
          background: "#ffffff",
          borderRadius: 20,
          maxWidth: 580,
          width: "100%",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(0, 0, 0, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ minWidth: 0, flex: 1, marginRight: 12 }}>
            <h3
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: "var(--pf-text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                margin: 0,
              }}
            >
              {file.name}
            </h3>
            <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)", margin: "2px 0 0" }}>
              {formatFileSize(file.size)} • {totalPages} {totalPages === 1 ? "page" : "pages"}
            </p>
          </div>
          <button
            className="pf-btn pf-btn-ghost pf-btn-icon"
            onClick={onClose}
            aria-label="Close Preview"
          >
            <X size={20} />
          </button>
        </div>

        {/* Preview Viewer Canvas */}
        <div
          style={{
            flex: 1,
            minHeight: 340,
            maxHeight: 460,
            background: "#f8fafc",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            overflow: "auto",
          }}
        >
          {isImage && fileUrl ? (
            <div style={{ maxWidth: "100%", maxHeight: "100%", display: "flex", justifyContent: "center" }}>
              <img
                src={fileUrl}
                alt={file.name}
                style={{
                  maxWidth: "100%",
                  maxHeight: 380,
                  borderRadius: 8,
                  boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
                  objectFit: "contain",
                }}
              />
            </div>
          ) : isPdf && fileUrl ? (
            <div
              style={{
                width: "100%",
                height: 380,
                borderRadius: 8,
                overflow: "hidden",
                background: "#ffffff",
                boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
              }}
            >
              <iframe
                src={`${fileUrl}#page=${currentPage}&toolbar=0&navpanes=0`}
                title={file.name}
                style={{ width: "100%", height: "100%", border: "none" }}
              />
            </div>
          ) : (
            /* Clean Document Placeholder for DOC, DOCX, PPT, PPTX */
            <div
              style={{
                textAlign: "center",
                padding: "32px 24px",
                background: "#ffffff",
                borderRadius: 16,
                border: "1px solid #e2e8f0",
                boxShadow: "0 4px 12px rgba(0,0,0,0.04)",
                maxWidth: 360,
                width: "100%",
              }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 16,
                  background: "rgba(59, 130, 246, 0.08)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 16px",
                  color: "var(--pf-blue-500)",
                }}
              >
                <FileText size={32} />
              </div>
              <h4 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 6px" }}>{file.name}</h4>
              <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", lineHeight: 1.5, margin: "0 0 12px" }}>
                Office document format. Full formatting is preserved and ready for high-resolution print.
              </p>
              <span
                className="pf-badge pf-badge-blue"
                style={{ padding: "4px 10px", fontSize: 12, fontWeight: 600 }}
              >
                {totalPages} {totalPages === 1 ? "Page" : "Pages"} Detected
              </span>
            </div>
          )}
        </div>

        {/* Bottom Pagination & Close Bar */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid rgba(0, 0, 0, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#ffffff",
          }}
        >
          {totalPages > 1 ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button
                className="pf-btn pf-btn-secondary pf-btn-sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--pf-text-secondary)" }}>
                Page {currentPage} / {totalPages}
              </span>
              <button
                className="pf-btn pf-btn-secondary pf-btn-sm"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "var(--pf-text-tertiary)" }}>
              {isImage ? "Image single page" : "Single page document"}
            </div>
          )}

          <button className="pf-btn pf-btn-secondary pf-btn-md" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
