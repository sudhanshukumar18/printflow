"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FlipHorizontal2,
  GripVertical,
  Hash,
  Layers,
  Loader2,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Stamp,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  DEFAULT_PAGE_NUMBER_CONFIG,
  DEFAULT_WATERMARK_CONFIG,
  applyPrintSelectionRule,
  createEditorHistory,
  deletePagesFromList,
  getEffectivePageRotation,
  pagesSelectionToPrintRange,
  pushEditorSnapshot,
  redoEditorHistory,
  reorderPagesByIds,
  resetEditorHistory,
  rotatePagesInList,
  undoEditorHistory,
  type EditorHistoryState,
  type EditorOperationRecord,
  type EditorPageItem,
  type EditorSnapshot,
  type EditorSourceDoc,
  type PrintSelectionRule,
} from "@/lib/pdf-editor-model";
import {
  exportEditedPdf,
  inspectPdfSource,
} from "@/lib/pdf-editor-processor";
import {
  saveEditedPdfToOrderClient,
  triggerBytesDownload,
  type SaveOrderPdfResult,
} from "@/lib/editor-client";
import {
  saveEditorDraftToIDB,
  toExactArrayBuffer,
} from "@/lib/editor-storage";
import { buildPrintReadyPdf } from "@/lib/smart-print-engine";
import { openPrintReadyPdfTab } from "@/lib/smart-print-client";
import type { OrderFileVersion, PrintOrder } from "@/lib/types";
import { formatFileSize } from "@/lib/utils";
import {
  MergePdfsPanel,
  PageNumbersPanel,
  PrintSelectionPanel,
  SplitPdfPanel,
  WatermarkPanel,
} from "./document-editor-panels";
import { PdfPageCanvas } from "./pdf-page-canvas";

export type EditorToolTab =
  | "merge"
  | "split"
  | "numbers"
  | "watermark"
  | "selection";

export interface DocumentEditorOrderContext {
  order: PrintOrder;
  fileVersions?: OrderFileVersion[];
  actorRole: "OWNER" | "ADMIN" | "CUSTOMER";
  allowCustomerPostAcceptEdits?: boolean;
  trackingToken?: string | null;
  onOrderSaved?: (result: SaveOrderPdfResult) => void;
  onAcceptOrderAndPrint?: (orderId: string) => Promise<void> | void;
  onOpenPrintModal?: (orderId: string) => Promise<void> | void;
}

export interface DocumentEditorProps {
  documentId: string;
  initialFileName: string;
  initialBytes: Uint8Array;
  initialPrintConfig?: {
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
    copies?: number;
  };
  orderContext?: DocumentEditorOrderContext;
  draftUploadId?: string;
  onSaveDraft?: (payload: {
    documentId: string;
    uploadId?: string;
    pdfBytes: Uint8Array;
    fileName: string;
    pageCount: number;
    pageSelection: "ALL" | "CUSTOM";
    customPageRange: string;
    selectedPageCount: number;
    snapshot: EditorSnapshot;
    operations: EditorOperationRecord[];
  }) => Promise<void> | void;
  onClose?: () => void;
  returnUrl?: string;
  fullPageHref?: string;
  initialToolTab?: EditorToolTab;
  readOnlyWarning?: string | null;
}

function SortableThumbnailCard({
  page,
  index,
  totalPages,
  sourceDoc,
  isFocused,
  isHighlighted,
  onClickThumb,
  onTogglePrintSelect,
  onRotateCw,
  onRequestDelete,
}: {
  page: EditorPageItem;
  index: number;
  totalPages: number;
  sourceDoc: EditorSourceDoc | undefined;
  isFocused: boolean;
  isHighlighted: boolean;
  onClickThumb: (e: React.MouseEvent) => void;
  onTogglePrintSelect: () => void;
  onRotateCw: () => void;
  onRequestDelete: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: page.uid });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  };

  const effectiveRot = getEffectivePageRotation(page);

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onClickThumb}
      className={`group rounded-xl border p-2 transition-all cursor-pointer select-none ${
        isFocused
          ? "border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20"
          : isHighlighted
            ? "border-rose-300 bg-rose-50/35"
            : "border-slate-200 bg-white hover:border-slate-300"
      } ${!page.selectedForPrint ? "opacity-65" : ""}`}
    >
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="p-0.5 text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing"
            title="Drag to reorder page"
          >
            <GripVertical size={13} />
          </button>
          <input
            type="checkbox"
            checked={page.selectedForPrint}
            onChange={onTogglePrintSelect}
            onClick={(e) => e.stopPropagation()}
            title="Include page in print selection"
            className="w-3.5 h-3.5 accent-rose-600 rounded cursor-pointer"
          />
          <span className="text-[11px] font-bold text-slate-700">
            #{index + 1}
          </span>
          {effectiveRot !== 0 && (
            <span className="text-[10px] font-semibold px-1 py-0.2 rounded bg-slate-100 text-slate-600">
              {effectiveRot}°
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRotateCw();
            }}
            className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
            title="Rotate 90° clockwise"
          >
            <RotateCw size={12} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete();
            }}
            disabled={totalPages <= 1}
            className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
            title={
              totalPages <= 1 ? "Cannot delete last page" : "Delete page"
            }
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 shadow-2xs">
        <PdfPageCanvas
          sourceDoc={sourceDoc}
          page={page}
          pageIndexZeroBased={index}
          totalPages={totalPages}
          variant="thumbnail"
        />
      </div>
    </div>
  );
}

