import { PDFDocument, PageSizes, degrees } from "pdf-lib";
import JSZip from "jszip";
import type {
  ColorMode,
  Orientation,
  PaperSize,
  PrintOrder,
  Sides,
} from "./types";

const MAX_COPIES = 100;
const MAX_OUTPUT_PAGES = 1500;

export interface SmartPrintInputFile {
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
  pageSelection?: "ALL" | "CUSTOM";
  customPageRange?: string;
}

export interface SmartPrintOptions {
  orderNumber: string;
  customerName?: string;
  paperSize?: PaperSize;
  colorMode?: ColorMode;
  sides?: Sides;
  orientation?: Orientation;
  copies?: number;
  pageSelection?: "ALL" | "CUSTOM";
  customPageRange?: string;
  fallbackToAllOnInvalidRange?: boolean;
  maxOutputPages?: number;
}

export interface SmartPrintProcessedFileInfo {
  fileName: string;
  kind: "pdf" | "image";
  sourcePageCount: number;
  selectedPages: number[];
  rotatedPagesCount: number;
}

export interface SmartPrintSkippedFileInfo {
  fileName: string;
  reason: string;
}

export interface SmartPrintBuildResult {
  pdfBytes: Uint8Array;
  fileName: string;
  sourceFileCount: number;
  processedFiles: SmartPrintProcessedFileInfo[];
  skippedFiles: SmartPrintSkippedFileInfo[];
  warnings: string[];
  totalPagesPerCopy: number;
  copies: number;
  totalOutputPages: number;
  appliedOrientation: Orientation;
  appliedPageRange: string;
}

export type PageRangeValidationResult =
  | { ok: true; pages: number[]; normalizedExpression: string }
  | { ok: false; error: string };

export class SmartPrintError extends Error {
  code:
    | "INVALID_PAGE_RANGE"
    | "CORRUPTED_PDF"
    | "ENCRYPTED_PDF"
    | "NO_PRINTABLE_FILES"
    | "PAGE_LIMIT_EXCEEDED"
    | "FILE_NOT_FOUND";

  constructor(
    message: string,
    code: SmartPrintError["code"]
  ) {
    super(message);
    this.name = "SmartPrintError";
    this.code = code;
  }
}

const PAPER_SIZE_DIMENSIONS: Record<PaperSize, [number, number]> = {
  A4: PageSizes.A4,
  A3: PageSizes.A3,
  A5: PageSizes.A5,
  LEGAL: PageSizes.Legal,
  LETTER: PageSizes.Letter,
};

/**
 * Normalizes any degree angle to one of 0, 90, 180, or 270.
 */
