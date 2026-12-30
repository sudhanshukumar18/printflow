import { PDFDocument, PageSizes } from "pdf-lib";

export type PhotoStudioPresetKey =
  | "INDIAN_PASSPORT"
  | "PAN_CARD"
  | "VISA_SQUARE"
  | "PORTAL_PHOTO_160X200";

export interface PhotoStudioPreset {
  key: PhotoStudioPresetKey;
  label: string;
  dimensionsLabel: string;
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  recommendedPortalMaxKb: number;
}

// Dimensions calibrated for crisp 300 DPI print and portal export
export const PHOTO_STUDIO_PRESETS: Record<PhotoStudioPresetKey, PhotoStudioPreset> = {
  INDIAN_PASSPORT: {
    key: "INDIAN_PASSPORT",
    label: "Indian Passport (35 × 45 mm)",
    dimensionsLabel: "35×45 mm • 413×531 px",
    widthPx: 413,
    heightPx: 531,
    aspectRatio: 35 / 45,
    recommendedPortalMaxKb: 50,
  },
  PAN_CARD: {
    key: "PAN_CARD",
    label: "PAN Card (25 × 35 mm)",
    dimensionsLabel: "25×35 mm • 295×413 px",
    widthPx: 295,
    heightPx: 413,
    aspectRatio: 25 / 35,
    recommendedPortalMaxKb: 30,
  },
  VISA_SQUARE: {
    key: "VISA_SQUARE",
    label: "Stamp / Visa (50 × 50 mm)",
    dimensionsLabel: "50×50 mm • 591×591 px",
    widthPx: 591,
    heightPx: 591,
    aspectRatio: 1,
    recommendedPortalMaxKb: 80,
  },
  PORTAL_PHOTO_160X200: {
    key: "PORTAL_PHOTO_160X200",
    label: "Setu / Scholarship Portal (4:5)",
    dimensionsLabel: "160×200 px Digital • Print 4:5",
    widthPx: 320,
    heightPx: 400,
    aspectRatio: 4 / 5,
    recommendedPortalMaxKb: 45,
  },
};

export type PhotoBackgroundOption = "ORIGINAL" | "WHITE" | "SKY_BLUE" | "LIGHT_GREY";

export const PHOTO_BG_COLORS: Record<
  Exclude<PhotoBackgroundOption, "ORIGINAL">,
  { label: string; hex: string; rgb: [number, number, number] }
> = {
  WHITE: { label: "Studio White", hex: "#ffffff", rgb: [255, 255, 255] },
  SKY_BLUE: { label: "Passport Sky Blue", hex: "#dbeafe", rgb: [219, 234, 254] },
  LIGHT_GREY: { label: "Neutral Soft Grey", hex: "#f1f5f9", rgb: [241, 245, 249] },
};

export const A4_300DPI_WIDTH = 2480;
export const A4_300DPI_HEIGHT = 3508;

export interface A4GridCellRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const A4_PHOTO_SHEET_COUNTS = [4, 6, 8, 12, 20, 30] as const;
export type A4PhotoSheetCount = (typeof A4_PHOTO_SHEET_COUNTS)[number];

/**
 * Pure geometry calculator for tiling N passport photos on a 300 DPI A4 sheet
 * with safe printer margins and trim gaps.
 */
