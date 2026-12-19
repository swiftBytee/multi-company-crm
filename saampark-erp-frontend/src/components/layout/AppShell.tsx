"use client";

import * as React from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useTenantStore } from "@/store/useTenantStore";
import { Button } from "@/common/components/ui/button";

export function AppShell({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const isSidebarCollapsed = useUIStore((s) => s.isSidebarCollapsed);
  const { token, user, hydrated } = useTenantStore();

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <span className="h-5 w-5 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
      </div>
    );
  }

  if (!token || !user) {
    const loginUrl = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "http://localhost:3000/login";
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="card-3d max-w-md w-full p-6 text-center space-y-3">
          <h1 className="text-base font-extrabold text-foreground">Session Required</h1>
          <p className="text-xs text-muted-foreground">
            Sign in through the Saampark Group portal to establish your secure single sign-on session for this company.
          </p>
          <a href={loginUrl} className="inline-block">
            <Button>Go to Saampark Group Login</Button>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden">
      {/* Soft colorful pastel ambient backdrop glows */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 left-[12%] w-[480px] h-[480px] rounded-full bg-blue-400/10 blur-[130px]" />
        <div className="absolute top-[30%] -right-32 w-[440px] h-[440px] rounded-full bg-indigo-400/10 blur-[130px]" />
        <div className="absolute -bottom-32 left-[35%] w-[420px] h-[420px] rounded-full bg-emerald-400/8 blur-[130px]" />
      </div>

      <Sidebar />
      <Topbar />

      <main
        style={{ paddingLeft: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }}
        className="relative z-10 pt-16 min-h-screen transition-[padding-left] duration-200"
      >
        <div className="p-3.5 sm:p-5 lg:p-6 max-w-[1800px] mx-auto w-full min-w-0">
          {children}
        </div>
      </main>
    </div>
  );
}
