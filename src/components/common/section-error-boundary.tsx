"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface SectionErrorBoundaryProps {
  sectionName: string;
  onResetAction?: () => void;
  resetLabel?: string;
  children: React.ReactNode;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Isolates rendering errors within a dashboard tab or modal so a single
 * section failure never crashes the entire application shell.
 */
export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error.",
    };
  }

  componentDidCatch(error: Error) {
    console.error(`[PrintFlow] ${this.props.sectionName} render error:`, error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          background: "#ffffff",
          borderRadius: 18,
          border: "1px solid #fecaca",
          padding: 32,
          textAlign: "center",
          maxWidth: 560,
          margin: "24px auto",
          boxShadow: "0 4px 20px rgba(15, 23, 42, 0.05)",
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: "#fef2f2",
            color: "#dc2626",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 14,
          }}
        >
          <AlertTriangle size={26} />
        </div>
        <h3 style={{ margin: "0 0 6px 0", fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
          Could not display {this.props.sectionName}
        </h3>
        <p style={{ margin: "0 0 18px 0", fontSize: 13.5, color: "#64748b", lineHeight: 1.5 }}>
          {this.state.errorMessage}
        </p>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            onClick={this.handleRetry}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 16px",
              borderRadius: 10,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#0f172a",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <RotateCcw size={14} />
            <span>Retry</span>
          </button>
          {this.props.onResetAction && (
            <button
              type="button"
              onClick={() => {
                this.handleRetry();
                this.props.onResetAction?.();
              }}
              style={{
                padding: "9px 16px",
                borderRadius: 10,
                border: "none",
                background: "#0f172a",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {this.props.resetLabel || "Go Back"}
            </button>
          )}
        </div>
      </div>
    );
  }
}