export function normalizeRightAngle(angle: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(angle)) return 0;
  const snapped = Math.round(angle / 90) * 90;
  const mod = ((snapped % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/**
 * Strictly parses and validates a print page range string (e.g., "1-5", "2,4,6", "1-3,7,9-12")
 * against the actual PDF page count.
 */
export function parseStrictPageRange(
  rangeInput: string | undefined,
  totalPages: number,
  pageSelection: "ALL" | "CUSTOM" = "ALL"
): PageRangeValidationResult {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return { ok: false, error: "PDF contains no printable pages." };
  }

  const trimmed = (rangeInput || "").trim();

  if (pageSelection === "ALL" && !trimmed) {
    const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);
    return {
      ok: true,
      pages,
      normalizedExpression: totalPages === 1 ? "1" : `1-${totalPages}`,
    };
  }

  if (pageSelection === "CUSTOM" && !trimmed) {
    return {
      ok: false,
      error: "Custom page range is empty. Enter pages like 1-5 or 2,4,6.",
    };
  }

  if (!trimmed) {
    const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);
    return {
      ok: true,
      pages,
      normalizedExpression: totalPages === 1 ? "1" : `1-${totalPages}`,
    };
  }

  const rawTokens = trimmed.split(",");
  const selectedSet = new Set<number>();
  const orderedPages: number[] = [];

  for (const rawToken of rawTokens) {
    const token = rawToken.trim();
    if (!token) {
      return {
        ok: false,
        error: `Invalid page range "${trimmed}": remove empty segments or trailing commas.`,
      };
    }

    if (/^\d+$/.test(token)) {
      const pageNum = Number(token);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          ok: false,
          error: `Requested page ${pageNum} is out of bounds (PDF has ${totalPages} ${totalPages === 1 ? "page" : "pages"}).`,
        };
      }
      if (!selectedSet.has(pageNum)) {
        selectedSet.add(pageNum);
        orderedPages.push(pageNum);
      }
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (start < 1) {
        return {
          ok: false,
          error: `Invalid range "${token}": page numbers must start at 1 or higher.`,
        };
      }
      if (start > end) {
        return {
          ok: false,
          error: `Invalid range "${token}": start page (${start}) cannot be greater than end page (${end}).`,
        };
      }
      if (end > totalPages) {
        return {
          ok: false,
          error: `Requested range "${token}" exceeds PDF page count (${totalPages} ${totalPages === 1 ? "page" : "pages"}).`,
        };
      }

      for (let p = start; p <= end; p++) {
        if (!selectedSet.has(p)) {
          selectedSet.add(p);
          orderedPages.push(p);
        }
      }
      continue;
    }

    return {
      ok: false,
      error: `Invalid page range token "${token}". Use formats like "1-5", "2,4,6", or "1-3,7,9-12".`,
    };
  }

  if (orderedPages.length === 0) {
    return { ok: false, error: "No valid pages resolved from page range." };
  }

  return {
    ok: true,
    pages: orderedPages,
    normalizedExpression: trimmed,
  };
}

/**
 * Computes the target /Rotate angle for a PDF page while respecting its existing rotation metadata
 * so pages already matching the requested visual orientation are never double-rotated.
 */
export function computeNormalizedRotation(
  rawWidth: number,
  rawHeight: number,
  existingRotationDeg: number,
  requestedOrientation: Orientation
): {
  targetRotation: 0 | 90 | 180 | 270;
  visualWidth: number;
  visualHeight: number;
  rotated: boolean;
} {
  const normExisting = normalizeRightAngle(existingRotationDeg);
  const swapsAxes = normExisting === 90 || normExisting === 270;
  const visualWidth = swapsAxes ? rawHeight : rawWidth;
  const visualHeight = swapsAxes ? rawWidth : rawHeight;

  if (
    requestedOrientation === "AUTO" ||
    Math.abs(visualWidth - visualHeight) < 0.5
  ) {
    return {
      targetRotation: normExisting,
      visualWidth,
      visualHeight,
      rotated: false,
    };
  }

  const isVisuallyPortrait = visualHeight >= visualWidth;
  const isVisuallyLandscape = visualWidth > visualHeight;

  if (requestedOrientation === "PORTRAIT") {
    if (isVisuallyPortrait) {
      return {
        targetRotation: normExisting,
        visualWidth,
        visualHeight,
        rotated: false,
      };
    }
    return {
      targetRotation: normalizeRightAngle(normExisting + 90),
      visualWidth: visualHeight,
      visualHeight: visualWidth,
      rotated: true,
    };
  }

  // requestedOrientation === "LANDSCAPE"
  if (isVisuallyLandscape) {
    return {
      targetRotation: normExisting,
      visualWidth,
      visualHeight,
      rotated: false,
    };
  }
  return {
    targetRotation: normalizeRightAngle(normExisting + 90),
    visualWidth: visualHeight,
    visualHeight: visualWidth,
    rotated: true,
  };
}

function isPdfFile(fileName: string, mimeType?: string, bytes?: Uint8Array): boolean {
  if (mimeType === "application/pdf" || /\.pdf$/i.test(fileName)) {
    return true;
  }
  if (bytes && bytes.length >= 5) {
    const header = String.fromCharCode(
      bytes[0],
      bytes[1],
      bytes[2],
      bytes[3],
      bytes[4]
    );
    if (header === "%PDF-") return true;
  }
  return false;
}

function isSupportedImageFile(fileName: string, mimeType?: string): boolean {
  if (mimeType === "image/jpeg" || mimeType === "image/jpg" || mimeType === "image/png") {
    return true;
  }
  return /\.(jpe?g|png)$/i.test(fileName);
}

