/**
 * Validates actual binary file headers (magic bytes) rather than trusting client MIME headers.
 */
export type VerifiedFileKind = "PDF" | "JPEG" | "PNG" | "WEBP" | "DOCX" | "DOC";

export interface MagicByteValidationResult {
  valid: boolean;
  detectedKind?: VerifiedFileKind;
  detectedMime?: string;
  error?: string;
}

function startsWithBytes(buf: Uint8Array, signature: number[], offset = 0): boolean {
  if (buf.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (buf[offset + i] !== signature[i]) return false;
  }
  return true;
}

export function validateFileMagicBytes(
  bytes: Uint8Array,
  options?: { allowedKinds?: VerifiedFileKind[]; maxBytes?: number }
): MagicByteValidationResult {
  const maxBytes = options?.maxBytes ?? 50 * 1024 * 1024;
  if (!bytes || bytes.length === 0) {
    return { valid: false, error: "File is empty" };
  }
  if (bytes.length > maxBytes) {
    return {
      valid: false,
      error: `File exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)}MB limit`,
    };
  }

  let detectedKind: VerifiedFileKind | undefined;
  let detectedMime: string | undefined;

  // PDF: "%PDF-"
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    detectedKind = "PDF";
    detectedMime = "application/pdf";
  } else if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    detectedKind = "JPEG";
    detectedMime = "image/jpeg";
  } else if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    detectedKind = "PNG";
    detectedMime = "image/png";
  } else if (
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    detectedKind = "WEBP";
    detectedMime = "image/webp";
  } else if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    detectedKind = "DOCX";
    detectedMime =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  } else if (startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    detectedKind = "DOC";
    detectedMime = "application/msword";
  }

  if (!detectedKind || !detectedMime) {
    return { valid: false, error: "Unsupported or unrecognized file signature" };
  }

  if (options?.allowedKinds && !options.allowedKinds.includes(detectedKind)) {
    return {
      valid: false,
      detectedKind,
      detectedMime,
      error: `File format ${detectedKind} is not allowed for this operation`,
    };
  }

  return { valid: true, detectedKind, detectedMime };
}
