import { PDFDocument, PageSizes } from "pdf-lib";
import { strToU8, zipSync } from "fflate";
import {
  inspectPdfSource,
  mergePdfDocuments,
  splitEditedPdf,
  createSplitZipWithFflate,
  MAX_EDITOR_PDF_BYTES,
  MAX_MERGE_FILES,
} from "./pdf-editor-processor";
import type { PaperSize } from "./types";

export {
  inspectPdfSource,
  mergePdfDocuments,
  splitEditedPdf,
  createSplitZipWithFflate,
  MAX_EDITOR_PDF_BYTES,
  MAX_MERGE_FILES,
};

export type SetuDocumentPresetKey =
  | "A4"
  | "A3"
  | "A5"
  | "LEGAL"
  | "LETTER"
  | "DOCUMENT_COPY"
  | "APPLICATION_PACKAGE";

export interface SetuDocumentPreset {
  key: SetuDocumentPresetKey;
  label: string;
  description: string;
  paperSize: PaperSize;
  pageSizePt: [number, number];
  defaultMarginPt: number;
}

export const SETU_DOCUMENT_PRESETS: Record<SetuDocumentPresetKey, SetuDocumentPreset> = {
  A4: {
    key: "A4",
    label: "A4 Standard (210 × 297 mm)",
    description: "Default Setu & office print layout",
    paperSize: "A4",
    pageSizePt: PageSizes.A4,
    defaultMarginPt: 18,
  },
  A3: {
    key: "A3",
    label: "A3 Large (297 × 420 mm)",
    description: "Oversized records, charts & land maps",
    paperSize: "A3",
    pageSizePt: PageSizes.A3,
    defaultMarginPt: 24,
  },
  A5: {
    key: "A5",
    label: "A5 Compact (148 × 210 mm)",
    description: "Half-sheet receipts & slip printing",
    paperSize: "A5",
    pageSizePt: PageSizes.A5,
    defaultMarginPt: 14,
  },
  LEGAL: {
    key: "LEGAL",
    label: "Legal (216 × 356 mm)",
    description: "Affidavits, stamp agreements & court filings",
    paperSize: "LEGAL",
    pageSizePt: PageSizes.Legal,
    defaultMarginPt: 24,
  },
  LETTER: {
    key: "LETTER",
    label: "Letter (216 × 279 mm)",
    description: "Standard US Letter documents",
    paperSize: "LETTER",
    pageSizePt: PageSizes.Letter,
    defaultMarginPt: 18,
  },
  DOCUMENT_COPY: {
    key: "DOCUMENT_COPY",
    label: "Document Copy (A4 Safe Print)",
    description: "Centered A4 layout preserving scanner margins",
    paperSize: "A4",
    pageSizePt: PageSizes.A4,
    defaultMarginPt: 28,
  },
  APPLICATION_PACKAGE: {
    key: "APPLICATION_PACKAGE",
    label: "Application Package (A4 Normalized)",
    description: "Normalized portrait A4 bundle for portal/counter print",
    paperSize: "A4",
    pageSizePt: PageSizes.A4,
    defaultMarginPt: 16,
  },
};

export interface ImageToPdfInput {
  fileName: string;
  bytes: Uint8Array;
  mimeType: string;
}

function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPngBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

/**
 * Converts 1..N JPEG/PNG images cleanly into a single normalized PDF matching the chosen Setu preset.
 * Runs in both Node (unit tests/server) and browser.
 */