function isPngBytes(fileName: string, mimeType?: string, bytes?: Uint8Array): boolean {
  if (bytes && bytes.length >= 4) {
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return true;
    }
  }
  return mimeType === "image/png" || /\.png$/i.test(fileName);
}

function sanitizeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
}

function repeatIndices(indices: number[], copies: number): number[] {
  const repeated: number[] = [];
  for (let c = 0; c < copies; c++) {
    for (let i = 0; i < indices.length; i++) {
      repeated.push(indices[i]);
    }
  }
  return repeated;
}

/**
 * Loads a source PDF safely, throwing descriptive SmartPrintError values for encrypted or corrupted files.
 */
async function loadSourcePdf(bytes: Uint8Array, fileName: string): Promise<PDFDocument> {
  if (!bytes || bytes.length < 8) {
    throw new SmartPrintError(
      `"${fileName}" is empty or truncated and cannot be processed.`,
      "CORRUPTED_PDF"
    );
  }

  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    if (doc.isEncrypted) {
      throw new SmartPrintError(
        `"${fileName}" is password-protected or encrypted. Print manually or ask the customer for an unlocked PDF.`,
        "ENCRYPTED_PDF"
      );
    }
    return doc;
  } catch (err: unknown) {
    if (err instanceof SmartPrintError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(msg)) {
      throw new SmartPrintError(
        `"${fileName}" is password-protected or encrypted. Print manually or ask the customer for an unlocked PDF.`,
        "ENCRYPTED_PDF"
      );
    }
    throw new SmartPrintError(
      `"${fileName}" appears to be corrupted or not a valid PDF (${msg}).`,
      "CORRUPTED_PDF"
    );
  }
}

/**
 * Appends a normalized image page onto targetDoc while preserving aspect ratio and requested orientation.
 */
async function appendNormalizedImagePage(params: {
  targetDoc: PDFDocument;
  file: SmartPrintInputFile;
  paperSize: PaperSize;
  orientation: Orientation;
}): Promise<SmartPrintProcessedFileInfo> {
  const { targetDoc, file, paperSize, orientation } = params;
  const embedded = isPngBytes(file.fileName, file.mimeType, file.bytes)
    ? await targetDoc.embedPng(file.bytes)
    : await targetDoc.embedJpg(file.bytes);

  const [baseW, baseH] = PAPER_SIZE_DIMENSIONS[paperSize] || PageSizes.A4;
  const isImageLandscape = embedded.width > embedded.height;

  let pageW = baseW;
  let pageH = baseH;
  if (
    orientation === "LANDSCAPE" ||
    (orientation === "AUTO" && isImageLandscape)
  ) {
    pageW = Math.max(baseW, baseH);
    pageH = Math.min(baseW, baseH);
  } else {
    pageW = Math.min(baseW, baseH);
    pageH = Math.max(baseW, baseH);
  }

  const margin = 18;
  const maxW = Math.max(10, pageW - margin * 2);
  const maxH = Math.max(10, pageH - margin * 2);
  const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
  const drawW = embedded.width * scale;
  const drawH = embedded.height * scale;

  const page = targetDoc.addPage([pageW, pageH]);
  page.drawImage(embedded, {
    x: (pageW - drawW) / 2,
    y: (pageH - drawH) / 2,
    width: drawW,
    height: drawH,
  });

  return {
    fileName: file.fileName,
    kind: "image",
    sourcePageCount: 1,
    selectedPages: [1],
    rotatedPagesCount: 0,
  };
}

/**
 * Generates a normalized, print-ready PDF from one or more uploaded order files.
 * Applies page range extraction, orientation normalization (without double-rotating),
 * original dimension/content preservation, and collated copy duplication.
 */
