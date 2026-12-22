"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { ConfirmProvider } from "@/common/hooks/useConfirm";
import { useTenantStore } from "@/store/useTenantStore";
import { TenantThemeSync } from "./TenantThemeSync";

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0,
            refetchOnMount: "always",
            refetchOnWindowFocus: true,
            retry: 1,
          },
        },
      })
  );

  const hydrate = useTenantStore((s) => s.hydrate);
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <TenantThemeSync />
        <ConfirmProvider>
          {children}
          <Toaster position="top-right" richColors closeButton toastOptions={{ className: "rounded-sm text-xs" }} />
        </ConfirmProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
