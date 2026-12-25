"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useTenantStore, type RolePermissionItem, type TenantUser } from "@/store/useTenantStore";
import { PageShellSkeleton } from "@/common/components/Skeleton";
import { Button } from "@/common/components/ui/button";

const ROUTE_MODULE_MAP: Array<{ prefix: string; moduleCode: string }> = [
  { prefix: "/leads", moduleCode: "LEADS" },
  { prefix: "/clients", moduleCode: "CLIENTS" },
  { prefix: "/whatsapp", moduleCode: "WHATSAPP" },
  { prefix: "/quotations", moduleCode: "QUOTATIONS" },
  { prefix: "/invoices", moduleCode: "INVOICES" },
  { prefix: "/accounts", moduleCode: "ACCOUNTS_OR_EXPENSES" },
  { prefix: "/recurring-expenses", moduleCode: "RECURRING_EXPENSES" },
  { prefix: "/services", moduleCode: "SERVICES" },
  { prefix: "/ecommerce", moduleCode: "ECOMMERCE" },
  { prefix: "/engagements", moduleCode: "SUBSCRIPTIONS" },
  { prefix: "/projects", moduleCode: "PROJECTS" },
  { prefix: "/tasks", moduleCode: "TASKS" },
  { prefix: "/tickets", moduleCode: "SUPPORT" },
  { prefix: "/legal-services", moduleCode: "LEGAL_SERVICES" },
  { prefix: "/partners", moduleCode: "PARTNERS" },
  { prefix: "/hr", moduleCode: "HR" },
  { prefix: "/kyc-verification", moduleCode: "HR" },
  { prefix: "/attendance", moduleCode: "ATTENDANCE" },
  { prefix: "/field-tracking", moduleCode: "FIELD_TRACKING" },
  { prefix: "/payroll", moduleCode: "PAYROLL" },
  { prefix: "/hrm-lifecycle", moduleCode: "HRM_LIFECYCLE" },
  { prefix: "/documents", moduleCode: "ID_CARDS" },
  { prefix: "/reminders", moduleCode: "REMINDERS" },
  { prefix: "/approvals", moduleCode: "APPROVALS" },
  { prefix: "/reports", moduleCode: "REPORTS" },
  { prefix: "/branches", moduleCode: "SETTINGS" },
  { prefix: "/rbac", moduleCode: "USERS" },
  { prefix: "/settings", moduleCode: "SETTINGS" },
  { prefix: "/collab", moduleCode: "COLLABORATION" },
];

function RouteFreshWrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const routeKey = pathname;
  const reloadTick = useUIStore((s) => s.reloadTick);
  const canViewModule = useTenantStore((s) => s.canViewModule);
  const qc = useQueryClient();

  const [visitSeq, setVisitSeq] = useState(0);
  const lastRouteRef = useRef<string>(routeKey);

  useEffect(() => {
    if (lastRouteRef.current !== routeKey) {
      lastRouteRef.current = routeKey;
      setVisitSeq((v) => v + 1);
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "topbar-branches" });
    }
  }, [routeKey, qc]);

  const matchedRule = ROUTE_MODULE_MAP.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  const isAllowedRoute = !matchedRule ? true : matchedRule.moduleCode === "ACCOUNTS_OR_EXPENSES" ? (canViewModule("ACCOUNTS") || canViewModule("EXPENSES")) : canViewModule(matchedRule.moduleCode);
  if (matchedRule && !isAllowedRoute) {
    return (
      <div className="card-3d max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <ShieldAlert size={36} className="text-rose-600 mx-auto" />
        <h2 className="text-base font-extrabold text-foreground">Access Restricted</h2>
        <p className="text-xs text-muted-foreground">
          Your role preset or custom access policy does not permit viewing <strong>{matchedRule.moduleCode.replaceAll("_", " ")}</strong>.
        </p>
        <Link href="/dashboard" className="inline-block"><Button size="sm">Return to Dashboard</Button></Link>
      </div>
    );
  }

  return <div key={`${routeKey}::${visitSeq}::${reloadTick}`}>{children}</div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const isMobile = useIsMobile();
  const isSidebarCollapsed = useUIStore((s) => s.isSidebarCollapsed);
  const { token, user, hydrated, syncLiveProfile } = useTenantStore();
  const syncedMeRef = useRef(false);

  useEffect(() => {
    if (!hydrated || !token || syncedMeRef.current) return;
    syncedMeRef.current = true;
    apiClient
      .get<{ user?: Partial<TenantUser>; permissions?: RolePermissionItem[] }>("/api/auth/me")
      .then((res) => { if (res.data) syncLiveProfile({ user: res.data.user, permissions: res.data.permissions }); })
      .catch(() => { /* 401 handled in apiClient */ });
  }, [hydrated, token, syncLiveProfile]);

  if (!hydrated) return <div className="min-h-screen bg-background p-6 max-w-[1600px] mx-auto"><PageShellSkeleton /></div>;

  if (!token || !user) {
    const groupLoginUrl = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "";
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="card-3d max-w-md w-full p-6 text-center space-y-3">
          <h1 className="text-base font-extrabold text-foreground">Sign In Required</h1>
          <p className="text-xs text-muted-foreground">Sign in directly with your company credentials to access your workspace.</p>
          <div className="flex flex-col items-center gap-2 pt-1">
            <Link href="/login" className="w-full"><Button className="w-full">Sign In to Company Workspace</Button></Link>
            <Link href="/client-login" className="text-xs font-semibold text-primary hover:underline">Client 360° Portal Login</Link>
            {groupLoginUrl && <a href={groupLoginUrl} className="text-[11px] text-muted-foreground hover:text-primary hover:underline">Executive Group SSO Login</a>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden">
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 left-[12%] w-[480px] h-[480px] rounded-full bg-blue-400/10 blur-[130px]" />
        <div className="absolute top-[30%] -right-32 w-[440px] h-[440px] rounded-full bg-indigo-400/10 blur-[130px]" />
        <div className="absolute -bottom-32 left-[35%] w-[420px] h-[420px] rounded-full bg-emerald-400/8 blur-[130px]" />
      </div>
      <Sidebar />
      <Topbar />
      <main style={{ paddingLeft: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }} className="relative z-10 pt-16 min-h-screen transition-[padding-left] duration-200">
        <div className="p-3.5 sm:p-5 lg:p-6 max-w-[1800px] mx-auto w-full min-w-0">
          <Suspense fallback={<PageShellSkeleton />}><RouteFreshWrapper>{children}</RouteFreshWrapper></Suspense>
        </div>
      </main>
    </div>
  );
}
