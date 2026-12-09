"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  FileUp,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOrderStore } from "@/contexts/order-store-context";
import { getOrderByIdOrNumber } from "@/lib/db-service";
import {
  loadOrderPdfForEditor,
  loadShopPostAcceptEditSettingClient,
  resolveCustomerOrderEditPermission,
  resolveOwnerOrderEditPermission,
} from "@/lib/editor-client";
import {
  getEditorDraftFromIDB,
  toExactArrayBuffer,
} from "@/lib/editor-storage";
import { fetchOrderIssuesBundle } from "@/lib/issue-client";
import type { OrderFileVersion, PrintOrder } from "@/lib/types";
import {
  DocumentEditor,
  type EditorToolTab,
} from "@/components/editor/document-editor";

interface LoadedRoutePayload {
  key: string;
  fileName: string;
  bytes: Uint8Array | null;
  error: string | null;
  draftUploadId?: string;
  orderContext?: {
    order: PrintOrder;
    fileVersions: OrderFileVersion[];
    actorRole: "OWNER" | "ADMIN" | "CUSTOMER";
    allowCustomerPostAcceptEdits: boolean;
    trackingToken?: string | null;
    readOnlyWarning: string | null;
  };
  initialPrintConfig?: {
    pageSelection?: "ALL" | "CUSTOM";
    customPageRange?: string;
    copies?: number;
  };
}

