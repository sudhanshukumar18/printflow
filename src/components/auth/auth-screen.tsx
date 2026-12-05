"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/auth-context";
import { Store, Eye, EyeOff, ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { DEMO_USERS, DEMO_PRINT_CENTER } from "@/lib/mock-data";

const ClerkSignIn = dynamic(
  () => import("@clerk/nextjs").then((mod) => mod.SignIn),
  { ssr: false }
);

export function AuthScreen() {
  const { login, isLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    try {
      await login(email, password);
    } catch {
      setError("Invalid shop owner email or password.");
    }
  };

  const handleFillDemo = () => {
    setEmail(DEMO_USERS[1].email);
    setPassword("password123");
    setError("");
  };

  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const isClerkConfigured = Boolean(publishableKey) && !publishableKey?.includes("placeholder");

  if (isClerkConfigured) {
    return (
      <div
        className="pf-page"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          padding: "24px 16px",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 20 }} className="pf-animate-in">
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 54,
              height: 54,
              borderRadius: "var(--pf-radius-xl)",
              background: "linear-gradient(135deg, var(--pf-blue-500), var(--pf-blue-600))",
              marginBottom: 12,
              boxShadow: "0 8px 24px rgba(37, 99, 235, 0.3)",
            }}
          >
            <Store size={26} color="white" />
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>
            <span className="pf-gradient-text">PrintFlow</span>
          </h1>
          <p style={{ color: "var(--pf-text-secondary)", fontSize: 13, fontWeight: 600 }}>
            {DEMO_PRINT_CENTER.name} • Shop Owner Authentication
          </p>
        </div>

        <div className="pf-animate-in pf-animate-in-delay-1" style={{ display: "flex", justifyContent: "center" }}>
          <ClerkSignIn routing="hash" />
        </div>

        <div style={{ textAlign: "center", marginTop: 24, display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
          <button
            type="button"
            onClick={async () => {
              await login("rajesh@quickprint.com", "password123");
            }}
            className="pf-btn pf-btn-secondary pf-btn-sm"
            style={{ fontSize: 12, padding: "8px 16px" }}
          >
            ⚡ Quick Demo: Enter as Shop Owner (Rajesh Sharma)
          </button>

          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            Customer looking to print? Open your store link:{" "}
            <a href="/?store=quickprint" style={{ color: "var(--pf-blue-600)", fontWeight: 600, textDecoration: "none" }}>
              QuickPrint Store
            </a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pf-page"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
        padding: 16,
      }}
    >
      <div style={{ width: "100%", maxWidth: 420 }}>
        {/* Brand Header */}
        <div style={{ textAlign: "center", marginBottom: 28 }} className="pf-animate-in">
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 60,
              height: 60,
              borderRadius: "var(--pf-radius-xl)",
              background: "linear-gradient(135deg, var(--pf-blue-500), var(--pf-blue-600))",
              marginBottom: 16,
              boxShadow: "0 8px 24px rgba(37, 99, 235, 0.3)",
            }}
          >
            <Store size={30} color="white" />
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>
            <span className="pf-gradient-text">PrintFlow</span>
          </h1>
          <p style={{ color: "var(--pf-text-secondary)", fontSize: 14, fontWeight: 600 }}>
            {DEMO_PRINT_CENTER.name} • Owner Portal
          </p>
          <p style={{ color: "var(--pf-text-tertiary)", fontSize: 13, marginTop: 2 }}>
            Sign in to manage print queue, services & pricing
          </p>
        </div>

        {/* Auth Card */}
        <div className="pf-glass pf-animate-in pf-animate-in-delay-1" style={{ padding: 28 }}>
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 16 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--pf-text-secondary)",
                  marginBottom: 6,
                }}
              >
                Owner Email
              </label>
              <input
                className="pf-input"
                type="email"
                placeholder="rajesh@quickprint.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--pf-text-secondary)",
                  marginBottom: 6,
                }}
              >
                Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  className="pf-input"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ paddingRight: 44 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: "absolute",
                    right: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: 8,
                    color: "var(--pf-text-tertiary)",
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--pf-radius-sm)",
                  background: "rgba(239, 68, 68, 0.08)",
                  color: "var(--pf-error)",
                  fontSize: 13,
                  marginBottom: 16,
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="pf-btn pf-btn-primary pf-btn-full pf-btn-lg"
              disabled={isLoading}
              style={{ marginBottom: 10 }}
            >
              {isLoading ? "Signing in..." : "Sign In to Center Dashboard"}
              {!isLoading && <ArrowRight size={18} />}
            </button>

            <a
              href="/sign-in"
              className="pf-btn pf-btn-secondary pf-btn-full"
              style={{ marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none" }}
            >
              <Lock size={15} /> Continue with Clerk Auth
            </a>
          </form>


          {/* Quick Demo Fill */}
          <div style={{ textAlign: "center", borderTop: "1px dashed var(--pf-border-subtle)", paddingTop: 14 }}>
            <button
              type="button"
              onClick={handleFillDemo}
              className="pf-btn pf-btn-ghost pf-btn-sm"
              style={{ fontSize: 12, color: "var(--pf-blue-600)" }}
            >
              <ShieldCheck size={14} /> Fill Demo Owner Credentials
            </button>
          </div>
        </div>

        {/* Customer Note */}
        <div style={{ textAlign: "center", marginTop: 20 }}>
          <p style={{ fontSize: 12, color: "var(--pf-text-tertiary)" }}>
            Are you a customer? Scan the QR code at the counter or open the store link provided by your Xerox shop.
          </p>
        </div>
      </div>
    </div>
  );
}