export async function convertImagesToPdf(params: {
  images: ImageToPdfInput[];
  preset?: SetuDocumentPresetKey;
  autoRotateLandscape?: boolean;
}): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const { images, preset = "A4", autoRotateLandscape = true } = params;
  if (!images || images.length === 0) {
    throw new Error("Select at least one image to convert to PDF.");
  }

  const presetCfg = SETU_DOCUMENT_PRESETS[preset] || SETU_DOCUMENT_PRESETS.A4;
  const pdfDoc = await PDFDocument.create();

  for (const item of images) {
    if (!item.bytes || item.bytes.byteLength < 8) {
      throw new Error(`Image "${item.fileName}" is empty or unreadable.`);
    }

    const embedded = isJpegBytes(item.bytes)
      ? await pdfDoc.embedJpg(item.bytes)
      : isPngBytes(item.bytes)
        ? await pdfDoc.embedPng(item.bytes)
        : await (async () => {
            if (item.mimeType.includes("jpeg") || item.mimeType.includes("jpg")) {
              return pdfDoc.embedJpg(item.bytes);
            }
            if (item.mimeType.includes("png")) {
              return pdfDoc.embedPng(item.bytes);
            }
            throw new Error(
              `Image "${item.fileName}" must be JPG or PNG (convert WEBP first in browser).`
            );
          })();

    const imgW = embedded.width;
    const imgH = embedded.height;
    const [baseW, baseH] = presetCfg.pageSizePt;
    const makeLandscape = autoRotateLandscape && imgW > imgH * 1.15;
    const pageW = makeLandscape ? baseH : baseW;
    const pageH = makeLandscape ? baseW : baseH;
    const margin = presetCfg.defaultMarginPt;

    const maxW = Math.max(40, pageW - margin * 2);
    const maxH = Math.max(40, pageH - margin * 2);
    const scale = Math.min(maxW / imgW, maxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    pageCount: pdfDoc.getPageCount(),
  };
}

/**
 * Strips extra PDF object streams / unused objects using pdf-lib object stream compression
 * for lossless lightweight size optimization in Node or browser.
 */
export async function optimizePdfLossless(bytes: Uint8Array): Promise<{
  pdfBytes: Uint8Array;
  originalBytes: number;
  optimizedBytes: number;
  pageCount: number;
}> {
  const src = await PDFDocument.load(bytes, {
    ignoreEncryption: false,
    updateMetadata: false,
  });
  const cleanDoc = await PDFDocument.create();
  const indices = src.getPageIndices();
  const copied = await cleanDoc.copyPages(src, indices);
  for (const p of copied) {
    cleanDoc.addPage(p);
  }
  const saved = await cleanDoc.save({ useObjectStreams: true });
  return {
    pdfBytes: saved,
    originalBytes: bytes.byteLength,
    optimizedBytes: saved.byteLength,
    pageCount: cleanDoc.getPageCount(),
  };
}

// ── Browser Canvas Image Resizing & Portal Compression Presets ──

export interface PortalImagePreset {
  id: string;
  label: string;
  targetWidth?: number;
  targetHeight?: number;
  maxKb: number;
  description: string;
}

export const PORTAL_IMAGE_PRESETS: PortalImagePreset[] = [
  {
    id: "PORTAL_PHOTO_50KB",
    label: "Setu Portal Photo (160×200px, ≤50 KB)",
    targetWidth: 160,
    targetHeight: 200,
    maxKb: 50,
    description: "Ideal for MahaOnline, MahaDBT & scholarship portals",
  },
  {
    id: "SIGNATURE_20KB",
    label: "Signature Strip (140×60px, ≤20 KB)",
    targetWidth: 140,
    targetHeight: 60,
    maxKb: 20,
    description: "Clean portal signature scan",
  },
  {
    id: "DOCUMENT_SCAN_300KB",
    label: "Document Scan (1240px Max, ≤300 KB)",
    targetWidth: 1240,
    maxKb: 300,
    description: "Readable Aadhaar, Marksheet or Certificate upload",
  },
  {
    id: "CUSTOM",
    label: "Custom Compression",
    maxKb: 200,
    description: "Specify custom max width and target size",
  },
];

