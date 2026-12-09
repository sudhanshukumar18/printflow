import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { strToU8, zipSync } from "fflate";
import {
  formatPageNumberLabel,
  getEffectivePageRotation,
  type EditorPageItem,
  type EditorSourceDoc,
  type PageNumberConfig,
  type WatermarkConfig,
} from "./pdf-editor-model";
import { normalizeRightAngle, parseStrictPageRange } from "./smart-print-engine";

export const MAX_EDITOR_PDF_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_EDITOR_PAGE_COUNT = 400;
export const MAX_MERGE_FILES = 15;

export class EditorProcessError extends Error {
  code:
    | "CORRUPTED_PDF"
    | "ENCRYPTED_PDF"
    | "FILE_TOO_LARGE"
    | "PAGE_LIMIT_EXCEEDED"
    | "EMPTY_DOCUMENT"
    | "INVALID_SPLIT_RANGE"
    | "UNSUPPORTED_FILE";

  constructor(message: string, code: EditorProcessError["code"]) {
    super(message);
    this.name = "EditorProcessError";
    this.code = code;
  }
}

function parseHexToRgb(hex: string) {
  const clean = (hex || "#0f172a").replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return rgb(0.06, 0.09, 0.16);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Validates and loads a PDF binary without modifying original bytes.
 */
export async function inspectPdfSource(params: {
  sourceId?: string;
  fileName: string;
  bytes: Uint8Array;
  storagePath?: string;
  fileUrl?: string;
}): Promise<{
  sourceDoc: EditorSourceDoc;
  pages: EditorPageItem[];
}> {
  const {
    sourceId = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fileName,
    bytes,
    storagePath,
    fileUrl,
  } = params;

  if (!bytes || bytes.byteLength < 8) {
    throw new EditorProcessError(
      `"${fileName}" is empty or truncated and cannot be edited.`,
      "CORRUPTED_PDF"
    );
  }

  if (bytes.byteLength > MAX_EDITOR_PDF_BYTES) {
    throw new EditorProcessError(
      `"${fileName}" exceeds the 50 MB editor file limit.`,
      "FILE_TOO_LARGE"
    );
  }

  const header = String.fromCharCode(
    bytes[0],
    bytes[1],
    bytes[2],
    bytes[3],
    bytes[4] ?? 0
  );
  if (!header.startsWith("%PDF-")) {
    throw new EditorProcessError(
      `"${fileName}" is not a valid PDF document.`,
      "UNSUPPORTED_FILE"
    );
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(msg)) {
      throw new EditorProcessError(
        `"${fileName}" is password-protected/encrypted. Unlock the PDF before editing.`,
        "ENCRYPTED_PDF"
      );
    }
    throw new EditorProcessError(
      `"${fileName}" appears corrupted (${msg}).`,
      "CORRUPTED_PDF"
    );
  }

  let pageCount = 0;
  let pdfPages: PDFPage[] = [];
  try {
    if (doc.isEncrypted) {
      throw new EditorProcessError(
        `"${fileName}" is password-protected/encrypted. Unlock the PDF before editing.`,
        "ENCRYPTED_PDF"
      );
    }

    pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new EditorProcessError(
        `"${fileName}" contains 0 pages.`,
        "EMPTY_DOCUMENT"
      );
    }

    if (pageCount > MAX_EDITOR_PAGE_COUNT) {
      throw new EditorProcessError(
        `"${fileName}" has ${pageCount} pages, exceeding the ${MAX_EDITOR_PAGE_COUNT}-page editor safety limit.`,
        "PAGE_LIMIT_EXCEEDED"
      );
    }

    pdfPages = doc.getPages();
  } catch (err: unknown) {
    if (err instanceof EditorProcessError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new EditorProcessError(
      `"${fileName}" appears corrupted (${msg}).`,
      "CORRUPTED_PDF"
    );
  }

  const warnings: string[] = [];
  try {
    if (doc.getForm().getFields().length > 0) {
      warnings.push(
        "Interactive form fields detected; form interactivity may flatten when reordering or copying pages."
      );
    }
  } catch {
    // Ignore malformed AcroForm inspection
  }
  const pages: EditorPageItem[] = pdfPages.map((p, idx) => {
    const box = p.getCropBox() || p.getMediaBox();
    const baseRotation = normalizeRightAngle(p.getRotation().angle);
    return {
      uid: `pg_${sourceId}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      sourceId,
      sourcePageIndex: idx,
      originalPageNumber: idx + 1,
      baseWidth: box.width,
      baseHeight: box.height,
      baseRotation,
      addedRotation: 0,
      selectedForPrint: true,
    };
  });

  return {
    sourceDoc: {
      sourceId,
      fileName,
      pageCount,
      bytes,
      storagePath,
      fileUrl,
      warnings,
    },
    pages,
  };
}

/**
 * Transforms a visual coordinate (vx, vy) relative to the rotated visual CropBox
 * into raw PDF CropBox coordinates so text draws upright in the expected visual corner/center.
 */
export function visualPointToRawPdfPoint(params: {
  vx: number;
  vy: number;
  cropBox: { x: number; y: number; width: number; height: number };
  pageRotation: 0 | 90 | 180 | 270;
}): { x: number; y: number } {
  const { vx, vy, cropBox, pageRotation } = params;
  const { x: cx, y: cy, width: rawW, height: rawH } = cropBox;

  switch (pageRotation) {
    case 90:
      return { x: cx + rawW - vy, y: cy + vx };
    case 180:
      return { x: cx + rawW - vx, y: cy + rawH - vy };
    case 270:
      return { x: cx + vy, y: cy + rawH - vx };
    case 0:
    default:
      return { x: cx + vx, y: cy + vy };
  }
}

function resolveVisualPositionCoords(params: {
  visW: number;
  visH: number;
  textWidth: number;
  textHeight: number;
  margin: number;
  position:
    | "center"
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right";
}): { vx: number; vy: number } {
  const { visW, visH, textWidth, textHeight, margin, position } = params;
  const clampedMargin = Math.max(6, Math.min(margin, Math.min(visW, visH) * 0.25));

  let vx = (visW - textWidth) / 2;
  let vy = (visH - textHeight) / 2;

  if (position.includes("left")) {
    vx = clampedMargin;
  } else if (position.includes("right")) {
    vx = Math.max(clampedMargin, visW - clampedMargin - textWidth);
  } else {
    vx = Math.max(clampedMargin, (visW - textWidth) / 2);
  }

  if (position.includes("top")) {
    vy = Math.max(clampedMargin, visH - clampedMargin - textHeight);
  } else if (position.includes("bottom")) {
    vy = clampedMargin;
  } else {
    vy = (visH - textHeight) / 2;
  }

  return { vx, vy };
}

function drawPageNumberOnPdfPage(params: {
  page: PDFPage;
  label: string;
  config: PageNumberConfig;
  font: PDFFont;
  pageRotation: 0 | 90 | 180 | 270;
}) {
  const { page, label, config, font, pageRotation } = params;
  const cropBox = page.getCropBox() || page.getMediaBox();
  const swaps = pageRotation === 90 || pageRotation === 270;
  const visW = swaps ? cropBox.height : cropBox.width;
  const visH = swaps ? cropBox.width : cropBox.height;

  const fontSize = Math.max(7, Math.min(32, config.fontSize || 11));
  const textWidth = font.widthOfTextAtSize(label, fontSize);
  const textHeight = font.heightAtSize(fontSize, { descender: false });

  const { vx, vy } = resolveVisualPositionCoords({
    visW,
    visH,
    textWidth,
    textHeight,
    margin: config.margin ?? 24,
    position: config.position,
  });

  const rawPt = visualPointToRawPdfPoint({
    vx,
    vy,
    cropBox,
    pageRotation,
  });

  page.drawText(label, {
    x: rawPt.x,
    y: rawPt.y,
    size: fontSize,
    font,
    color: parseHexToRgb(config.color),
    rotate: degrees(pageRotation),
  });
}

function drawWatermarkOnPdfPage(params: {
  page: PDFPage;
  config: WatermarkConfig;
  font: PDFFont;
  pageRotation: 0 | 90 | 180 | 270;
}) {
  const { page, config, font, pageRotation } = params;
  const text = (config.text || "").trim();
  if (!text) return;

  const cropBox = page.getCropBox() || page.getMediaBox();
  const swaps = pageRotation === 90 || pageRotation === 270;
  const visW = swaps ? cropBox.height : cropBox.width;
  const visH = swaps ? cropBox.width : cropBox.height;

  const fontSize = Math.max(10, Math.min(140, config.fontSize || 44));
  const opacity = Math.max(0.05, Math.min(0.9, config.opacity ?? 0.22));
  const textWidth = font.widthOfTextAtSize(text, fontSize);
  const textHeight = font.heightAtSize(fontSize, { descender: false });

  // CSS angle converts to PDF counter-clockwise via `pageRotation - cssAngle`
  const cssAngle = Number.isFinite(config.angle) ? config.angle : -45;
  const pdfTextAngle = pageRotation - cssAngle;
  const radVisual = (-cssAngle * Math.PI) / 180;

  let anchorVx = visW / 2;
  let anchorVy = visH / 2;
  const pad = 32;

  if (config.position.includes("left")) {
    anchorVx = pad + textWidth / 2;
  } else if (config.position.includes("right")) {
    anchorVx = visW - pad - textWidth / 2;
  }

  if (config.position.includes("top")) {
    anchorVy = visH - pad - textHeight / 2;
  } else if (config.position.includes("bottom")) {
    anchorVy = pad + textHeight / 2;
  }

  anchorVx += config.offsetX || 0;
  anchorVy += config.offsetY || 0;

  // Offset from centered text anchor to text baseline origin under visual rotation radVisual
  const dx = (-textWidth / 2) * Math.cos(radVisual) - (-textHeight / 2) * Math.sin(radVisual);
  const dy = (-textWidth / 2) * Math.sin(radVisual) + (-textHeight / 2) * Math.cos(radVisual);

  const rawPt = visualPointToRawPdfPoint({
    vx: anchorVx + dx,
    vy: anchorVy + dy,
    cropBox,
    pageRotation,
  });

  page.drawText(text, {
    x: rawPt.x,
    y: rawPt.y,
    size: fontSize,
    font,
    color: parseHexToRgb(config.color),
    opacity,
    rotate: degrees(pdfTextAngle),
  });
}

/**
 * Exports the current editor state into a brand-new PDF binary without mutating any original files.
 */
export async function exportEditedPdf(params: {
  sourceDocs: Record<string, EditorSourceDoc>;
  pages: EditorPageItem[];
  pageNumbering?: PageNumberConfig;
  watermark?: WatermarkConfig;
  onlySelectedPages?: boolean;
  title?: string;
}): Promise<{
  pdfBytes: Uint8Array;
  pageCount: number;
}> {
  const {
    sourceDocs,
    pages,
    pageNumbering,
    watermark,
    onlySelectedPages = false,
    title = "PrintFlow Edited Document",
  } = params;

  const targetPages = onlySelectedPages
    ? pages.filter((p) => p.selectedForPrint)
    : pages;

  if (targetPages.length === 0) {
    throw new EditorProcessError(
      "No pages selected to export. Select at least one page.",
      "EMPTY_DOCUMENT"
    );
  }

  if (targetPages.length > MAX_EDITOR_PAGE_COUNT) {
    throw new EditorProcessError(
      `Export page count (${targetPages.length}) exceeds the ${MAX_EDITOR_PAGE_COUNT}-page limit.`,
      "PAGE_LIMIT_EXCEEDED"
    );
  }

  const loadedSrcDocs = new Map<string, PDFDocument>();
  for (const page of targetPages) {
    if (!loadedSrcDocs.has(page.sourceId)) {
      const src = sourceDocs[page.sourceId];
      if (!src) {
        throw new EditorProcessError(
          `Missing source document "${page.sourceId}".`,
          "CORRUPTED_PDF"
        );
      }
      const loaded = await PDFDocument.load(src.bytes, {
        ignoreEncryption: false,
        updateMetadata: false,
      });
      loadedSrcDocs.set(page.sourceId, loaded);
    }
  }

  const outDoc = await PDFDocument.create();
  outDoc.setTitle(title);
  outDoc.setCreator("PrintFlow Advanced Document Editor");
  outDoc.setProducer("PrintFlow / pdf-lib");

  let pageNumberFont: PDFFont | null = null;
  if (pageNumbering?.enabled) {
    const fontName =
      pageNumbering.fontFamily === "TimesRoman"
        ? StandardFonts.TimesRoman
        : pageNumbering.fontFamily === "Courier"
          ? StandardFonts.Courier
          : StandardFonts.Helvetica;
    pageNumberFont = await outDoc.embedFont(fontName);
  }

  let watermarkFont: PDFFont | null = null;
  if (watermark?.enabled && watermark.text.trim()) {
    watermarkFont = await outDoc.embedFont(StandardFonts.HelveticaBold);
  }

  // Group contiguous runs from the same sourceDoc to keep pdf-lib's PDFObjectCopier sharing resources!
  type Run = {
    sourceId: string;
    items: { item: EditorPageItem; outIndex: number }[];
  };
  const runs: Run[] = [];
  targetPages.forEach((item, outIndex) => {
    const last = runs[runs.length - 1];
    if (last && last.sourceId === item.sourceId) {
      last.items.push({ item, outIndex });
    } else {
      runs.push({ sourceId: item.sourceId, items: [{ item, outIndex }] });
    }
  });

  // Optimize single-source multi-run case too: copy all pages from a given sourceId in ONE copyPages call
  const pagesBySourceId = new Map<
    string,
    { item: EditorPageItem; outIndex: number }[]
  >();
  targetPages.forEach((item, outIndex) => {
    const list = pagesBySourceId.get(item.sourceId) || [];
    list.push({ item, outIndex });
    pagesBySourceId.set(item.sourceId, list);
  });

  const copiedSlotResults = new Array<{ page: PDFPage; item: EditorPageItem }>(
    targetPages.length
  );

  for (const [sourceId, entries] of pagesBySourceId.entries()) {
    const srcPdf = loadedSrcDocs.get(sourceId)!;
    const indices = entries.map((e) => e.item.sourcePageIndex);
    const copied = await outDoc.copyPages(srcPdf, indices);
    entries.forEach((entry, i) => {
      copiedSlotResults[entry.outIndex] = {
        page: copied[i],
        item: entry.item,
      };
    });
  }

  const totalOutPages = copiedSlotResults.length;

  for (let i = 0; i < totalOutPages; i++) {
    const { page, item } = copiedSlotResults[i];
    const finalRotation = getEffectivePageRotation(item);
    if (finalRotation !== normalizeRightAngle(page.getRotation().angle)) {
      page.setRotation(degrees(finalRotation));
    }

    if (watermarkFont && watermark?.enabled && watermark.text.trim()) {
      const shouldApplyWatermark =
        watermark.applyTo === "all" || item.selectedForPrint;
      if (shouldApplyWatermark) {
        drawWatermarkOnPdfPage({
          page,
          config: watermark,
          font: watermarkFont,
          pageRotation: finalRotation,
        });
      }
    }

    if (pageNumberFont && pageNumbering?.enabled) {
      const shouldApplyNumber =
        pageNumbering.applyTo === "all" || item.selectedForPrint;
      if (shouldApplyNumber) {
        const label = formatPageNumberLabel(
          i + 1,
          totalOutPages,
          pageNumbering
        );
        drawPageNumberOnPdfPage({
          page,
          label,
          config: pageNumbering,
          font: pageNumberFont,
          pageRotation: finalRotation,
        });
      }
    }

    outDoc.addPage(page);
  }

  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  return {
    pdfBytes,
    pageCount: outDoc.getPageCount(),
  };
}

/**
 * Merges multiple PDF files in the user-specified order while preserving
 * each page's original dimensions and rotation metadata.
 */
export async function mergePdfDocuments(
  inputs: { fileName: string; bytes: Uint8Array }[],
  onProgress?: (completed: number, total: number, currentFile: string) => void
): Promise<{
  pdfBytes: Uint8Array;
  totalPages: number;
  warnings: string[];
}> {
  if (!inputs || inputs.length < 2) {
    throw new EditorProcessError(
      "Select at least 2 PDF documents to merge.",
      "EMPTY_DOCUMENT"
    );
  }
  if (inputs.length > MAX_MERGE_FILES) {
    throw new EditorProcessError(
      `Merge limit is ${MAX_MERGE_FILES} PDFs at once.`,
      "PAGE_LIMIT_EXCEEDED"
    );
  }

  const outDoc = await PDFDocument.create();
  outDoc.setTitle("PrintFlow Merged PDF");
  outDoc.setCreator("PrintFlow Advanced Document Editor");
  const warnings: string[] = [];
  let runningPages = 0;

  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    onProgress?.(i, inputs.length, input.fileName);

    const inspected = await inspectPdfSource({
      fileName: input.fileName,
      bytes: input.bytes,
    });
    runningPages += inspected.sourceDoc.pageCount;
    if (runningPages > MAX_EDITOR_PAGE_COUNT) {
      throw new EditorProcessError(
        `Merged document (${runningPages} pages) exceeds the ${MAX_EDITOR_PAGE_COUNT}-page editor limit.`,
        "PAGE_LIMIT_EXCEEDED"
      );
    }

    if (inspected.sourceDoc.warnings?.length) {
      warnings.push(
        `${input.fileName}: ${inspected.sourceDoc.warnings.join(" ")}`
      );
    }

    const srcDoc = await PDFDocument.load(input.bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    const copiedPages = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copiedPages) {
      outDoc.addPage(page);
    }
  }

  onProgress?.(inputs.length, inputs.length, inputs[inputs.length - 1].fileName);
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  return {
    pdfBytes,
    totalPages: outDoc.getPageCount(),
    warnings,
  };
}

export type SplitMode = "individual" | "ranges" | "selected";

export interface SplitPdfOutputFile {
  fileName: string;
  pageNumbers: number[];
  pageCount: number;
  bytes: Uint8Array;
}

/**
 * Splits the current document (with rotations, reordering, numbering, and watermarks)
 * into individual PDFs, custom range PDFs, or a selected-pages PDF.
 */
export async function splitEditedPdf(params: {
  basePdfBytes: Uint8Array;
  baseFilename: string;
  mode: SplitMode;
  rangeSpecs?: string[];
  selectedPageNumbers?: number[];
}): Promise<SplitPdfOutputFile[]> {
  const {
    basePdfBytes,
    baseFilename,
    mode,
    rangeSpecs = [],
    selectedPageNumbers = [],
  } = params;

  const srcDoc = await PDFDocument.load(basePdfBytes, {
    ignoreEncryption: false,
    updateMetadata: false,
  });
  const totalPages = srcDoc.getPageCount();
  if (totalPages < 1) {
    throw new EditorProcessError(
      "Document has no pages to split.",
      "EMPTY_DOCUMENT"
    );
  }

  const safeBase =
    baseFilename
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "document";

  const jobs: { label: string; pages: number[] }[] = [];

  if (mode === "individual") {
    for (let p = 1; p <= totalPages; p++) {
      jobs.push({
        label: `${safeBase}_page_${p}.pdf`,
        pages: [p],
      });
    }
  } else if (mode === "ranges") {
    const cleanedSpecs = rangeSpecs.map((r) => r.trim()).filter(Boolean);
    if (cleanedSpecs.length === 0) {
      throw new EditorProcessError(
        "Enter at least one range (e.g., 1-5, 6-10).",
        "INVALID_SPLIT_RANGE"
      );
    }
    for (let idx = 0; idx < cleanedSpecs.length; idx++) {
      const spec = cleanedSpecs[idx];
      const parsed = parseStrictPageRange(spec, totalPages, "CUSTOM");
      if (!parsed.ok) {
        throw new EditorProcessError(
          `Split range "${spec}": ${parsed.error}`,
          "INVALID_SPLIT_RANGE"
        );
      }
      const safeTag = spec.replace(/[^a-zA-Z0-9-]+/g, "_");
      jobs.push({
        label: `${safeBase}_part${idx + 1}_${safeTag}.pdf`,
        pages: parsed.pages,
      });
    }
  } else {
    const validSelected = selectedPageNumbers.filter(
      (p) => Number.isInteger(p) && p >= 1 && p <= totalPages
    );
    if (validSelected.length === 0) {
      throw new EditorProcessError(
        "Select at least one page to export as a separate PDF.",
        "INVALID_SPLIT_RANGE"
      );
    }
    jobs.push({
      label: `${safeBase}_selected_${validSelected.length}p.pdf`,
      pages: validSelected,
    });
  }

  const outputs: SplitPdfOutputFile[] = [];
  for (const job of jobs) {
    const outDoc = await PDFDocument.create();
    outDoc.setTitle(job.label);
    outDoc.setCreator("PrintFlow Advanced Document Editor");
    const copied = await outDoc.copyPages(
      srcDoc,
      job.pages.map((p) => p - 1)
    );
    for (const page of copied) {
      outDoc.addPage(page);
    }
    const bytes = await outDoc.save({ useObjectStreams: true });
    outputs.push({
      fileName: job.label,
      pageNumbers: job.pages,
      pageCount: job.pages.length,
      bytes,
    });
  }

  return outputs;
}

/**
 * Packages split PDF files into a ZIP archive using fflate.
 */
export function createSplitZipWithFflate(
  outputs: SplitPdfOutputFile[],
  baseFilename: string
): { zipBytes: Uint8Array; zipFileName: string } {
  const entries: Record<string, Uint8Array> = {};
  const manifestLines: string[] = [
    "PRINTFLOW SPLIT PDF ARCHIVE",
    `Source: ${baseFilename}`,
    `Generated: ${new Date().toISOString()}`,
    `Total Split PDFs: ${outputs.length}`,
    "",
  ];

  const usedNames = new Set<string>();
  for (const item of outputs) {
    let name = item.fileName;
    let counter = 2;
    while (usedNames.has(name)) {
      name = item.fileName.replace(/\.pdf$/i, `_${counter}.pdf`);
      counter++;
    }
    usedNames.add(name);
    entries[name] = item.bytes;
    manifestLines.push(
      `- ${name}: pages [${item.pageNumbers.join(", ")}] (${item.pageCount} page(s))`
    );
  }

  entries["SPLIT-MANIFEST.txt"] = strToU8(manifestLines.join("\n"));

  const zipBytes = zipSync(entries, { level: 6 });
  const safeBase =
    baseFilename
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_") || "document";
  return {
    zipBytes,
    zipFileName: `${safeBase}_split_pdfs.zip`,
  };
}
