/* =============================================
   PrintFlow — Theme & Appearance Engine
   5 Accent Color Themes with Dynamic CSS Variable Injection
   ============================================= */

export type ThemeId = "ocean-blue" | "violet" | "rose" | "emerald" | "amber";

export interface ColorTheme {
  id: ThemeId;
  name: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  gradient: string;
  variables: Record<string, string>;
}

export const THEMES: ColorTheme[] = [
  {
    id: "violet",
    name: "Violet",
    description: "Modern & vibrant purple gradient, ideal for medical & modern SaaS",
    primaryColor: "#7c3aed",
    secondaryColor: "#6366f1",
    gradient: "linear-gradient(135deg, #6366f1, #7c3aed)",
    variables: {
      "--pf-blue-50": "#f5f3ff",
      "--pf-blue-100": "#ede9fe",
      "--pf-blue-200": "#ddd6fe",
      "--pf-blue-300": "#c4b5fd",
      "--pf-blue-400": "#a78bfa",
      "--pf-blue-500": "#8b5cf6",
      "--pf-blue-600": "#7c3aed",
      "--pf-blue-700": "#6d28d9",
      "--pf-accent": "#7c3aed",
      "--pf-accent-gradient": "linear-gradient(135deg, #6366f1, #7c3aed)",
      "--pf-accent-gradient-hover": "linear-gradient(135deg, #4f46e5, #6d28d9)",
      "--pf-accent-light": "rgba(124, 58, 237, 0.1)",
      "--pf-accent-shadow": "rgba(124, 58, 237, 0.35)",
    },
  },
  {
    id: "ocean-blue",
    name: "Ocean Blue",
    description: "Classic PrintFlow high-trust azure & cobalt blue",
    primaryColor: "#2563eb",
    secondaryColor: "#3b82f6",
    gradient: "linear-gradient(135deg, #3b82f6, #1d4ed8)",
    variables: {
      "--pf-blue-50": "#eff6ff",
      "--pf-blue-100": "#dbeafe",
      "--pf-blue-200": "#bfdbfe",
      "--pf-blue-300": "#93c5fd",
      "--pf-blue-400": "#60a5fa",
      "--pf-blue-500": "#3b82f6",
      "--pf-blue-600": "#2563eb",
      "--pf-blue-700": "#1d4ed8",
      "--pf-accent": "#2563eb",
      "--pf-accent-gradient": "linear-gradient(135deg, #3b82f6, #1d4ed8)",
      "--pf-accent-gradient-hover": "linear-gradient(135deg, #2563eb, #1e40af)",
      "--pf-accent-light": "rgba(37, 99, 235, 0.1)",
      "--pf-accent-shadow": "rgba(37, 99, 235, 0.35)",
    },
  },
  {
    id: "rose",
    name: "Rose",
    description: "Energetic crimson & bright rose for standout retail counters",
    primaryColor: "#e11d48",
    secondaryColor: "#f43f5e",
    gradient: "linear-gradient(135deg, #f43f5e, #be123c)",
    variables: {
      "--pf-blue-50": "#fff1f2",
      "--pf-blue-100": "#ffe4e6",
      "--pf-blue-200": "#fecdd3",
      "--pf-blue-300": "#fda4af",
      "--pf-blue-400": "#fb7185",
      "--pf-blue-500": "#f43f5e",
      "--pf-blue-600": "#e11d48",
      "--pf-blue-700": "#be123c",
      "--pf-accent": "#e11d48",
      "--pf-accent-gradient": "linear-gradient(135deg, #f43f5e, #be123c)",
      "--pf-accent-gradient-hover": "linear-gradient(135deg, #e11d48, #9f1239)",
      "--pf-accent-light": "rgba(225, 29, 72, 0.1)",
      "--pf-accent-shadow": "rgba(225, 29, 72, 0.35)",
    },
  },
  {
    id: "emerald",
    name: "Emerald",
    description: "Organic & crisp forest emerald, clean eco-friendly vibe",
    primaryColor: "#059669",
    secondaryColor: "#10b981",
    gradient: "linear-gradient(135deg, #10b981, #047857)",
    variables: {
      "--pf-blue-50": "#ecfdf5",
      "--pf-blue-100": "#d1fae5",
      "--pf-blue-200": "#a7f3d0",
      "--pf-blue-300": "#6ee7b7",
      "--pf-blue-400": "#34d399",
      "--pf-blue-500": "#10b981",
      "--pf-blue-600": "#059669",
      "--pf-blue-700": "#047857",
      "--pf-accent": "#059669",
      "--pf-accent-gradient": "linear-gradient(135deg, #10b981, #047857)",
      "--pf-accent-gradient-hover": "linear-gradient(135deg, #059669, #065f46)",
      "--pf-accent-light": "rgba(5, 150, 105, 0.1)",
      "--pf-accent-shadow": "rgba(5, 150, 105, 0.35)",
    },
  },
  {
    id: "amber",
    name: "Amber",
    description: "Warm golden amber & sunburst for high visibility",
    primaryColor: "#d97706",
    secondaryColor: "#f59e0b",
    gradient: "linear-gradient(135deg, #f59e0b, #b45309)",
    variables: {
      "--pf-blue-50": "#fffbeb",
      "--pf-blue-100": "#fef3c7",
      "--pf-blue-200": "#fde68a",
      "--pf-blue-300": "#fcd34d",
      "--pf-blue-400": "#fbbf24",
      "--pf-blue-500": "#f59e0b",
      "--pf-blue-600": "#d97706",
      "--pf-blue-700": "#b45309",
      "--pf-accent": "#d97706",
      "--pf-accent-gradient": "linear-gradient(135deg, #f59e0b, #b45309)",
      "--pf-accent-gradient-hover": "linear-gradient(135deg, #d97706, #92400e)",
      "--pf-accent-light": "rgba(217, 119, 6, 0.1)",
      "--pf-accent-shadow": "rgba(217, 119, 6, 0.35)",
    },
  },
];

export const DEFAULT_THEME_ID: ThemeId = "violet";

/**
 * Apply theme variables immediately to :root without page reload.
 */
export function applyTheme(themeId: ThemeId): void {
  if (typeof document === "undefined") return;

  const theme = THEMES.find((t) => t.id === themeId) || THEMES[0];
  const root = document.documentElement;

  Object.entries(theme.variables).forEach(([key, val]) => {
    root.style.setProperty(key, val);
  });

  try {
    localStorage.setItem("printflow_theme", themeId);
  } catch {}

  // Dispatch custom event for reactive components
  window.dispatchEvent(new CustomEvent("printflow:theme-change", { detail: { themeId } }));
}

/**
 * Get current saved theme id.
 */
export function getSavedThemeId(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME_ID;
  try {
    const saved = localStorage.getItem("printflow_theme") as ThemeId;
    if (saved && THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {}
  return DEFAULT_THEME_ID;
}

/**
 * Initializes theme on page load.
 */
export function initTheme(): void {
  const current = getSavedThemeId();
  applyTheme(current);
}