async function decodeImageFile(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image file in browser."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) reject(new Error("Browser failed to encode image blob."));
        else resolve(b);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Browser-only: normalizes WEBP/PNG/JPG files to PNG bytes so pdf-lib can always embed them cleanly.
 */
export async function normalizeBrowserImageToEmbeddableBytes(
  file: File
): Promise<ImageToPdfInput> {
  const raw = new Uint8Array(await file.arrayBuffer());
  if (isJpegBytes(raw) || isPngBytes(raw)) {
    return { fileName: file.name, bytes: raw, mimeType: file.type || "image/jpeg" };
  }

  const img = await decodeImageFile(file);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const pngBlob = await canvasToBlob(canvas, "image/png");
  return {
    fileName: file.name.replace(/\.[^.]+$/, ".png"),
    bytes: new Uint8Array(await pngBlob.arrayBuffer()),
    mimeType: "image/png",
  };
}

/**
 * Browser-only: resizes & compresses an image using binary quality search to stay under `maxKb`.
 */
export async function resizeAndCompressImageInBrowser(params: {
  file: File;
  maxWidth?: number;
  maxHeight?: number;
  exactFitCrop?: boolean;
  maxKb: number;
  outputMime?: "image/jpeg" | "image/png";
}): Promise<{
  blob: Blob;
  width: number;
  height: number;
  originalBytes: number;
  outputBytes: number;
}> {
  const img = await decodeImageFile(params.file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  let outW = srcW;
  let outH = srcH;

  if (params.exactFitCrop && params.maxWidth && params.maxHeight) {
    outW = params.maxWidth;
    outH = params.maxHeight;
  } else if (params.maxWidth && outW > params.maxWidth) {
    const ratio = params.maxWidth / outW;
    outW = Math.round(params.maxWidth);
    outH = Math.max(1, Math.round(outH * ratio));
  } else if (params.maxHeight && outH > params.maxHeight) {
    const ratio = params.maxHeight / outH;
    outH = Math.round(params.maxHeight);
    outW = Math.max(1, Math.round(outW * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D Canvas unavailable");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);

  if (params.exactFitCrop && params.maxWidth && params.maxHeight) {
    const scale = Math.max(outW / srcW, outH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const offsetX = (outW - drawW) / 2;
    const offsetY = (outH - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  } else {
    ctx.drawImage(img, 0, 0, outW, outH);
  }

  const mime = params.outputMime || "image/jpeg";
  if (mime === "image/png") {
    const blob = await canvasToBlob(canvas, "image/png");
    return {
      blob,
      width: outW,
      height: outH,
      originalBytes: params.file.size,
      outputBytes: blob.size,
    };
  }

  const maxBytes = params.maxKb * 1024;
  let low = 0.25;
  let high = 0.94;
  let bestBlob = await canvasToBlob(canvas, "image/jpeg", 0.85);

  if (bestBlob.size > maxBytes) {
    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      const attempt = await canvasToBlob(canvas, "image/jpeg", mid);
      bestBlob = attempt;
      if (attempt.size <= maxBytes) {
        low = mid;
      } else {
        high = mid;
      }
    }
    if (bestBlob.size > maxBytes) {
      bestBlob = await canvasToBlob(canvas, "image/jpeg", low);
    }
  }

  return {
    blob: bestBlob,
    width: outW,
    height: outH,
    originalBytes: params.file.size,
    outputBytes: bestBlob.size,
  };
}

let pdfJsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
async function getBrowserPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist").then((mod) => {
      if (mod.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfJsPromise;
}

/**
 * Browser-only: renders PDF pages to PNG/JPG blobs using pdfjs-dist, and packages into a ZIP or re-compressed PDF.
 */
export async function renderPdfPagesToImagesInBrowser(params: {
  pdfBytes: Uint8Array;
  scale?: number;
  format?: "jpeg" | "png";
  jpegQuality?: number;
  maxPages?: number;
}): Promise<Array<{ pageNumber: number; blob: Blob; width: number; height: number }>> {
  const pdfjs = await getBrowserPdfJs();
  const doc = await pdfjs.getDocument({ data: params.pdfBytes.slice() }).promise;
  const total = Math.min(doc.numPages, params.maxPages ?? 40);
  const scale = params.scale ?? 1.8;
  const mime = params.format === "png" ? "image/png" : "image/jpeg";
  const quality = params.jpegQuality ?? 0.85;

  const out: Array<{ pageNumber: number; blob: Blob; width: number; height: number }> = [];
  for (let p = 1; p <= total; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    const blob = await canvasToBlob(canvas, mime, quality);
    out.push({ pageNumber: p, blob, width: canvas.width, height: canvas.height });
  }

  return out;
}

export async function packageBlobsAsZip(
  entries: Array<{ fileName: string; blob: Blob }>
): Promise<Uint8Array> {
  const zipEntries: Record<string, Uint8Array> = {};
  for (const e of entries) {
    zipEntries[e.fileName] = new Uint8Array(await e.blob.arrayBuffer());
  }
  zipEntries["README.txt"] = strToU8(
    `PrintFlow Setu Document Tools Export\nFiles: ${entries.length}\nGenerated: ${new Date().toISOString()}\n`
  );
  return zipSync(zipEntries, { level: 6 });
}
