"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, FileText, Loader2 } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  formatPageNumberLabel,
  getEffectivePageRotation,
  getVisualPageSize,
  type EditorPageItem,
  type EditorSourceDoc,
  type PageNumberConfig,
  type WatermarkConfig,
} from "@/lib/pdf-editor-model";

type PdfJsModule = typeof import("pdfjs-dist");

let pdfJsPromise: Promise<PdfJsModule> | null = null;
const pdfDocCache = new Map<string, Promise<PDFDocumentProxy>>();
const bitmapCache = new Map<string, string>();
const MAX_BITMAP_CACHE = 260;

async function ensurePdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist").then((mod) => {
      if (typeof window !== "undefined") {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfJsPromise;
}

function getCachedPdfDoc(source: EditorSourceDoc): Promise<PDFDocumentProxy> {
  const cacheKey = `${source.sourceId}:${source.bytes.byteLength}`;
  const existing = pdfDocCache.get(cacheKey);
  if (existing) return existing;

  const loadPromise = ensurePdfJs().then((pdfjs) => {
    // Copy buffer so pdfjs worker transfer never neuters source.bytes
    const clonedBytes = new Uint8Array(source.bytes.byteLength);
    clonedBytes.set(source.bytes);
    const loadingTask = pdfjs.getDocument({
      data: clonedBytes,
      useWorkerFetch: false,
    });
    return loadingTask.promise;
  });

  pdfDocCache.set(cacheKey, loadPromise);
  loadPromise.catch(() => {
    pdfDocCache.delete(cacheKey);
  });

  return loadPromise;
}

function setBoundedBitmap(key: string, dataUrl: string) {
  if (bitmapCache.size >= MAX_BITMAP_CACHE) {
    const oldestKey = bitmapCache.keys().next().value;
    if (oldestKey) bitmapCache.delete(oldestKey);
  }
  bitmapCache.set(key, dataUrl);
}

interface PdfPageCanvasProps {
  sourceDoc: EditorSourceDoc | undefined;
  page: EditorPageItem;
  pageIndexZeroBased: number;
  totalPages: number;
  variant: "thumbnail" | "canvas";
  scale?: number;
  pageNumbering?: PageNumberConfig;
  watermark?: WatermarkConfig;
  targetWidth?: number;
  className?: string;
}

function resolveFontCss(family: PageNumberConfig["fontFamily"]): string {
  if (family === "TimesRoman") return '"Times New Roman", Times, serif';
  if (family === "Courier") return '"Courier New", Courier, monospace';
  return "Helvetica, Arial, sans-serif";
}

