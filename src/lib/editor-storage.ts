"use client";

import type { EditorOperationRecord, EditorSnapshot } from "./pdf-editor-model";

const DB_NAME = "printflow_editor_db";
const DB_VERSION = 2;
const STORE_NAME = "drafts";
const ORDER_VERSIONS_STORE = "order_versions";
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export interface EditorDraftRecord {
  documentId: string;
  uploadId?: string;
  originalFilename: string;
  currentFilename: string;
  originalBytes: ArrayBuffer;
  editedBytes?: ArrayBuffer;
  pageCount: number;
  pageSelection?: "ALL" | "CUSTOM";
  customPageRange?: string;
  selectedPageCount?: number;
  snapshot?: EditorSnapshot;
  operations?: EditorOperationRecord[];
  returnUrl?: string;
  updatedAt: string;
  expiresAt: number;
}

function openEditorDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "documentId" });
        }
        if (!db.objectStoreNames.contains(ORDER_VERSIONS_STORE)) {
          db.createObjectStore(ORDER_VERSIONS_STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveEditorDraftToIDB(
  draft: Omit<EditorDraftRecord, "expiresAt" | "updatedAt"> & {
    updatedAt?: string;
    expiresAt?: number;
  }
): Promise<boolean> {
  const db = await openEditorDb();
  if (!db) return false;

  const record: EditorDraftRecord = {
    ...draft,
    updatedAt: draft.updatedAt || new Date().toISOString(),
    expiresAt: draft.expiresAt || Date.now() + DRAFT_TTL_MS,
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getEditorDraftFromIDB(
  documentId: string
): Promise<EditorDraftRecord | null> {
  const db = await openEditorDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(documentId);
      req.onsuccess = () => {
        const result = req.result as EditorDraftRecord | undefined;
        db.close();
        if (!result) {
          resolve(null);
          return;
        }
        if (result.expiresAt && result.expiresAt < Date.now()) {
          void deleteEditorDraftFromIDB(documentId);
          resolve(null);
          return;
        }
        resolve(result);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function listEditorDraftsFromIDB(): Promise<EditorDraftRecord[]> {
  const db = await openEditorDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result || []) as EditorDraftRecord[];
        db.close();
        const now = Date.now();
        const valid: EditorDraftRecord[] = [];
        for (const d of all) {
          if (d.expiresAt && d.expiresAt < now) {
            void deleteEditorDraftFromIDB(d.documentId);
          } else {
            valid.push(d);
          }
        }
        resolve(valid);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function deleteEditorDraftFromIDB(
  documentId: string
): Promise<void> {
  const db = await openEditorDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(documentId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearAllEditorDraftsFromIDB(): Promise<void> {
  const db = await openEditorDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function saveOrderVersionBytesToIDB(
  orderId: string,
  versionId: string,
  bytes: Uint8Array
): Promise<boolean> {
  const db = await openEditorDb();
  if (!db) return false;
  const key = `${orderId}:${versionId}`;
  const record = {
    key,
    orderId,
    versionId,
    bytes: toExactArrayBuffer(bytes),
    updatedAt: new Date().toISOString(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ORDER_VERSIONS_STORE, "readwrite");
      tx.objectStore(ORDER_VERSIONS_STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getOrderVersionBytesFromIDB(
  orderId: string,
  versionId?: string | null
): Promise<Uint8Array | null> {
  if (!orderId || !versionId) return null;
  const db = await openEditorDb();
  if (!db) return null;
  const key = `${orderId}:${versionId}`;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ORDER_VERSIONS_STORE, "readonly");
      const req = tx.objectStore(ORDER_VERSIONS_STORE).get(key);
      req.onsuccess = () => {
        const row = req.result as { bytes?: ArrayBuffer } | undefined;
        db.close();
        resolve(row?.bytes ? new Uint8Array(row.bytes) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}
