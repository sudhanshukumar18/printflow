"use client";

import React, { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Info, X } from "lucide-react";

const emptySubscribe = () => () => {};

export function SetuModal({
  title,
  subtitle,
  icon,
  maxWidth = 520,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidth?: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const modalContent = (
    <div
      className="pf-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="pf-modal-card"
        style={{ maxWidth }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="pf-setu-modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            {icon && (
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: "rgba(99, 102, 241, 0.1)",
                  color: "#4f46e5",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {icon}
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <h3
                style={{
                  margin: 0,
                  fontSize: 16.5,
                  fontWeight: 800,
                  color: "#0f172a",
                  letterSpacing: "-0.015em",
                }}
              >
                {title}
              </h3>
              {subtitle && (
                <p style={{ margin: "2px 0 0 0", fontSize: 12, color: "#64748b" }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              color: "#64748b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  if (!isClient) return null;
  return createPortal(modalContent, document.body);
}

export function SetuErrorBanner({ message }: { message: string }) {
  const isAdminUnconfigured =
    message.toLowerCase().includes("authorization service unavailable") ||
    message.toLowerCase().includes("firebase admin");

  if (isAdminUnconfigured) {
    return (
      <div
        style={{
          padding: "13px 16px",
          borderRadius: 14,
          background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)",
          border: "1px solid #fde68a",
          color: "#92400e",
          fontSize: 13,
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          boxShadow: "0 1px 3px rgba(180, 83, 9, 0.06)",
        }}
      >
        <Info size={18} style={{ flexShrink: 0, marginTop: 1, color: "#d97706" }} />
        <div>
          <div style={{ fontWeight: 800, color: "#78350f" }}>
            Firebase Admin SDK Setup Required for Setu Cloud Storage
          </div>
          <div style={{ fontSize: 12.5, marginTop: 2, lineHeight: 1.45 }}>
            Add your real <code style={{ background: "rgba(255,255,255,0.65)", padding: "1px 5px", borderRadius: 4 }}>FIREBASE_PROJECT_ID</code>,{" "}
            <code style={{ background: "rgba(255,255,255,0.65)", padding: "1px 5px", borderRadius: 4 }}>FIREBASE_CLIENT_EMAIL</code>, and{" "}
            <code style={{ background: "rgba(255,255,255,0.65)", padding: "1px 5px", borderRadius: 4 }}>FIREBASE_PRIVATE_KEY</code> in{" "}
            <code style={{ background: "rgba(255,255,255,0.65)", padding: "1px 5px", borderRadius: 4 }}>.env.local</code> (or Vercel Env) to load &amp; save live Setu records.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: "12px 15px",
        borderRadius: 12,
        background: "#fef2f2",
        border: "1px solid #fecaca",
        color: "#b91c1c",
        fontSize: 13,
        fontWeight: 600,
        display: "flex",
        alignItems: "center",
        gap: 9,
      }}
    >
      <AlertCircle size={16} style={{ flexShrink: 0 }} />
      <span>{message}</span>
    </div>
  );
}

export function SetuEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div style={{ padding: "44px 24px", textAlign: "center" }}>
      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 16,
          background: "#f1f5f9",
          border: "1px solid #e2e8f0",
          color: "#64748b",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 12,
        }}
      >
        {icon}
      </div>
      <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0f172a" }}>{title}</div>
      <p style={{ fontSize: 13, color: "#64748b", margin: "5px auto 16px", maxWidth: 380, lineHeight: 1.5 }}>
        {description}
      </p>
      {action}
    </div>
  );
}
