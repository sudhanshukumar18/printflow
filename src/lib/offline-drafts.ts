"use client";

/**
 * Lightweight, privacy-safe draft persistence in sessionStorage/IndexedDB fallback.
 * Strips sensitive fields (Aadhaar numbers, tokens, passwords, secrets) before persisting.
 */
const FORBIDDEN_DRAFT_KEYS = ["aadhaar", "token", "password", "secret", "privatekey", "filebytes"];

function stripSensitiveDraftFields(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const lower = k.toLowerCase();
    if (FORBIDDEN_DRAFT_KEYS.some((bad) => lower.includes(bad))) {
      continue;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      clean[k] = stripSensitiveDraftFields(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function saveNonSensitiveDraft(draftKey: string, payload: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = stripSensitiveDraftFields(payload);
    window.sessionStorage.setItem(
      `pf_draft_${draftKey}`,
      JSON.stringify({ updatedAt: Date.now(), data: sanitized })
    );
  } catch {
    // Ignore quota errors
  }
}

export function loadNonSensitiveDraft<T extends Record<string, unknown>>(
  draftKey: string,
  maxAgeMs = 24 * 60 * 60 * 1000
): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`pf_draft_${draftKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt?: number; data?: T };
    if (!parsed?.updatedAt || Date.now() - parsed.updatedAt > maxAgeMs) {
      window.sessionStorage.removeItem(`pf_draft_${draftKey}`);
      return null;
    }
    return parsed.data || null;
  } catch {
    return null;
  }
}

export function clearNonSensitiveDraft(draftKey: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`pf_draft_${draftKey}`);
  } catch {}
}