export function PdfPageCanvas({
  sourceDoc,
  page,
  pageIndexZeroBased,
  totalPages,
  variant,
  scale = 1,
  pageNumbering,
  watermark,
  targetWidth,
  className = "",
}: PdfPageCanvasProps) {
  const effectiveRotation = getEffectivePageRotation(page);
  const visualSize = getVisualPageSize(page);
  const qualityTier = variant === "thumbnail" ? "thumb" : scale > 1.35 ? "hi" : "std";
  const requestKey = `${page.sourceId}:${page.sourcePageIndex}:${effectiveRotation}:${qualityTier}:${sourceDoc?.bytes.byteLength || 0}`;

  const [renderResult, setRenderResult] = useState<{
    key: string;
    dataUrl: string | null;
    error: string | null;
  } | null>(() => {
    const cached = bitmapCache.get(requestKey);
    return cached ? { key: requestKey, dataUrl: cached, error: null } : null;
  });

  useEffect(() => {
    const cached = bitmapCache.get(requestKey);
    if (cached || !sourceDoc) {
      return;
    }

    let cancelled = false;
    let activeRenderTask: RenderTask | null = null;

    (async () => {
      try {
        const pdfDoc = await getCachedPdfDoc(sourceDoc);
        if (cancelled) return;

        const pdfPage = await pdfDoc.getPage(page.sourcePageIndex + 1);
        if (cancelled) return;

        const baseViewport = pdfPage.getViewport({
          scale: 1,
          rotation: effectiveRotation,
        });

        const desiredPixelWidth =
          variant === "thumbnail"
            ? 240
            : qualityTier === "hi"
              ? Math.min(1800, Math.max(960, Math.round(baseViewport.width * 1.9)))
              : Math.min(1320, Math.max(780, Math.round(baseViewport.width * 1.35)));

        const renderScale = desiredPixelWidth / Math.max(1, baseViewport.width);
        const viewport = pdfPage.getViewport({
          scale: renderScale,
          rotation: effectiveRotation,
        });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        activeRenderTask = pdfPage.render({
          canvas,
          viewport,
          intent: "display",
        });

        await activeRenderTask.promise;
        if (cancelled) return;

        const dataUrl = canvas.toDataURL("image/png");
        setBoundedBitmap(requestKey, dataUrl);
        setRenderResult({ key: requestKey, dataUrl, error: null });
      } catch (err: unknown) {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : "Failed to render PDF page";
        if (msg.toLowerCase().includes("cancel")) return;
        setRenderResult({ key: requestKey, dataUrl: null, error: msg });
      }
    })();

    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel();
      } catch {
        // Ignore cancellation errors
      }
    };
  }, [
    sourceDoc,
    requestKey,
    page.sourcePageIndex,
    effectiveRotation,
    variant,
    qualityTier,
  ]);

  const cachedSync = bitmapCache.get(requestKey) || null;
  const activeUrl =
    cachedSync || (renderResult?.key === requestKey ? renderResult.dataUrl : null);
  const activeError =
    !cachedSync && renderResult?.key === requestKey ? renderResult.error : null;
  const isLoading = !activeUrl && !activeError;

  const aspectRatio = `${visualSize.width} / ${visualSize.height}`;

  const showNumberOverlay = Boolean(
    pageNumbering?.enabled &&
      (pageNumbering.applyTo === "all" || page.selectedForPrint)
  );
  const showWatermarkOverlay = Boolean(
    watermark?.enabled &&
      watermark.text.trim() &&
      (watermark.applyTo === "all" || page.selectedForPrint)
  );

  const pageNumberLabel = showNumberOverlay && pageNumbering
    ? formatPageNumberLabel(pageIndexZeroBased + 1, totalPages, pageNumbering)
    : "";

  const computePageNumberSvgPos = () => {
    if (!pageNumbering) return { x: 0, y: 0, anchor: "middle" as const };
    const m = pageNumbering.margin ?? 24;
    const fontSize = Math.max(7, Math.min(32, pageNumbering.fontSize || 11));
    let x = visualSize.width / 2;
    let anchor: "start" | "middle" | "end" = "middle";
    if (pageNumbering.position.includes("left")) {
      x = m;
      anchor = "start";
    } else if (pageNumbering.position.includes("right")) {
      x = visualSize.width - m;
      anchor = "end";
    }
    const y = pageNumbering.position.startsWith("top")
      ? m + fontSize * 0.85
      : visualSize.height - m;
    return { x, y, anchor, fontSize };
  };

  const computeWatermarkSvgPos = () => {
    if (!watermark) {
      return {
        x: visualSize.width / 2,
        y: visualSize.height / 2,
        anchor: "middle" as const,
        fontSize: 44,
        angle: -45,
      };
    }
    const pad = 32;
    const fontSize = Math.max(10, Math.min(140, watermark.fontSize || 44));
    let x = visualSize.width / 2;
    let y = visualSize.height / 2;
    let anchor: "start" | "middle" | "end" = "middle";

    if (watermark.position.includes("left")) {
      x = pad;
      anchor = "start";
    } else if (watermark.position.includes("right")) {
      x = visualSize.width - pad;
      anchor = "end";
    }

    if (watermark.position.includes("top")) {
      y = pad + fontSize * 0.55;
    } else if (watermark.position.includes("bottom")) {
      y = visualSize.height - pad - fontSize * 0.45;
    }

    x += watermark.offsetX || 0;
    y -= watermark.offsetY || 0;

    return {
      x,
      y,
      anchor,
      fontSize,
      angle: Number.isFinite(watermark.angle) ? watermark.angle : -45,
    };
  };

  const numPos = showNumberOverlay ? computePageNumberSvgPos() : null;
  const wmPos = showWatermarkOverlay ? computeWatermarkSvgPos() : null;

  return (
    <div
      className={`relative bg-white overflow-hidden select-none ${className}`}
      style={{
        aspectRatio,
        width: targetWidth ? `${targetWidth}px` : "100%",
      }}
    >
      {activeUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={activeUrl}
          alt={`Page ${pageIndexZeroBased + 1}`}
          draggable={false}
          className="w-full h-full object-contain block pointer-events-none"
        />
      ) : activeError ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-slate-50 text-slate-500">
          <AlertTriangle
            size={variant === "thumbnail" ? 16 : 24}
            className="text-amber-500 mb-1"
          />
          <span className="text-[11px] font-medium line-clamp-2">
            Preview unavailable
          </span>
        </div>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 text-slate-400">
          {isLoading ? (
            <Loader2
              size={variant === "thumbnail" ? 16 : 26}
              className="animate-spin text-rose-500"
            />
          ) : (
            <FileText size={variant === "thumbnail" ? 16 : 26} />
          )}
        </div>
      )}

      {(showNumberOverlay || showWatermarkOverlay) && (
        <svg
          viewBox={`0 0 ${visualSize.width} ${visualSize.height}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
        >
          {showWatermarkOverlay && wmPos && watermark && (
            <text
              x={wmPos.x}
              y={wmPos.y}
              textAnchor={wmPos.anchor}
              dominantBaseline="central"
              fill={watermark.color || "#94a3b8"}
              fillOpacity={Math.max(0.05, Math.min(0.9, watermark.opacity ?? 0.22))}
              fontSize={wmPos.fontSize}
              fontFamily="Helvetica, Arial, sans-serif"
              fontWeight="700"
              transform={`rotate(${wmPos.angle} ${wmPos.x} ${wmPos.y})`}
            >
              {watermark.text}
            </text>
          )}
          {showNumberOverlay && numPos && pageNumbering && (
            <text
              x={numPos.x}
              y={numPos.y}
              textAnchor={numPos.anchor}
              fill={pageNumbering.color || "#334155"}
              fontSize={numPos.fontSize}
              fontFamily={resolveFontCss(pageNumbering.fontFamily)}
              fontWeight="600"
            >
              {pageNumberLabel}
            </text>
          )}
        </svg>
      )}
    </div>
  );
}
