"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { Bell, Building2, ExternalLink, GitBranch, LogOut, Menu, Moon, Search, ShieldCheck, Sun } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { SHORTCUTS } from "@/common/constants/shortcuts";
import { useUIStore } from "@/store/useUIStore";
import { useTenantStore } from "@/store/useTenantStore";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { CommandSearchModal } from "./CommandSearchModal";

interface BranchOpt {
  id: string;
  name: string;
  branchCode: string;
  subBranches?: Array<{ id: string; name: string; subBranchCode: string }>;
}

export function Topbar() {
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const { isSidebarCollapsed, toggleSidebar, setMobileDrawerOpen } = useUIStore();
  const {
    token,
    user,
    activeRole,
    company,
    activeBranchId,
    activeSubBranchId,
    setBranchContext,
    clearSession,
  } = useTenantStore();
  const [mounted, setMounted] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const notifRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => setMounted(true), []);

  useKeyboardShortcuts({ [SHORTCUTS.SEARCH]: () => setSearchOpen((v) => !v) }, Boolean(token));

  React.useEffect(() => {
    if (!notifOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [notifOpen]);

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: Boolean(token),
    queryFn: async () => (await apiClient.get<BranchOpt[]>("/api/org/branches")).data,
  });

  const { data: dashCounts } = useQuery({
    queryKey: ["topbar-alert-counts", activeBranchId],
    enabled: Boolean(token),
    queryFn: async () =>
      (
        await apiClient.get<{ pendingApprovals: number; activeReminders: number; openTickets: number }>(
          "/api/org/dashboard/summary",
          { branchId: activeBranchId || undefined }
        )
      ).data,
  });

  const alertTotal = (dashCounts?.pendingApprovals ?? 0) + (dashCounts?.activeReminders ?? 0);
  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const subBranches = activeBranch?.subBranches ?? [];

  const handleLogout = async () => {
    try {
      await apiClient.post("/api/auth/logout");
    } catch {
      // ignore
    }
    clearSession();
    toast.success("Signed out");
    window.location.href = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "http://localhost:3000/login";
  };

  return (
    <>
      <header
        style={{ left: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }}
        className="fixed top-0 right-0 h-16 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#121826]/95 backdrop-blur-md shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] px-3 sm:px-5 flex items-center justify-between gap-2 transition-[left] duration-200"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => (isMobile ? setMobileDrawerOpen(true) : toggleSidebar())}
            title="Toggle Navigation"
          >
            <Menu size={18} />
          </Button>

          <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs">
            <div
              style={{ backgroundColor: company?.accentColorHex || "#2563eb" }}
              className="w-6 h-6 rounded-sm text-white flex items-center justify-center shrink-0 shadow-xs"
            >
              <Building2 size={13} />
            </div>
            <div className="leading-tight min-w-0">
              <p className="text-[11px] font-extrabold text-foreground uppercase truncate max-w-[190px]">
                {company?.name || "Saampark ERP"}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                {activeBranch ? activeBranch.name : "HQ (All Branches)"}
              </p>
            </div>
          </div>

          <div className="relative flex items-center">
            <GitBranch size={13} className="absolute left-2.5 text-blue-600 pointer-events-none" />
            <select
              value={activeBranchId ?? ""}
              onChange={(e) => setBranchContext(e.target.value || null, null)}
              className="inputField h-8 pl-7 pr-6 w-36 sm:w-44 text-xs font-semibold bg-white dark:bg-slate-900"
              title="Switch Active Branch"
            >
              <option value="">Branches (All)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.branchCode} — {b.name}
                </option>
              ))}
            </select>
          </div>

          {subBranches.length > 0 && (
            <select
              value={activeSubBranchId ?? ""}
              onChange={(e) => setBranchContext(activeBranchId, e.target.value || null)}
              className="inputField h-8 w-36 text-xs hidden lg:block"
            >
              <option value="">All Sub-Branches</option>
              {subBranches.map((sb) => (
                <option key={sb.id} value={sb.id}>
                  {sb.subBranchCode} — {sb.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <a
            href={process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "http://localhost:3000/login"}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-slate-200 dark:border-slate-700 rounded-sm hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <ExternalLink size={12} /> Group Portal
          </a>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSearchOpen(true)}
            title="Quick Command Search (Ctrl + K)"
            className="border border-slate-200/80 dark:border-slate-700 px-2"
          >
            <Search size={14} />
            <span className="hidden lg:inline text-[10.5px] font-mono text-muted-foreground">Ctrl+K</span>
          </Button>

          <div className="relative" ref={notifRef}>
            <Button variant="ghost" size="icon" onClick={() => setNotifOpen((v) => !v)} title="Live Alerts & Approvals" className="relative">
              <Bell size={16} />
              {alertTotal > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center">
                  {alertTotal > 99 ? "99+" : alertTotal}
                </span>
              )}
            </Button>

            {notifOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-surface border border-border rounded-sm shadow-xl z-50 p-3 space-y-2.5 text-xs">
                <p className="font-extrabold text-foreground border-b border-border pb-1.5">Live Workspace Alerts</p>
                <Link href="/approvals" onClick={() => setNotifOpen(false)} className="flex items-center justify-between p-2 rounded-sm hover:bg-surface-hover border border-border/60">
                  <span className="inline-flex items-center gap-1.5 font-semibold"><ShieldCheck size={13} className="text-rose-600" /> Pending Approvals</span>
                  <Badge tone={dashCounts?.pendingApprovals ? "rose" : "slate"}>{dashCounts?.pendingApprovals ?? 0}</Badge>
                </Link>
                <Link href="/reminders" onClick={() => setNotifOpen(false)} className="flex items-center justify-between p-2 rounded-sm hover:bg-surface-hover border border-border/60">
                  <span className="inline-flex items-center gap-1.5 font-semibold"><Bell size={13} className="text-amber-600" /> Active Reminders</span>
                  <Badge tone={dashCounts?.activeReminders ? "amber" : "slate"}>{dashCounts?.activeReminders ?? 0}</Badge>
                </Link>
                <Link href="/tickets" onClick={() => setNotifOpen(false)} className="flex items-center justify-between p-2 rounded-sm hover:bg-surface-hover border border-border/60">
                  <span className="font-semibold">Open Support Tickets</span>
                  <Badge tone={dashCounts?.openTickets ? "blue" : "slate"}>{dashCounts?.openTickets ?? 0}</Badge>
                </Link>
              </div>
            )}
          </div>

          {mounted && (
            <Button
              variant="ghost"
              size="icon"
              title="Switch Light / Dark Mode"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {resolvedTheme === "dark" ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
            </Button>
          )}

          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-border">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
              {(user?.fullName || "U").slice(0, 1).toUpperCase()}
            </div>
            <div className="leading-tight mr-1">
              <p className="text-xs font-bold text-foreground">{user?.fullName}</p>
              <p className="text-[10px] text-muted-foreground">{activeRole?.name}</p>
            </div>
          </div>

          <Button variant="secondary" size="sm" onClick={handleLogout}>
            <LogOut size={13} /> Logout
          </Button>
        </div>
      </header>

      <CommandSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