export async function buildPrintReadyPdf(
  inputFiles: SmartPrintInputFile[],
  options: SmartPrintOptions
): Promise<SmartPrintBuildResult> {
  if (!inputFiles || inputFiles.length === 0) {
    throw new SmartPrintError(
      "No files attached to this order.",
      "NO_PRINTABLE_FILES"
    );
  }

  const orientation: Orientation = options.orientation || "AUTO";
  const paperSize: PaperSize = options.paperSize || "A4";
  const copies = Math.min(
    MAX_COPIES,
    Math.max(1, Math.floor(Number(options.copies) || 1))
  );
  const maxOutputPages = options.maxOutputPages || MAX_OUTPUT_PAGES;

  const warnings: string[] = [];
  const skippedFiles: SmartPrintSkippedFileInfo[] = [];
  const processedFiles: SmartPrintProcessedFileInfo[] = [];

  interface PreparedPdfSource {
    fileName: string;
    srcDoc: PDFDocument;
    zeroBasedIndices: number[];
    selectedPages: number[];
    sourcePageCount: number;
  }

  type PreparedEntry =
    | { type: "pdf"; pdf: PreparedPdfSource }
    | { type: "image"; file: SmartPrintInputFile };

  const preparedEntries: PreparedEntry[] = [];
  let pagesPerCopy = 0;

  for (const file of inputFiles) {
    if (isPdfFile(file.fileName, file.mimeType, file.bytes)) {
      const srcDoc = await loadSourcePdf(file.bytes, file.fileName);
      const sourcePageCount = srcDoc.getPageCount();
      if (sourcePageCount < 1) {
        skippedFiles.push({
          fileName: file.fileName,
          reason: "PDF has 0 pages.",
        });
        continue;
      }

      const effectiveSelection = file.pageSelection || options.pageSelection || "ALL";
      const effectiveRange =
        file.customPageRange !== undefined
          ? file.customPageRange
          : options.customPageRange;

      let rangeResult = parseStrictPageRange(
        effectiveRange,
        sourcePageCount,
        effectiveSelection
      );

      if (!rangeResult.ok) {
        if (options.fallbackToAllOnInvalidRange) {
          warnings.push(
            `${file.fileName}: ${rangeResult.error} Printed all ${sourcePageCount} pages instead.`
          );
          rangeResult = parseStrictPageRange(undefined, sourcePageCount, "ALL");
        } else {
          throw new SmartPrintError(
            `${file.fileName}: ${rangeResult.error}`,
            "INVALID_PAGE_RANGE"
          );
        }
      }

      if (!rangeResult.ok) {
        throw new SmartPrintError(rangeResult.error, "INVALID_PAGE_RANGE");
      }

      const zeroBasedIndices = rangeResult.pages.map((p) => p - 1);
      pagesPerCopy += zeroBasedIndices.length;

      preparedEntries.push({
        type: "pdf",
        pdf: {
          fileName: file.fileName,
          srcDoc,
          zeroBasedIndices,
          selectedPages: rangeResult.pages,
          sourcePageCount,
        },
      });
    } else if (isSupportedImageFile(file.fileName, file.mimeType)) {
      pagesPerCopy += 1;
      preparedEntries.push({ type: "image", file });
    } else {
      skippedFiles.push({
        fileName: file.fileName,
        reason:
          "Office or non-PDF document cannot be normalized directly by pdf-lib. Download and print from Word/PowerPoint.",
      });
    }
  }

  if (preparedEntries.length === 0 || pagesPerCopy === 0) {
    const firstReason = skippedFiles[0]?.reason || "No printable PDF or image files found.";
    throw new SmartPrintError(firstReason, "NO_PRINTABLE_FILES");
  }

  const totalOutputPages = pagesPerCopy * copies;
  if (totalOutputPages > maxOutputPages) {
    throw new SmartPrintError(
      `Requested output (${totalOutputPages} pages = ${pagesPerCopy} pages × ${copies} copies) exceeds the ${maxOutputPages}-page single-job safety limit.`,
      "PAGE_LIMIT_EXCEEDED"
    );
  }

  const outDoc = await PDFDocument.create();
  outDoc.setTitle(`PrintFlow #${options.orderNumber} (Print-Ready)`);
  outDoc.setCreator("PrintFlow Smart Print Engine");
  outDoc.setProducer("PrintFlow / pdf-lib");
  if (options.customerName) {
    outDoc.setAuthor(options.customerName);
  }

  const applyPageNormalization = (page: ReturnType<PDFDocument["getPage"]>): boolean => {
    const box = page.getCropBox() || page.getMediaBox();
    const existingAngle = page.getRotation().angle;
    const norm = computeNormalizedRotation(
      box.width,
      box.height,
      existingAngle,
      orientation
    );
    if (norm.rotated) {
      page.setRotation(degrees(norm.targetRotation));
    }
    return norm.rotated;
  };

  // Fast path for single PDF: copy repeated page indices in a single pass so fonts/images stay deduplicated
  if (preparedEntries.length === 1 && preparedEntries[0].type === "pdf") {
    const { pdf } = preparedEntries[0];
    const expandedIndices = repeatIndices(pdf.zeroBasedIndices, copies);
    const copiedPages = await outDoc.copyPages(pdf.srcDoc, expandedIndices);

    let rotatedCount = 0;
    for (const page of copiedPages) {
      if (applyPageNormalization(page)) {
        rotatedCount++;
      }
      outDoc.addPage(page);
    }

    processedFiles.push({
      fileName: pdf.fileName,
      kind: "pdf",
      sourcePageCount: pdf.sourcePageCount,
      selectedPages: pdf.selectedPages,
      rotatedPagesCount: copies > 0 ? Math.round(rotatedCount / copies) : rotatedCount,
    });
  } else {
    // Multi-file order (or image): build a clean 1-copy normalized document first, then duplicate collated copies
    const baseDoc = copies === 1 ? outDoc : await PDFDocument.create();

    for (const entry of preparedEntries) {
      if (entry.type === "pdf") {
        const { pdf } = entry;
        const copiedPages = await baseDoc.copyPages(pdf.srcDoc, pdf.zeroBasedIndices);
        let rotatedCount = 0;
        for (const page of copiedPages) {
          if (applyPageNormalization(page)) {
            rotatedCount++;
          }
          baseDoc.addPage(page);
        }
        processedFiles.push({
          fileName: pdf.fileName,
          kind: "pdf",
          sourcePageCount: pdf.sourcePageCount,
          selectedPages: pdf.selectedPages,
          rotatedPagesCount: rotatedCount,
        });
      } else {
        try {
          const info = await appendNormalizedImagePage({
            targetDoc: baseDoc,
            file: entry.file,
            paperSize,
            orientation,
          });
          processedFiles.push(info);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          skippedFiles.push({
            fileName: entry.file.fileName,
            reason: `Image could not be embedded into PDF (${msg}).`,
          });
        }
      }
    }

    if (baseDoc.getPageCount() === 0) {
      throw new SmartPrintError(
        "No printable pages could be extracted from this order.",
        "NO_PRINTABLE_FILES"
      );
    }

    if (copies > 1) {
      const oneCopyIndices = baseDoc.getPageIndices();
      const repeated = repeatIndices(oneCopyIndices, copies);
      const duplicatedPages = await outDoc.copyPages(baseDoc, repeated);
      for (const page of duplicatedPages) {
        outDoc.addPage(page);
      }
    }
  }

  if (skippedFiles.length > 0) {
    warnings.push(
      `${skippedFiles.length} non-PDF file(s) skipped: ${skippedFiles.map((s) => s.fileName).join(", ")}`
    );
  }

  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  const safeOrderNum = sanitizeFileSegment(options.orderNumber || "ORDER");

  return {
    pdfBytes,
    fileName: `PrintFlow-${safeOrderNum}-PRINT-READY.pdf`,
    sourceFileCount: inputFiles.length,
    processedFiles,
    skippedFiles,
    warnings,
    totalPagesPerCopy: pagesPerCopy,
    copies,
    totalOutputPages: outDoc.getPageCount(),
    appliedOrientation: orientation,
    appliedPageRange:
      options.pageSelection === "CUSTOM" && options.customPageRange?.trim()
        ? options.customPageRange.trim()
        : "ALL",
  };
}

