"use client";

import dynamic from "next/dynamic";

const ClerkSignUp = dynamic(
  () => import("@clerk/nextjs").then((mod) => mod.SignUp),
  { ssr: false }
);

export default function SignUpPage() {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const isConfigured = Boolean(publishableKey) && !publishableKey?.includes("placeholder");

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--pf-bg-primary)",
        padding: "24px 16px",
      }}
    >
      {isConfigured ? (
        <ClerkSignUp />
      ) : (
        <div
          className="pf-glass pf-animate-in"
          style={{
            maxWidth: 440,
            padding: 32,
            textAlign: "center",
            borderRadius: "var(--pf-radius-xl)",
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "rgba(59, 130, 246, 0.1)",
              color: "var(--pf-blue-600)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
              fontSize: 24,
            }}
          >
            🔐
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>
            Connect Your Clerk Account
          </h2>
          <p style={{ fontSize: 13, color: "var(--pf-text-secondary)", lineHeight: 1.5, marginBottom: 20 }}>
            To enable Clerk sign-up, please add your Clerk API keys to{" "}
            <code style={{ background: "#e2e8f0", padding: "2px 6px", borderRadius: 4 }}>
              .env.local
            </code>
          </p>

          <div
            style={{
              textAlign: "left",
              background: "#0f172a",
              color: "#e2e8f0",
              padding: "14px 16px",
              borderRadius: 8,
              fontSize: 12,
              fontFamily: "monospace",
              marginBottom: 20,
              lineHeight: 1.6,
            }}
          >
            <div>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...</div>
            <div>CLERK_SECRET_KEY=sk_test_...</div>
          </div>

          <a href="/" className="pf-btn pf-btn-primary pf-btn-full" style={{ textDecoration: "none" }}>
            Return to Dashboard
          </a>
        </div>
      )}
    </div>
  );
}
