import { normalizeRightAngle, parseStrictPageRange } from "./smart-print-engine";

function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = items.slice();
  const [item] = next.splice(fromIndex, 1);
  if (item === undefined) return next;
  next.splice(toIndex, 0, item);
  return next;
}

export const MAX_EDITOR_HISTORY = 40;

export type PageNumberPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type PageNumberFormat = "number" | "page_n" | "n_of_total";

export type WatermarkPosition =
  | "center"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface EditorSourceDoc {
  sourceId: string;
  fileName: string;
  pageCount: number;
  bytes: Uint8Array;
  storagePath?: string;
  fileUrl?: string;
  warnings?: string[];
}

export interface EditorPageItem {
  uid: string;
  sourceId: string;
  sourcePageIndex: number; // 0-based page index inside sourceDoc
  originalPageNumber: number; // 1-based original page number
  baseWidth: number;
  baseHeight: number;
  baseRotation: 0 | 90 | 180 | 270;
  addedRotation: 0 | 90 | 180 | 270;
  selectedForPrint: boolean;
}

export interface PageNumberConfig {
  enabled: boolean;
  startNumber: number;
  position: PageNumberPosition;
  fontSize: number;
  fontFamily: "Helvetica" | "TimesRoman" | "Courier";
  color: string;
  margin: number;
  format: PageNumberFormat;
  applyTo: "all" | "selected";
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  fontSize: number;
  opacity: number;
  angle: number;
  position: WatermarkPosition;
  offsetX: number;
  offsetY: number;
  color: string;
  applyTo: "all" | "selected";
}

export interface EditorOperationRecord {
  operationId: string;
  operationType:
    | "INIT"
    | "ROTATE"
    | "DELETE"
    | "REORDER"
    | "MERGE"
    | "SELECT_PRINT"
    | "PAGE_NUMBERS"
    | "WATERMARK"
    | "RENAME"
    | "RESET";
  pageNumbers: number[];
  operationData?: Record<string, unknown>;
  createdAt: string;
}

export interface EditorSnapshot {
  pages: EditorPageItem[];
  pageNumbering: PageNumberConfig;
  watermark: WatermarkConfig;
  currentFilename: string;
  lastOperationLabel: string;
}

export interface EditorHistoryState {
  initial: EditorSnapshot;
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
  operations: EditorOperationRecord[];
}

export const DEFAULT_PAGE_NUMBER_CONFIG: PageNumberConfig = {
  enabled: false,
  startNumber: 1,
  position: "bottom-right",
  fontSize: 11,
  fontFamily: "Helvetica",
  color: "#0f172a",
  margin: 24,
  format: "number",
  applyTo: "all",
};

export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  enabled: false,
  text: "CONFIDENTIAL",
  fontSize: 44,
  opacity: 0.22,
  angle: -45,
  position: "center",
  offsetX: 0,
  offsetY: 0,
  color: "#dc2626",
  applyTo: "all",
};

export function cloneSnapshot(snap: EditorSnapshot): EditorSnapshot {
  return {
    pages: snap.pages.map((p) => ({ ...p })),
    pageNumbering: { ...snap.pageNumbering },
    watermark: { ...snap.watermark },
    currentFilename: snap.currentFilename,
    lastOperationLabel: snap.lastOperationLabel,
  };
}