export function EditorRouteClient({ documentId }: { documentId: string }) {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const {
    orders,
    uploadFiles,
    printConfig,
    replaceUploadFileWithEdited,
    syncOrderRecord,
  } = useOrderStore();

  const orderIdParam = searchParams.get("orderId");
  const orderNumberParam = searchParams.get("orderNumber");
  const fileIdParam = searchParams.get("fileId");
  const versionIdParam = searchParams.get("versionId");
  const tokenParam = searchParams.get("token");
  const returnUrlParam = searchParams.get("returnUrl") || "/";
  const toolParam = searchParams.get("tool") as EditorToolTab | null;

  const [manualFile, setManualFile] = useState<{
    fileName: string;
    bytes: Uint8Array;
  } | null>(null);

  const loadKey = `${documentId}|${orderIdParam || ""}|${orderNumberParam || ""}|${fileIdParam || ""}|${versionIdParam || ""}|${user?.role || "anon"}`;

  const [routeState, setRouteState] = useState<LoadedRoutePayload | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        // Mode A: Existing Order Document
        if (orderIdParam || orderNumberParam) {
          let targetOrder: PrintOrder | undefined = orders.find(
            (o) =>
              (orderIdParam && o.id === orderIdParam) ||
              (orderNumberParam && o.orderNumber === orderNumberParam)
          );

          if (!targetOrder && (orderIdParam || orderNumberParam)) {
            const dbOrder = await getOrderByIdOrNumber(
              orderIdParam || orderNumberParam || ""
            );
            if (dbOrder) targetOrder = dbOrder;
          }

          if (!targetOrder && orderNumberParam && tokenParam) {
            const trackRes = await fetch("/api/orders/track", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                orderNumber: orderNumberParam,
                trackingToken: tokenParam,
              }),
            }).catch(() => null);
            if (trackRes?.ok) {
              const payload = (await trackRes.json().catch(() => null)) as {
                order?: PrintOrder;
              } | null;
              if (payload?.order) targetOrder = payload.order;
            }
          }

          if (!targetOrder) {
            if (cancelled) return;
            setRouteState({
              key: loadKey,
              fileName: "document.pdf",
              bytes: null,
              error:
                "Could not find the requested order. Ensure you are signed in or using a valid tracking link.",
            });
            return;
          }

          const effectiveToken = tokenParam || targetOrder.trackingToken || null;
          const bundle = await fetchOrderIssuesBundle(
            effectiveToken
              ? { ...targetOrder, trackingToken: effectiveToken }
              : targetOrder
          ).catch(() => null);
          const mergedOrder = bundle?.order
            ? ({ ...targetOrder, ...bundle.order } as PrintOrder)
            : targetOrder;
          const fileVersions = bundle?.fileVersions || [];

          const isOwnerRole =
            user?.role === "PRINT_CENTER_OWNER" || user?.role === "ADMIN";
          const actorRole: "OWNER" | "ADMIN" | "CUSTOMER" = isOwnerRole
            ? user?.role === "ADMIN"
              ? "ADMIN"
              : "OWNER"
            : "CUSTOMER";

          const allowPostAccept =
            actorRole === "CUSTOMER"
              ? await loadShopPostAcceptEditSettingClient(
                  mergedOrder.printCenterId || mergedOrder.shopId
                )
              : true;

          const perm =
            actorRole === "CUSTOMER"
              ? resolveCustomerOrderEditPermission(mergedOrder, allowPostAccept)
              : resolveOwnerOrderEditPermission(mergedOrder);

          const loadedPdf = await loadOrderPdfForEditor({
            order: mergedOrder,
            fileId: fileIdParam,
            versionId: versionIdParam,
            fileVersions,
            trackingToken: effectiveToken,
          });

          if (cancelled) return;
          setRouteState({
            key: loadKey,
            fileName: loadedPdf.fileName,
            bytes: loadedPdf.bytes,
            error: null,
            orderContext: {
              order: mergedOrder,
              fileVersions,
              actorRole,
              allowCustomerPostAcceptEdits: allowPostAccept,
              trackingToken: effectiveToken,
              readOnlyWarning: perm.allowed ? null : perm.reason,
            },
            initialPrintConfig: {
              pageSelection: mergedOrder.printSettings?.pageSelection,
              customPageRange: mergedOrder.printSettings?.customPageRange,
              copies: mergedOrder.printSettings?.copies,
            },
          });
          return;
        }

        // Mode B: Pre-order Context UploadFile or IndexedDB Draft
        const contextUpload = uploadFiles.find(
          (f) => f.documentId === documentId || f.id === documentId
        );
        if (contextUpload?.file) {
          const buf = await contextUpload.file.arrayBuffer();
          if (cancelled) return;
          setRouteState({
            key: loadKey,
            fileName: contextUpload.name,
            bytes: new Uint8Array(buf),
            error: null,
            draftUploadId: contextUpload.id,
            initialPrintConfig: {
              pageSelection: printConfig.pageSelection,
              customPageRange: printConfig.customPageRange,
              copies: printConfig.copies,
            },
          });
          return;
        }

        const draft = await getEditorDraftFromIDB(documentId);
        if (draft) {
          const activeBytes = draft.editedBytes
            ? new Uint8Array(draft.editedBytes)
            : new Uint8Array(draft.originalBytes);
          if (cancelled) return;
          setRouteState({
            key: loadKey,
            fileName: draft.currentFilename || draft.originalFilename,
            bytes: activeBytes,
            error: null,
            draftUploadId: draft.uploadId,
            initialPrintConfig: {
              pageSelection: draft.pageSelection,
              customPageRange: draft.customPageRange,
            },
          });
          return;
        }

        if (cancelled) return;
        setRouteState({
          key: loadKey,
          fileName: "document.pdf",
          bytes: null,
          error:
            "Draft not found in browser storage or expired. Load a PDF directly below or return to PrintFlow.",
        });
      } catch (err) {
        if (cancelled) return;
        setRouteState({
          key: loadKey,
          fileName: "document.pdf",
          bytes: null,
          error:
            err instanceof Error
              ? err.message
              : "Failed to initialize document editor.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    documentId,
    loadKey,
    orderIdParam,
    orderNumberParam,
    fileIdParam,
    versionIdParam,
    tokenParam,
    orders,
    uploadFiles,
    printConfig.pageSelection,
    printConfig.customPageRange,
    printConfig.copies,
    user?.role,
  ]);

  const loading = !routeState || routeState.key !== loadKey;
  const activeBytes = manualFile?.bytes || routeState?.bytes || null;
  const activeFileName = manualFile?.fileName || routeState?.fileName || "document.pdf";

  const handleManualPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    setManualFile({
      fileName: file.name,
      bytes: new Uint8Array(buf),
    });
  };

  if (loading && !manualFile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-700 p-6">
        <Loader2 size={32} className="animate-spin text-rose-600 mb-3" />
        <p className="text-sm font-bold">Opening PrintFlow Document Editor...</p>
      </div>
    );
  }

  if (!activeBytes) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            {routeState?.error ? <AlertTriangle size={24} /> : <Sparkles size={24} />}
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Document Editor
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              {routeState?.error ||
                "Select a PDF document to rotate, reorder, merge, split, or add watermarks before printing."}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <label className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer">
              <FileUp size={15} />
              <span>Choose PDF Document</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={handleManualPick}
              />
            </label>
            <Link
              href={returnUrlParam}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft size={14} />
              <span>Back to PrintFlow</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col">
      <DocumentEditor
        documentId={documentId}
        initialFileName={activeFileName}
        initialBytes={activeBytes}
        initialPrintConfig={routeState?.initialPrintConfig}
        initialToolTab={toolParam || "selection"}
        returnUrl={returnUrlParam}
        draftUploadId={routeState?.draftUploadId}
        readOnlyWarning={routeState?.orderContext?.readOnlyWarning}
        orderContext={
          routeState?.orderContext
            ? {
                order: routeState.orderContext.order,
                fileVersions: routeState.orderContext.fileVersions,
                actorRole: routeState.orderContext.actorRole,
                allowCustomerPostAcceptEdits:
                  routeState.orderContext.allowCustomerPostAcceptEdits,
                trackingToken: routeState.orderContext.trackingToken,
                onOrderSaved: (res) => {
                  if (routeState.orderContext?.order.id) {
                    syncOrderRecord({
                      id: routeState.orderContext.order.id,
                      ...res.order,
                    });
                  }
                },
              }
            : undefined
        }
        onSaveDraft={async (payload) => {
          const targetId = payload.uploadId || payload.documentId;
          const file = new File(
            [toExactArrayBuffer(payload.pdfBytes)],
            payload.fileName,
            { type: "application/pdf" }
          );
          replaceUploadFileWithEdited(targetId, file, payload.pageCount, {
            pageSelection: payload.pageSelection,
            customPageRange: payload.customPageRange,
            selectedPageCount: payload.selectedPageCount,
          });
        }}
      />
    </div>
  );
}
