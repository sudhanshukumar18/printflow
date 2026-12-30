"use client";

import React, { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";

const emptySubscribe = () => () => {};

const AdminPanel = dynamic(
  () => import("@/components/admin/admin-panel").then((m) => m.AdminPanel),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f172a",
          color: "white",
        }}
      >
        <p style={{ color: "#94a3b8", fontSize: 14 }}>Loading SuperAdmin Console...</p>
      </div>
    ),
  }
);

import { isUserAdmin, SOLE_ADMIN_EMAIL } from "@/lib/multi-shop";

export default function AdminPage() {
  const { user, isLoading } = useAuth();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  if (isLoading || !mounted) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f172a",
          color: "white",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 8 }}>
            PrintFlow SuperAdmin
          </div>
          <p style={{ color: "#94a3b8", fontSize: 14 }}>Verifying security credentials...</p>
        </div>
      </div>
    );
  }

  // If user is Admin (strictly aeonslab@gmail.com), render the SuperAdmin Panel
  if (isUserAdmin(user)) {
    return <AdminPanel />;
  }

  // If user is not logged in or not admin, show guard screen
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)",
        padding: 24,
      }}
    >
      <div
        className="pf-animate-in"
        style={{
          background: "white",
          borderRadius: "24px",
          padding: "40px 36px",
          maxWidth: 520,
          width: "100%",
          textAlign: "center",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.4)",
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "18px",
            background: "#fee2e2",
            color: "#dc2626",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 20,
          }}
        >
          <ShieldAlert size={34} />
        </div>

        <h2 style={{ fontSize: 22, fontWeight: 900, color: "#0f172a", margin: "0 0 8px 0" }}>
          Administrator Access Required
        </h2>

        <p style={{ fontSize: 14, color: "#64748b", lineHeight: 1.5, marginBottom: 28 }}>
          The <code>/admin</code> control center is restricted strictly to the platform administrator (<strong>{SOLE_ADMIN_EMAIL}</strong>).
          {user ? (
            <>
              {" "}You are currently signed in as <strong>{user.fullName || user.email}</strong> ({user.email}).
            </>
          ) : (
            ` Please sign in with ${SOLE_ADMIN_EMAIL} to continue.`
          )}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "13px 20px",
              borderRadius: "12px",
              background: "#0f172a",
              color: "white",
              fontWeight: 700,
              fontSize: 14,
              textDecoration: "none",
              boxShadow: "0 4px 14px rgba(15, 23, 42, 0.2)",
            }}
          >
            <ArrowLeft size={16} />
            <span>Return to Owner Terminal</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
