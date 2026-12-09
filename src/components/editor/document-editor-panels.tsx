"use client";

import React, { useId, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  Archive,
  Check,
  CheckSquare,
  Download,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  GripVertical,
  Hash,
  Layers,
  Loader2,
  Scissors,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
} from "lucide-react";
import {
  pagesSelectionToPrintRange,
  type EditorPageItem,
  type EditorSourceDoc,
  type PageNumberConfig,
  type PageNumberFormat,
  type PageNumberPosition,
  type PrintSelectionRule,
  type WatermarkConfig,
  type WatermarkPosition,
} from "@/lib/pdf-editor-model";
import {
  MAX_MERGE_FILES,
  createSplitZipWithFflate,
  exportEditedPdf,
  inspectPdfSource,
  mergePdfDocuments,
  splitEditedPdf,
  type SplitMode,
  type SplitPdfOutputFile,
} from "@/lib/pdf-editor-processor";
import { triggerBytesDownload } from "@/lib/editor-client";
import { formatFileSize } from "@/lib/utils";
import { PdfPageCanvas } from "./pdf-page-canvas";

/* ─────────────────────────────────────────────
   1. MERGE PDFs PANEL
   ───────────────────────────────────────────── */

interface MergeQueueItem {
  id: string;
  fileName: string;
  bytes: Uint8Array;
  pageCount: number;
  warnings?: string[];
  isCurrentDoc?: boolean;
  previewPage?: EditorPageItem;
  previewSourceDoc?: EditorSourceDoc;
}

