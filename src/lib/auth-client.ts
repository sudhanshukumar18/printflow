/* =============================================
   PrintFlow — Auth Client
   Migrated from Better Auth to Clerk (@clerk/nextjs)
   ============================================= */

"use client";

import { isValidClerkPublishableKey } from "@/components/auth/clerk-provider-wrapper";

export {
  useUser,
  useAuth as useClerkAuth,
  useClerk,
  useSignIn,
  useSignUp,
} from "@clerk/nextjs";

/**
 * Clerk client helper for client-side authentication routines.
 */
export const authClient = {
  provider: "clerk" as const,
  isConfigured: () =>
    isValidClerkPublishableKey(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
};

export default authClient;