export function computeA4PhotoGridRects(params: {
  count: A4PhotoSheetCount;
  photoWidthPx: number;
  photoHeightPx: number;
  sheetWidthPx?: number;
  sheetHeightPx?: number;
  marginPx?: number;
  gapPx?: number;
}): {
  rects: A4GridCellRect[];
  cols: number;
  rows: number;
  scaledWidth: number;
  scaledHeight: number;
} {
  const sheetW = params.sheetWidthPx ?? A4_300DPI_WIDTH;
  const sheetH = params.sheetHeightPx ?? A4_300DPI_HEIGHT;
  const margin = params.marginPx ?? 90;
  const gap = params.gapPx ?? 36;

  const gridMap: Record<A4PhotoSheetCount, { cols: number; rows: number }> = {
    4: { cols: 2, rows: 2 },
    6: { cols: 3, rows: 2 },
    8: { cols: 4, rows: 2 },
    12: { cols: 4, rows: 3 },
    20: { cols: 4, rows: 5 },
    30: { cols: 5, rows: 6 },
  };

  const { cols, rows } = gridMap[params.count];
  const availW = sheetW - margin * 2 - gap * (cols - 1);
  const availH = sheetH - margin * 2 - gap * (rows - 1);
  const maxCellW = Math.floor(availW / cols);
  const maxCellH = Math.floor(availH / rows);

  // Respect real physical size ratio when fitting into cells (never stretch)
  const scale = Math.min(1, maxCellW / params.photoWidthPx, maxCellH / params.photoHeightPx);
  const scaledWidth = Math.max(20, Math.round(params.photoWidthPx * scale));
  const scaledHeight = Math.max(20, Math.round(params.photoHeightPx * scale));

  const rects: A4GridCellRect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rects.length >= params.count) break;
      rects.push({
        x: margin + c * (scaledWidth + gap),
        y: margin + r * (scaledHeight + gap),
        width: scaledWidth,
        height: scaledHeight,
      });
    }
  }

  return { rects, cols, rows, scaledWidth, scaledHeight };
}

/**
 * Pure pixel-level edge-connected background replacement (0 external APIs).
 * Samples top-left / top-right corners to infer backdrop color, flood-fills inward from edges
 * within color distance threshold so foreground shirt/face regions of similar tone stay untouched.
 */
export function applyBackgroundReplaceToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetRgb: [number, number, number],
  tolerance = 42
): Uint8ClampedArray {
  if (width < 4 || height < 4 || rgba.length !== width * height * 4) {
    return rgba;
  }

  const out = new Uint8ClampedArray(rgba);

  // Sample average backdrop color from top corners (3x3 patches)
  const sampleCoords = [
    [1, 1],
    [2, 1],
    [1, 2],
    [width - 2, 1],
    [width - 3, 1],
    [width - 2, 2],
  ];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [sx, sy] of sampleCoords) {
    const idx = (sy * width + sx) * 4;
    sumR += rgba[idx];
    sumG += rgba[idx + 1];
    sumB += rgba[idx + 2];
  }
  const bgR = sumR / sampleCoords.length;
  const bgG = sumG / sampleCoords.length;
  const bgB = sumB / sampleCoords.length;
  const tolSq = tolerance * tolerance * 3;
  const featherSq = tolSq * 1.45;

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const pushIfBg = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    const dr = rgba[idx] - bgR;
    const dg = rgba[idx + 1] - bgG;
    const db = rgba[idx + 2] - bgB;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq <= featherSq) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  // Seed flood-fill from top, left, and right edges (never bottom to avoid spilling through light shirts)
  for (let x = 0; x < width; x++) pushIfBg(x, 0);
  for (let y = 0; y < Math.floor(height * 0.85); y++) {
    pushIfBg(0, y);
    pushIfBg(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    const dr = rgba[idx] - bgR;
    const dg = rgba[idx + 1] - bgG;
    const db = rgba[idx + 2] - bgB;
    const distSq = dr * dr + dg * dg + db * db;

    // Soft blend at boundary
    const alpha =
      distSq <= tolSq * 0.65
        ? 1
        : Math.max(0, Math.min(1, 1 - (distSq - tolSq * 0.65) / (featherSq - tolSq * 0.65)));

    out[idx] = Math.round(rgba[idx] * (1 - alpha) + targetRgb[0] * alpha);
    out[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + targetRgb[1] * alpha);
    out[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + targetRgb[2] * alpha);
    out[idx + 3] = 255;

    if (alpha > 0.25) {
      const x = pos % width;
      const y = (pos - x) / width;
      if (x > 0) pushIfBg(x - 1, y);
      if (x < width - 1) pushIfBg(x + 1, y);
      if (y > 0) pushIfBg(x, y - 1);
      if (y < height - 1) pushIfBg(x, y + 1);
    }
  }

  return out;
}

