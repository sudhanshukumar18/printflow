"use client";

import React from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

function WorkspaceLoadingScreen() {
  return (
    <div
      className="pf-page"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: "32px", fontWeight: 700, marginBottom: 8 }}>
          <span className="pf-gradient-text">PrintFlow</span>
        </div>
        <p style={{ color: "var(--pf-text-tertiary)", fontSize: 14 }}>
          Loading workspace...
        </p>
      </div>
    </div>
  );
}

const AppWorkspaceShell = dynamic(
  () => import("@/components/providers/app-workspace-shell"),
  {
    ssr: false,
    loading: () => <WorkspaceLoadingScreen />,
  }
);

function isStandaloneRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/queue") ||
    pathname.startsWith("/sign-in") ||
    pathname.startsWith("/sign-up") ||
    pathname.startsWith("/sso-callback")
  );
}

export function WorkspaceProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (isStandaloneRoute(pathname)) {
    return <>{children}</>;
  }
  return <AppWorkspaceShell>{children}</AppWorkspaceShell>;
}
