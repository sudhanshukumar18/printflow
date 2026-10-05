/* =============================================
   PrintFlow — Auth Client
   Migrated from Better Auth to Clerk (@clerk/nextjs)
   ============================================= */

"use client";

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
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("placeholder"),
};

export default authClient;
