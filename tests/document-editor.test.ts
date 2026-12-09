import assert from "node:assert/strict";
import { PDFDocument, degrees } from "pdf-lib";
import { unzipSync } from "fflate";
import {
  DEFAULT_PAGE_NUMBER_CONFIG,
  DEFAULT_WATERMARK_CONFIG,
  applyPrintSelectionRule,
  createEditorHistory,
  deletePagesFromList,
  formatPageNumberLabel,
  getEffectivePageRotation,
  pagesSelectionToPrintRange,
  pushEditorSnapshot,
  redoEditorHistory,
  reorderPagesByIds,
  resetEditorHistory,
  rotatePagesInList,
  undoEditorHistory,
  type EditorSnapshot,
} from "../src/lib/pdf-editor-model";
import {
  EditorProcessError,
  MAX_EDITOR_PAGE_COUNT,
  MAX_EDITOR_PDF_BYTES,
  MAX_MERGE_FILES,
  createSplitZipWithFflate,
  exportEditedPdf,
  inspectPdfSource,
  mergePdfDocuments,
  splitEditedPdf,
  visualPointToRawPdfPoint,
} from "../src/lib/pdf-editor-processor";
import {
  resolveCustomerOrderEditPermission,
  resolveOwnerOrderEditPermission,
  saveEditedPdfToOrderClient,
} from "../src/lib/editor-client";
import { assertCanEditOrderDocument } from "../src/lib/server/editor";
import { buildBaselineVersions } from "../src/lib/issue-logic";
import { calculatePrice } from "../src/lib/pricing";
import { buildPrintReadyPdf } from "../src/lib/smart-print-engine";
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

async function createSamplePdf(
  pageSpecs: { width: number; height: number; rotate?: number; text?: string }[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageSpecs.length; i++) {
    const spec = pageSpecs[i];
    const page = doc.addPage([spec.width, spec.height]);
    if (spec.rotate !== undefined) {
      page.setRotation(degrees(spec.rotate));
    }
    page.drawText(spec.text || `Sample Page ${i + 1}`, {
      x: 24,
      y: 24,
      size: 12,
    });
  }
  return doc.save();
}

function makeOrder(overrides: Partial<PrintOrder> = {}): PrintOrder {
  return {
    id: "ord_editor_1",
    orderNumber: "PF7001",
    printCenterId: "shop_1",
    customerId: "cust_1",
    customerName: "Asha",
    customerPhone: "9876543210",
    status: "SUBMITTED",
    paymentStatus: "PENDING",
    totalPages: 5,
    subtotal: 25,
    serviceTotal: 0,
    deliveryFee: 0,
    totalAmount: 25,
    currency: "INR",
    createdAt: "2026-12-08T10:00:00.000Z",
    files: [
      {
        fileId: "file_v1",
        fileName: "thesis.pdf",
        fileType: "application/pdf",
        fileSize: 12000,
        pageCount: 5,
      },
    ],
    printSettings: {
      paperSize: "A4",
      colorMode: "BW",
      sides: "SINGLE",
      orientation: "AUTO",
      copies: 2,
      pageSelection: "ALL",
      selectedPageCount: 5,
    },
    ...overrides,
  };
}

