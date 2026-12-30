"use client";

import React from "react";
import { ClerkAuthSync } from "@/components/auth/clerk-auth-sync";
import { ServiceWorkerCleanup } from "@/components/common/service-worker-cleanup";
import { OrderStoreProvider } from "@/contexts/order-store-context";
import { AppQueryProvider } from "@/components/providers/app-query-provider";

export default function AppWorkspaceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <ClerkAuthSync />
      <ServiceWorkerCleanup />
      <OrderStoreProvider>
        <AppQueryProvider>{children}</AppQueryProvider>
      </OrderStoreProvider>
    </>
  );
}