function SortableMergeRow({
  item,
  index,
  previewOpen,
  onTogglePreview,
  onRemove,
}: {
  item: MergeQueueItem;
  index: number;
  previewOpen: boolean;
  onTogglePreview: () => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs space-y-2"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="p-1 text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing"
          title="Drag to reorder"
        >
          <GripVertical size={14} />
        </button>
        <div className="w-5 h-5 rounded-full bg-rose-50 text-rose-600 text-[11px] font-bold flex items-center justify-center shrink-0">
          {index + 1}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold text-slate-800 truncate">
              {item.fileName}
            </p>
            {item.isCurrentDoc && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                Current
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {item.pageCount} page{item.pageCount === 1 ? "" : "s"} ·{" "}
            {formatFileSize(item.bytes.byteLength)}
          </p>
        </div>
        {item.previewPage && item.previewSourceDoc && (
          <button
            type="button"
            onClick={onTogglePreview}
            className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 px-1.5 py-1 rounded-md hover:bg-rose-50"
          >
            {previewOpen ? "Hide" : "Preview"}
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
          title="Remove from merge"
        >
          <Trash2 size={13} />
        </button>
      </div>

      {item.warnings && item.warnings.length > 0 && (
        <p className="text-[10px] text-amber-700 bg-amber-50 rounded-md px-2 py-1">
          {item.warnings[0]}
        </p>
      )}

      {previewOpen && item.previewPage && item.previewSourceDoc && (
        <div className="w-28 mx-auto rounded-lg border border-slate-200 overflow-hidden shadow-xs">
          <PdfPageCanvas
            sourceDoc={item.previewSourceDoc}
            page={item.previewPage}
            pageIndexZeroBased={0}
            totalPages={item.pageCount}
            variant="thumbnail"
          />
        </div>
      )}
    </div>
  );
}

export function MergePdfsPanel(props: {
  currentFilename: string;
  currentPages: EditorPageItem[];
  sourceDocs: Record<string, EditorSourceDoc>;
  pageNumbering: PageNumberConfig;
  watermark: WatermarkConfig;
  onApplyMergedToEditor: (
    mergedBytes: Uint8Array,
    mergedFilename: string
  ) => Promise<void>;
  onAttachMergedToOrder?: (
    mergedBytes: Uint8Array,
    mergedFilename: string
  ) => Promise<void>;
  canAttachToOrder?: boolean;
}) {
  const {
    currentFilename,
    currentPages,
    sourceDocs,
    pageNumbering,
    watermark,
    onApplyMergedToEditor,
    onAttachMergedToOrder,
    canAttachToOrder = false,
  } = props;

  const inputId = useId();
  const [queue, setQueue] = useState<MergeQueueItem[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [progressText, setProgressText] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [mergedOutput, setMergedOutput] = useState<{
    bytes: Uint8Array;
    fileName: string;
    totalPages: number;
    warnings: string[];
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  );

  const handleIncludeCurrent = async () => {
    setError(null);
    if (queue.some((item) => item.isCurrentDoc)) return;
    try {
      const exported = await exportEditedPdf({
        sourceDocs,
        pages: currentPages,
        pageNumbering,
        watermark,
      });
      const inspected = await inspectPdfSource({
        fileName: currentFilename,
        bytes: exported.pdfBytes,
      });
      setQueue((prev) => [
        {
          id: `merge_cur_${Date.now()}`,
          fileName: currentFilename,
          bytes: exported.pdfBytes,
          pageCount: inspected.sourceDoc.pageCount,
          warnings: inspected.sourceDoc.warnings,
          isCurrentDoc: true,
          previewPage: inspected.pages[0],
          previewSourceDoc: inspected.sourceDoc,
        },
        ...prev,
      ]);
      setMergedOutput(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to snapshot current PDF."
      );
    }
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setError(null);

    const nextItems: MergeQueueItem[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      if (queue.length + nextItems.length >= MAX_MERGE_FILES) {
        errors.push(`Merge limit is ${MAX_MERGE_FILES} documents.`);
        break;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const inspected = await inspectPdfSource({
          fileName: file.name,
          bytes,
        });
        nextItems.push({
          id: `merge_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          bytes,
          pageCount: inspected.sourceDoc.pageCount,
          warnings: inspected.sourceDoc.warnings,
          previewPage: inspected.pages[0],
          previewSourceDoc: inspected.sourceDoc,
        });
      } catch (err) {
        errors.push(
          err instanceof Error ? err.message : `Failed to load "${file.name}".`
        );
      }
    }

    e.target.value = "";
    if (nextItems.length > 0) {
      setQueue((prev) => [...prev, ...nextItems]);
      setMergedOutput(null);
    }
    if (errors.length > 0) {
      setError(errors.join(" "));
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setQueue((items) => {
      const oldIdx = items.findIndex((i) => i.id === active.id);
      const newIdx = items.findIndex((i) => i.id === over.id);
      if (oldIdx < 0 || newIdx < 0) return items;
      return arrayMove(items, oldIdx, newIdx);
    });
    setMergedOutput(null);
  };

  const runMerge = async (mode: "editor" | "preview" | "attach") => {
    if (queue.length < 2) {
      setError("Add at least 2 PDFs to the merge queue.");
      return;
    }
    setError(null);
    setMerging(true);
    try {
      const res = await mergePdfDocuments(
        queue.map((q) => ({ fileName: q.fileName, bytes: q.bytes })),
        (done, total, current) => {
          setProgressText(`Merging ${done}/${total}: ${current}`);
        }
      );
      const safeBase =
        currentFilename.replace(/\.pdf$/i, "") || "merged_document";
      const mergedName = `${safeBase}_merged.pdf`;

      setMergedOutput({
        bytes: res.pdfBytes,
        fileName: mergedName,
        totalPages: res.totalPages,
        warnings: res.warnings,
      });

      if (mode === "editor") {
        await onApplyMergedToEditor(res.pdfBytes, mergedName);
      } else if (mode === "attach" && onAttachMergedToOrder) {
        await onAttachMergedToOrder(res.pdfBytes, mergedName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to merge PDFs.");
    } finally {
      setMerging(false);
      setProgressText("");
    }
  };

  const totalQueuePages = queue.reduce((sum, item) => sum + item.pageCount, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl bg-rose-50/70 border border-rose-100 p-2.5 text-xs text-slate-700">
        <Layers size={15} className="text-rose-600 shrink-0 mt-0.5" />
        <p>
          Combine multiple PDFs into one document while keeping every page&apos;s
          size and rotation intact. Drag files to set exact print order.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleIncludeCurrent}
          disabled={queue.some((q) => q.isCurrentDoc)}
          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <FileCheck2 size={14} className="text-rose-600" />
          <span>+ Current PDF</span>
        </button>

        <label
          htmlFor={inputId}
          className="px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Upload size={14} />
          <span>Add PDFs</span>
          <input
            id={inputId}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={handlePickFiles}
          />
        </label>
      </div>

      {queue.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>
              {queue.length} document{queue.length === 1 ? "" : "s"} queued
            </span>
            <span>{totalQueuePages} total pages</span>
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={queue.map((q) => q.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {queue.map((item, idx) => (
                  <SortableMergeRow
                    key={item.id}
                    item={item}
                    index={idx}
                    previewOpen={previewId === item.id}
                    onTogglePreview={() =>
                      setPreviewId((cur) => (cur === item.id ? null : item.id))
                    }
                    onRemove={() => {
                      setQueue((prev) => prev.filter((q) => q.id !== item.id));
                      setMergedOutput(null);
                    }}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {merging && progressText && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin text-rose-600" />
          <span className="truncate">{progressText}</span>
        </div>
      )}

      <div className="space-y-2 pt-1">
        <button
          type="button"
          onClick={() => runMerge("editor")}
          disabled={merging || queue.length < 2}
          className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {merging ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <FilePlus2 size={14} />
          )}
          <span>Merge &amp; Load Into Editor</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => runMerge("preview")}
            disabled={merging || queue.length < 2}
            className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Build Preview Only
          </button>

          {canAttachToOrder && onAttachMergedToOrder && (
            <button
              type="button"
              onClick={() => runMerge("attach")}
              disabled={merging || queue.length < 2}
              className="py-2 px-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-45 text-xs font-semibold text-rose-700 cursor-pointer"
            >
              Merge &amp; Attach
            </button>
          )}
        </div>
      </div>

      {mergedOutput && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-emerald-900">
                Merged PDF Ready
              </p>
              <p className="text-[11px] text-emerald-700">
                {mergedOutput.fileName} · {mergedOutput.totalPages} pages ·{" "}
                {formatFileSize(mergedOutput.bytes.byteLength)}
              </p>
            </div>
            <Check size={16} className="text-emerald-600" />
          </div>
          {mergedOutput.warnings.length > 0 && (
            <p className="text-[11px] text-amber-800 bg-amber-100/70 rounded-lg px-2 py-1">
              {mergedOutput.warnings.join(" ")}
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              triggerBytesDownload(mergedOutput.bytes, mergedOutput.fileName)
            }
            className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download size={13} />
            <span>Download Merged PDF</span>
          </button>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   2. SPLIT PDF PANEL
   ───────────────────────────────────────────── */

export function SplitPdfPanel(props: {
  currentFilename: string;
  pages: EditorPageItem[];
  sourceDocs: Record<string, EditorSourceDoc>;
  pageNumbering: PageNumberConfig;
  watermark: WatermarkConfig;
}) {
  const { currentFilename, pages, sourceDocs, pageNumbering, watermark } = props;
  const [mode, setMode] = useState<SplitMode>("individual");
  const [rangeInput, setRangeInput] = useState("1-2");
  const [prefix, setPrefix] = useState(
    () => currentFilename.replace(/\.pdf$/i, "") || "document"
  );
  const [splitting, setSplitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<SplitPdfOutputFile[]>([]);

  const selectedPageNumbers = pages
    .map((p, idx) => (p.selectedForPrint ? idx + 1 : -1))
    .filter((n) => n > 0);

  const handleGenerateSplit = async () => {
    setError(null);
    setSplitting(true);
    try {
      const exported = await exportEditedPdf({
        sourceDocs,
        pages,
        pageNumbering,
        watermark,
      });

      const rangeSpecs =
        mode === "ranges"
          ? rangeInput
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;

      const result = await splitEditedPdf({
        basePdfBytes: exported.pdfBytes,
        baseFilename: `${prefix.trim() || "document"}.pdf`,
        mode,
        rangeSpecs,
        selectedPageNumbers,
      });
      setOutputs(result);
    } catch (err) {
      setOutputs([]);
      setError(err instanceof Error ? err.message : "Failed to split PDF.");
    } finally {
      setSplitting(false);
    }
  };

  const handleDownloadZip = () => {
    if (outputs.length === 0) return;
    const { zipBytes, zipFileName } = createSplitZipWithFflate(
      outputs,
      `${prefix.trim() || "document"}.pdf`
    );
    triggerBytesDownload(zipBytes, zipFileName, "application/zip");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-600">
        <Scissors size={14} className="text-rose-600 shrink-0 mt-0.5" />
        <p>
          Split your edited document ({pages.length} page
          {pages.length === 1 ? "" : "s"}) into individual files or custom page
          ranges, or download all parts as a ZIP archive.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Split Mode
        </label>
        <div className="grid grid-cols-1 gap-1.5">
          {[
            {
              id: "individual" as const,
              title: "Every Page Separately",
              desc: `Creates ${pages.length} single-page PDFs`,
            },
            {
              id: "ranges" as const,
              title: "Custom Page Ranges",
              desc: "e.g. 1-5, 6-10, 11-15",
            },
            {
              id: "selected" as const,
              title: "Selected Pages Only",
              desc: `${selectedPageNumbers.length} page(s) currently selected`,
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setMode(opt.id);
                setOutputs([]);
                setError(null);
              }}
              className={`text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
                mode === opt.id
                  ? "border-rose-500 bg-rose-50/70"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <p className="text-xs font-bold text-slate-800">{opt.title}</p>
              <p className="text-[11px] text-slate-500">{opt.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {mode === "ranges" && (
        <div className="space-y-1">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Comma-Separated Range Parts
          </label>
          <input
            type="text"
            value={rangeInput}
            onChange={(e) => setRangeInput(e.target.value)}
            placeholder="e.g. 1-5, 6-10, 11"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-rose-500"
          />
          <p className="text-[11px] text-slate-500">
            Valid range: 1 to {pages.length}. Separate output files with commas.
          </p>
        </div>
      )}

      <div className="space-y-1">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Output Filename Prefix
        </label>
        <input
          type="text"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          placeholder="document"
          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-rose-500"
        />
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleGenerateSplit}
        disabled={splitting || pages.length === 0}
        className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        {splitting ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <Scissors size={14} />
        )}
        <span>Generate Split Files</span>
      </button>

      {outputs.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">
              {outputs.length} Split File{outputs.length === 1 ? "" : "s"} Ready
            </span>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Archive size={12} />
              <span>Download ZIP</span>
            </button>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            {outputs.map((out) => (
              <div
                key={out.fileName}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {out.fileName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Pages {out.pageNumbers.join(", ")} ·{" "}
                    {formatFileSize(out.bytes.byteLength)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => triggerBytesDownload(out.bytes, out.fileName)}
                  className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Download size={12} />
                  <span>PDF</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   3. PAGE NUMBERS PANEL
   ───────────────────────────────────────────── */

const PAGE_NUM_POSITIONS: { id: PageNumberPosition; label: string }[] = [
  { id: "top-left", label: "Top Left" },
  { id: "top-center", label: "Top Center" },
  { id: "top-right", label: "Top Right" },
  { id: "bottom-left", label: "Bottom Left" },
  { id: "bottom-center", label: "Bottom Center" },
  { id: "bottom-right", label: "Bottom Right" },
];

export function PageNumbersPanel(props: {
  config: PageNumberConfig;
  selectedCount: number;
  totalCount: number;
  onUpdate: (next: PageNumberConfig) => void;
}) {
  const { config, selectedCount, totalCount, onUpdate } = props;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-3">
        <div className="flex items-center gap-2">
          <Hash size={15} className="text-rose-600" />
          <div>
            <p className="text-xs font-bold text-slate-800">Add Page Numbers</p>
            <p className="text-[11px] text-slate-500">
              Updates dynamically with page order
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          onClick={() => onUpdate({ ...config, enabled: !config.enabled })}
          className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
            config.enabled ? "bg-rose-600" : "bg-slate-300"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              config.enabled ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      <div className="space-y-2.5">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Position
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {PAGE_NUM_POSITIONS.map((pos) => (
              <button
                key={pos.id}
                type="button"
                onClick={() =>
                  onUpdate({ ...config, enabled: true, position: pos.id })
                }
                className={`py-2 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                  config.position === pos.id
                    ? "border-rose-500 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {pos.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Format
            </label>
            <select
              value={config.format}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  enabled: true,
                  format: e.target.value as PageNumberFormat,
                })
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
            >
              <option value="number">1, 2, 3</option>
              <option value="page_n">Page 1</option>
              <option value="n_of_total">1 / {totalCount}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Start Number
            </label>
            <input
              type="number"
              min={1}
              max={9999}
              value={config.startNumber}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  enabled: true,
                  startNumber: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Font Family
            </label>
            <select
              value={config.fontFamily}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  enabled: true,
                  fontFamily: e.target.value as PageNumberConfig["fontFamily"],
                })
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
            >
              <option value="Helvetica">Helvetica</option>
              <option value="TimesRoman">Times Roman</option>
              <option value="Courier">Courier</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Text Color
            </label>
            <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl border border-slate-200 bg-white">
              <input
                type="color"
                value={config.color}
                onChange={(e) =>
                  onUpdate({ ...config, enabled: true, color: e.target.value })
                }
                className="w-6 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
              />
              <span className="text-[11px] font-mono text-slate-600 uppercase">
                {config.color}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>Font Size</span>
              <span>{config.fontSize}pt</span>
            </label>
            <input
              type="range"
              min={8}
              max={24}
              value={config.fontSize}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  enabled: true,
                  fontSize: Number(e.target.value),
                })
              }
              className="w-full accent-rose-600"
            />
          </div>

          <div>
            <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
              <span>Margin</span>
              <span>{config.margin}pt</span>
            </label>
            <input
              type="range"
              min={10}
              max={64}
              value={config.margin}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  enabled: true,
                  margin: Number(e.target.value),
                })
              }
              className="w-full accent-rose-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Apply To
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onUpdate({ ...config, applyTo: "all" })}
              className={`py-2 px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                config.applyTo === "all"
                  ? "border-rose-500 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              All ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ ...config, applyTo: "selected" })}
              className={`py-2 px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                config.applyTo === "selected"
                  ? "border-rose-500 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              Selected ({selectedCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   4. WATERMARK PANEL
   ───────────────────────────────────────────── */

const WATERMARK_PRESETS = ["SAMPLE", "CONFIDENTIAL", "DRAFT", "PRINTFLOW"];

const WATERMARK_POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: "top-left", label: "Top Left" },
  { id: "top-center", label: "Top" },
  { id: "top-right", label: "Top Right" },
  { id: "center", label: "Center" },
  { id: "bottom-left", label: "Bot Left" },
  { id: "bottom-center", label: "Bottom" },
  { id: "bottom-right", label: "Bot Right" },
];

export function WatermarkPanel(props: {
  config: WatermarkConfig;
  selectedCount: number;
  totalCount: number;
  onUpdate: (next: WatermarkConfig) => void;
}) {
  const { config, selectedCount, totalCount, onUpdate } = props;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-3">
        <div className="flex items-center gap-2">
          <Stamp size={15} className="text-rose-600" />
          <div>
            <p className="text-xs font-bold text-slate-800">Text Watermark</p>
            <p className="text-[11px] text-slate-500">
              Clean vector overlay in exported PDF
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          onClick={() => onUpdate({ ...config, enabled: !config.enabled })}
          className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
            config.enabled ? "bg-rose-600" : "bg-slate-300"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              config.enabled ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Quick Presets
        </label>
        <div className="flex flex-wrap gap-1.5">
          {WATERMARK_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() =>
                onUpdate({ ...config, enabled: true, text: preset })
              }
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                config.text === preset && config.enabled
                  ? "border-rose-500 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Watermark Text
        </label>
        <input
          type="text"
          value={config.text}
          maxLength={60}
          onChange={(e) =>
            onUpdate({ ...config, enabled: true, text: e.target.value })
          }
          placeholder="CONFIDENTIAL"
          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
            <span>Size</span>
            <span>{config.fontSize}pt</span>
          </label>
          <input
            type="range"
            min={14}
            max={120}
            value={config.fontSize}
            onChange={(e) =>
              onUpdate({
                ...config,
                enabled: true,
                fontSize: Number(e.target.value),
              })
            }
            className="w-full accent-rose-600"
          />
        </div>

        <div>
          <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
            <span>Opacity</span>
            <span>{Math.round(config.opacity * 100)}%</span>
          </label>
          <input
            type="range"
            min={5}
            max={90}
            value={Math.round(config.opacity * 100)}
            onChange={(e) =>
              onUpdate({
                ...config,
                enabled: true,
                opacity: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-rose-600"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 items-end">
        <div>
          <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
            <span>Angle</span>
            <span>{config.angle}°</span>
          </label>
          <input
            type="range"
            min={-90}
            max={90}
            value={config.angle}
            onChange={(e) =>
              onUpdate({
                ...config,
                enabled: true,
                angle: Number(e.target.value),
              })
            }
            className="w-full accent-rose-600"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Color
          </label>
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl border border-slate-200 bg-white">
            <input
              type="color"
              value={config.color}
              onChange={(e) =>
                onUpdate({ ...config, enabled: true, color: e.target.value })
              }
              className="w-6 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
            />
            <span className="text-[11px] font-mono text-slate-600 uppercase">
              {config.color}
            </span>
          </div>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Position
        </label>
        <div className="flex flex-wrap gap-1.5">
          {WATERMARK_POSITIONS.map((pos) => (
            <button
              key={pos.id}
              type="button"
              onClick={() =>
                onUpdate({
                  ...config,
                  enabled: true,
                  position: pos.id,
                  offsetX: 0,
                  offsetY: 0,
                })
              }
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                config.position === pos.id
                  ? "border-rose-500 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {pos.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
            <span>Offset X</span>
            <span>{config.offsetX}pt</span>
          </label>
          <input
            type="range"
            min={-200}
            max={200}
            value={config.offsetX}
            onChange={(e) =>
              onUpdate({
                ...config,
                enabled: true,
                offsetX: Number(e.target.value),
              })
            }
            className="w-full accent-rose-600"
          />
        </div>
        <div>
          <label className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
            <span>Offset Y</span>
            <span>{config.offsetY}pt</span>
          </label>
          <input
            type="range"
            min={-240}
            max={240}
            value={config.offsetY}
            onChange={(e) =>
              onUpdate({
                ...config,
                enabled: true,
                offsetY: Number(e.target.value),
              })
            }
            className="w-full accent-rose-600"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Apply To
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdate({ ...config, applyTo: "all" })}
            className={`py-2 px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              config.applyTo === "all"
                ? "border-rose-500 bg-rose-50 text-rose-700"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            All ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => onUpdate({ ...config, applyTo: "selected" })}
            className={`py-2 px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              config.applyTo === "selected"
                ? "border-rose-500 bg-rose-50 text-rose-700"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            Selected ({selectedCount})
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   5. PRINT SELECTION PANEL
   ───────────────────────────────────────────── */

export function PrintSelectionPanel(props: {
  pages: EditorPageItem[];
  copies?: number;
  onApplyRule: (
    rule: PrintSelectionRule,
    customRange?: string
  ) => { ok: true } | { ok: false; error: string };
  onExportSelectedOnly: () => void;
}) {
  const { pages, copies = 1, onApplyRule, onExportSelectedOnly } = props;
  const [customRangeInput, setCustomRangeInput] = useState("");
  const [rangeError, setRangeError] = useState<string | null>(null);

  const summary = pagesSelectionToPrintRange(pages);

  const handleRule = (rule: PrintSelectionRule) => {
    setRangeError(null);
    const res = onApplyRule(rule, customRangeInput);
    if (!res.ok) {
      setRangeError(res.error);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-600">
        <CheckSquare size={15} className="text-rose-600 shrink-0 mt-0.5" />
        <p>
          Choose exactly which pages should print. Print selection syncs with
          Smart Print Engine (`customPageRange`) without discarding hidden pages
          unless you export selected pages only.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => handleRule("all")}
          className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          Select All
        </button>
        <button
          type="button"
          onClick={() => handleRule("none")}
          className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          Deselect All
        </button>
        <button
          type="button"
          onClick={() => handleRule("odd")}
          className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          Odd Pages
        </button>
        <button
          type="button"
          onClick={() => handleRule("even")}
          className="py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          Even Pages
        </button>
        <button
          type="button"
          onClick={() => handleRule("invert")}
          className="col-span-2 py-2 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          Invert Selection
        </button>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Select By Page Range
        </label>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={customRangeInput}
            onChange={(e) => setCustomRangeInput(e.target.value)}
            placeholder="e.g. 1-3, 5, 8-10"
            className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-rose-500"
          />
          <button
            type="button"
            onClick={() => handleRule("custom")}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Apply
          </button>
        </div>
        {rangeError && (
          <p className="text-[11px] text-red-600 font-medium">{rangeError}</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <FileSpreadsheet size={14} className="text-rose-600" />
          <span>Print Selection Summary</span>
        </div>
        <div className="grid grid-cols-2 gap-y-1.5 text-xs">
          <span className="text-slate-500">Total Document Pages</span>
          <span className="text-right font-bold text-slate-800">
            {summary.totalCount}
          </span>
          <span className="text-slate-500">Selected to Print</span>
          <span className="text-right font-bold text-emerald-700">
            {summary.selectedCount}
          </span>
          <span className="text-slate-500">Unselected (Skipped)</span>
          <span className="text-right font-bold text-slate-600">
            {summary.unselectedPages.length}
          </span>
          <span className="text-slate-500">Print Quantity ({copies}x)</span>
          <span className="text-right font-bold text-rose-600">
            {summary.selectedCount * Math.max(1, copies)} printed pages
          </span>
        </div>
        <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-600">
          <span className="font-semibold">Print Range: </span>
          <span className="font-mono text-slate-800">
            {summary.pageSelection === "ALL"
              ? `All (1-${summary.totalCount})`
              : summary.customPageRange || "None selected"}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onExportSelectedOnly}
        disabled={summary.selectedCount === 0}
        className="w-full py-2.5 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-45 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Sparkles size={14} />
        <span>Download Selected Pages ({summary.selectedCount})</span>
      </button>
    </div>
  );
}
