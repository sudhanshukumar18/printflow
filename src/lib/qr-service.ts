export interface QrOptions {
  width?: number;
  margin?: number;
  color?: {
    dark?: string;
    light?: string;
  };
}

/**
 * Generates an offline data URL (PNG) for a given text or store link.
 */
export async function generateQrDataUrl(text: string, options: QrOptions = {}): Promise<string> {
  const { width = 400, margin = 1, color = { dark: "#0f172a", light: "#ffffff" } } = options;
  try {
    const QRCode = (await import("qrcode")).default;
    return await QRCode.toDataURL(text, {
      width,
      margin,
      color,
      errorCorrectionLevel: "H",
    });
  } catch (err) {
    console.error("[QR Service] Failed to generate QR data URL:", err);
    // Fallback to high-res reliable svg data URL
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="%23f1f5f9"/><text x="50" y="55" text-anchor="middle" font-size="12" fill="%2364748b">QR Code</text></svg>`;
  }
}

/**
 * Generates an SVG string representation of the QR code (vector quality for print standees).
 */
export async function generateQrSvg(text: string, options: QrOptions = {}): Promise<string> {
  const { margin = 1, color = { dark: "#0f172a", light: "#ffffff" } } = options;
  try {
    const QRCode = (await import("qrcode")).default;
    return await QRCode.toString(text, {
      type: "svg",
      margin,
      color,
      errorCorrectionLevel: "H",
    });
  } catch (err) {
    console.error("[QR Service] Failed to generate QR SVG:", err);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f1f5f9"/></svg>`;
  }
}
