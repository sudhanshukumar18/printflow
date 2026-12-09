"use client";

import React from "react";
import { usePathname } from "next/navigation";
import {
  PrintFlowAuthExperience,
  PrintFlowSsoCallbackCard,
} from "@/components/auth/printflow-auth-ui";

export default function SignUpPage() {
  const pathname = usePathname();
  if (pathname?.includes("sso-callback")) {
    return <PrintFlowSsoCallbackCard label="Completing registration..." />;
  }

  return <PrintFlowAuthExperience initialMode="sign-up" />;
}