/**
 * Browser-only: renders a single cropped/adjusted passport photo onto an HTMLCanvasElement.
 */
export function renderSinglePassportCanvas(params: {
  sourceImage: HTMLImageElement;
  preset: PhotoStudioPreset;
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: 0 | 90 | 180 | 270;
  brightness: number;
  contrast: number;
  background: PhotoBackgroundOption;
  bgTolerance: number;
  borderFrame?: boolean;
}): HTMLCanvasElement {
  const {
    sourceImage,
    preset,
    zoom,
    offsetX,
    offsetY,
    rotationDeg,
    brightness,
    contrast,
    background,
    bgTolerance,
    borderFrame = true,
  } = params;

  const canvas = document.createElement("canvas");
  canvas.width = preset.widthPx;
  canvas.height = preset.heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
  ctx.translate(canvas.width / 2 + offsetX, canvas.height / 2 + offsetY);
  ctx.rotate((rotationDeg * Math.PI) / 180);

  const imgW = sourceImage.naturalWidth || sourceImage.width;
  const imgH = sourceImage.naturalHeight || sourceImage.height;
  const swap = rotationDeg === 90 || rotationDeg === 270;
  const effW = swap ? imgH : imgW;
  const effH = swap ? imgW : imgH;

  const baseScale = Math.max(canvas.width / effW, canvas.height / effH);
  const drawW = imgW * baseScale * zoom;
  const drawH = imgH * baseScale * zoom;
  ctx.drawImage(sourceImage, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (background !== "ORIGINAL") {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const targetRgb = PHOTO_BG_COLORS[background].rgb;
    const processed = applyBackgroundReplaceToRgba(
      imgData.data,
      canvas.width,
      canvas.height,
      targetRgb,
      bgTolerance
    );
    imgData.data.set(processed);
    ctx.putImageData(imgData, 0, 0);
  }

  if (borderFrame) {
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  }

  return canvas;
}

/**
 * Browser-only: tiles single cropped passport canvas onto a 300 DPI A4 printable sheet canvas.
 */
export function renderA4PhotoSheetCanvas(params: {
  singleCanvas: HTMLCanvasElement;
  count: A4PhotoSheetCount;
  showCutGuides?: boolean;
}): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = A4_300DPI_WIDTH;
  sheet.height = A4_300DPI_HEIGHT;
  const ctx = sheet.getContext("2d");
  if (!ctx) return sheet;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  const layout = computeA4PhotoGridRects({
    count: params.count,
    photoWidthPx: params.singleCanvas.width,
    photoHeightPx: params.singleCanvas.height,
  });

  for (const rect of layout.rects) {
    ctx.drawImage(params.singleCanvas, rect.x, rect.y, rect.width, rect.height);
    if (params.showCutGuides !== false) {
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    }
  }

  return sheet;
}

/**
 * Embeds the generated A4 sheet canvas into a crisp single-page A4 Print-Ready PDF.
 */
export async function exportA4SheetCanvasToPdf(
  sheetCanvas: HTMLCanvasElement
): Promise<Uint8Array> {
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    sheetCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to encode A4 sheet"))),
      "image/jpeg",
      0.95
    );
  });

  const pdfDoc = await PDFDocument.create();
  const [a4W, a4H] = PageSizes.A4;
  const page = pdfDoc.addPage([a4W, a4H]);
  const jpg = await pdfDoc.embedJpg(new Uint8Array(await jpegBlob.arrayBuffer()));
  page.drawImage(jpg, { x: 0, y: 0, width: a4W, height: a4H });
  return pdfDoc.save();
}
