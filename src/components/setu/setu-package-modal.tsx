"use client";

import React, { useState, useMemo } from "react";
import { ArrowDown, ArrowUp, Download, FileCheck2, Printer } from "lucide-react";
import type { PaperSize } from "@/lib/types";
import type { SetuApplication, SetuVaultDocument } from "@/lib/types/setu";
import { SetuErrorBanner, SetuModal } from "./setu-ui-primitives";

export function SetuPackageGeneratorModal({
  shopId,
  application,
  vaultDocs,
  onClose,
  onOrderQueued,
}: {
  shopId: string;
  application: SetuApplication;
  vaultDocs: SetuVaultDocument[];
  onClose: () => void;
  onOrderQueued?: (orderNumber: string) => void;
}) {
  const initialOrderedDocIds = useMemo(() => {
    const linkedSet = new Set<string>([
      ...application.linkedDocIds,
      ...application.documentChecklist
        .map((c) => c.vaultDocId)
        .filter((id): id is string => Boolean(id)),
    ]);
    const prioritized = vaultDocs.filter((d) => linkedSet.has(d.id)).map((d) => d.id);
    return prioritized.length > 0 ? prioritized : vaultDocs.map((d) => d.id);
  }, [application, vaultDocs]);

  const [orderedDocIds, setOrderedDocIds] = useState<string[]>(() =>
    vaultDocs.map((d) => d.id)
  );
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(
    () => new Set(initialOrderedDocIds)
  );
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [colorMode, setColorMode] = useState<"BW" | "COLOR">("BW");
  const [sides, setSides] = useState<"SINGLE" | "DOUBLE">("SINGLE");
  const [copies, setCopies] = useState(1);
  const [includeCoverSheet, setIncludeCoverSheet] = useState(true);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const docsById = useMemo(
    () => new Map(vaultDocs.map((d) => [d.id, d])),
    [vaultDocs]
  );

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moveDoc = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderedDocIds.length) return;
    setOrderedDocIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSubmit = async (mode: "DOWNLOAD_PDF" | "SEND_TO_QUEUE") => {
    setErrorMsg("");
    setBusy(true);
    try {
      const chosenIds = orderedDocIds.filter((id) => selectedDocIds.has(id));
      const res = await fetch("/api/setu/applications/package", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId,
          applicationId: application.id,
          docIds: chosenIds,
          paperSize,
          colorMode,
          sides,
          copies,
          includeCoverSheet,
          mode,
        }),
      });

      if (mode === "DOWNLOAD_PDF") {
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || "Failed to generate Application Package PDF");
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${application.applicationNumber}_Package.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        onClose();
        return;
      }

      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        order?: { orderNumber: string };
      };
      if (!res.ok || !json.success || !json.order) {
        throw new Error(json.error || "Failed to send package to Print Queue");
      }
      onOrderQueued?.(json.order.orderNumber);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to process package");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetuModal
      title={`Package Generator — ${application.applicationNumber}`}
      subtitle={`${application.serviceName} • ${application.customerName}`}
      icon={<FileCheck2 size={18} />}
      maxWidth={560}
      onClose={onClose}
    >
      <div className="pf-setu-modal-body">
        {errorMsg && <SetuErrorBanner message={errorMsg} />}

        <div>
          <label className="pf-setu-label">
            Select &amp; Order Citizen Vault Documents ({selectedDocIds.size} selected)
          </label>
          {orderedDocIds.length === 0 ? (
            <div style={{ padding: 12, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 12.5, color: "#64748b" }}>
              No Vault documents uploaded for this customer yet. You can still generate the Application Cover Sheet PDF.
            </div>
          ) : (
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, overflow: "hidden", maxHeight: 220, overflowY: "auto" }}>
              {orderedDocIds.map((docId, idx) => {
                const doc = docsById.get(docId);
                if (!doc) return null;
                const checked = selectedDocIds.has(docId);
                return (
                  <div
                    key={docId}
                    className="pf-setu-row"
                    style={{
                      padding: "9px 12px",
                      borderBottom: idx < orderedDocIds.length - 1 ? "1px solid #f1f5f9" : "none",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1 }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleDoc(docId)} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>{doc.label}</div>
                        <div style={{ fontSize: 11.5, color: "#64748b" }}>{doc.category} • {doc.fileName}</div>
                      </div>
                    </label>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button type="button" onClick={() => moveDoc(idx, -1)} disabled={idx === 0} className="pf-btn pf-btn-secondary pf-btn-sm">
                        <ArrowUp size={12} />
                      </button>
                      <button type="button" onClick={() => moveDoc(idx, 1)} disabled={idx === orderedDocIds.length - 1} className="pf-btn pf-btn-secondary pf-btn-sm">
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10 }}>
          <div>
            <label className="pf-setu-label">Paper</label>
            <select value={paperSize} onChange={(e) => setPaperSize(e.target.value as PaperSize)} className="pf-setu-input pf-setu-select">
              <option value="A4">A4</option>
              <option value="LEGAL">Legal</option>
              <option value="LETTER">Letter</option>
              <option value="A3">A3</option>
            </select>
          </div>
          <div>
            <label className="pf-setu-label">Color</label>
            <select value={colorMode} onChange={(e) => setColorMode(e.target.value as "BW" | "COLOR")} className="pf-setu-input pf-setu-select">
              <option value="BW">B&amp;W</option>
              <option value="COLOR">Color</option>
            </select>
          </div>
          <div>
            <label className="pf-setu-label">Sides</label>
            <select value={sides} onChange={(e) => setSides(e.target.value as "SINGLE" | "DOUBLE")} className="pf-setu-input pf-setu-select">
              <option value="SINGLE">Single</option>
              <option value="DOUBLE">Double</option>
            </select>
          </div>
          <div>
            <label className="pf-setu-label">Copies</label>
            <input type="number" min={1} max={50} value={copies} onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))} className="pf-setu-input" />
          </div>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#334155", cursor: "pointer" }}>
          <input type="checkbox" checked={includeCoverSheet} onChange={(e) => setIncludeCoverSheet(e.target.checked)} />
          Include Setu Application Checklist Cover Sheet as Page 1
        </label>
      </div>

      <div className="pf-setu-modal-footer">
        <button type="button" onClick={onClose} className="pf-btn pf-btn-secondary">
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={() => void handleSubmit("DOWNLOAD_PDF")} className="pf-btn pf-btn-secondary">
          <Download size={14} /> {busy ? "Building..." : "Download PDF"}
        </button>
        <button type="button" disabled={busy} onClick={() => void handleSubmit("SEND_TO_QUEUE")} className="pf-btn pf-btn-primary">
          <Printer size={14} /> {busy ? "Sending..." : "Send to Print Queue"}
        </button>
      </div>
    </SetuModal>
  );
}
