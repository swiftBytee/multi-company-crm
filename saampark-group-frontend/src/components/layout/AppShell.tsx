"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const isSidebarCollapsed = useUIStore((s) => s.isSidebarCollapsed);
  const { token, user, hydrated } = useAuthStore();

  React.useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      router.replace("/login");
    }
  }, [hydrated, token, router]);

  if (!hydrated || !token || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
          <span className="h-4 w-4 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
          Loading workspace...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden">
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[420px] h-[420px] rounded-full bg-primary/5 blur-[110px]" />
        <div className="absolute -bottom-32 -right-32 w-[420px] h-[420px] rounded-full bg-indigo-500/5 blur-[110px]" />
      </div>

      <Sidebar />
      <Topbar />

      <main
        style={{ paddingLeft: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }}
        className="relative z-10 pt-16 min-h-screen transition-[padding-left] duration-200"
      >
        <div className="p-3 sm:p-5 lg:p-6 max-w-[1800px] mx-auto w-full min-w-0">
          {children}
        </div>
      </main>
    </div>
  );
}
