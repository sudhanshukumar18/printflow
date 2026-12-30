"use client";

import React, { useState } from "react";
import {
  FileStack,
  Scissors,
  Minimize2,
  Image as ImageIcon,
  Upload,
  Download,
  Printer,
  ArrowUp,
  ArrowDown,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import {
  SETU_DOCUMENT_PRESETS,
  PORTAL_IMAGE_PRESETS,
  convertImagesToPdf,
  inspectPdfSource,
  mergePdfDocuments,
  normalizeBrowserImageToEmbeddableBytes,
  optimizePdfLossless,
  packageBlobsAsZip,
  createSplitZipWithFflate,
  renderPdfPagesToImagesInBrowser,
  resizeAndCompressImageInBrowser,
  splitEditedPdf,
  type SetuDocumentPresetKey,
} from "@/lib/setu-document-tools";
import { formatFileSize } from "@/lib/utils";
import { SetuErrorBanner } from "./setu-ui-primitives";

type PdfToolTab = "merge_img" | "split" | "compress_img" | "portal_resize";

function triggerDownload(bytesOrBlob: Uint8Array | Blob, fileName: string, mime = "application/pdf") {
  const blob =
    bytesOrBlob instanceof Blob
      ? bytesOrBlob
      : new Blob([bytesOrBlob.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface QueuedDocItem {
  id: string;
  file: File;
  kind: "pdf" | "image";
  pageCount?: number;
}

export function SetuPdfToolsPanel({
  shopId,
  onOrderQueued,
}: {
  shopId: string;
  onOrderQueued?: (orderNumber: string) => void;
}) {
  const [toolTab, setToolTab] = useState<PdfToolTab>("merge_img");
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Merge / Images->PDF state
  const [docList, setDocList] = useState<QueuedDocItem[]>([]);
  const [preset, setPreset] = useState<SetuDocumentPresetKey>("A4");
  const [lastBuiltPdf, setLastBuiltPdf] = useState<{ bytes: Uint8Array; name: string; pages: number } | null>(null);

  // Split state
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitPageCount, setSplitPageCount] = useState<number>(0);
  const [splitMode, setSplitMode] = useState<"ranges" | "individual">("ranges");
  const [splitRangesExpr, setSplitRangesExpr] = useState("1-2, 3-4");

  // Compress / PDF->Images state
  const [compFile, setCompFile] = useState<File | null>(null);
  const [imgFormat, setImgFormat] = useState<"jpeg" | "png">("jpeg");

  // Portal Image Resizer state
  const [portalPresetId, setPortalPresetId] = useState(PORTAL_IMAGE_PRESETS[0].id);
  const [portalFile, setPortalFile] = useState<File | null>(null);
  const [customMaxKb, setCustomMaxKb] = useState(150);
  const [customMaxWidth, setCustomMaxWidth] = useState(1000);
  const [resizedResult, setResizedResult] = useState<{
    blob: Blob;
    width: number;
    height: number;
    originalBytes: number;
    outputBytes: number;
    previewUrl: string;
  } | null>(null);

  const enqueueToPrintQueue = async (
    pdfBytes: Uint8Array,
    fileName: string,
    colorMode: "BW" | "COLOR" = "BW"
  ) => {
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("customerName", "Setu Document Tools");
      fd.set("customerPhone", "9999999999");
      fd.set("customerNotes", `Generated via Smart PDF Tools (${SETU_DOCUMENT_PRESETS[preset].label})`);
      fd.set("paperSize", SETU_DOCUMENT_PRESETS[preset].paperSize);
      fd.set("colorMode", colorMode);
      fd.set("sides", "SINGLE");
      fd.set("copies", "1");
      fd.set("file", new File([pdfBytes.slice().buffer], fileName, { type: "application/pdf" }));

      const res = await fetch("/api/setu/print-queue/enqueue", { method: "POST", body: fd });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        order?: { orderNumber: string };
      };
      if (!res.ok || !json.success || !json.order) {
        throw new Error(json.error || "Failed to send document to Print Queue");
      }
      setStatusMsg(`Sent to Print Queue as Order #${json.order.orderNumber}`);
      onOrderQueued?.(json.order.orderNumber);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send to queue");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMergeFiles = async (files: FileList | null) => {
    if (!files) return;
    setErrorMsg("");
    const next: QueuedDocItem[] = [];
    for (const f of Array.from(files)) {
      const isPdfFile = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
      if (isPdfFile) {
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const inspected = await inspectPdfSource({ fileName: f.name, bytes });
          next.push({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            file: f,
            kind: "pdf",
            pageCount: inspected.sourceDoc.pageCount,
          });
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : `Invalid PDF "${f.name}"`);
        }
      } else if (f.type.startsWith("image/")) {
        next.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: f,
          kind: "image",
          pageCount: 1,
        });
      }
    }
    if (next.length > 0) setDocList((prev) => [...prev, ...next]);
  };

  const handleBuildMergedOrImagePdf = async () => {
    if (docList.length === 0) return;
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const pdfChunks: Array<{ fileName: string; bytes: Uint8Array }> = [];

      // Convert individual images or consecutive images to normalized PDFs, then merge in exact user order
      for (const item of docList) {
        if (item.kind === "image") {
          const normalizedImg = await normalizeBrowserImageToEmbeddableBytes(item.file);
          const { pdfBytes } = await convertImagesToPdf({
            images: [normalizedImg],
            preset,
          });
          pdfChunks.push({ fileName: item.file.name, bytes: pdfBytes });
        } else {
          pdfChunks.push({
            fileName: item.file.name,
            bytes: new Uint8Array(await item.file.arrayBuffer()),
          });
        }
      }

      if (pdfChunks.length === 1) {
        const res = await optimizePdfLossless(pdfChunks[0].bytes);
        const outName = `Setu_${preset}_${Date.now()}.pdf`;
        setLastBuiltPdf({ bytes: res.pdfBytes, name: outName, pages: res.pageCount });
        setStatusMsg(`Built ${res.pageCount}-page ${preset} PDF (${formatFileSize(res.pdfBytes.byteLength)}).`);
      } else {
        const merged = await mergePdfDocuments(pdfChunks);
        const outName = `Setu_Merged_${preset}_${Date.now()}.pdf`;
        setLastBuiltPdf({
          bytes: merged.pdfBytes,
          name: outName,
          pages: merged.totalPages,
        });
        setStatusMsg(`Combined ${pdfChunks.length} documents (${merged.totalPages} pages).`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to build combined PDF");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectSplitPdf = async (f: File | null) => {
    setSplitFile(f);
    setSplitPageCount(0);
    setErrorMsg("");
    if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const inspected = await inspectPdfSource({ fileName: f.name, bytes });
      setSplitPageCount(inspected.sourceDoc.pageCount);
      setSplitRangesExpr(
        inspected.sourceDoc.pageCount >= 2
          ? `1-${Math.ceil(inspected.sourceDoc.pageCount / 2)}, ${Math.ceil(inspected.sourceDoc.pageCount / 2) + 1}-${inspected.sourceDoc.pageCount}`
          : "1"
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to read PDF");
    }
  };

  const handleExecuteSplitZip = async () => {
    if (!splitFile) return;
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const bytes = new Uint8Array(await splitFile.arrayBuffer());
      const outputs =
        splitMode === "individual"
          ? await splitEditedPdf({
              basePdfBytes: bytes,
              baseFilename: splitFile.name,
              mode: "individual",
            })
          : await splitEditedPdf({
              basePdfBytes: bytes,
              baseFilename: splitFile.name,
              mode: "ranges",
              rangeSpecs: splitRangesExpr.split(",").map((s) => s.trim()).filter(Boolean),
            });
      const { zipBytes, zipFileName } = createSplitZipWithFflate(outputs, splitFile.name);
      triggerDownload(zipBytes, zipFileName, "application/zip");
      setStatusMsg(`Split into ${outputs.length} PDF file(s) and downloaded ZIP.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to split PDF");
    } finally {
      setBusy(false);
    }
  };

  const handleLosslessCompress = async () => {
    if (!compFile) return;
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const bytes = new Uint8Array(await compFile.arrayBuffer());
      const res = await optimizePdfLossless(bytes);
      const outName = compFile.name.replace(/\.pdf$/i, "") + "_optimized.pdf";
      triggerDownload(res.pdfBytes, outName);
      const pct =
        res.originalBytes > 0
          ? Math.max(0, Math.round(((res.originalBytes - res.optimizedBytes) / res.originalBytes) * 100))
          : 0;
      setStatusMsg(
        `Optimized ${res.pageCount}-page PDF: ${formatFileSize(res.originalBytes)} → ${formatFileSize(res.optimizedBytes)} (${pct}% smaller).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to optimize PDF");
    } finally {
      setBusy(false);
    }
  };

  const handlePdfToImagesZip = async () => {
    if (!compFile) return;
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const bytes = new Uint8Array(await compFile.arrayBuffer());
      const rendered = await renderPdfPagesToImagesInBrowser({
        pdfBytes: bytes,
        format: imgFormat,
        scale: 2.0,
        jpegQuality: 0.88,
      });
      const base = compFile.name.replace(/\.pdf$/i, "");
      const ext = imgFormat === "png" ? "png" : "jpg";
      const zip = await packageBlobsAsZip(
        rendered.map((r) => ({
          fileName: `${base}_page_${r.pageNumber}.${ext}`,
          blob: r.blob,
        }))
      );
      triggerDownload(zip, `${base}_images.zip`, "application/zip");
      setStatusMsg(`Converted ${rendered.length} page(s) to ${ext.toUpperCase()} images and downloaded ZIP.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to convert PDF pages to images");
    } finally {
      setBusy(false);
    }
  };

  const handleResizePortalImage = async () => {
    if (!portalFile) return;
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const selectedPreset =
        PORTAL_IMAGE_PRESETS.find((p) => p.id === portalPresetId) || PORTAL_IMAGE_PRESETS[0];
      const maxWidth =
        selectedPreset.id === "CUSTOM" ? customMaxWidth : selectedPreset.targetWidth;
      const maxHeight =
        selectedPreset.id === "CUSTOM" ? undefined : selectedPreset.targetHeight;
      const maxKb = selectedPreset.id === "CUSTOM" ? customMaxKb : selectedPreset.maxKb;

      const res = await resizeAndCompressImageInBrowser({
        file: portalFile,
        maxWidth,
        maxHeight,
        exactFitCrop: Boolean(selectedPreset.targetWidth && selectedPreset.targetHeight),
        maxKb,
        outputMime: "image/jpeg",
      });

      const previewUrl = URL.createObjectURL(res.blob);
      setResizedResult((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return { ...res, previewUrl };
      });
      setStatusMsg(
        `Compressed to ${res.width}×${res.height}px (${formatFileSize(res.outputBytes)})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to compress image");
    } finally {
      setBusy(false);
    }
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= docList.length) return;
    setDocList((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
          Smart PDF &amp; Document Tools
        </h2>
        <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
          Merge PDFs &amp; citizen scans, split pages, compress for government portals, or push print-ready PDFs straight to Print Queue.
        </p>
      </div>

      {/* Mode Switcher */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[
          { id: "merge_img" as const, label: "Merge & Images → PDF", icon: FileStack },
          { id: "split" as const, label: "Split PDF", icon: Scissors },
          { id: "compress_img" as const, label: "Compress & PDF → Images", icon: Minimize2 },
          { id: "portal_resize" as const, label: "Portal Photo/Doc Resizer", icon: ImageIcon },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setErrorMsg("");
              setStatusMsg("");
              setToolTab(t.id);
            }}
            className={`pf-btn ${toolTab === t.id ? "pf-btn-primary" : "pf-btn-secondary"}`}
          >
            <t.icon size={15} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {errorMsg && <SetuErrorBanner message={errorMsg} />}

      {statusMsg && (
        <div
          style={{
            padding: "11px 14px",
            borderRadius: 12,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#047857",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* TAB 1: MERGE & IMAGES TO PDF */}
      {toolTab === "merge_img" && (
        <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <div>
              <label className="pf-setu-label">Smart Output Page Preset</label>
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as SetuDocumentPresetKey)}
                className="pf-setu-input pf-setu-select"
              >
                {Object.values(SETU_DOCUMENT_PRESETS).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="pf-setu-label">Add PDFs or JPG / PNG / WEBP Scans</label>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  width: "100%",
                  minHeight: 42,
                  borderRadius: 10,
                  border: "1.5px dashed #94a3b8",
                  background: "#f8fafc",
                  color: "#334155",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Upload size={15} /> Choose Files (Multi-Select)
                <input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => void handleAddMergeFiles(e.target.files)}
                  style={{ display: "none" }}
                />
              </label>
            </div>
          </div>

          {docList.length > 0 && (
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, overflow: "hidden" }}>
              {docList.map((item, idx) => (
                <div
                  key={item.id}
                  className="pf-setu-row"
                  style={{
                    padding: "10px 14px",
                    borderBottom: idx < docList.length - 1 ? "1px solid #f1f5f9" : "none",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: "#0f172a" }}>
                      {idx + 1}. {item.file.name}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      {item.kind === "pdf" ? `${item.pageCount} page(s)` : "Image → Normalized Page"} • {formatFileSize(item.file.size)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0} className="pf-btn pf-btn-secondary pf-btn-sm"><ArrowUp size={13} /></button>
                    <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === docList.length - 1} className="pf-btn pf-btn-secondary pf-btn-sm"><ArrowDown size={13} /></button>
                    <button
                      type="button"
                      onClick={() => setDocList((prev) => prev.filter((x) => x.id !== item.id))}
                      className="pf-btn pf-btn-danger pf-btn-sm"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              disabled={docList.length === 0 || busy}
              onClick={() => void handleBuildMergedOrImagePdf()}
              className="pf-btn pf-btn-primary"
            >
              {busy ? "Processing..." : `Build Normalized ${preset} PDF`}
            </button>

            {lastBuiltPdf && (
              <>
                <button
                  type="button"
                  onClick={() => triggerDownload(lastBuiltPdf.bytes, lastBuiltPdf.name)}
                  className="pf-btn pf-btn-secondary"
                >
                  <Download size={15} /> Download PDF ({lastBuiltPdf.pages} pgs)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void enqueueToPrintQueue(lastBuiltPdf.bytes, lastBuiltPdf.name)}
                  className="pf-btn pf-btn-success"
                >
                  <Printer size={15} /> Send to Print Queue
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SPLIT PDF */}
      {toolTab === "split" && (
        <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label className="pf-setu-label">Upload PDF to Split</label>
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => void handleSelectSplitPdf(e.target.files?.[0] || null)}
              className="pf-setu-input"
              style={{ padding: "8px 10px" }}
            />
            {splitPageCount > 0 && (
              <div style={{ fontSize: 12.5, color: "#4338ca", fontWeight: 700, marginTop: 6 }}>
                Detected {splitPageCount} printable pages
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label className="pf-setu-label">Split Mode</label>
              <select
                value={splitMode}
                onChange={(e) => setSplitMode(e.target.value as "ranges" | "individual")}
                className="pf-setu-input pf-setu-select"
              >
                <option value="ranges">Custom Page Ranges (e.g. 1-2, 3-5)</option>
                <option value="individual">Separate PDF per Page</option>
              </select>
            </div>
            {splitMode === "ranges" && (
              <div>
                <label className="pf-setu-label">Comma-Separated Ranges</label>
                <input
                  type="text"
                  value={splitRangesExpr}
                  onChange={(e) => setSplitRangesExpr(e.target.value)}
                  placeholder="1-3, 4-6"
                  className="pf-setu-input"
                />
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              disabled={!splitFile || busy}
              onClick={() => void handleExecuteSplitZip()}
              className="pf-btn pf-btn-primary"
            >
              <Download size={15} /> {busy ? "Splitting..." : "Split & Download ZIP"}
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: COMPRESS & PDF -> IMAGES */}
      {toolTab === "compress_img" && (
        <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label className="pf-setu-label">Select PDF Document</label>
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => setCompFile(e.target.files?.[0] || null)}
              className="pf-setu-input"
              style={{ padding: "8px 10px" }}
            />
          </div>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <button
              type="button"
              disabled={!compFile || busy}
              onClick={() => void handleLosslessCompress()}
              className="pf-btn pf-btn-primary"
            >
              <Minimize2 size={15} /> Lossless Compress PDF
            </button>

            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select
                value={imgFormat}
                onChange={(e) => setImgFormat(e.target.value as "jpeg" | "png")}
                className="pf-setu-input pf-setu-select"
                style={{ width: 120 }}
              >
                <option value="jpeg">JPG</option>
                <option value="png">PNG</option>
              </select>
              <button
                type="button"
                disabled={!compFile || busy}
                onClick={() => void handlePdfToImagesZip()}
                className="pf-btn pf-btn-secondary"
              >
                <ImageIcon size={15} /> Export Pages as Images (ZIP)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PORTAL IMAGE RESIZER */}
      {toolTab === "portal_resize" && (
        <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <div>
              <label className="pf-setu-label">Government Portal Preset</label>
              <select
                value={portalPresetId}
                onChange={(e) => setPortalPresetId(e.target.value)}
                className="pf-setu-input pf-setu-select"
              >
                {PORTAL_IMAGE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="pf-setu-label">Select Citizen Image (JPG / PNG / WEBP)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPortalFile(e.target.files?.[0] || null)}
                className="pf-setu-input"
                style={{ padding: "8px 10px" }}
              />
            </div>
          </div>

          {portalPresetId === "CUSTOM" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label className="pf-setu-label">Max Width (px)</label>
                <input
                  type="number"
                  min={100}
                  max={3000}
                  value={customMaxWidth}
                  onChange={(e) => setCustomMaxWidth(Number(e.target.value) || 1000)}
                  className="pf-setu-input"
                />
              </div>
              <div>
                <label className="pf-setu-label">Max Size (KB)</label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={customMaxKb}
                  onChange={(e) => setCustomMaxKb(Number(e.target.value) || 150)}
                  className="pf-setu-input"
                />
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={!portalFile || busy}
              onClick={() => void handleResizePortalImage()}
              className="pf-btn pf-btn-primary"
            >
              {busy ? "Compressing..." : "Resize & Compress Image"}
            </button>

            {resizedResult && (
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    resizedResult.blob,
                    `${portalFile?.name.replace(/\.[^.]+$/, "") || "portal"}_compressed.jpg`,
                    "image/jpeg"
                  )
                }
                className="pf-btn pf-btn-success"
              >
                <Download size={15} /> Download ({formatFileSize(resizedResult.outputBytes)})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
