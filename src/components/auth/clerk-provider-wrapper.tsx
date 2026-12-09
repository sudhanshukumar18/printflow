"use client";

import React, { createContext, useContext } from "react";
import { ClerkProvider } from "@clerk/nextjs";

interface ClerkConfigContextValue {
  publishableKey: string;
  isConfigured: boolean;
}

const ClerkConfigContext = createContext<ClerkConfigContextValue>({
  publishableKey: "",
  isConfigured: false,
});

export function normalizeClerkKey(raw?: string | null): string {
  return (raw || "").replace(/^["']|["']$/g, "").trim();
}

export function isValidClerkPublishableKey(key?: string | null): boolean {
  const clean = normalizeClerkKey(key);
  return Boolean(clean) && !clean.includes("placeholder") && clean.startsWith("pk_");
}

export function useClerkConfig(): ClerkConfigContextValue {
  const ctx = useContext(ClerkConfigContext);
  if (ctx.publishableKey || ctx.isConfigured) {
    return ctx;
  }
  const fallbackKey = normalizeClerkKey(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  );
  return {
    publishableKey: fallbackKey,
    isConfigured: isValidClerkPublishableKey(fallbackKey),
  };
}

interface ClerkProviderWrapperProps {
  children: React.ReactNode;
  publishableKey?: string;
}

export function ClerkProviderWrapper({
  children,
  publishableKey,
}: ClerkProviderWrapperProps) {
  const resolvedKey = normalizeClerkKey(
    publishableKey || process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  );
  const isConfigured = isValidClerkPublishableKey(resolvedKey);

  return (
    <ClerkConfigContext.Provider
      value={{ publishableKey: resolvedKey, isConfigured }}
    >
      {isConfigured ? (
        <ClerkProvider publishableKey={resolvedKey}>{children}</ClerkProvider>
      ) : (
        children
      )}
    </ClerkConfigContext.Provider>
  );
}