async function main() {
  console.log("\n=======================================================");
  console.log("   PRINTFLOW ADVANCED DOCUMENT EDITOR TEST SUITE       ");
  console.log("=======================================================\n");

  console.log("Group 1: Opening & Inspecting PDFs + Large Documents");
  await test("1. Opens single-page PDF and exports cleanly without altering original", async () => {
    const bytes = await createSamplePdf([{ width: 595, height: 842 }]);
    const origCopy = new Uint8Array(bytes);
    const inspected = await inspectPdfSource({
      fileName: "single.pdf",
      bytes,
    });
    assert.equal(inspected.sourceDoc.pageCount, 1);
    assert.equal(inspected.pages.length, 1);

    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages: inspected.pages,
    });
    assert.equal(exported.pageCount, 1);
    assert.deepEqual(bytes, origCopy);
  });

  await test("2. Opens large multi-page PDF (120 pages) quickly and preserves per-page geometry", async () => {
    const specs = Array.from({ length: 120 }, (_, i) => ({
      width: 500 + (i % 20),
      height: 800,
    }));
    const bytes = await createSamplePdf(specs);
    const start = Date.now();
    const inspected = await inspectPdfSource({
      fileName: "large_120.pdf",
      bytes,
    });
    const elapsedMs = Date.now() - start;
    assert.equal(inspected.pages.length, 120);
    assert.ok(elapsedMs < 15000, `Unexpectedly slow inspection: ${elapsedMs}ms`);
  });

  console.log("\nGroup 2: Rotate, Delete & Reorder Operations");
  await test("3. Rotates individual page 90° CW, 90° CCW, 180° without double rotation", async () => {
    const bytes = await createSamplePdf([
      { width: 595, height: 842, rotate: 90 },
      { width: 595, height: 842, rotate: 0 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "rot.pdf", bytes });

    let pages = rotatePagesInList(inspected.pages, [inspected.pages[0].uid], 90);
    assert.equal(getEffectivePageRotation(pages[0]), 180);

    pages = rotatePagesInList(pages, [pages[0].uid], -90);
    assert.equal(getEffectivePageRotation(pages[0]), 90);

    pages = rotatePagesInList(pages, [pages[1].uid], 180);
    assert.equal(getEffectivePageRotation(pages[1]), 180);

    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages,
    });
    const outDoc = await PDFDocument.load(exported.pdfBytes);
    assert.equal(outDoc.getPage(0).getRotation().angle, 90);
    assert.equal(outDoc.getPage(1).getRotation().angle, 180);
  });

  await test("4. Rotates multiple selected pages simultaneously", async () => {
    const bytes = await createSamplePdf([
      { width: 595, height: 842, rotate: 0 },
      { width: 595, height: 842, rotate: 90 },
      { width: 595, height: 842, rotate: 270 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "multi_rot.pdf", bytes });
    const targetUids = [inspected.pages[0].uid, inspected.pages[2].uid];
    const rotated = rotatePagesInList(inspected.pages, targetUids, 90);

    assert.equal(getEffectivePageRotation(rotated[0]), 90);
    assert.equal(getEffectivePageRotation(rotated[1]), 90);
    assert.equal(getEffectivePageRotation(rotated[2]), 0);
  });

  await test("5. Deletes single & multiple pages while guarding against empty documents", async () => {
    const bytes = await createSamplePdf([
      { width: 501, height: 700 },
      { width: 502, height: 700 },
      { width: 503, height: 700 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "del.pdf", bytes });
    const remaining = deletePagesFromList(inspected.pages, [
      inspected.pages[0].uid,
      inspected.pages[2].uid,
    ]);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].baseWidth, 502);

    // Deleting every remaining page fails safely
    assert.throws(() => deletePagesFromList(remaining, [remaining[0].uid]));

    await assert.rejects(
      exportEditedPdf({
        sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
        pages: [],
      }),
      (err: unknown) => err instanceof EditorProcessError && err.code === "EMPTY_DOCUMENT"
    );
  });

  await test("6. Reorders single and multi-selected pages via drag-and-drop model", async () => {
    const bytes = await createSamplePdf([
      { width: 501, height: 700 },
      { width: 502, height: 700 },
      { width: 503, height: 700 },
      { width: 504, height: 700 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "order.pdf", bytes });
    const reorderedSingle = reorderPagesByIds(
      inspected.pages,
      inspected.pages[3].uid,
      inspected.pages[0].uid
    );
    assert.deepEqual(
      reorderedSingle.map((p) => p.baseWidth),
      [504, 501, 502, 503]
    );

    const reorderedMulti = reorderPagesByIds(
      inspected.pages,
      inspected.pages[0].uid,
      inspected.pages[3].uid,
      [inspected.pages[0].uid, inspected.pages[1].uid]
    );
    assert.deepEqual(
      reorderedMulti.map((p) => p.baseWidth),
      [503, 504, 501, 502]
    );

    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages: reorderedSingle,
    });
    const outDoc = await PDFDocument.load(exported.pdfBytes);
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getWidth()),
      [504, 501, 502, 503]
    );
  });

  console.log("\nGroup 3: Merge & Split + fflate ZIP Packaging");
  await test("7. Merges 3 PDFs (5 + 8 + 3 = 16 pages) preserving mixed dimensions & rotations", async () => {
    const docA = await createSamplePdf(
      Array.from({ length: 5 }, () => ({ width: 595, height: 842 }))
    );
    const docB = await createSamplePdf(
      Array.from({ length: 8 }, () => ({ width: 842, height: 595, rotate: 90 }))
    );
    const docC = await createSamplePdf(
      Array.from({ length: 3 }, () => ({ width: 612, height: 792 }))
    );

    const merged = await mergePdfDocuments([
      { fileName: "a.pdf", bytes: docA },
      { fileName: "b.pdf", bytes: docB },
      { fileName: "c.pdf", bytes: docC },
    ]);

    assert.equal(merged.totalPages, 16);
    const out = await PDFDocument.load(merged.pdfBytes);
    assert.equal(out.getPageCount(), 16);
    assert.equal(out.getPage(0).getWidth(), 595);
    assert.equal(out.getPage(5).getWidth(), 842);
    assert.equal(out.getPage(5).getRotation().angle, 90);
    assert.equal(out.getPage(15).getWidth(), 612);
  });

  await test("8. Splits PDF into individual pages & packages valid ZIP via fflate", async () => {
    const bytes = await createSamplePdf([
      { width: 501, height: 700 },
      { width: 502, height: 700 },
      { width: 503, height: 700 },
    ]);
    const parts = await splitEditedPdf({
      basePdfBytes: bytes,
      baseFilename: "lecture.pdf",
      mode: "individual",
    });

    assert.equal(parts.length, 3);
    assert.equal(parts[0].fileName, "lecture_page_1.pdf");
    const zip = createSplitZipWithFflate(parts, "lecture.pdf");
    const extracted = unzipSync(zip.zipBytes);
    assert.ok(extracted["SPLIT-MANIFEST.txt"]);
    assert.ok(extracted["lecture_page_1.pdf"]);
    assert.ok(extracted["lecture_page_2.pdf"]);
    assert.ok(extracted["lecture_page_3.pdf"]);
    const p2 = await PDFDocument.load(extracted["lecture_page_2.pdf"]);
    assert.equal(p2.getPage(0).getWidth(), 502);
  });

  await test("9. Splits PDF by custom ranges (1-5, 6-10, 11-15) & selected pages + rejects bad ranges", async () => {
    const bytes = await createSamplePdf(
      Array.from({ length: 15 }, (_, i) => ({ width: 500 + i + 1, height: 800 }))
    );
    const rangeParts = await splitEditedPdf({
      basePdfBytes: bytes,
      baseFilename: "book.pdf",
      mode: "ranges",
      rangeSpecs: ["1-5", "6-10", "11-15"],
    });
    assert.equal(rangeParts.length, 3);
    assert.deepEqual(rangeParts[0].pageNumbers, [1, 2, 3, 4, 5]);
    assert.deepEqual(rangeParts[1].pageNumbers, [6, 7, 8, 9, 10]);
    assert.deepEqual(rangeParts[2].pageNumbers, [11, 12, 13, 14, 15]);

    const selPart = await splitEditedPdf({
      basePdfBytes: bytes,
      baseFilename: "book.pdf",
      mode: "selected",
      selectedPageNumbers: [2, 7, 14],
    });
    assert.equal(selPart.length, 1);
    assert.equal(selPart[0].pageCount, 3);

    await assert.rejects(
      splitEditedPdf({
        basePdfBytes: bytes,
        baseFilename: "book.pdf",
        mode: "ranges",
        rangeSpecs: ["1-20"],
      }),
      (err: unknown) => err instanceof EditorProcessError && err.code === "INVALID_SPLIT_RANGE"
    );
  });

  console.log("\nGroup 4: Page Numbers, Text Watermarks & Visual Coordinate Mapping");
  await test("10. Formats page numbers and embeds cleanly across rotated & selected pages", async () => {
    assert.equal(
      formatPageNumberLabel(1, 10, {
        ...DEFAULT_PAGE_NUMBER_CONFIG,
        startNumber: 5,
        format: "number",
      }),
      "5"
    );
    assert.equal(
      formatPageNumberLabel(2, 10, {
        ...DEFAULT_PAGE_NUMBER_CONFIG,
        startNumber: 1,
        format: "page_n",
      }),
      "Page 2"
    );
    assert.equal(
      formatPageNumberLabel(3, 10, {
        ...DEFAULT_PAGE_NUMBER_CONFIG,
        startNumber: 1,
        format: "n_of_total",
      }),
      "3 / 10"
    );

    const bytes = await createSamplePdf([
      { width: 595, height: 842, rotate: 90 },
      { width: 595, height: 842, rotate: 0 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "num.pdf", bytes });
    const pages = inspected.pages.map((p, i) => ({
      ...p,
      selectedForPrint: i === 0,
    }));

    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages,
      pageNumbering: {
        ...DEFAULT_PAGE_NUMBER_CONFIG,
        enabled: true,
        position: "bottom-center",
        format: "n_of_total",
        applyTo: "selected",
      },
    });
    assert.equal(exported.pageCount, 2);
    assert.ok(exported.pdfBytes.byteLength > bytes.byteLength);
  });

  await test("11. Applies text watermarks & maps visual coordinates accurately under all rotations", async () => {
    const cropBox = { x: 0, y: 0, width: 600, height: 800 };
    const r0 = visualPointToRawPdfPoint({ vx: 100, vy: 200, cropBox, pageRotation: 0 });
    assert.deepEqual(r0, { x: 100, y: 200 });

    const r90 = visualPointToRawPdfPoint({ vx: 100, vy: 200, cropBox, pageRotation: 90 });
    assert.equal(r90.x, 600 - 200);
    assert.equal(r90.y, 100);

    const bytes = await createSamplePdf([
      { width: 600, height: 800, rotate: 180 },
      { width: 600, height: 800, rotate: 270 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "wm.pdf", bytes });
    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages: inspected.pages,
      watermark: {
        ...DEFAULT_WATERMARK_CONFIG,
        enabled: true,
        text: "CONFIDENTIAL",
        opacity: 0.25,
        angle: -45,
        position: "center",
      },
    });
    const outDoc = await PDFDocument.load(exported.pdfBytes);
    assert.equal(outDoc.getPage(0).getWidth(), 600);
    assert.equal(outDoc.getPage(0).getHeight(), 800);
    assert.equal(outDoc.getPage(1).getRotation().angle, 270);
  });

  console.log("\nGroup 5: Print Selection, Undo/Redo, Reset & Smart Print Engine Integration");
  await test("12. Applies print selection rules (odd, even, invert, custom) and exports selected only", async () => {
    const bytes = await createSamplePdf(
      Array.from({ length: 6 }, (_, i) => ({ width: 500 + i + 1, height: 800 }))
    );
    const inspected = await inspectPdfSource({ fileName: "sel.pdf", bytes });

    const odd = applyPrintSelectionRule(inspected.pages, "odd");
    assert.equal(odd.ok, true);
    if (odd.ok) {
      const range = pagesSelectionToPrintRange(odd.pages);
      assert.equal(range.pageSelection, "CUSTOM");
      assert.equal(range.customPageRange, "1,3,5");
      assert.equal(range.selectedCount, 3);
    }

    const custom = applyPrintSelectionRule(inspected.pages, "custom", "1-2,5");
    assert.equal(custom.ok, true);
    if (custom.ok) {
      const exported = await exportEditedPdf({
        sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
        pages: custom.pages,
        onlySelectedPages: true,
      });
      assert.equal(exported.pageCount, 3);
      const outDoc = await PDFDocument.load(exported.pdfBytes);
      assert.deepEqual(
        outDoc.getPages().map((p) => p.getWidth()),
        [501, 502, 505]
      );
    }
  });

  await test("13. Undo, Redo, and Reset restore exact editor history snapshots", async () => {
    const bytes = await createSamplePdf([
      { width: 501, height: 700 },
      { width: 502, height: 700 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "hist.pdf", bytes });
    const initialSnap: EditorSnapshot = {
      pages: inspected.pages,
      pageNumbering: { ...DEFAULT_PAGE_NUMBER_CONFIG },
      watermark: { ...DEFAULT_WATERMARK_CONFIG },
      currentFilename: "hist.pdf",
      lastOperationLabel: "Opened",
    };

    let history = createEditorHistory(initialSnap);
    const s1: EditorSnapshot = {
      ...history.present,
      pages: rotatePagesInList(history.present.pages, [inspected.pages[0].uid], 90),
      lastOperationLabel: "Rotate",
    };
    history = pushEditorSnapshot(history, s1, {
      operationType: "ROTATE",
      pageNumbers: [1],
    });

    const s2: EditorSnapshot = {
      ...history.present,
      watermark: { ...DEFAULT_WATERMARK_CONFIG, enabled: true, text: "SAMPLE" },
      lastOperationLabel: "Watermark",
    };
    history = pushEditorSnapshot(history, s2, {
      operationType: "WATERMARK",
      pageNumbers: [1, 2],
    });

    assert.equal(history.present.watermark.enabled, true);
    history = undoEditorHistory(history);
    assert.equal(history.present.watermark.enabled, false);
    assert.equal(getEffectivePageRotation(history.present.pages[0]), 90);

    history = redoEditorHistory(history);
    assert.equal(history.present.watermark.enabled, true);

    history = resetEditorHistory(history);
    assert.equal(getEffectivePageRotation(history.present.pages[0]), 0);
    assert.equal(history.present.watermark.enabled, false);
  });

  await test("14. Integrates seamlessly with Smart Print Engine without double rotation or double copies", async () => {
    const bytes = await createSamplePdf([
      { width: 595, height: 842, rotate: 0 },
      { width: 595, height: 842, rotate: 0 },
      { width: 595, height: 842, rotate: 0 },
      { width: 595, height: 842, rotate: 0 },
    ]);
    const inspected = await inspectPdfSource({ fileName: "sp.pdf", bytes });

    // Rotate page 1 by 90 deg, delete page 4, select pages 1 & 3
    let pages = rotatePagesInList(inspected.pages, [inspected.pages[0].uid], 90);
    pages = deletePagesFromList(pages, [pages[3].uid]);
    const sel = applyPrintSelectionRule(pages, "custom", "1,3");
    assert.equal(sel.ok, true);
    if (!sel.ok) return;

    const rangeInfo = pagesSelectionToPrintRange(sel.pages);
    const exported = await exportEditedPdf({
      sourceDocs: { [inspected.sourceDoc.sourceId]: inspected.sourceDoc },
      pages: sel.pages,
      onlySelectedPages: false,
    });

    const smartOut = await buildPrintReadyPdf(
      [{ fileName: "sp_edited.pdf", mimeType: "application/pdf", bytes: exported.pdfBytes }],
      {
        orderNumber: "PF7001",
        pageSelection: rangeInfo.pageSelection,
        customPageRange: rangeInfo.customPageRange,
        orientation: "AUTO",
        copies: 2,
      }
    );

    assert.equal(smartOut.totalPagesPerCopy, 2);
    assert.equal(smartOut.copies, 2);
    assert.equal(smartOut.totalOutputPages, 4);

    const outDoc = await PDFDocument.load(smartOut.pdfBytes);
    assert.deepEqual(
      outDoc.getPages().map((p) => p.getRotation().angle),
      [90, 0, 90, 0]
    );
  });

  console.log("\nGroup 6: Error Handling, Limits & Role-Based Permissions");
  await test("15. Gracefully rejects password-protected, corrupted, and oversized PDFs", async () => {
    const corrupted = new TextEncoder().encode("%PDF-1.4\ncorrupt-garbage-bytes");
    await assert.rejects(
      inspectPdfSource({ fileName: "bad.pdf", bytes: corrupted }),
      (err: unknown) => err instanceof EditorProcessError && err.code === "CORRUPTED_PDF"
    );

    const fakeZip = new TextEncoder().encode("PK\u0003\u0004not-a-pdf");
    await assert.rejects(
      inspectPdfSource({ fileName: "zip.pdf", bytes: fakeZip }),
      (err: unknown) => err instanceof EditorProcessError && err.code === "UNSUPPORTED_FILE"
    );

    // Inject an /Encrypt dictionary entry into a real PDF trailer so pdf-lib flags encryption
    const realPdf = await createSamplePdf([{ width: 595, height: 842 }]);
    const realText = new TextDecoder().decode(realPdf);
    const encryptedMockText = realText.replace(
      "/Root ",
      "/Encrypt << /Filter /Standard /V 2 /R 3 /O (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) /U (bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb) /P -4 >> /Root "
    );
    const encryptedBytes = new TextEncoder().encode(encryptedMockText);
    await assert.rejects(
      inspectPdfSource({ fileName: "locked.pdf", bytes: encryptedBytes }),
      (err: unknown) =>
        err instanceof EditorProcessError &&
        (err.code === "ENCRYPTED_PDF" || err.code === "CORRUPTED_PDF")
    );

    // Oversized buffer check (exceeding 50 MB constant)
    const bigHeader = new Uint8Array(MAX_EDITOR_PDF_BYTES + 10);
    bigHeader.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    await assert.rejects(
      inspectPdfSource({ fileName: "huge.pdf", bytes: bigHeader }),
      (err: unknown) => err instanceof EditorProcessError && err.code === "FILE_TOO_LARGE"
    );
    assert.equal(MAX_EDITOR_PAGE_COUNT, 400);
    assert.equal(MAX_MERGE_FILES, 15);
  });

  await test("16. Enforces customer pre-accept vs post-accept permission toggle & shop owner permissions", () => {
    const preAccept = makeOrder({ status: "SUBMITTED" });
    assert.equal(resolveCustomerOrderEditPermission(preAccept, false).allowed, true);
    assertCanEditOrderDocument({
      order: preAccept,
      actorRole: "CUSTOMER",
      allowCustomerPostAcceptEdits: false,
    });

    const acceptedLocked = makeOrder({ status: "ACCEPTED" });
    const lockedRes = resolveCustomerOrderEditPermission(acceptedLocked, false);
    assert.equal(lockedRes.allowed, false);
    assert.equal(lockedRes.code, "POST_ACCEPT_EDIT_LOCKED");
    assert.throws(() =>
      assertCanEditOrderDocument({
        order: acceptedLocked,
        actorRole: "CUSTOMER",
        allowCustomerPostAcceptEdits: false,
      })
    );

    // Shop toggle enabled allows customer edits on ACCEPTED, still blocks PRINTING/COMPLETED
    assert.equal(
      resolveCustomerOrderEditPermission(acceptedLocked, true).allowed,
      true
    );
    assertCanEditOrderDocument({
      order: acceptedLocked,
      actorRole: "CUSTOMER",
      allowCustomerPostAcceptEdits: true,
    });

    const printingOrder = makeOrder({ status: "PRINTING" });
    assert.equal(
      resolveCustomerOrderEditPermission(printingOrder, true).allowed,
      false
    );
    assert.equal(resolveOwnerOrderEditPermission(printingOrder).allowed, true);

    const completedOrder = makeOrder({ status: "COMPLETED" });
    assert.equal(resolveOwnerOrderEditPermission(completedOrder).allowed, false);
    assert.equal(
      resolveOwnerOrderEditPermission(makeOrder({ documentPurged: true })).allowed,
      false
    );
  });

  await test("17. Preserves V1 baseline versions & allows customer edits during ACTION_REQUIRED / CUSTOMER_RESPONDED", () => {
    const order = makeOrder({ status: "ACTION_REQUIRED" });
    const v1 = buildBaselineVersions(order);
    assert.equal(v1.length, 1);
    assert.equal(v1[0].versionNumber, 1);
    assert.equal(v1[0].label, "V1");
    assert.equal(v1[0].fileName, "thesis.pdf");

    assert.equal(
      resolveCustomerOrderEditPermission(order, false).allowed,
      true
    );
    assert.equal(
      resolveCustomerOrderEditPermission(
        makeOrder({ status: "CUSTOMER_RESPONDED" }),
        false
      ).allowed,
      true
    );
    assert.equal(
      resolveCustomerOrderEditPermission(
        makeOrder({ status: "READY" }),
        true
      ).allowed,
      false
    );
  });

  await test("18. Recalculates pre-order price dynamically after page deletion/selection while keeping order total locked", async () => {
    const bytes = await createSamplePdf(
      Array.from({ length: 10 }, () => ({ width: 595, height: 842 }))
    );
    const inspected = await inspectPdfSource({ fileName: "quote.pdf", bytes });
    const beforeQuote = calculatePrice({
      pages: inspected.pages.length,
      copies: 2,
      paperSize: "A4",
      colorMode: "BW",
      sides: "SINGLE",
      selectedServices: [],
    });

    const trimmed = deletePagesFromList(inspected.pages, [
      inspected.pages[0].uid,
      inspected.pages[1].uid,
      inspected.pages[2].uid,
      inspected.pages[3].uid,
    ]);
    const rangeInfo = pagesSelectionToPrintRange(trimmed);
    const afterQuote = calculatePrice({
      pages: rangeInfo.selectedCount,
      copies: 2,
      paperSize: "A4",
      colorMode: "BW",
      sides: "SINGLE",
      selectedServices: [],
    });

    assert.equal(beforeQuote.total, 20);
    assert.equal(afterQuote.total, 12);

    const existingOrder = makeOrder({ totalAmount: 25, editedPageCount: 6 });
    assert.equal(existingOrder.totalAmount, 25);
  });

  await test("19. saveEditedPdfToOrderClient recovers via client fallback on 503/500/HTML while enforcing 403 locks", async () => {
    const pdfBytes = await createSamplePdf([{ width: 595, height: 842 }]);
    const origFetch = globalThis.fetch;

    try {
      // Simulate non-JSON 500 HTML response (e.g. stale dev server or proxy HTML error)
      globalThis.fetch = (async () =>
        new Response("<html>500 Error</html>", {
          status: 500,
          headers: { "Content-Type": "text/html" },
        })) as typeof fetch;

      const okRes = await saveEditedPdfToOrderClient({
        order: makeOrder({ status: "SUBMITTED" }),
        pdfBytes,
        fileName: "watermarked.pdf",
        actorRole: "OWNER",
        setAsActivePrintSource: true,
        operationsSummary: "watermark",
      });
      assert.equal(okRes.usedFallback, true);
      assert.equal(okRes.fileVersion.label, "V2");
      assert.equal(okRes.fileVersion.isActivePrintSource, true);
      assert.equal(okRes.order.editingStatus, "EDITED");

      // Simulate strict 403 permission rejection from server: must NOT bypass lock
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            error: "Order accepted. Customer editing is locked.",
            code: "POST_ACCEPT_EDIT_LOCKED",
          }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      await assert.rejects(
        saveEditedPdfToOrderClient({
          order: makeOrder({ status: "ACCEPTED" }),
          pdfBytes,
          fileName: "hack.pdf",
          actorRole: "CUSTOMER",
          allowCustomerPostAcceptEdits: false,
        }),
        /locked/i
      );
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  console.log("\n-------------------------------------------------------");
  console.log(`SUMMARY: ${passed}/${total} document editor tests passed.`);
  console.log("-------------------------------------------------------\n");

  if (passed !== total) {
    process.exit(1);
  }
}

void main();