export function createEditorHistory(initial: EditorSnapshot): EditorHistoryState {
  const cloned = cloneSnapshot(initial);
  return {
    initial: cloneSnapshot(cloned),
    past: [],
    present: cloned,
    future: [],
    operations: [
      {
        operationId: `op_init_${Date.now()}`,
        operationType: "INIT",
        pageNumbers: cloned.pages.map((_, idx) => idx + 1),
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

export function pushEditorSnapshot(
  history: EditorHistoryState,
  nextSnapshot: EditorSnapshot,
  operation: Omit<EditorOperationRecord, "operationId" | "createdAt">
): EditorHistoryState {
  const nextPast = [...history.past, cloneSnapshot(history.present)];
  if (nextPast.length > MAX_EDITOR_HISTORY) {
    nextPast.shift();
  }
  return {
    ...history,
    past: nextPast,
    present: cloneSnapshot(nextSnapshot),
    future: [],
    operations: [
      ...history.operations,
      {
        ...operation,
        operationId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

export function undoEditorHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  return {
    ...history,
    past: nextPast,
    present: cloneSnapshot(previous),
    future: [cloneSnapshot(history.present), ...history.future].slice(
      0,
      MAX_EDITOR_HISTORY
    ),
  };
}

export function redoEditorHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  return {
    ...history,
    past: [...history.past, cloneSnapshot(history.present)].slice(
      -MAX_EDITOR_HISTORY
    ),
    present: cloneSnapshot(next),
    future: nextFuture,
  };
}

export function resetEditorHistory(history: EditorHistoryState): EditorHistoryState {
  return pushEditorSnapshot(history, cloneSnapshot(history.initial), {
    operationType: "RESET",
    pageNumbers: history.initial.pages.map((_, idx) => idx + 1),
  });
}

/**
 * Computes effective final rotation (0, 90, 180, 270) combining original PDF rotation and editor rotation.
 */
export function getEffectivePageRotation(page: EditorPageItem): 0 | 90 | 180 | 270 {
  return normalizeRightAngle(page.baseRotation + page.addedRotation);
}

/**
 * Returns the visual width & height of an editor page after applying base + editor rotation.
 */
export function getVisualPageSize(page: EditorPageItem): {
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
} {
  const rotation = getEffectivePageRotation(page);
  const swapped = rotation === 90 || rotation === 270;
  return {
    width: swapped ? page.baseHeight : page.baseWidth,
    height: swapped ? page.baseWidth : page.baseHeight,
    rotation,
  };
}

export function rotatePagesInList(
  pages: EditorPageItem[],
  targetUids: string[],
  deltaDegrees: 90 | -90 | 180
): EditorPageItem[] {
  const targetSet = new Set(targetUids);
  return pages.map((p) => {
    if (!targetSet.has(p.uid)) return p;
    return {
      ...p,
      addedRotation: normalizeRightAngle(p.addedRotation + deltaDegrees),
    };
  });
}

export function deletePagesFromList(
  pages: EditorPageItem[],
  targetUids: string[]
): EditorPageItem[] {
  const targetSet = new Set(targetUids);
  const remaining = pages.filter((p) => !targetSet.has(p.uid));
  if (remaining.length === 0) {
    throw new Error("Cannot delete all pages. At least one page must remain.");
  }
  return remaining;
}

/**
 * Reorders either a single page or a multi-selected group of pages cleanly.
 */
export function reorderPagesByIds(
  pages: EditorPageItem[],
  activeUid: string,
  overUid: string,
  multiSelectedUids?: string[]
): EditorPageItem[] {
  if (activeUid === overUid) return pages;

  const activeIdx = pages.findIndex((p) => p.uid === activeUid);
  const overIdx = pages.findIndex((p) => p.uid === overUid);
  if (activeIdx === -1 || overIdx === -1) return pages;

  if (
    multiSelectedUids &&
    multiSelectedUids.length > 1 &&
    multiSelectedUids.includes(activeUid) &&
    !multiSelectedUids.includes(overUid)
  ) {
    const selectedSet = new Set(multiSelectedUids);
    const moving = pages.filter((p) => selectedSet.has(p.uid));
    const remaining = pages.filter((p) => !selectedSet.has(p.uid));
    const targetIdxInRemaining = remaining.findIndex((p) => p.uid === overUid);
    if (targetIdxInRemaining === -1) return pages;
    const insertAt =
      activeIdx < overIdx ? targetIdxInRemaining + 1 : targetIdxInRemaining;
    const next = [...remaining];
    next.splice(insertAt, 0, ...moving);
    return next;
  }

  return moveArrayItem(pages, activeIdx, overIdx);
}

export type PrintSelectionRule =
  | "all"
  | "none"
  | "odd"
  | "even"
  | "invert"
  | "custom";

export function applyPrintSelectionRule(
  pages: EditorPageItem[],
  rule: PrintSelectionRule,
  customRange?: string
): { ok: true; pages: EditorPageItem[] } | { ok: false; error: string } {
  if (rule === "all") {
    return {
      ok: true,
      pages: pages.map((p) => ({ ...p, selectedForPrint: true })),
    };
  }
  if (rule === "none") {
    return {
      ok: true,
      pages: pages.map((p) => ({ ...p, selectedForPrint: false })),
    };
  }
  if (rule === "odd") {
    return {
      ok: true,
      pages: pages.map((p, idx) => ({ ...p, selectedForPrint: idx % 2 === 0 })),
    };
  }
  if (rule === "even") {
    return {
      ok: true,
      pages: pages.map((p, idx) => ({ ...p, selectedForPrint: idx % 2 === 1 })),
    };
  }
  if (rule === "invert") {
    return {
      ok: true,
      pages: pages.map((p) => ({ ...p, selectedForPrint: !p.selectedForPrint })),
    };
  }

  const parsed = parseStrictPageRange(customRange, pages.length, "CUSTOM");
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  const selectedSet = new Set(parsed.pages);
  return {
    ok: true,
    pages: pages.map((p, idx) => ({
      ...p,
      selectedForPrint: selectedSet.has(idx + 1),
    })),
  };
}

/**
 * Compresses the editor's `selectedForPrint` flags into PrintFlow's `customPageRange` format
 * (e.g. "1-3,7,9-12") or `ALL` when every page is selected.
 */
export function pagesSelectionToPrintRange(pages: EditorPageItem[]): {
  pageSelection: "ALL" | "CUSTOM";
  customPageRange: string;
  selectedPages: number[];
  unselectedPages: number[];
  selectedCount: number;
  totalCount: number;
} {
  const totalCount = pages.length;
  const selectedPages: number[] = [];
  const unselectedPages: number[] = [];

  pages.forEach((p, idx) => {
    const pageNum = idx + 1;
    if (p.selectedForPrint) {
      selectedPages.push(pageNum);
    } else {
      unselectedPages.push(pageNum);
    }
  });

  if (selectedPages.length === totalCount && totalCount > 0) {
    return {
      pageSelection: "ALL",
      customPageRange: "",
      selectedPages,
      unselectedPages,
      selectedCount: totalCount,
      totalCount,
    };
  }

  // Build compact contiguous range expression
  const segments: string[] = [];
  let rangeStart: number | null = null;
  let prev: number | null = null;

  for (const num of selectedPages) {
    if (rangeStart === null) {
      rangeStart = num;
      prev = num;
      continue;
    }
    if (prev !== null && num === prev + 1) {
      prev = num;
    } else {
      segments.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}-${prev}`);
      rangeStart = num;
      prev = num;
    }
  }
  if (rangeStart !== null && prev !== null) {
    segments.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}-${prev}`);
  }

  return {
    pageSelection: "CUSTOM",
    customPageRange: segments.join(","),
    selectedPages,
    unselectedPages,
    selectedCount: selectedPages.length,
    totalCount,
  };
}

export function formatPageNumberLabel(
  oneBasedIndex: number,
  totalPages: number,
  config: PageNumberConfig
): string {
  const num = Math.max(0, Math.floor(config.startNumber) || 1) + (oneBasedIndex - 1);
  if (config.format === "page_n") {
    return `Page ${num}`;
  }
  if (config.format === "n_of_total") {
    const totalShown = Math.max(1, totalPages) + (Math.max(1, config.startNumber || 1) - 1);
    return `${num} / ${totalShown}`;
  }
  return String(num);
}
