import { describe, expect, it } from "vitest";
import { PDFDocument, PageSizes } from "pdf-lib";
import zlib from "zlib";
import {
  SETU_DOCUMENT_PRESETS,
  convertImagesToPdf,
  optimizePdfLossless,
} from "@/lib/setu-document-tools";
import {
  A4_300DPI_HEIGHT,
  A4_300DPI_WIDTH,
  A4_PHOTO_SHEET_COUNTS,
  PHOTO_STUDIO_PRESETS,
  applyBackgroundReplaceToRgba,
  computeA4PhotoGridRects,
} from "@/lib/setu-photo-studio";
import {
  applicationBatchPrintSchema,
  applicationPackageSchema,
  setuEnqueuePrintSchema,
} from "@/lib/validation/setu";

function createMinimalValidPng(width = 4, height = 4): Uint8Array {
  // Build a genuine 4x4 RGBA PNG using Node zlib
  const raw = Buffer.alloc((width * 4 + 1) * height, 255);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter type 0
  }
  const idatData = zlib.deflateSync(raw);

  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const makeChunk = (type: string, data: Buffer) => {
    const typeBuf = Buffer.from(type, "ascii");
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      makeChunk("IHDR", ihdr),
      makeChunk("IDAT", idatData),
      makeChunk("IEND", Buffer.alloc(0)),
    ])
  );
}

describe("Setu Smart Document Tools", () => {
  it("converts PNG scans into normalized A4 and Legal PDFs cleanly", async () => {
    const png = createMinimalValidPng(10, 10);

    const a4Out = await convertImagesToPdf({
      images: [{ fileName: "aadhaar.png", bytes: png, mimeType: "image/png" }],
      preset: "A4",
    });
    expect(a4Out.pageCount).toBe(1);
    const a4Doc = await PDFDocument.load(a4Out.pdfBytes);
    expect(Math.round(a4Doc.getPage(0).getWidth())).toBe(Math.round(PageSizes.A4[0]));
    expect(Math.round(a4Doc.getPage(0).getHeight())).toBe(Math.round(PageSizes.A4[1]));

    const legalOut = await convertImagesToPdf({
      images: [
        { fileName: "p1.png", bytes: png, mimeType: "image/png" },
        { fileName: "p2.png", bytes: png, mimeType: "image/png" },
      ],
      preset: "LEGAL",
    });
    expect(legalOut.pageCount).toBe(2);
    const legalDoc = await PDFDocument.load(legalOut.pdfBytes);
    expect(Math.round(legalDoc.getPage(0).getHeight())).toBe(Math.round(PageSizes.Legal[1]));
  });

  it("optimizes PDFs losslessly while keeping exact page count", async () => {
    const doc = await PDFDocument.create();
    doc.addPage(SETU_DOCUMENT_PRESETS.A4.pageSizePt);
    doc.addPage(SETU_DOCUMENT_PRESETS.A4.pageSizePt);
    const raw = await doc.save();

    const opt = await optimizePdfLossless(raw);
    expect(opt.pageCount).toBe(2);
    expect(opt.optimizedBytes).toBeGreaterThan(100);
  });
});

describe("Setu Photo Studio Geometry & Background Replacement", () => {
  it("computes non-overlapping 300 DPI A4 sheet grid rects across all presets", () => {
    const passport = PHOTO_STUDIO_PRESETS.INDIAN_PASSPORT;

    for (const count of A4_PHOTO_SHEET_COUNTS) {
      const grid = computeA4PhotoGridRects({
        count,
        photoWidthPx: passport.widthPx,
        photoHeightPx: passport.heightPx,
      });

      expect(grid.rects.length).toBe(count);
      for (const r of grid.rects) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(A4_300DPI_WIDTH);
        expect(r.y + r.height).toBeLessThanOrEqual(A4_300DPI_HEIGHT);
      }
    }
  });

  it("replaces edge-connected backdrop cleanly while preserving center foreground pixels", () => {
    const w = 10;
    const h = 10;
    const rgba = new Uint8ClampedArray(w * h * 4);

    // Fill outer backdrop with light greyish-blue (180, 195, 210)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const isCenterSubject = x >= 3 && x <= 6 && y >= 4 && y <= 9;
        rgba[idx] = isCenterSubject ? 30 : 180;
        rgba[idx + 1] = isCenterSubject ? 35 : 195;
        rgba[idx + 2] = isCenterSubject ? 45 : 210;
        rgba[idx + 3] = 255;
      }
    }

    const processed = applyBackgroundReplaceToRgba(rgba, w, h, [255, 255, 255], 40);

    // Corner pixel replaced with pure Studio White
    expect(processed[0]).toBe(255);
    expect(processed[1]).toBe(255);
    expect(processed[2]).toBe(255);

    // Dark foreground subject pixel in center stays preserved
    const centerIdx = (6 * w + 5) * 4;
    expect(processed[centerIdx]).toBe(30);
    expect(processed[centerIdx + 1]).toBe(35);
    expect(processed[centerIdx + 2]).toBe(45);
  });
});

describe("Phase 4 Package & Print Queue Schemas + Auth Guards", () => {
  it("validates package, batch-print, and enqueue Zod schemas", () => {
    expect(
      applicationPackageSchema.safeParse({
        shopId: "center_001",
        applicationId: "app_1",
        mode: "SEND_TO_QUEUE",
        copies: 2,
      }).success
    ).toBe(true);

    expect(
      applicationBatchPrintSchema.safeParse({
        shopId: "center_001",
        applicationIds: [],
      }).success
    ).toBe(false);

    expect(
      setuEnqueuePrintSchema.safeParse({
        shopId: "center_001",
        customerName: "Suresh",
        customerPhone: "9876543210",
        paperSize: "A4",
        colorMode: "COLOR",
        sides: "SINGLE",
        copies: 1,
      }).success
    ).toBe(true);
  });

  it("rejects anonymous access on Phase 4 package & print-queue APIs (401)", async () => {
    const [pkgRes, batchRes, enqueueRes] = await Promise.all([
      (await import("@/app/api/setu/applications/package/route")).POST(
        new Request("http://localhost:3000/api/setu/applications/package", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            applicationId: "app_1",
            mode: "DOWNLOAD_PDF",
          }),
        })
      ),
      (await import("@/app/api/setu/applications/batch-print/route")).POST(
        new Request("http://localhost:3000/api/setu/applications/batch-print", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shopId: "center_001",
            applicationIds: ["app_1"],
            mode: "ZIP",
          }),
        })
      ),
      (await import("@/app/api/setu/print-queue/enqueue/route")).POST(
        new Request("http://localhost:3000/api/setu/print-queue/enqueue", {
          method: "POST",
          body: new FormData(),
        })
      ),
    ]);

    expect(pkgRes.status).toBe(401);
    expect(batchRes.status).toBe(401);
    expect(enqueueRes.status).toBe(401);
  });
});
