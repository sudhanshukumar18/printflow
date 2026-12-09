import React, { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { EditorRouteClient } from "@/components/editor/editor-route-client";

export default async function DocumentEditorPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
          <Loader2 size={28} className="animate-spin text-rose-600" />
        </div>
      }
    >
      <EditorRouteClient documentId={decodeURIComponent(documentId)} />
    </Suspense>
  );
}