export function DocumentEditor(props: DocumentEditorProps) {
  const {
    documentId,
    initialFileName,
    initialBytes,
    initialPrintConfig,
    orderContext,
    draftUploadId,
    onSaveDraft,
    onClose,
    returnUrl,
    fullPageHref,
    initialToolTab = "selection",
    readOnlyWarning = null,
  } = props;

  const [sourceDocs, setSourceDocs] = useState<Record<string, EditorSourceDoc>>(
    {}
  );
  const [history, setHistory] = useState<EditorHistoryState | null>(null);
  const [operations, setOperations] = useState<EditorOperationRecord[]>([]);
  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const [highlightedUids, setHighlightedUids] = useState<string[]>([]);
  const [loadState, setLoadState] = useState<{
    key: string;
    error: string | null;
    warnings: string[];
  } | null>(null);

  const [activeTab, setActiveTab] = useState<EditorToolTab>(initialToolTab);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [editingFilename, setEditingFilename] = useState(false);

  const [confirmDeleteUids, setConfirmDeleteUids] = useState<string[] | null>(
    null
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [setAsActivePrintSource, setSetAsActivePrintSource] = useState(
    orderContext?.actorRole === "OWNER" || orderContext?.actorRole === "ADMIN"
  );

  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const [printReadyResult, setPrintReadyResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    totalPages: number;
    copies: number;
    blobUrl: string;
  } | null>(null);

  const canvasViewportRef = useRef<HTMLDivElement | null>(null);

  const initKey = `${documentId}:${initialBytes.byteLength}:${initialFileName}`;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const inspected = await inspectPdfSource({
          sourceId: `src_${documentId}`,
          fileName: initialFileName,
          bytes: initialBytes,
        });
        if (cancelled) return;

        let initialPages = inspected.pages;
        if (
          initialPrintConfig?.pageSelection === "CUSTOM" &&
          initialPrintConfig.customPageRange
        ) {
          const applied = applyPrintSelectionRule(
            initialPages,
            "custom",
            initialPrintConfig.customPageRange
          );
          if (applied.ok) {
            initialPages = applied.pages;
          }
        }

        const initialSnap: EditorSnapshot = {
          pages: initialPages,
          pageNumbering: { ...DEFAULT_PAGE_NUMBER_CONFIG },
          watermark: { ...DEFAULT_WATERMARK_CONFIG },
          currentFilename: initialFileName,
          lastOperationLabel: "Opened document",
        };

        setSourceDocs({ [inspected.sourceDoc.sourceId]: inspected.sourceDoc });
        setHistory(createEditorHistory(initialSnap));
        setOperations([
          {
            operationId: `op_init_${Date.now()}`,
            operationType: "INIT",
            pageNumbers: initialPages.map((_, i) => i + 1),
            createdAt: new Date().toISOString(),
          },
        ]);
        setFocusedUid(initialPages[0]?.uid || null);
        setHighlightedUids(initialPages[0] ? [initialPages[0].uid] : []);
        setLoadState({
          key: initKey,
          error: null,
          warnings: inspected.sourceDoc.warnings || [],
        });
      } catch (err) {
        if (cancelled) return;
        setLoadState({
          key: initKey,
          error:
            err instanceof Error ? err.message : "Failed to load PDF document.",
          warnings: [],
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    documentId,
    initialFileName,
    initialBytes,
    initKey,
    initialPrintConfig?.pageSelection,
    initialPrintConfig?.customPageRange,
  ]);

  const loadingDoc = !loadState || loadState.key !== initKey;
  const loadError = loadState?.key === initKey ? loadState.error : null;
  const docWarnings = loadState?.key === initKey ? loadState.warnings : [];

  const present = history?.present || null;
  const pages = useMemo(() => present?.pages || [], [present]);
  const configuredCopies = Math.max(
    1,
    orderContext?.order.printSettings?.copies || initialPrintConfig?.copies || 1
  );

  const showToast = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setToast({ type, message });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    return () => {
      if (printReadyResult?.blobUrl) {
        URL.revokeObjectURL(printReadyResult.blobUrl);
      }
    };
  }, [printReadyResult]);

  const focusedIndex = useMemo(() => {
    if (!focusedUid || pages.length === 0) return 0;
    const idx = pages.findIndex((p) => p.uid === focusedUid);
    return idx >= 0 ? idx : 0;
  }, [focusedUid, pages]);

  const focusedPage = pages[focusedIndex] || pages[0] || null;
  const selectionSummary = useMemo(
    () => pagesSelectionToPrintRange(pages),
    [pages]
  );

  const commitSnapshot = useCallback(
    (
      nextSnap: EditorSnapshot,
      opType: EditorOperationRecord["operationType"],
      affectedPages: number[] = []
    ) => {
      const opRecord: Omit<EditorOperationRecord, "operationId" | "createdAt"> = {
        operationType: opType,
        pageNumbers: affectedPages,
        operationData: { label: nextSnap.lastOperationLabel },
      };
      setHistory((prev) =>
        prev ? pushEditorSnapshot(prev, nextSnap, opRecord) : prev
      );
      setOperations((prev) => [
        ...prev,
        {
          operationId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ...opRecord,
          createdAt: new Date().toISOString(),
        },
      ]);
      setPrintReadyResult(null);
    },
    []
  );

  const targetActionUids = useMemo(() => {
    const validSet = new Set(pages.map((p) => p.uid));
    const highlighted = highlightedUids.filter((id) => validSet.has(id));
    if (highlighted.length > 0) return highlighted;
    return focusedPage ? [focusedPage.uid] : [];
  }, [highlightedUids, focusedPage, pages]);

  const handleRotate = useCallback(
    (delta: 90 | -90 | 180, explicitUids?: string[]) => {
      if (!present) return;
      const targets = explicitUids?.length ? explicitUids : targetActionUids;
      if (targets.length === 0) return;

      const rotatedPages = rotatePagesInList(present.pages, targets, delta);
      const affectedNums = present.pages
        .map((p, i) => (targets.includes(p.uid) ? i + 1 : -1))
        .filter((n) => n > 0);
      const label =
        targets.length > 1
          ? `Rotated ${targets.length} pages by ${delta}°`
          : `Rotated page ${affectedNums[0] || ""} by ${delta}°`;

      commitSnapshot(
        {
          ...present,
          pages: rotatedPages,
          lastOperationLabel: label,
        },
        "ROTATE",
        affectedNums
      );
    },
    [present, targetActionUids, commitSnapshot]
  );

  const executeDeletePages = useCallback(
    (uidsToDelete: string[]) => {
      if (!present) return;
      if (present.pages.length - uidsToDelete.length < 1) {
        showToast(
          "error",
          "Cannot delete all pages. Document must contain at least 1 page."
        );
        setConfirmDeleteUids(null);
        return;
      }

      const affectedNums = present.pages
        .map((p, i) => (uidsToDelete.includes(p.uid) ? i + 1 : -1))
        .filter((n) => n > 0);

      const remaining = deletePagesFromList(present.pages, uidsToDelete);
      commitSnapshot(
        {
          ...present,
          pages: remaining,
          lastOperationLabel: `Deleted ${uidsToDelete.length} page(s)`,
        },
        "DELETE",
        affectedNums
      );

      if (focusedUid && uidsToDelete.includes(focusedUid)) {
        const nextFocus = remaining[Math.min(focusedIndex, remaining.length - 1)];
        setFocusedUid(nextFocus?.uid || null);
      }
      setHighlightedUids((prev) =>
        prev.filter((id) => !uidsToDelete.includes(id))
      );
      setConfirmDeleteUids(null);
    },
    [present, showToast, commitSnapshot, focusedUid, focusedIndex]
  );

  const handleRequestDelete = useCallback(
    (uids?: string[]) => {
      if (!present) return;
      const targets = uids?.length ? uids : targetActionUids;
      if (targets.length === 0) return;
      if (present.pages.length - targets.length < 1) {
        showToast(
          "error",
          "Document must contain at least 1 page. Cannot delete every page."
        );
        return;
      }
      setConfirmDeleteUids(targets);
    },
    [present, targetActionUids, showToast]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => (prev ? undoEditorHistory(prev) : prev));
    setPrintReadyResult(null);
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => (prev ? redoEditorHistory(prev) : prev));
    setPrintReadyResult(null);
  }, []);

  const handleConfirmReset = useCallback(() => {
    setHistory((prev) => (prev ? resetEditorHistory(prev) : prev));
    setConfirmResetOpen(false);
    setPrintReadyResult(null);
    showToast("info", "All edits reset to original document.");
  }, [showToast]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!present) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const multi = highlightedUids.length > 1 ? highlightedUids : undefined;
    const reordered = reorderPagesByIds(
      present.pages,
      String(active.id),
      String(over.id),
      multi
    );

    commitSnapshot(
      {
        ...present,
        pages: reordered,
        lastOperationLabel: multi
          ? `Moved ${multi.length} pages`
          : "Reordered page",
      },
      "REORDER",
      []
    );
  };

  const handleClickThumbnail = (page: EditorPageItem, idx: number, e: React.MouseEvent) => {
    setFocusedUid(page.uid);

    if (e.shiftKey && focusedUid) {
      const anchorIdx = pages.findIndex((p) => p.uid === focusedUid);
      if (anchorIdx >= 0) {
        const lo = Math.min(anchorIdx, idx);
        const hi = Math.max(anchorIdx, idx);
        setHighlightedUids(pages.slice(lo, hi + 1).map((p) => p.uid));
        return;
      }
    }

    if (e.ctrlKey || e.metaKey) {
      setHighlightedUids((prev) =>
        prev.includes(page.uid)
          ? prev.filter((id) => id !== page.uid)
          : [...prev, page.uid]
      );
      return;
    }

    setHighlightedUids([page.uid]);
  };

  const handleTogglePrintSelect = (uid: string) => {
    if (!present) return;
    const nextPages = present.pages.map((p) =>
      p.uid === uid ? { ...p, selectedForPrint: !p.selectedForPrint } : p
    );
    commitSnapshot(
      {
        ...present,
        pages: nextPages,
        lastOperationLabel: "Updated print selection",
      },
      "SELECT_PRINT"
    );
  };

  const handleApplyPrintSelectionRule = (
    rule: PrintSelectionRule,
    customRange?: string
  ): { ok: true } | { ok: false; error: string } => {
    if (!present) return { ok: false, error: "Document still loading." };
    const result = applyPrintSelectionRule(present.pages, rule, customRange);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    commitSnapshot(
      {
        ...present,
        pages: result.pages,
        lastOperationLabel: `Print selection (${rule})`,
      },
      "SELECT_PRINT"
    );
    return { ok: true };
  };

  const handleFitToScreen = useCallback(() => {
    if (!focusedPage || !canvasViewportRef.current) {
      setZoomPercent(100);
      return;
    }
    const vw = canvasViewportRef.current.clientWidth - 48;
    const vh = canvasViewportRef.current.clientHeight - 48;
    const { width, height } =
      getEffectivePageRotation(focusedPage) % 180 === 90
        ? { width: focusedPage.baseHeight, height: focusedPage.baseWidth }
        : { width: focusedPage.baseWidth, height: focusedPage.baseHeight };

    const baseDisplayWidth = Math.min(680, Math.max(320, width));
    const baseDisplayHeight = (baseDisplayWidth * height) / Math.max(1, width);

    const wRatio = vw / Math.max(1, baseDisplayWidth);
    const hRatio = vh / Math.max(1, baseDisplayHeight);
    const idealZoom = Math.max(
      50,
      Math.min(200, Math.round(Math.min(wRatio, hRatio) * 100))
    );
    setZoomPercent(idealZoom);
  }, [focusedPage]);

  const buildCurrentEditedPdf = useCallback(
    async (onlySelectedPages = false) => {
      if (!present) {
        throw new Error("Editor document is still loading.");
      }
      return exportEditedPdf({
        sourceDocs,
        pages: present.pages,
        pageNumbering: present.pageNumbering,
        watermark: present.watermark,
        onlySelectedPages,
        title: present.currentFilename,
      });
    },
    [present, sourceDocs]
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!present || readOnlyWarning) {
      if (readOnlyWarning) showToast("error", readOnlyWarning);
      return false;
    }

    setSaving(true);
    try {
      const exported = await buildCurrentEditedPdf(false);
      const summary = pagesSelectionToPrintRange(present.pages);
      const opsLabel = operations
        .slice(-4)
        .filter((o) => o.operationType !== "INIT")
        .map((o) => o.operationType.toLowerCase())
        .join(", ");

      if (orderContext) {
        const res = await saveEditedPdfToOrderClient({
          order: orderContext.order,
          pdfBytes: exported.pdfBytes,
          fileName: present.currentFilename,
          trackingToken: orderContext.trackingToken,
          actorRole: orderContext.actorRole,
          allowCustomerPostAcceptEdits:
            orderContext.allowCustomerPostAcceptEdits,
          pageSelection: summary.pageSelection,
          customPageRange: summary.customPageRange,
          selectedPageCount: summary.selectedCount,
          setAsActivePrintSource,
          operationsSummary: opsLabel || "Edited in Document Editor",
          existingVersions: orderContext.fileVersions,
        });
        orderContext.onOrderSaved?.(res);
        showToast(
          "success",
          `Saved ${res.fileVersion.label} (${exported.pageCount} pages) to order. Original file preserved.`
        );
        return true;
      } else {
        await saveEditorDraftToIDB({
          documentId,
          uploadId: draftUploadId,
          originalFilename: initialFileName,
          currentFilename: present.currentFilename,
          originalBytes: toExactArrayBuffer(initialBytes),
          editedBytes: toExactArrayBuffer(exported.pdfBytes),
          pageCount: exported.pageCount,
          pageSelection: summary.pageSelection,
          customPageRange: summary.customPageRange,
          selectedPageCount: summary.selectedCount,
          snapshot: present,
          operations,
          returnUrl,
        });

        await onSaveDraft?.({
          documentId,
          uploadId: draftUploadId,
          pdfBytes: exported.pdfBytes,
          fileName: present.currentFilename,
          pageCount: exported.pageCount,
          pageSelection: summary.pageSelection,
          customPageRange: summary.customPageRange,
          selectedPageCount: summary.selectedCount,
          snapshot: present,
          operations,
        });

        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("printflow:editor-draft-saved", {
              detail: { documentId },
            })
          );
        }
        showToast(
          "success",
          `Saved edited PDF (${exported.pageCount} pages, ${summary.selectedCount} selected to print).`
        );
        return true;
      }
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to save edited PDF."
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, [
    present,
    readOnlyWarning,
    buildCurrentEditedPdf,
    operations,
    orderContext,
    setAsActivePrintSource,
    documentId,
    draftUploadId,
    initialFileName,
    initialBytes,
    returnUrl,
    onSaveDraft,
    showToast,
  ]);

  const handleSaveAndAccept = useCallback(async () => {
    if (!orderContext?.onAcceptOrderAndPrint) return;
    const ok = await handleSave();
    if (!ok) return;
    await orderContext.onAcceptOrderAndPrint(orderContext.order.id);
    onClose?.();
  }, [orderContext, handleSave, onClose]);

  const handleSaveAndOpenPrint = useCallback(async () => {
    if (!orderContext?.onOpenPrintModal) return;
    const ok = await handleSave();
    if (!ok) return;
    await orderContext.onOpenPrintModal(orderContext.order.id);
    onClose?.();
  }, [orderContext, handleSave, onClose]);

  const handleDownloadPdf = useCallback(
    async (onlySelected = false) => {
      if (!present) return;
      setDownloading(true);
      try {
        const exported = await buildCurrentEditedPdf(onlySelected);
        const base =
          present.currentFilename.replace(/\.pdf$/i, "") || "document";
        const suffix = onlySelected ? "_selected.pdf" : "_edited.pdf";
        triggerBytesDownload(exported.pdfBytes, `${base}${suffix}`);
        showToast(
          "success",
          `Downloaded ${base}${suffix} (${exported.pageCount} pages).`
        );
      } catch (err) {
        showToast(
          "error",
          err instanceof Error ? err.message : "Failed to export PDF."
        );
      } finally {
        setDownloading(false);
      }
    },
    [present, buildCurrentEditedPdf, showToast]
  );

  const handlePrepareSmartPrint = useCallback(async () => {
    if (!present) return;
    if (selectionSummary.selectedCount === 0) {
      showToast(
        "error",
        "Select at least one page for printing before preparing Smart Print PDF."
      );
      return;
    }

    setPreparingPrint(true);
    try {
      const exported = await buildCurrentEditedPdf(false);
      const copies = configuredCopies;

      // Passes orientation: "AUTO" because rotations have already been baked into exported PDF
      const smartResult = await buildPrintReadyPdf(
        [
          {
            fileName: present.currentFilename,
            mimeType: "application/pdf",
            bytes: exported.pdfBytes,
          },
        ],
        {
          orderNumber: orderContext?.order.orderNumber || "DRAFT",
          pageSelection: selectionSummary.pageSelection,
          customPageRange: selectionSummary.customPageRange,
          orientation: "AUTO",
          copies,
        }
      );

      const blob = new Blob([toExactArrayBuffer(smartResult.pdfBytes)], {
        type: "application/pdf",
      });
      const blobUrl = URL.createObjectURL(blob);
      const base =
        present.currentFilename.replace(/\.pdf$/i, "") || "document";
      const fileName = `${base}_PRINT_READY.pdf`;

      setPrintReadyResult((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return {
          bytes: smartResult.pdfBytes,
          fileName,
          totalPages: smartResult.totalOutputPages,
          copies: smartResult.copies,
          blobUrl,
        };
      });

      showToast(
        "success",
        `Print-Ready PDF prepared: ${smartResult.totalOutputPages} output pages (${copies} copy/copies).`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "Failed to prepare Smart Print output."
      );
    } finally {
      setPreparingPrint(false);
    }
  }, [
    present,
    selectionSummary,
    buildCurrentEditedPdf,
    orderContext,
    configuredCopies,
    showToast,
  ]);

  const handleApplyMergedToEditor = async (
    mergedBytes: Uint8Array,
    mergedFilename: string
  ) => {
    if (!present) return;
    const newSourceId = `src_merge_${Date.now()}`;
    const inspected = await inspectPdfSource({
      sourceId: newSourceId,
      fileName: mergedFilename,
      bytes: mergedBytes,
    });
    setSourceDocs((prev) => ({
      ...prev,
      [inspected.sourceDoc.sourceId]: inspected.sourceDoc,
    }));
    commitSnapshot(
      {
        ...present,
        pages: inspected.pages,
        currentFilename: mergedFilename,
        lastOperationLabel: `Merged ${inspected.pages.length} pages`,
      },
      "MERGE",
      inspected.pages.map((_, i) => i + 1)
    );
    setFocusedUid(inspected.pages[0]?.uid || null);
    setHighlightedUids(inspected.pages[0] ? [inspected.pages[0].uid] : []);
    showToast(
      "success",
      `Loaded merged PDF (${inspected.pages.length} pages) into editor.`
    );
  };

  // Global keyboard shortcuts (ignores focused inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
        return;
      }
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        if (present) {
          setHighlightedUids(present.pages.map((p) => p.uid));
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleRequestDelete();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [present, handleUndo, handleRedo, handleSave, handleRequestDelete]);

  if (loadingDoc) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[420px] bg-slate-50 text-slate-600 p-8">
        <Loader2 size={32} className="animate-spin text-rose-600 mb-3" />
        <p className="text-sm font-bold text-slate-800">
          Loading PDF into Advanced Document Editor...
        </p>
        <p className="text-xs text-slate-500 mt-1">{initialFileName}</p>
      </div>
    );
  }

  if (loadError || !present) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[420px] bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-6 shadow-sm text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Cannot Open PDF in Editor
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            {loadError || "Unknown PDF parsing error."}
          </p>
          <p className="text-[11px] text-slate-500">
            Your original uploaded document has not been modified. You can go
            back or upload an unlocked, valid PDF file.
          </p>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Close Editor
            </button>
          )}
        </div>
      </div>
    );
  }

  const canUndo = Boolean(history && history.past.length > 0);
  const canRedo = Boolean(history && history.future.length > 0);
  const canvasBaseWidth = focusedPage
    ? Math.min(
        680,
        Math.max(
          340,
          (getEffectivePageRotation(focusedPage) % 180 === 90
            ? focusedPage.baseHeight
            : focusedPage.baseWidth)
        )
      )
    : 560;
  const zoomedWidth = Math.round((canvasBaseWidth * zoomPercent) / 100);

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-100 text-slate-900">
      {/* ─── TOP TOOLBAR ─── */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 lg:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Close editor"
            >
              <X size={16} />
            </button>
          ) : returnUrl ? (
            <a
              href={returnUrl}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </a>
          ) : null}

          <div className="min-w-0">
            {editingFilename ? (
              <input
                type="text"
                autoFocus
                value={present.currentFilename}
                onChange={(e) => {
                  const val = e.target.value;
                  setHistory((prev) =>
                    prev
                      ? {
                          ...prev,
                          present: { ...prev.present, currentFilename: val },
                        }
                      : prev
                  );
                }}
                onBlur={() => setEditingFilename(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setEditingFilename(false);
                }}
                className="px-2 py-1 text-sm font-bold border border-rose-400 rounded-lg bg-white text-slate-900 focus:outline-none"
              />
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  onClick={() => setEditingFilename(true)}
                  title="Click to rename output file"
                  className="text-sm font-bold text-slate-900 truncate max-w-[200px] sm:max-w-[280px] cursor-text hover:text-rose-600"
                >
                  {present.currentFilename}
                </h2>
                <span className="shrink-0 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                  {pages.length} page{pages.length === 1 ? "" : "s"}
                </span>
                <span className="hidden sm:inline-flex shrink-0 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                  {selectionSummary.selectedCount} selected
                </span>
              </div>
            )}
            <p className="text-[11px] text-slate-500 truncate">
              {present.lastOperationLabel} · Original {initialFileName} preserved
            </p>
          </div>
        </div>

        {/* History + Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
            >
              <Undo2 size={14} />
              <span className="hidden md:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
            >
              <Redo2 size={14} />
              <span className="hidden md:inline">Redo</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              disabled={!canUndo && !canRedo}
              title="Reset all changes"
              className="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-red-600 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={13} />
              <span className="hidden lg:inline">Reset</span>
            </button>
          </div>

          {orderContext && (
            <label
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
              title="Promote saved version as active print file"
            >
              <input
                type="checkbox"
                checked={setAsActivePrintSource}
                onChange={(e) => setSetAsActivePrintSource(e.target.checked)}
                className="accent-rose-600"
              />
              <span>Active Print File</span>
            </label>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || Boolean(readOnlyWarning)}
            title="Save Changes (Ctrl+S)"
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Save size={14} />
            )}
            <span>Save Changes</span>
          </button>

          {orderContext &&
            !readOnlyWarning &&
            (orderContext.actorRole === "OWNER" ||
              orderContext.actorRole === "ADMIN") &&
            ["SUBMITTED", "ORDER_RECEIVED", "PAYMENT_PENDING", "CUSTOMER_RESPONDED"].includes(
              orderContext.order.status
            ) &&
            orderContext.onAcceptOrderAndPrint && (
              <button
                type="button"
                onClick={() => void handleSaveAndAccept()}
                disabled={saving}
                title="Save edited PDF, accept order, and open Print controls"
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <CheckCircle2 size={14} />
                <span>Save &amp; Accept</span>
              </button>
            )}

          {orderContext &&
            !readOnlyWarning &&
            (orderContext.actorRole === "OWNER" ||
              orderContext.actorRole === "ADMIN") &&
            orderContext.order.status === "ACCEPTED" &&
            orderContext.onOpenPrintModal && (
              <button
                type="button"
                onClick={() => void handleSaveAndOpenPrint()}
                disabled={saving}
                title="Save edited PDF and start printing order"
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer size={14} />
                <span>Save &amp; Print</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => handleDownloadPdf(false)}
            disabled={downloading}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {downloading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            <span className="hidden sm:inline">Download PDF</span>
          </button>

          <button
            type="button"
            onClick={handlePrepareSmartPrint}
            disabled={preparingPrint || selectionSummary.selectedCount === 0}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            {preparingPrint ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Printer size={14} />
            )}
            <span>Prepare Print-Ready PDF</span>
          </button>

          {fullPageHref && (
            <a
              href={fullPageHref}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
              title="Open dedicated full-page editor"
            >
              <ExternalLink size={14} />
            </a>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            title={drawerOpen ? "Hide tool panel" : "Show tool panel"}
          >
            {drawerOpen ? (
              <PanelRightClose size={15} />
            ) : (
              <PanelRightOpen size={15} />
            )}
          </button>
        </div>
      </header>

      {/* Banners / Warnings / Smart Print Output */}
      {(readOnlyWarning || docWarnings.length > 0 || toast || printReadyResult) && (
        <div className="shrink-0 space-y-1.5 px-3 lg:px-4 pt-2 bg-slate-100">
          {readOnlyWarning && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-600 shrink-0" />
              <span>{readOnlyWarning}</span>
            </div>
          )}

          {docWarnings.map((warn, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-center gap-2"
            >
              <AlertTriangle size={14} className="text-amber-600 shrink-0" />
              <span>{warn}</span>
            </div>
          ))}

          {toast && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                toast.type === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : toast.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.type === "success" ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                ) : toast.type === "error" ? (
                  <AlertTriangle size={14} className="text-red-600 shrink-0" />
                ) : (
                  <Check size={14} className="text-slate-500 shrink-0" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {printReadyResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-emerald-900">
                <Printer size={15} className="text-emerald-700 shrink-0" />
                <span>
                  <strong>Smart Print Ready:</strong>{" "}
                  {printReadyResult.fileName} · {printReadyResult.totalPages}{" "}
                  output pages ({printReadyResult.copies} copy/copies) ·{" "}
                  {formatFileSize(printReadyResult.bytes.byteLength)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openPrintReadyPdfTab(printReadyResult.blobUrl)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-[11px] font-bold cursor-pointer"
                >
                  Open Print Tab
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerBytesDownload(
                      printReadyResult.bytes,
                      printReadyResult.fileName
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download size={12} />
                  <span>Download Print PDF</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── THREE-COLUMN WORKSPACE ─── */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT SIDEBAR: PAGE THUMBNAILS */}
        <aside className="w-full lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col max-h-56 lg:max-h-none min-h-0">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-800">
                Pages ({pages.length})
              </p>
              <p className="text-[11px] text-slate-500">
                {highlightedUids.length > 1
                  ? `${highlightedUids.length} highlighted · Shift/Ctrl click`
                  : `${selectionSummary.selectedCount} checked for print`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleRotate(90)}
                title="Rotate selected page(s) 90° CW"
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                <RotateCw size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleRequestDelete()}
                disabled={pages.length <= 1}
                title="Delete selected page(s)"
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 text-slate-600 hover:text-red-600 disabled:opacity-35 cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={pages.map((p) => p.uid)}
                strategy={verticalListSortingStrategy}
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-2">
                  {pages.map((page, idx) => (
                    <SortableThumbnailCard
                      key={page.uid}
                      page={page}
                      index={idx}
                      totalPages={pages.length}
                      sourceDoc={sourceDocs[page.sourceId]}
                      isFocused={focusedPage?.uid === page.uid}
                      isHighlighted={highlightedUids.includes(page.uid)}
                      onClickThumb={(e) => handleClickThumbnail(page, idx, e)}
                      onTogglePrintSelect={() =>
                        handleTogglePrintSelect(page.uid)
                      }
                      onRotateCw={() => handleRotate(90, [page.uid])}
                      onRequestDelete={() => handleRequestDelete([page.uid])}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </div>
        </aside>

        {/* CENTER: MAIN DOCUMENT PREVIEW CANVAS */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-100">
          {/* Canvas Control Bar */}
          <div className="shrink-0 bg-white/90 backdrop-blur-xs border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const prev = Math.max(0, focusedIndex - 1);
                  if (pages[prev]) {
                    setFocusedUid(pages[prev].uid);
                    setHighlightedUids([pages[prev].uid]);
                  }
                }}
                disabled={focusedIndex <= 0}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-xs font-bold text-slate-700 px-1.5">
                Page {focusedIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(pages.length - 1, focusedIndex + 1);
                  if (pages[next]) {
                    setFocusedUid(pages[next].uid);
                    setHighlightedUids([pages[next].uid]);
                  }
                }}
                disabled={focusedIndex >= pages.length - 1}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                title="Next page"
              >
                <ChevronRight size={15} />
              </button>

              {focusedPage && (
                <span className="hidden sm:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 ml-1">
                  Rotation: {getEffectivePageRotation(focusedPage)}°
                </span>
              )}
            </div>

            {/* Rotate Actions */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleRotate(-90)}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                title="Rotate 90° counterclockwise"
              >
                <RotateCcw size={13} />
                <span className="hidden md:inline">-90°</span>
              </button>
              <button
                type="button"
                onClick={() => handleRotate(90)}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                title="Rotate 90° clockwise"
              >
                <RotateCw size={13} />
                <span className="hidden md:inline">+90°</span>
              </button>
              <button
                type="button"
                onClick={() => handleRotate(180)}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                title="Rotate 180°"
              >
                <FlipHorizontal2 size={13} />
                <span className="hidden md:inline">180°</span>
              </button>

              {focusedPage && (
                <button
                  type="button"
                  onClick={() => handleTogglePrintSelect(focusedPage.uid)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ml-1 ${
                    focusedPage.selectedForPrint
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  <CheckSquare size={13} />
                  <span>
                    {focusedPage.selectedForPrint ? "Include Page" : "Skipped"}
                  </span>
                </button>
              )}
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(50, z - 15))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="text-xs font-bold text-slate-700 w-11 text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(220, z + 15))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                onClick={handleFitToScreen}
                className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                title="Fit page to screen"
              >
                <Maximize2 size={13} />
                <span className="hidden sm:inline">Fit</span>
              </button>
            </div>
          </div>

          {/* Scrollable Preview Surface */}
          <div
            ref={canvasViewportRef}
            className="flex-1 overflow-auto p-4 sm:p-6 flex items-start justify-center"
          >
            {focusedPage && (
              <div className="rounded-xl shadow-lg border border-slate-300/80 bg-white overflow-hidden">
                <PdfPageCanvas
                  sourceDoc={sourceDocs[focusedPage.sourceId]}
                  page={focusedPage}
                  pageIndexZeroBased={focusedIndex}
                  totalPages={pages.length}
                  variant="canvas"
                  scale={zoomPercent / 100}
                  targetWidth={zoomedWidth}
                  pageNumbering={present.pageNumbering}
                  watermark={present.watermark}
                />
              </div>
            )}
          </div>
        </main>

        {/* RIGHT SIDEBAR: TOOL PANELS */}
        {drawerOpen && (
          <aside className="w-full lg:w-80 shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-96 lg:max-h-none min-h-0">
            <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50/60 shrink-0">
              {[
                { id: "selection" as const, icon: CheckSquare, label: "Select" },
                { id: "merge" as const, icon: Layers, label: "Merge" },
                { id: "split" as const, icon: Scissors, label: "Split" },
                { id: "numbers" as const, icon: Hash, label: "Pages" },
                { id: "watermark" as const, icon: Stamp, label: "Mark" },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-2.5 px-1 flex flex-col items-center gap-0.5 text-[10px] font-bold border-b-2 transition-colors cursor-pointer ${
                      active
                        ? "border-rose-600 text-rose-600 bg-white"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon size={14} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">
              {activeTab === "selection" && (
                <PrintSelectionPanel
                  pages={pages}
                  copies={
                    orderContext?.order.printSettings?.copies ||
                    initialPrintConfig?.copies ||
                    1
                  }
                  onApplyRule={handleApplyPrintSelectionRule}
                  onExportSelectedOnly={() => handleDownloadPdf(true)}
                />
              )}

              {activeTab === "merge" && (
                <MergePdfsPanel
                  currentFilename={present.currentFilename}
                  currentPages={pages}
                  sourceDocs={sourceDocs}
                  pageNumbering={present.pageNumbering}
                  watermark={present.watermark}
                  onApplyMergedToEditor={handleApplyMergedToEditor}
                  canAttachToOrder={Boolean(orderContext)}
                  onAttachMergedToOrder={
                    orderContext
                      ? async (mergedBytes, mergedFilename) => {
                          const res = await saveEditedPdfToOrderClient({
                            order: orderContext.order,
                            pdfBytes: mergedBytes,
                            fileName: mergedFilename,
                            trackingToken: orderContext.trackingToken,
                            actorRole: orderContext.actorRole,
                            allowCustomerPostAcceptEdits:
                              orderContext.allowCustomerPostAcceptEdits,
                            pageSelection: "ALL",
                            setAsActivePrintSource,
                            operationsSummary: "Merged PDF attached",
                            existingVersions: orderContext.fileVersions,
                          });
                          orderContext.onOrderSaved?.(res);
                          showToast(
                            "success",
                            `Merged PDF attached as ${res.fileVersion.label}.`
                          );
                        }
                      : undefined
                  }
                />
              )}

              {activeTab === "split" && (
                <SplitPdfPanel
                  currentFilename={present.currentFilename}
                  pages={pages}
                  sourceDocs={sourceDocs}
                  pageNumbering={present.pageNumbering}
                  watermark={present.watermark}
                />
              )}

              {activeTab === "numbers" && (
                <PageNumbersPanel
                  config={present.pageNumbering}
                  selectedCount={selectionSummary.selectedCount}
                  totalCount={pages.length}
                  onUpdate={(next) =>
                    commitSnapshot(
                      {
                        ...present,
                        pageNumbering: next,
                        lastOperationLabel: next.enabled
                          ? `Page numbers (${next.position})`
                          : "Disabled page numbers",
                      },
                      "PAGE_NUMBERS"
                    )
                  }
                />
              )}

              {activeTab === "watermark" && (
                <WatermarkPanel
                  config={present.watermark}
                  selectedCount={selectionSummary.selectedCount}
                  totalCount={pages.length}
                  onUpdate={(next) =>
                    commitSnapshot(
                      {
                        ...present,
                        watermark: next,
                        lastOperationLabel: next.enabled
                          ? `Watermark "${next.text || "Custom"}"`
                          : "Removed watermark",
                      },
                      "WATERMARK"
                    )
                  }
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      {confirmDeleteUids && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-white border border-slate-200 p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Delete {confirmDeleteUids.length} Page
              {confirmDeleteUids.length === 1 ? "" : "s"}?
            </h3>
            <p className="text-xs text-slate-600">
              This removes the selected page(s) from your edited output. The
              original uploaded PDF remains intact and you can undo anytime.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteUids(null)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeDeletePages(confirmDeleteUids)}
                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Delete Pages
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Dialog */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-white border border-slate-200 p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Reset All Edits?
            </h3>
            <p className="text-xs text-slate-600">
              All page rotations, deletions, reorders, page numbers, and
              watermarks will revert to the original loaded PDF.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Reset Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
