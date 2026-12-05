import { NextResponse } from "next/server";
import crypto from "crypto";

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
]);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { fileName, fileSize, contentType, orderNumber } = body;

    if (!fileName || !fileSize) {
      return NextResponse.json(
        { error: "fileName and fileSize are required" },
        { status: 400 }
      );
    }

    if (fileSize > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File size exceeds the 50MB limit (${(fileSize / (1024 * 1024)).toFixed(1)}MB)` },
        { status: 400 }
      );
    }

    if (contentType && !ALLOWED_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { error: `File type ${contentType} is not permitted for printing` },
        { status: 400 }
      );
    }

    const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const targetOrderNumber = orderNumber || `PF_${Date.now()}`;
    const storagePath = `orders/${targetOrderNumber}/${sanitizedName}`;

    // Issue authorization ticket with signature
    const secret = process.env.CLERK_SECRET_KEY || "printflow_upload_secret";
    const signature = crypto
      .createHmac("sha256", secret)
      .update(`${storagePath}:${fileSize}`)
      .digest("hex");

    return NextResponse.json({
      success: true,
      storagePath,
      ticket: signature,
      maxSizeBytes: MAX_FILE_SIZE,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });
  } catch (err: any) {
    console.error("[API /api/upload/session error]:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to issue upload authorization" },
      { status: 500 }
    );
  }
}
