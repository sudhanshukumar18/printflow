import crypto from "crypto";
import { PDFDocument, PageSizes, StandardFonts, rgb } from "pdf-lib";
import { strToU8, zipSync } from "fflate";
import { getAdminDb, getAdminStorage } from "../firebase-admin";
import { getApplicationDetails } from "./application-service";
import { downloadAuthorizedVaultDocument } from "./vault-service";
import { createOrderOnServer } from "../orders";
import { generateOrderNumber } from "@/lib/utils";
import { buildPrintReadyPdf } from "@/lib/smart-print-engine";
import {
  ServiceUnavailableError,
  ValidationError,
} from "../errors/app-error";
import type { PaperSize, PrintOrder } from "@/lib/types";

const PAPER_SIZE_MAP: Record<PaperSize, [number, number]> = {
  A4: PageSizes.A4,
  A3: PageSizes.A3,
  A5: PageSizes.A5,
  LEGAL: PageSizes.Legal,
  LETTER: PageSizes.Letter,
};

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function isPdf(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

/**
 * Combines selected Vault documents (PDF + JPG/PNG images) for a Setu application
 * into one print-ready normalized PDF without modifying original Vault files.
 */
export async function buildSetuApplicationPackage(params: {
  shopId: string;
  applicationId: string;
  docIds?: string[];
  paperSize?: PaperSize;
  copies?: number;
  includeCoverSheet?: boolean;
}): Promise<{
  pdfBytes: Uint8Array;
  fileName: string;
  applicationNumber: string;
  customerName: string;
  customerPhone: string;
  totalPagesPerCopy: number;
  copies: number;
  includedLabels: string[];
}> {
  const { application } = await getApplicationDetails({
    shopId: params.shopId,
    applicationId: params.applicationId,
  });

  const requestedDocIds =
    params.docIds && params.docIds.length > 0
      ? params.docIds
      : Array.from(
          new Set([
            ...application.linkedDocIds,
            ...application.documentChecklist
              .map((c) => c.vaultDocId)
              .filter((id): id is string => Boolean(id)),
          ])
        );

  const paperSize = params.paperSize || "A4";
  const pageDims = PAPER_SIZE_MAP[paperSize] || PageSizes.A4;
  const includeCover = params.includeCoverSheet !== false;

  if (!includeCover && requestedDocIds.length === 0) {
    throw new ValidationError(
      "No Vault documents are attached to this application and cover sheet is disabled."
    );
  }

  const outDoc = await PDFDocument.create();
  const includedLabels: string[] = [];

  if (includeCover) {
    const [w, h] = pageDims;
    const cover = outDoc.addPage([w, h]);
    const boldFont = await outDoc.embedFont(StandardFonts.HelveticaBold);
    const regFont = await outDoc.embedFont(StandardFonts.Helvetica);

    cover.drawText("PRINTFLOW SETU APPLICATION PACKAGE", {
      x: 44,
      y: h - 56,
      size: 16,
      font: boldFont,
      color: rgb(0.06, 0.09, 0.16),
    });
    cover.drawText(`Application #: ${application.applicationNumber}`, {
      x: 44,
      y: h - 86,
      size: 12,
      font: boldFont,
      color: rgb(0.26, 0.22, 0.79),
    });
    cover.drawText(`Service: ${application.serviceName}`, {
      x: 44,
      y: h - 110,
      size: 11,
      font: regFont,
      color: rgb(0.15, 0.2, 0.28),
    });
    cover.drawText(`Applicant: ${application.customerName} (${application.customerPhone})`, {
      x: 44,
      y: h - 130,
      size: 11,
      font: regFont,
      color: rgb(0.15, 0.2, 0.28),
    });
    cover.drawText(
      `Portal Ref: ${application.portalReferenceNumber || "Not assigned"}   |   Status: ${application.status}`,
      {
        x: 44,
        y: h - 150,
        size: 10,
        font: regFont,
        color: rgb(0.35, 0.4, 0.5),
      }
    );

    cover.drawText("Checklist Summary:", {
      x: 44,
      y: h - 188,
      size: 11,
      font: boldFont,
      color: rgb(0.06, 0.09, 0.16),
    });

    let lineY = h - 208;
    for (const item of application.documentChecklist.slice(0, 18)) {
      if (lineY < 70) break;
      const mark = item.status === "VERIFIED" ? "[VERIFIED]" : item.status === "PROVIDED" ? "[PROVIDED]" : "[PENDING]";
      cover.drawText(`${mark} ${item.name}`, {
        x: 52,
        y: lineY,
        size: 10,
        font: regFont,
        color: rgb(0.2, 0.25, 0.35),
      });
      lineY -= 18;
    }

    cover.drawText(`Generated: ${new Date().toLocaleString()}`, {
      x: 44,
      y: 42,
      size: 9,
      font: regFont,
      color: rgb(0.45, 0.5, 0.6),
    });
  }

  for (const docId of requestedDocIds) {
    const { doc, bytes } = await downloadAuthorizedVaultDocument({
      shopId: params.shopId,
      docId,
    });
    includedLabels.push(`${doc.label} (${doc.fileName})`);

    if (isPdf(bytes)) {
      const srcPdf = await PDFDocument.load(bytes, {
        ignoreEncryption: false,
        updateMetadata: false,
      });
      const copied = await outDoc.copyPages(srcPdf, srcPdf.getPageIndices());
      for (const p of copied) {
        outDoc.addPage(p);
      }
    } else if (isJpeg(bytes) || isPng(bytes)) {
      const img = isJpeg(bytes)
        ? await outDoc.embedJpg(bytes)
        : await outDoc.embedPng(bytes);
      const [baseW, baseH] = pageDims;
      const landscape = img.width > img.height * 1.15;
      const pw = landscape ? baseH : baseW;
      const ph = landscape ? baseW : baseH;
      const margin = 20;
      const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const p = outDoc.addPage([pw, ph]);
      p.drawImage(img, {
        x: (pw - dw) / 2,
        y: (ph - dh) / 2,
        width: dw,
        height: dh,
      });
    }
  }

  if (outDoc.getPageCount() === 0) {
    throw new ValidationError("No printable pages could be compiled into package PDF.");
  }

  const singleCopyBytes = await outDoc.save();
  const totalPagesPerCopy = outDoc.getPageCount();
  const copies = Math.max(1, Math.min(50, params.copies ?? 1));
  const safeAppNum = application.applicationNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `${safeAppNum}_Package.pdf`;

  let finalBytes = singleCopyBytes;
  if (copies > 1) {
    const built = await buildPrintReadyPdf(
      [{ fileName, mimeType: "application/pdf", bytes: singleCopyBytes }],
      {
        orderNumber: application.applicationNumber,
        paperSize,
        copies,
        orientation: "AUTO",
        pageSelection: "ALL",
      }
    );
    finalBytes = built.pdfBytes;
  }

  return {
    pdfBytes: finalBytes,
    fileName,
    applicationNumber: application.applicationNumber,
    customerName: application.customerName,
    customerPhone: application.customerPhone,
    totalPagesPerCopy,
    copies,
    includedLabels,
  };
}

/**
 * Persists a generated PDF (Application Package, Photo Sheet, or Merged Doc) into private
 * Firebase Storage and enqueues a real PrintFlow PrintOrder inside `orders` (`ACCEPTED`).
 */
export async function enqueuePdfIntoPrintQueue(params: {
  shopId: string;
  actorId: string;
  fileBytes: Uint8Array;
  fileName: string;
  customerName: string;
  customerPhone: string;
  customerNotes?: string;
  paperSize?: PaperSize;
  colorMode?: "BW" | "COLOR";
  sides?: "SINGLE" | "DOUBLE";
  copies?: number;
  applicationId?: string;
}): Promise<{ order: PrintOrder; fileName: string; pageCount: number }> {
  const db = getAdminDb();
  const storage = getAdminStorage();
  if (!db || !storage) {
    throw new ServiceUnavailableError("Firebase Admin Storage/DB unavailable");
  }

  let pageCount = 1;
  try {
    const loaded = await PDFDocument.load(params.fileBytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    pageCount = Math.max(1, loaded.getPageCount());
  } catch (err) {
    throw new ValidationError(
      err instanceof Error ? `Invalid PDF for print queue: ${err.message}` : "Invalid PDF"
    );
  }

  const orderNumber = generateOrderNumber();
  const safeFileName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `orders/${orderNumber}/${safeFileName}`;
  const fileId = `setu_file_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

  await storage.bucket().file(storagePath).save(Buffer.from(params.fileBytes), {
    contentType: "application/pdf",
    resumable: false,
    metadata: {
      cacheControl: "private, no-store",
      metadata: {
        shopId: params.shopId,
        orderNumber,
        uploadedBy: params.actorId,
        source: "SETU_EDITION",
        ...(params.applicationId ? { applicationId: params.applicationId } : {}),
      },
    },
  });

  const { order } = await createOrderOnServer({
    shopId: params.shopId,
    orderNumber,
    customerId: params.actorId,
    customerName: params.customerName,
    customerPhone: params.customerPhone,
    customerNotes: params.customerNotes,
    paymentMethod: "COUNTER",
    files: [
      {
        fileId,
        fileName: safeFileName,
        storagePath,
        pageCount,
        fileSize: params.fileBytes.byteLength,
        mimeType: "application/pdf",
      },
    ],
    printSettings: {
      paperSize: params.paperSize || "A4",
      colorMode: params.colorMode || "BW",
      sides: params.sides || "SINGLE",
      orientation: "AUTO",
      copies: Math.max(1, Math.min(100, params.copies || 1)),
      pageSelection: "ALL",
    },
  });

  // Immediately promote operator-enqueued Setu print job to ACCEPTED so it sits ready in Print Queue
  const now = new Date().toISOString();
  await db.collection("orders").doc(order.id).update({
    status: "ACCEPTED",
    acceptedAt: now,
    updatedAt: now,
  });

  return {
    order: { ...order, status: "ACCEPTED", acceptedAt: now },
    fileName: safeFileName,
    pageCount,
  };
}

/**
 * Generates a Batch Print ZIP across multiple selected Setu applications.
 */
export async function buildBatchApplicationsZip(params: {
  shopId: string;
  applicationIds: string[];
  paperSize?: PaperSize;
  includeCoverSheet?: boolean;
}): Promise<{
  zipBytes: Uint8Array;
  fileName: string;
  successCount: number;
  failed: Array<{ applicationId: string; error: string }>;
}> {
  const entries: Record<string, Uint8Array> = {};
  const manifestLines: string[] = [
    `PrintFlow Setu Batch Package Export`,
    `Shop ID: ${params.shopId}`,
    `Generated: ${new Date().toISOString()}`,
    `--------------------------------------------------`,
  ];
  const failed: Array<{ applicationId: string; error: string }> = [];
  let successCount = 0;

  for (const appId of params.applicationIds) {
    try {
      const pkg = await buildSetuApplicationPackage({
        shopId: params.shopId,
        applicationId: appId,
        paperSize: params.paperSize || "A4",
        copies: 1,
        includeCoverSheet: params.includeCoverSheet !== false,
      });
      entries[pkg.fileName] = pkg.pdfBytes;
      successCount++;
      manifestLines.push(
        `[OK] ${pkg.applicationNumber} | ${pkg.customerName} | ${pkg.fileName} (${pkg.totalPagesPerCopy} pages)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failed.push({ applicationId: appId, error: msg });
      manifestLines.push(`[FAILED] ${appId}: ${msg}`);
    }
  }

  entries["MANIFEST.txt"] = strToU8(manifestLines.join("\n") + "\n");
  const zipBytes = zipSync(entries, { level: 6 });

  return {
    zipBytes,
    fileName: `Setu_Batch_Packages_${new Date().toISOString().slice(0, 10)}.zip`,
    successCount,
    failed,
  };
}
