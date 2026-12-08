import assert from "node:assert/strict";
import { PDFDocument, degrees } from "pdf-lib";
import JSZip from "jszip";
import {
  buildBatchPrintZip,
  buildPrintReadyPdf,
  computeNormalizedRotation,
  parseStrictPageRange,
  SmartPrintError,
} from "../src/lib/smart-print-engine";
import type { PrintOrder } from "../src/lib/types";

let passed = 0;
let total = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [PASS] ${name}`);
    passed++;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    console.error(`  ✗ [FAIL] ${name}: ${msg}`);
    process.exitCode = 1;
  }
}

async function createTaggedPdf(
  pageSpecs: { width: number; height: number; rotate?: number }[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageSpecs.length; i++) {
    const spec = pageSpecs[i];
    const page = doc.addPage([spec.width, spec.height]);
    if (spec.rotate !== undefined) {
      page.setRotation(degrees(spec.rotate));
    }
    page.drawText(`Page ${i + 1}`, { x: 20, y: 20, size: 12 });
  }
  return doc.save();
}

async function main() {
  console.log("\n=======================================================");
  console.log("   PRINTFLOW SMART PRINT ENGINE TEST SUITE             ");
  console.log("=======================================================\n");

  console.log("Group 1: Strict Page Range Parsing & Validation");
  await test("Parses 1-5 correctly", () => {
    const res = parseStrictPageRange("1-5", 10, "CUSTOM");
    assert.equal(res.ok, true);
    if (res.ok) assert.deepEqual(res.pages, [1, 2, 3, 4, 5]);
  });

  await test("Parses 2,4,6 correctly", () => {
    const res = parseStrictPageRange("2,4,6", 10, "CUSTOM");
    assert.equal(res.ok, true);
    if (res.ok) assert.deepEqual(res.pages, [2, 4, 6]);
  });

  await test("Parses 1-3,7,9-12 correctly", () => {
    const res = parseStrictPageRange("1-3,7,9-12", 12, "CUSTOM");
    assert.equal(res.ok, true);
    if (res.ok) assert.deepEqual(res.pages, [1, 2, 3, 7, 9, 10, 11, 12]);
  });

  await test("Rejects page numbers exceeding actual PDF page count", () => {
    const res = parseStrictPageRange("1-3,15", 12, "CUSTOM");
    assert.equal(res.ok, false);
    if (!res.ok) assert.match(res.error, /15/);
  });

  await test("Rejects reversed, zero, empty, and malformed ranges", () => {
    assert.equal(parseStrictPageRange("5-2", 10, "CUSTOM").ok, false);
    assert.equal(parseStrictPageRange("0,1", 10, "CUSTOM").ok, false);
    assert.equal(parseStrictPageRange("1,abc", 10, "CUSTOM").ok, false);
    assert.equal(parseStrictPageRange("1,,3", 10, "CUSTOM").ok, false);
    assert.equal(parseStrictPageRange("   ", 10, "CUSTOM").ok, false);
  });

  console.log("\nGroup 2: Rotation & Orientation Normalization (No Double Rotation)");
  await test("Avoids double rotation for pre-rotated portrait page when PORTRAIT requested", () => {
    // Raw 842x595 with /Rotate 90 is already visually 595x842 (Portrait)
    const norm = computeNormalizedRotation(842, 595, 90, "PORTRAIT");
    assert.equal(norm.targetRotation, 90);
    assert.equal(norm.rotated, false);
  });

  await test("Avoids double rotation for pre-rotated landscape page when LANDSCAPE requested", () => {
    // Raw 595x842 with /Rotate 90 is already visually 842x595 (Landscape)
    const norm = computeNormalizedRotation(595, 842, 90, "LANDSCAPE");
    assert.equal(norm.targetRotation, 90);
    assert.equal(norm.rotated, false);
  });

  await test("Rotates visually portrait page with existing /Rotate 90 to /Rotate 180 for LANDSCAPE", () => {
    const norm = computeNormalizedRotation(842, 595, 90, "LANDSCAPE");
    assert.equal(norm.targetRotation, 180);
    assert.equal(norm.rotated, true);
  });

  await test("Preserves existing rotation and dimensions under AUTO orientation", () => {
    const norm = computeNormalizedRotation(595, 842, 270, "AUTO");
    assert.equal(norm.targetRotation, 270);
    assert.equal(norm.rotated, false);
  });

  console.log("\nGroup 3: End-to-End PDF Extraction, Dimensions, & Copies Sequence");
  await test("Extracts 1-3,7,9-12 and preserves exact page widths/dimensions", async () => {
    const sourceBytes = await createTaggedPdf(
      Array.from({ length: 12 }, (_, idx) => ({
        width: 500 + (idx + 1),
        height: 800,
      }))
    );
    const snapshot = new Uint8Array(sourceBytes);

    const res = await buildPrintReadyPdf(
      [{ fileName: "report.pdf", mimeType: "application/pdf", bytes: sourceBytes }],
      {
        orderNumber: "PF1001",
        pageSelection: "CUSTOM",
        customPageRange: "1-3,7,9-12",
        orientation: "AUTO",
        copies: 1,
      }
    );

    assert.equal(res.totalOutputPages, 8);
    const outDoc = await PDFDocument.load(res.pdfBytes);
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getWidth()),
      [501, 502, 503, 507, 509, 510, 511, 512]
    );
    // Original source bytes must remain untouched
    assert.deepEqual(sourceBytes, snapshot);
  });

  await test("Duplicates pages in collated copy sequence: 1,2,3 x 2 -> 1,2,3,1,2,3", async () => {
    const sourceBytes = await createTaggedPdf(
      Array.from({ length: 5 }, (_, idx) => ({
        width: 500 + (idx + 1),
        height: 800,
      }))
    );

    const res = await buildPrintReadyPdf(
      [{ fileName: "notes.pdf", mimeType: "application/pdf", bytes: sourceBytes }],
      {
        orderNumber: "PF1002",
        pageSelection: "CUSTOM",
        customPageRange: "1-3",
        orientation: "LANDSCAPE",
        copies: 2,
      }
    );

    assert.equal(res.totalPagesPerCopy, 3);
    assert.equal(res.copies, 2);
    assert.equal(res.totalOutputPages, 6);

    const outDoc = await PDFDocument.load(res.pdfBytes);
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getWidth()),
      [501, 502, 503, 501, 502, 503]
    );
    // Every page was rotated from Portrait (50x < 800) to Landscape (90 deg)
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getRotation().angle),
      [90, 90, 90, 90, 90, 90]
    );
  });

  await test("Collates multi-file order copies in order sequence (DocA+DocB, DocA+DocB)", async () => {
    const docA = await createTaggedPdf([{ width: 411, height: 700 }]);
    const docB = await createTaggedPdf([
      { width: 421, height: 700 },
      { width: 422, height: 700 },
    ]);

    const res = await buildPrintReadyPdf(
      [
        { fileName: "cover.pdf", bytes: docA },
        { fileName: "body.pdf", bytes: docB },
      ],
      {
        orderNumber: "PF1003",
        pageSelection: "ALL",
        orientation: "PORTRAIT",
        copies: 2,
      }
    );

    const outDoc = await PDFDocument.load(res.pdfBytes);
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getWidth()),
      [411, 421, 422, 411, 421, 422]
    );
  });

  await test("Handles corrupted PDFs and invalid ranges gracefully with SmartPrintError", async () => {
    await assert.rejects(
      () =>
        buildPrintReadyPdf(
          [
            {
              fileName: "broken.pdf",
              mimeType: "application/pdf",
              bytes: new TextEncoder().encode("not a pdf at all"),
            },
          ],
          { orderNumber: "PF9999" }
        ),
      (err: unknown) =>
        err instanceof SmartPrintError && err.code === "CORRUPTED_PDF"
    );

    const validPdf = await createTaggedPdf([{ width: 595, height: 842 }]);
    await assert.rejects(
      () =>
        buildPrintReadyPdf(
          [{ fileName: "onepage.pdf", bytes: validPdf }],
          {
            orderNumber: "PF9998",
            pageSelection: "CUSTOM",
            customPageRange: "1-5",
          }
        ),
      (err: unknown) =>
        err instanceof SmartPrintError && err.code === "INVALID_PAGE_RANGE"
    );
  });

  console.log("\nGroup 4: Batch ZIP Generation");
  await test("Packages multiple Print-Ready PDFs + manifest into a valid ZIP", async () => {
    const pdf1 = await createTaggedPdf([{ width: 595, height: 842 }]);
    const built1 = await buildPrintReadyPdf(
      [{ fileName: "a.pdf", bytes: pdf1 }],
      { orderNumber: "PF2001", copies: 2 }
    );

    const order1: PrintOrder = {
      id: "ord_1",
      orderNumber: "PF2001",
      printCenterId: "center_001",
      customerId: "cust_1",
      customerName: "Riya Sharma",
      status: "ACCEPTED",
      paymentStatus: "PAID",
      subtotal: 2,
      serviceTotal: 0,
      deliveryFee: 0,
      totalAmount: 2,
      currency: "INR",
      createdAt: new Date().toISOString(),
    };

    const order2: PrintOrder = {
      ...order1,
      id: "ord_2",
      orderNumber: "PF2002",
      customerName: "Kabir",
    };

    const zipRes = await buildBatchPrintZip([
      { order: order1, result: built1 },
      { order: order2, error: "PDF is password-protected" },
    ]);

    assert.deepEqual(zipRes.includedOrders, ["PF2001"]);
    assert.equal(zipRes.failedOrders.length, 1);
    assert.equal(zipRes.totalPdfPages, 2);

    const parsedZip = await JSZip.loadAsync(zipRes.zipBytes);
    const fileNames = Object.keys(parsedZip.files);
    assert.ok(fileNames.some((n) => n.endsWith(".pdf")));
    assert.ok(fileNames.includes("PRINT-MANIFEST.txt"));
    const manifest = await parsedZip.file("PRINT-MANIFEST.txt")!.async("string");
    assert.match(manifest, /PF2001/);
    assert.match(manifest, /FAILED — PDF is password-protected/);
  });

  console.log(`\n=======================================================`);
  console.log(`SUMMARY: ${passed}/${total} Tests Passed.`);
  console.log(`=======================================================\n`);
}

main();