export interface BatchZipOrderInput {
  order: PrintOrder;
  result?: SmartPrintBuildResult;
  error?: string;
  extraNonPdfFiles?: { fileName: string; bytes: Uint8Array }[];
}

export interface BatchZipBuildResult {
  zipBytes: Uint8Array;
  fileName: string;
  includedOrders: string[];
  failedOrders: { orderNumber: string; error: string }[];
  totalPdfPages: number;
}

/**
 * Bundles multiple normalized order PDFs (plus a shop manifest summary) into a single downloadable ZIP.
 */
export async function buildBatchPrintZip(
  items: BatchZipOrderInput[]
): Promise<BatchZipBuildResult> {
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const includedOrders: string[] = [];
  const failedOrders: { orderNumber: string; error: string }[] = [];
  const manifestLines: string[] = [
    "PRINTFLOW SMART PRINT BATCH MANIFEST",
    `Generated: ${new Date().toISOString()}`,
    `Total Selected Orders: ${items.length}`,
    "============================================================",
    "",
  ];

  let totalPdfPages = 0;

  for (const item of items) {
    const { order, result, error, extraNonPdfFiles } = item;
    const orderNum = sanitizeFileSegment(order.orderNumber || order.id);
    const customerPart = sanitizeFileSegment(order.customerName || "Customer").slice(0, 24);
    const paper = order.printSettings?.paperSize || "A4";
    const color = order.printSettings?.colorMode || "BW";
    const sides = order.printSettings?.sides || "SINGLE";
    const orientation = order.printSettings?.orientation || "AUTO";
    const copies = order.printSettings?.copies || 1;

    manifestLines.push(
      `Order #${order.orderNumber} | Customer: ${order.customerName || "Walk-in"} (${order.customerPhone || "No phone"})`
    );
    manifestLines.push(
      `  Specs: ${paper} | ${color} | ${sides} | Orientation: ${orientation} | Copies: ${copies}`
    );
    manifestLines.push(`  Payment: ${order.paymentStatus} (₹${order.totalAmount})`);
    if (order.customerNotes) {
      manifestLines.push(`  Note: "${order.customerNotes}"`);
    }

    if (result) {
      let candidateName = `${orderNum}_${customerPart}_${result.totalOutputPages}p_${result.copies}x.pdf`;
      let counter = 2;
      while (usedNames.has(candidateName)) {
        candidateName = `${orderNum}_${customerPart}_${result.totalOutputPages}p_${result.copies}x_${counter}.pdf`;
        counter++;
      }
      usedNames.add(candidateName);

      zip.file(candidateName, result.pdfBytes);
      includedOrders.push(order.orderNumber);
      totalPdfPages += result.totalOutputPages;

      manifestLines.push(
        `  Output PDF: ${candidateName} (${result.totalOutputPages} pages = ${result.totalPagesPerCopy}p × ${result.copies} copies)`
      );
      if (result.warnings.length > 0) {
        manifestLines.push(`  Warnings: ${result.warnings.join(" ; ")}`);
      }
    } else {
      const reason = error || "Failed to generate Print-Ready PDF.";
      failedOrders.push({ orderNumber: order.orderNumber, error: reason });
      manifestLines.push(`  Status: FAILED — ${reason}`);
    }

    if (extraNonPdfFiles && extraNonPdfFiles.length > 0) {
      for (const rawFile of extraNonPdfFiles) {
        const safeRawName = `${orderNum}_RAW_${sanitizeFileSegment(rawFile.fileName)}`;
        zip.file(safeRawName, rawFile.bytes);
        manifestLines.push(`  Attached Original Non-PDF: ${safeRawName}`);
      }
    }

    manifestLines.push("");
  }

  manifestLines.push("============================================================");
  manifestLines.push(
    `Summary: ${includedOrders.length} PDF(s) bundled (${totalPdfPages} total pages), ${failedOrders.length} failed.`
  );

  zip.file("PRINT-MANIFEST.txt", manifestLines.join("\n"));

  const zipBytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return {
    zipBytes,
    fileName: `PrintFlow-SmartPrint-Batch-${stamp}.zip`,
    includedOrders,
    failedOrders,
    totalPdfPages,
  };
}
