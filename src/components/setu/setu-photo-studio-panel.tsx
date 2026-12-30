"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Camera,
  Upload,
  RotateCw,
  Download,
  Printer,
  CheckCircle2,
  Sliders,
} from "lucide-react";
import {
  A4_PHOTO_SHEET_COUNTS,
  PHOTO_BG_COLORS,
  PHOTO_STUDIO_PRESETS,
  exportA4SheetCanvasToPdf,
  renderA4PhotoSheetCanvas,
  renderSinglePassportCanvas,
  type A4PhotoSheetCount,
  type PhotoBackgroundOption,
  type PhotoStudioPresetKey,
} from "@/lib/setu-photo-studio";
import { resizeAndCompressImageInBrowser } from "@/lib/setu-document-tools";
import { SetuErrorBanner } from "./setu-ui-primitives";

function downloadBlobOrBytes(data: Blob | Uint8Array, fileName: string, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SetuPhotoStudioPanel({
  shopId,
  onOrderQueued,
}: {
  shopId: string;
  onOrderQueued?: (orderNumber: string) => void;
}) {
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [presetKey, setPresetKey] = useState<PhotoStudioPresetKey>("INDIAN_PASSPORT");
  const [sheetCount, setSheetCount] = useState<A4PhotoSheetCount>(8);
  const [zoom, setZoom] = useState(1.0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(0);
  const [brightness, setBrightness] = useState(103);
  const [contrast, setContrast] = useState(104);
  const [background, setBackground] = useState<PhotoBackgroundOption>("ORIGINAL");
  const [bgTolerance, setBgTolerance] = useState(42);
  const [showCutGuides, setShowCutGuides] = useState(true);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const singlePreviewRef = useRef<HTMLCanvasElement | null>(null);
  const sheetPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const preset = PHOTO_STUDIO_PRESETS[presetKey];

  const handleUploadPhoto = (file: File | null) => {
    if (!file) return;
    setErrorMsg("");
    setStatusMsg("");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      setSourceImage(img);
      setSourceName(file.name.replace(/\.[^.]+$/, ""));
      setZoom(1.0);
      setOffsetX(0);
      setOffsetY(0);
      setRotationDeg(0);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErrorMsg("Could not decode image file. Upload JPG, PNG, or WEBP.");
    };
    img.src = url;
  };

  // Live Canvas render pipeline whenever studio controls change
  useEffect(() => {
    if (!sourceImage) return;

    const singleCanvas = renderSinglePassportCanvas({
      sourceImage,
      preset,
      zoom,
      offsetX,
      offsetY,
      rotationDeg,
      brightness,
      contrast,
      background,
      bgTolerance,
      borderFrame: true,
    });

    const singleTarget = singlePreviewRef.current;
    if (singleTarget) {
      singleTarget.width = singleCanvas.width;
      singleTarget.height = singleCanvas.height;
      const ctx = singleTarget.getContext("2d");
      ctx?.drawImage(singleCanvas, 0, 0);
    }

    const sheetCanvas = renderA4PhotoSheetCanvas({
      singleCanvas,
      count: sheetCount,
      showCutGuides,
    });

    const sheetTarget = sheetPreviewRef.current;
    if (sheetTarget) {
      // Scale A4 300DPI canvas cleanly onto compact preview canvas
      const previewW = 360;
      const previewH = Math.round((3508 / 2480) * previewW);
      sheetTarget.width = previewW;
      sheetTarget.height = previewH;
      const ctx = sheetTarget.getContext("2d");
      ctx?.drawImage(sheetCanvas, 0, 0, previewW, previewH);
    }
  }, [
    sourceImage,
    preset,
    zoom,
    offsetX,
    offsetY,
    rotationDeg,
    brightness,
    contrast,
    background,
    bgTolerance,
    sheetCount,
    showCutGuides,
  ]);

  const buildFullResSheet = () => {
    if (!sourceImage) throw new Error("Upload a customer photo first.");
    const single = renderSinglePassportCanvas({
      sourceImage,
      preset,
      zoom,
      offsetX,
      offsetY,
      rotationDeg,
      brightness,
      contrast,
      background,
      bgTolerance,
      borderFrame: true,
    });
    const sheet = renderA4PhotoSheetCanvas({
      singleCanvas: single,
      count: sheetCount,
      showCutGuides,
    });
    return { single, sheet };
  };

  const handleDownloadSheetPng = async () => {
    setErrorMsg("");
    try {
      const { sheet } = buildFullResSheet();
      const blob = await new Promise<Blob>((resolve, reject) => {
        sheet.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("PNG export failed"))),
          "image/png"
        );
      });
      downloadBlobOrBytes(blob, `${sourceName || "passport"}_A4_${sheetCount}pcs.png`, "image/png");
      setStatusMsg(`Downloaded 300 DPI A4 sheet (${sheetCount} photos).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export PNG");
    }
  };

  const handleDownloadSheetPdf = async () => {
    setErrorMsg("");
    setBusy(true);
    try {
      const { sheet } = buildFullResSheet();
      const pdfBytes = await exportA4SheetCanvasToPdf(sheet);
      downloadBlobOrBytes(pdfBytes, `${sourceName || "passport"}_A4_${sheetCount}pcs.pdf`, "application/pdf");
      setStatusMsg(`Downloaded A4 Print-Ready PDF (${sheetCount} photos).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export PDF");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPortalSingleJpg = async () => {
    setErrorMsg("");
    setBusy(true);
    try {
      const { single } = buildFullResSheet();
      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        single.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("JPG encode failed"))),
          "image/jpeg",
          0.92
        );
      });
      const fileObj = new File([rawBlob], "single.jpg", { type: "image/jpeg" });
      const compressed = await resizeAndCompressImageInBrowser({
        file: fileObj,
        maxWidth: preset.widthPx,
        maxHeight: preset.heightPx,
        exactFitCrop: true,
        maxKb: preset.recommendedPortalMaxKb,
        outputMime: "image/jpeg",
      });
      downloadBlobOrBytes(
        compressed.blob,
        `${sourceName || "photo"}_portal_${preset.recommendedPortalMaxKb}kb.jpg`,
        "image/jpeg"
      );
      setStatusMsg(
        `Downloaded portal photo (${(compressed.outputBytes / 1024).toFixed(1)} KB).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export single photo");
    } finally {
      setBusy(false);
    }
  };

  const handleSendToPrintQueue = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const { sheet } = buildFullResSheet();
      const pdfBytes = await exportA4SheetCanvasToPdf(sheet);
      const fileName = `${sourceName || "Passport"}_A4_${sheetCount}pcs.pdf`;

      const fd = new FormData();
      fd.set("shopId", shopId);
      fd.set("customerName", sourceName || "Photo Studio Walk-in");
      fd.set("customerPhone", "9999999999");
      fd.set("customerNotes", `Photo Studio ${preset.label} — ${sheetCount} photos on A4 glossy/photo sheet`);
      fd.set("paperSize", "A4");
      fd.set("colorMode", "COLOR");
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
        throw new Error(json.error || "Failed to enqueue photo sheet");
      }
      setStatusMsg(`Sent A4 Photo Sheet to Print Queue as Order #${json.order.orderNumber} (Color A4).`);
      onOrderQueued?.(json.order.orderNumber);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send to queue");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            Setu Passport &amp; Photo Studio
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0 0" }}>
            100% browser-based crop, background replacement, portal compression, and 300 DPI A4 sheet printing.
          </p>
        </div>

        <label className="pf-btn pf-btn-primary" style={{ cursor: "pointer" }}>
          <Upload size={15} /> {sourceImage ? "Change Photo" : "Upload Citizen Photo"}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleUploadPhoto(e.target.files?.[0] || null)}
            style={{ display: "none" }}
          />
        </label>
      </div>

      {errorMsg && <SetuErrorBanner message={errorMsg} />}

      {statusMsg && (
        <div style={{ padding: "11px 14px", borderRadius: 12, background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#047857", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
          <CheckCircle2 size={16} />
          <span>{statusMsg}</span>
        </div>
      )}

      {!sourceImage ? (
        <div className="pf-card" style={{ padding: "48px 24px", textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: "#eef2ff", color: "#4f46e5", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
            <Camera size={26} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
            Upload a customer portrait photo to begin
          </div>
          <p style={{ fontSize: 13, color: "#64748b", maxWidth: 420, margin: "6px auto 18px" }}>
            Supports Passport (35×45 mm), PAN (25×35 mm), Visa (50×50 mm), instant Studio White / Sky Blue backdrop cleanup, and 4–30 photos per A4 sheet.
          </p>
          <label className="pf-btn pf-btn-primary" style={{ cursor: "pointer" }}>
            <Upload size={15} /> Select JPG / PNG / WEBP Photo
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleUploadPhoto(e.target.files?.[0] || null)}
              style={{ display: "none" }}
            />
          </label>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(300px, 370px) 1fr", gap: 18, alignItems: "start" }}>
          {/* Controls Column */}
          <div className="pf-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 14.5, color: "#0f172a" }}>
              <Sliders size={16} color="#4f46e5" /> Studio Controls
            </div>

            <div>
              <label className="pf-setu-label">Photo Size Preset</label>
              <select
                value={presetKey}
                onChange={(e) => setPresetKey(e.target.value as PhotoStudioPresetKey)}
                className="pf-setu-input pf-setu-select"
              >
                {Object.values(PHOTO_STUDIO_PRESETS).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="pf-setu-label">A4 Sheet Layout (Photos per Page)</label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
                {A4_PHOTO_SHEET_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setSheetCount(cnt)}
                    style={{
                      padding: "7px 4px",
                      borderRadius: 8,
                      border: sheetCount === cnt ? "1.5px solid #4f46e5" : "1px solid #cbd5e1",
                      background: sheetCount === cnt ? "#eef2ff" : "#ffffff",
                      color: sheetCount === cnt ? "#4338ca" : "#334155",
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="pf-setu-label">Background Replacement</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setBackground("ORIGINAL")}
                  style={{
                    padding: "7px 8px",
                    borderRadius: 8,
                    border: background === "ORIGINAL" ? "1.5px solid #4f46e5" : "1px solid #cbd5e1",
                    background: background === "ORIGINAL" ? "#eef2ff" : "#ffffff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Original
                </button>
                {(["WHITE", "SKY_BLUE", "LIGHT_GREY"] as const).map((bgKey) => (
                  <button
                    key={bgKey}
                    type="button"
                    onClick={() => setBackground(bgKey)}
                    style={{
                      padding: "7px 8px",
                      borderRadius: 8,
                      border: background === bgKey ? "1.5px solid #4f46e5" : "1px solid #cbd5e1",
                      background: background === bgKey ? "#eef2ff" : "#ffffff",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 4,
                        background: PHOTO_BG_COLORS[bgKey].hex,
                        border: "1px solid #94a3b8",
                      }}
                    />
                    {PHOTO_BG_COLORS[bgKey].label.split(" ").slice(-1)[0]}
                  </button>
                ))}
              </div>
              {background !== "ORIGINAL" && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11.5, color: "#64748b", display: "flex", justifyContent: "space-between" }}>
                    <span>Backdrop Tolerance</span>
                    <span>{bgTolerance}</span>
                  </div>
                  <input type="range" min={15} max={85} value={bgTolerance} onChange={(e) => setBgTolerance(Number(e.target.value))} style={{ width: "100%" }} />
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "flex", justifyContent: "space-between" }}>
                <span>Zoom ({zoom.toFixed(2)}x)</span>
                <button
                  type="button"
                  onClick={() => setRotationDeg((prev) => (((prev + 90) % 360) as 0 | 90 | 180 | 270))}
                  style={{ border: "none", background: "transparent", color: "#4f46e5", fontWeight: 700, fontSize: 12, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <RotateCw size={12} /> Rotate 90°
                </button>
              </div>
              <input type="range" min={0.8} max={2.5} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ width: "100%" }} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>Horizontal ({offsetX}px)</div>
                <input type="range" min={-120} max={120} value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>Vertical ({offsetY}px)</div>
                <input type="range" min={-120} max={120} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>Brightness ({brightness}%)</div>
                <input type="range" min={75} max={135} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>Contrast ({contrast}%)</div>
                <input type="range" min={80} max={135} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
            </div>

            <label style={{ fontSize: 12.5, color: "#334155", display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input type="checkbox" checked={showCutGuides} onChange={(e) => setShowCutGuides(e.target.checked)} />
              Show thin scissor cut guides on A4 sheet
            </label>
          </div>

          {/* Live Previews & Export */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="pf-card" style={{ padding: 20, display: "grid", gridTemplateColumns: "auto 1fr", gap: 20, alignItems: "start" }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8 }}>SINGLE CROP PREVIEW</div>
                <canvas
                  ref={singlePreviewRef}
                  style={{
                    width: 148,
                    height: Math.round((preset.heightPx / preset.widthPx) * 148),
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                  }}
                />
                <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 6 }}>{preset.dimensionsLabel}</div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8 }}>
                  A4 SHEET PREVIEW ({sheetCount} PHOTOS)
                </div>
                <canvas
                  ref={sheetPreviewRef}
                  style={{
                    width: "100%",
                    maxWidth: 320,
                    borderRadius: 10,
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.06)",
                  }}
                />
              </div>
            </div>

            <div className="pf-card" style={{ padding: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" disabled={busy} onClick={() => void handleDownloadPortalSingleJpg()} className="pf-btn pf-btn-secondary">
                <Download size={15} /> Portal JPG (≤{preset.recommendedPortalMaxKb} KB)
              </button>
              <button type="button" disabled={busy} onClick={() => void handleDownloadSheetPng()} className="pf-btn pf-btn-secondary">
                <Download size={15} /> A4 Sheet PNG
              </button>
              <button type="button" disabled={busy} onClick={() => void handleDownloadSheetPdf()} className="pf-btn pf-btn-secondary">
                <Download size={15} /> A4 Print PDF
              </button>
              <button type="button" disabled={busy} onClick={() => void handleSendToPrintQueue()} className="pf-btn pf-btn-primary">
                <Printer size={15} /> {busy ? "Queueing..." : "Send A4 Sheet to Print Queue"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
