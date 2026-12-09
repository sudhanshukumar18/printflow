"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth as useClerkSessionAuth, useSignIn, useSignUp, AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  Printer,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useClerkConfig } from "@/components/auth/clerk-provider-wrapper";

export type AuthMode = "sign-in" | "sign-up";

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/* ─────────────────────────────────────────────
   SPLIT-SCREEN SHELL (CRIMSON ROSE + SLATE LIGHT)
   ───────────────────────────────────────────── */

function PrintFlowAuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 flex flex-col lg:grid lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <aside className="lg:col-span-6 xl:col-span-5 relative overflow-hidden bg-white border-b lg:border-b-0 lg:border-r border-slate-200 px-6 py-8 sm:px-10 lg:px-12 lg:py-12 flex flex-col justify-between">
        {/* Soft crimson/slate backdrop accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-rose-100/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 w-72 h-72 rounded-full bg-slate-100 blur-3xl"
        />

        {/* Brand Mark */}
        <div className="relative z-10 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-3 group focus:outline-none"
          >
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-700 text-white shadow-md shadow-rose-600/20 flex items-center justify-center transition-transform group-hover:scale-105">
              <Printer size={22} strokeWidth={2.2} />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight text-slate-900">
                Print<span className="text-rose-600">Flow</span>
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Print Studio OS
              </div>
            </div>
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200/80 text-rose-700 text-[11px] font-bold">
            <Sparkles size={12} />
            <span>Smart Print Engine</span>
          </span>
        </div>

        {/* Hero Statement + Feature Highlights */}
        <div className="relative z-10 my-8 lg:my-0 space-y-6">
          <div className="space-y-3">
            <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight text-slate-900 leading-[1.15]">
              Print orders without{" "}
              <span className="text-rose-600">the counter queue.</span>
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-md">
              Edit customer PDFs visually, verify payments, request file fixes
              without cancelling orders, and generate 1-click normalized print
              outputs.
            </p>
          </div>

          {/* Workflow Feature Cards (hidden cleanly on tight mobile screens if desired, visible sm+) */}
          <div className="hidden sm:grid grid-cols-1 gap-3 max-w-md">
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/75 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <FileCheck2 size={18} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  1-Click Pre-Configured Printing
                </p>
                <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                  Page ranges, rotation normalization, watermarks, and collated
                  copies baked directly into PDF output.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/75 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Layers size={18} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  In-App PDF Editor &amp; Issue Resolution
                </p>
                <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                  Rotate, reorder, merge, split, or request corrected files with
                  full version history (`V1`, `V2+`).
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Security Footer */}
        <div className="relative z-10 hidden lg:flex items-center justify-between pt-6 border-t border-slate-100 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck size={14} className="text-rose-600" />
            <span>Encrypted shop &amp; document access</span>
          </div>
          <span className="font-semibold text-slate-400">PrintFlow v2</span>
        </div>
      </aside>

      {/* Right Auth Workspace */}
      <main className="lg:col-span-6 xl:col-span-7 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-[440px]">{children}</div>
      </main>
    </div>
  );
}

/* ─────────────────────────────────────────────
   CLERK HOOK-POWERED AUTH PANEL (CORE 3 / v7)
   ───────────────────────────────────────────── */

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!pw) return { score: 0, label: "", color: "bg-slate-200" };
  let pts = 0;
  if (pw.length >= 8) pts++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) pts++;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) pts++;
  if (pts <= 1) return { score: 1, label: "Weak", color: "bg-red-500" };
  if (pts === 2) return { score: 2, label: "Fair", color: "bg-amber-500" };
  return { score: 3, label: "Strong", color: "bg-emerald-600" };
}

