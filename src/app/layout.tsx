import type { Metadata } from "next";
import "./globals.css";
import { ClerkProviderWrapper } from "@/components/auth/clerk-provider-wrapper";
import { ClerkAuthSync } from "@/components/auth/clerk-auth-sync";
import { AuthProvider } from "@/contexts/auth-context";
import { OrderStoreProvider } from "@/contexts/order-store-context";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ServiceWorkerCleanup } from "@/components/common/service-worker-cleanup";
import { AppQueryProvider } from "@/components/providers/app-query-provider";

export const metadata: Metadata = {
  title: "PrintFlow — Print Without the Queue",
  description:
    "Upload your document, choose how you want it printed, pay online, and collect it when it's ready. PrintFlow makes printing effortless.",
  keywords: ["printing", "xerox", "document printing", "online print order"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkPublishableKey = (
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    process.env.CLERK_PUBLISHABLE_KEY ||
    ""
  )
    .replace(/^["']|["']$/g, "")
    .trim();

  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#f0f4f8" />
      </head>
      <body>
        <ThemeProvider>
          <ClerkProviderWrapper publishableKey={clerkPublishableKey}>
            <AuthProvider>
              <ClerkAuthSync />
              <ServiceWorkerCleanup />
              <OrderStoreProvider>
                <AppQueryProvider>
                  {/* Background Blobs */}
                  <div className="pf-bg-pattern" aria-hidden="true">
                    <div className="pf-bg-blob pf-bg-blob-1" />
                    <div className="pf-bg-blob pf-bg-blob-2" />
                    <div className="pf-bg-blob pf-bg-blob-3" />
                  </div>
                  {children}
                </AppQueryProvider>
              </OrderStoreProvider>
        </AuthProvider>
        </ClerkProviderWrapper>
        </ThemeProvider>
      </body>
    </html>

  );
}
