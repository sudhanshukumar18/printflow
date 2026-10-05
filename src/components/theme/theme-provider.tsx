"use client";

import React, { useEffect, useLayoutEffect } from "react";
import { initTheme } from "@/lib/theme";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useIsomorphicLayoutEffect(() => {
    initTheme();
  }, []);

  return <>{children}</>;
}