function ClerkCustomAuthPanel({ initialMode }: { initialMode: AuthMode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isSignedIn } = useClerkSessionAuth();
  const { signIn, errors: signInErrors, fetchStatus: signInFetchStatus } =
    useSignIn();
  const { signUp, errors: signUpErrors, fetchStatus: signUpFetchStatus } =
    useSignUp();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [subFlow, setSubFlow] = useState<
    "default" | "forgot-email" | "forgot-code"
  >("default");

  // Shared form fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // OTP / MFA / Reset verification code
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isSignedIn && pathname !== "/") {
      router.replace("/");
    }
  }, [isSignedIn, pathname, router]);

  const navigateAfterAuth = async () => {
    if (signIn.status === "complete") {
      await signIn.finalize({
        navigate: ({ decorateUrl }) => {
          const url = decorateUrl("/");
          if (url.startsWith("http")) {
            window.location.href = url;
          } else {
            router.push(url);
          }
        },
      });
      return;
    }

    if (signUp.status === "complete") {
      await signUp.finalize({
        navigate: ({ decorateUrl }) => {
          const url = decorateUrl("/");
          if (url.startsWith("http")) {
            window.location.href = url;
          } else {
            router.push(url);
          }
        },
      });
    }
  };

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode);
    setSubFlow("default");
    setLocalError(null);
    setStatusNotice(null);
    setCode("");
    void signIn.reset();
    void signUp.reset();
  };

  const handleGoogleSSO = async () => {
    setLocalError(null);
    setStatusNotice(null);
    if (mode === "sign-in") {
      const { error } = await signIn.sso({
        strategy: "oauth_google",
        redirectUrl: "/",
        redirectCallbackUrl: "/sso-callback",
      });
      if (error) {
        setLocalError(error.longMessage || error.message);
      }
    } else {
      const { error } = await signUp.sso({
        strategy: "oauth_google",
        redirectUrl: "/",
        redirectCallbackUrl: "/sso-callback",
      });
      if (error) {
        setLocalError(error.longMessage || error.message);
      }
    }
  };

  /* ── SIGN IN SUBMIT ── */
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);

    const { error } = await signIn.password({
      emailAddress: email.trim(),
      password,
    });
    if (error) {
      setLocalError(error.longMessage || error.message);
      return;
    }

    if (
      signIn.status === "needs_second_factor" ||
      signIn.status === "needs_client_trust"
    ) {
      const hasEmailSecond = signIn.supportedSecondFactors?.some(
        (f) => f.strategy === "email_code"
      );
      const hasPhoneSecond = signIn.supportedSecondFactors?.some(
        (f) => f.strategy === "phone_code"
      );
      if (hasEmailSecond) {
        await signIn.mfa.sendEmailCode();
        setStatusNotice(`Verification code sent to ${email.trim()}.`);
      } else if (hasPhoneSecond) {
        await signIn.mfa.sendPhoneCode();
        setStatusNotice("Verification code sent to your registered phone.");
      }
      return;
    }

    if (signIn.status === "complete") {
      await navigateAfterAuth();
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = code.trim();
    if (!trimmed) {
      setLocalError("Enter your verification code.");
      return;
    }

    const factors = signIn.supportedSecondFactors || [];
    let result: { error: { message: string; longMessage?: string } | null };
    if (useBackupCode) {
      result = await signIn.mfa.verifyBackupCode({ code: trimmed });
    } else if (factors.some((f) => f.strategy === "totp")) {
      result = await signIn.mfa.verifyTOTP({ code: trimmed });
    } else if (factors.some((f) => f.strategy === "phone_code")) {
      result = await signIn.mfa.verifyPhoneCode({ code: trimmed });
    } else {
      result = await signIn.mfa.verifyEmailCode({ code: trimmed });
    }

    if (result.error) {
      setLocalError(result.error.longMessage || result.error.message);
      return;
    }

    if (signIn.status === "complete") {
      await navigateAfterAuth();
    }
  };

  /* ── FORGOT PASSWORD FLOW ── */
  const handleSendResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setLocalError("Enter your account email address first.");
      return;
    }
    const { error: createErr } = await signIn.create({
      identifier: cleanEmail,
    });
    if (createErr) {
      setLocalError(createErr.longMessage || createErr.message);
      return;
    }
    const { error: sendErr } = await signIn.resetPasswordEmailCode.sendCode();
    if (sendErr) {
      setLocalError(sendErr.longMessage || sendErr.message);
      return;
    }
    setStatusNotice(`Password reset code sent to ${cleanEmail}.`);
    setSubFlow("forgot-code");
  };

  const handleSubmitNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const { error: verifyErr } =
      await signIn.resetPasswordEmailCode.verifyCode({
        code: code.trim(),
      });
    if (verifyErr) {
      setLocalError(verifyErr.longMessage || verifyErr.message);
      return;
    }
    const { error: submitErr } =
      await signIn.resetPasswordEmailCode.submitPassword({
        password: newPassword,
      });
    if (submitErr) {
      setLocalError(submitErr.longMessage || submitErr.message);
      return;
    }
    if (signIn.status === "complete") {
      await navigateAfterAuth();
    }
  };

  /* ── SIGN UP SUBMIT & VERIFY ── */
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusNotice(null);

    const { error } = await signUp.password({
      emailAddress: email.trim(),
      password,
      ...(firstName.trim() ? { firstName: firstName.trim() } : {}),
      ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
    });
    if (error) {
      setLocalError(error.longMessage || error.message);
      return;
    }

    if (
      signUp.status === "missing_requirements" &&
      signUp.unverifiedFields.includes("email_address")
    ) {
      const { error: sendErr } = await signUp.verifications.sendEmailCode();
      if (sendErr) {
        setLocalError(sendErr.longMessage || sendErr.message);
        return;
      }
      setStatusNotice(`We sent a 6-digit verification code to ${email.trim()}.`);
      return;
    }

    if (signUp.status === "complete") {
      await navigateAfterAuth();
    }
  };

  const handleSignUpVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const { error } = await signUp.verifications.verifyEmailCode({
      code: code.trim(),
    });
    if (error) {
      setLocalError(error.longMessage || error.message);
      return;
    }
    if (signUp.status === "complete") {
      await navigateAfterAuth();
    }
  };

  const isBusy =
    signInFetchStatus === "fetching" || signUpFetchStatus === "fetching";

  const needsSignInMfa =
    mode === "sign-in" &&
    (signIn.status === "needs_second_factor" ||
      signIn.status === "needs_client_trust");

  const needsSignUpVerify =
    mode === "sign-up" &&
    signUp.status === "missing_requirements" &&
    signUp.unverifiedFields.includes("email_address");

  const activeGlobalError =
    localError ||
    (mode === "sign-in"
      ? signInErrors?.global?.[0]?.longMessage ||
        signInErrors?.global?.[0]?.message ||
        signInErrors?.fields?.identifier?.message ||
        signInErrors?.fields?.password?.message ||
        signInErrors?.fields?.code?.message
      : signUpErrors?.global?.[0]?.longMessage ||
        signUpErrors?.global?.[0]?.message ||
        signUpErrors?.fields?.emailAddress?.message ||
        signUpErrors?.fields?.password?.message ||
        signUpErrors?.fields?.code?.message) ||
    null;

  const strength = getPasswordStrength(password);

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/5 p-6 sm:p-8 space-y-5">
      {/* Unified Sign-In / Sign-Up Tab Switcher */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-in"}
            onClick={() => handleModeSwitch("sign-in")}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "sign-in"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-up"}
            onClick={() => handleModeSwitch("sign-up")}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "sign-up"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Create Account
          </button>
        </div>

        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
            {needsSignInMfa
              ? "Verify your identity"
              : needsSignUpVerify
                ? "Check your email"
                : subFlow === "forgot-email"
                  ? "Reset your password"
                  : subFlow === "forgot-code"
                    ? "Enter reset code"
                    : mode === "sign-in"
                      ? "Welcome back to PrintFlow"
                      : "Create your PrintFlow account"}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {needsSignInMfa
              ? "Enter the verification code from your email or authenticator app."
              : needsSignUpVerify
                ? `Enter the 6-digit verification code sent to ${email}.`
                : mode === "sign-in"
                  ? "Sign in to manage print orders, editing, and center pricing."
                  : "Set up your print shop portal or customer workspace in seconds."}
          </p>
        </div>
      </div>

      {/* Notices & Errors */}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-start gap-2">
          <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
          <span>{statusNotice}</span>
        </div>
      )}

      {activeGlobalError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600" />
          <span>{activeGlobalError}</span>
        </div>
      )}

      {/* ─── MFA VERIFICATION VIEW ─── */}
      {needsSignInMfa ? (
        <form onSubmit={handleMfaVerify} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pf-mfa-code"
              className="block text-xs font-bold text-slate-700"
            >
              Verification Code
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="pf-mfa-code"
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={useBackupCode}
              onChange={(e) => setUseBackupCode(e.target.checked)}
              className="accent-rose-600 rounded"
            />
            <span>Use an account backup code instead</span>
          </label>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 cursor-pointer"
          >
            <span>{isBusy ? "Verifying..." : "Verify & Sign In"}</span>
            {!isBusy && <ArrowRight size={16} />}
          </button>

          <button
            type="button"
            onClick={() => handleModeSwitch("sign-in")}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span>Start over</span>
          </button>
        </form>
      ) : needsSignUpVerify ? (
        /* ─── SIGN UP EMAIL OTP VERIFICATION VIEW ─── */
        <form onSubmit={handleSignUpVerifyCode} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pf-signup-code"
              className="block text-xs font-bold text-slate-700"
            >
              6-Digit Verification Code
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="pf-signup-code"
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter code"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 cursor-pointer"
          >
            <span>{isBusy ? "Verifying..." : "Verify & Complete Sign Up"}</span>
            {!isBusy && <ArrowRight size={16} />}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={async () => {
                setLocalError(null);
                const { error } = await signUp.verifications.sendEmailCode();
                if (error) {
                  setLocalError(error.longMessage || error.message);
                } else {
                  setStatusNotice(`Sent a fresh code to ${email.trim()}.`);
                }
              }}
              className="font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              Resend code
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("sign-up")}
              className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Change email
            </button>
          </div>
        </form>
      ) : subFlow === "forgot-email" ? (
        /* ─── FORGOT PASSWORD: REQUEST CODE ─── */
        <form onSubmit={handleSendResetCode} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pf-reset-email"
              className="block text-xs font-bold text-slate-700"
            >
              Account Email
            </label>
            <div className="relative">
              <Mail
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="pf-reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@printshop.com"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{isBusy ? "Sending code..." : "Send Reset Code"}</span>
            {!isBusy && <ArrowRight size={16} />}
          </button>

          <button
            type="button"
            onClick={() => {
              setSubFlow("default");
              setLocalError(null);
            }}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span>Back to Sign In</span>
          </button>
        </form>
      ) : subFlow === "forgot-code" ? (
        /* ─── FORGOT PASSWORD: VERIFY CODE & NEW PASSWORD ─── */
        <form onSubmit={handleSubmitNewPassword} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pf-reset-code"
              className="block text-xs font-bold text-slate-700"
            >
              Email Reset Code
            </label>
            <input
              id="pf-reset-code"
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pf-new-password"
              className="block text-xs font-bold text-slate-700"
            >
              New Password
            </label>
            <input
              id="pf-new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{isBusy ? "Updating..." : "Reset Password & Sign In"}</span>
            {!isBusy && <ArrowRight size={16} />}
          </button>
        </form>
      ) : (
        /* ─── MAIN SIGN IN / SIGN UP VIEW ─── */
        <>
          <button
            type="button"
            onClick={handleGoogleSSO}
            disabled={isBusy}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 text-sm font-bold flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
          >
            <GoogleGlyph />
            <span>
              {mode === "sign-in"
                ? "Continue with Google"
                : "Sign up with Google"}
            </span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              or with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {mode === "sign-in" ? (
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="pf-signin-email"
                  className="block text-xs font-bold text-slate-700"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="pf-signin-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@printcenter.com"
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pf-signin-password"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSubFlow("forgot-email");
                      setLocalError(null);
                      setStatusNotice(null);
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="pf-signin-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 transition-colors cursor-pointer"
              >
                <span>{isBusy ? "Signing in..." : "Sign In to PrintFlow"}</span>
                {!isBusy && <ArrowRight size={16} />}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="pf-signup-first"
                    className="block text-xs font-bold text-slate-700"
                  >
                    First Name
                  </label>
                  <div className="relative">
                    <UserIcon
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="pf-signup-first"
                      type="text"
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Rajesh"
                      required
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="pf-signup-last"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Last Name
                  </label>
                  <input
                    id="pf-signup-last"
                    type="text"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Sharma"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pf-signup-email"
                  className="block text-xs font-bold text-slate-700"
                >
                  Work Email
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="pf-signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@printcenter.com"
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pf-signup-password"
                  className="block text-xs font-bold text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="pf-signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {password.length > 0 && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <div className="flex-1 grid grid-cols-3 gap-1">
                      {[1, 2, 3].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= step
                              ? strength.color
                              : "bg-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      {strength.label}
                    </span>
                  </div>
                )}
              </div>

              {/* Clerk Smart CAPTCHA mount point required for custom sign-up flows */}
              <div id="clerk-captcha" />

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 transition-colors cursor-pointer"
              >
                <span>
                  {isBusy ? "Creating account..." : "Create PrintFlow Account"}
                </span>
                {!isBusy && <ArrowRight size={16} />}
              </button>
            </form>
          )}
        </>
      )}

      {/* Unified Footer Route Switcher */}
      <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
        {mode === "sign-in" ? (
          <span>
            New to PrintFlow?{" "}
            <Link
              href="/sign-up"
              onClick={(e) => {
                e.preventDefault();
                handleModeSwitch("sign-up");
              }}
              className="font-bold text-rose-600 hover:text-rose-700"
            >
              Create an account
            </Link>
          </span>
        ) : (
          <span>
            Already have an account?{" "}
            <Link
              href="/sign-in"
              onClick={(e) => {
                e.preventDefault();
                handleModeSwitch("sign-in");
              }}
              className="font-bold text-rose-600 hover:text-rose-700"
            >
              Sign in instead
            </Link>
          </span>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   LOCAL AUTH FALLBACK PANEL (WHEN CLERK ENV UNSET)
   ───────────────────────────────────────────── */

function LocalCustomAuthPanel({ initialMode }: { initialMode: AuthMode }) {
  const router = useRouter();
  const { login, signup, isLoading } = useAuth();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (mode === "sign-in") {
        await login(email.trim(), password);
      } else {
        await signup(
          fullName.trim() || email.split("@")[0],
          email.trim(),
          password,
          "PRINT_CENTER_OWNER"
        );
      }
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Authentication failed. Check your credentials."
      );
    }
  };

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/5 p-6 sm:p-8 space-y-5">
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-in"}
            onClick={() => {
              setMode("sign-in");
              setError(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "sign-in"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sign-up"}
            onClick={() => {
              setMode("sign-up");
              setError(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "sign-up"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Create Account
          </button>
        </div>

        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
            {mode === "sign-in"
              ? "Welcome back to PrintFlow"
              : "Create your PrintFlow account"}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {mode === "sign-in"
              ? "Sign in to access your shop queue and print workspace."
              : "Start managing your print studio in seconds."}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "sign-up" && (
          <div className="space-y-1.5">
            <label
              htmlFor="pf-local-name"
              className="block text-xs font-bold text-slate-700"
            >
              Full Name
            </label>
            <div className="relative">
              <UserIcon
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="pf-local-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rajesh Sharma"
                required
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="pf-local-email"
            className="block text-xs font-bold text-slate-700"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="pf-local-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@printcenter.com"
              required
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="pf-local-password"
            className="block text-xs font-bold text-slate-700"
          >
            Password
          </label>
          <div className="relative">
            <Lock
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="pf-local-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-55 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-rose-600/20 cursor-pointer"
        >
          <span>
            {isLoading
              ? mode === "sign-in"
                ? "Signing in..."
                : "Creating account..."
              : mode === "sign-in"
                ? "Sign In to PrintFlow"
                : "Create PrintFlow Account"}
          </span>
          {!isLoading && <ArrowRight size={16} />}
        </button>
      </form>

      <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
        {mode === "sign-in" ? (
          <span>
            New to PrintFlow?{" "}
            <Link
              href="/sign-up"
              onClick={(e) => {
                e.preventDefault();
                setMode("sign-up");
              }}
              className="font-bold text-rose-600 hover:text-rose-700"
            >
              Create an account
            </Link>
          </span>
        ) : (
          <span>
            Already have an account?{" "}
            <Link
              href="/sign-in"
              onClick={(e) => {
                e.preventDefault();
                setMode("sign-in");
              }}
              className="font-bold text-rose-600 hover:text-rose-700"
            >
              Sign in instead
            </Link>
          </span>
        )}
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 flex items-start gap-2">
        <ShieldCheck size={14} className="shrink-0 mt-0.5 text-slate-400" />
        <span>
          Google Sign-In activates automatically once Clerk environment keys (
          <code className="font-mono text-[10px] text-slate-700">
            NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
          </code>{" "}
          &amp;{" "}
          <code className="font-mono text-[10px] text-slate-700">
            CLERK_SECRET_KEY
          </code>
          ) are configured in this deployment.
        </span>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   UNIFIED PUBLIC EXPORT
   ───────────────────────────────────────────── */

export function PrintFlowSsoCallbackCard({
  label = "Completing PrintFlow sign-in...",
}: {
  label?: string;
}) {
  const { isConfigured: clerkActive } = useClerkConfig();
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="max-w-sm w-full rounded-3xl bg-white border border-slate-200 p-8 shadow-xl shadow-slate-900/5 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-700 text-white flex items-center justify-center mx-auto shadow-md shadow-rose-600/20">
          <Printer size={22} />
        </div>
        <div className="flex items-center justify-center gap-2 text-slate-800 text-sm font-bold">
          <Loader2 size={16} className="animate-spin text-rose-600" />
          <span>{label}</span>
        </div>
        <p className="text-xs text-slate-500">
          Verifying your account and redirecting to your workspace.
        </p>
        {clerkActive && <AuthenticateWithRedirectCallback />}
        <div id="clerk-captcha" />
      </div>
    </div>
  );
}

export function PrintFlowAuthExperience({
  initialMode = "sign-in",
}: {
  initialMode?: AuthMode;
}) {
  const { isConfigured: clerkActive } = useClerkConfig();

  return (
    <PrintFlowAuthShell>
      {clerkActive ? (
        <ClerkCustomAuthPanel initialMode={initialMode} />
      ) : (
        <LocalCustomAuthPanel initialMode={initialMode} />
      )}
    </PrintFlowAuthShell>
  );
}
