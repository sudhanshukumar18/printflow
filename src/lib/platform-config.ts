import type { PlatformConfig } from "./types";
import { DEFAULT_PLATFORM_CONFIG } from "./types";

export const LOCAL_CONFIG_KEY = "printflow_platform_config";

export function getCachedPlatformConfig(): PlatformConfig {
  if (typeof window === "undefined") return DEFAULT_PLATFORM_CONFIG;
  try {
    const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PLATFORM_CONFIG, ...parsed };
    }
  } catch {}
  return DEFAULT_PLATFORM_CONFIG;
}
