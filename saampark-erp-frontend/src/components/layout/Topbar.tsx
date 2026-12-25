"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { Bell, Building2, CalendarRange, ExternalLink, GitBranch, Lock, LogOut, Menu, Moon, RefreshCw, Search, ShieldCheck, Sun } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { SHORTCUTS } from "@/common/constants/shortcuts";
import { useUIStore } from "@/store/useUIStore";
import { FINANCIAL_YEAR_OPTIONS, useTenantStore } from "@/store/useTenantStore";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import { CommandSearchModal } from "./CommandSearchModal";
import { UserAvatar } from "@/common/components/UserAvatar";

interface BranchOpt {
  id: string;
  name: string;
  branchCode: string;
  subBranches?: Array<{ id: string; name: string; subBranchCode: string }>;
}

export function Topbar() {
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const { isSidebarCollapsed, toggleSidebar, setMobileDrawerOpen, triggerReload } = useUIStore();
  const isFetchingAny = useIsFetching() > 0;
  const {
    token,
    user,
    activeRole,
    company,
    activeBranchId,
    activeSubBranchId,
    activeFinancialYear,
    setBranchContext,
    setFinancialYear,
    isBranchRestricted,
    hasFullAccessToBranch,
    clearSession,
  } = useTenantStore();
  const [mounted, setMounted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openingGroup, setOpeningGroup] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useKeyboardShortcuts({ [SHORTCUTS.SEARCH]: () => setSearchOpen((v) => !v) }, Boolean(token));

  useEffect(() => {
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
    queryFn: async () => (await apiClient.get<BranchOpt[]>("/api/org/branches", { all: "true" })).data,
  });

  const restricted = isBranchRestricted();

  // Auto-snap restricted users to a valid permitted branch/sub-branch if their cached context is empty or revoked
  useEffect(() => {
    if (!restricted || branches.length === 0) return;
    const matchBranch = branches.find((b) => b.id === activeBranchId) ?? branches[0];
    const allowAllSubs = hasFullAccessToBranch(matchBranch.id);
    const subs = matchBranch.subBranches ?? [];
    let nextSub = activeSubBranchId;

    if (!allowAllSubs && subs.length > 0) {
      if (!nextSub || !subs.some((s) => s.id === nextSub)) {
        nextSub = subs[0].id;
      }
    } else if (nextSub && !subs.some((s) => s.id === nextSub)) {
      nextSub = null;
    }

    if (matchBranch.id !== activeBranchId || nextSub !== activeSubBranchId) {
      setBranchContext(matchBranch.id, nextSub);
    }
  }, [restricted, branches, activeBranchId, activeSubBranchId, hasFullAccessToBranch, setBranchContext]);

  const { data: dashCounts } = useQuery({
    queryKey: ["topbar-alert-counts", activeBranchId, activeSubBranchId],
    enabled: Boolean(token),
    queryFn: async () =>
      (
        await apiClient.get<{ pendingApprovals: number; activeReminders: number; openTickets: number }>(
          "/api/org/dashboard/summary",
          { branchId: activeBranchId || undefined, subBranchId: activeSubBranchId || undefined }
        )
      ).data,
  });

  const alertTotal = (dashCounts?.pendingApprovals ?? 0) + (dashCounts?.activeReminders ?? 0);
  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const subBranches = activeBranch?.subBranches ?? [];
  const activeSubBranch = subBranches.find((sb) => sb.id === activeSubBranchId);
  const canPickAllSubs = activeBranch ? hasFullAccessToBranch(activeBranch.id) : true;

  const switchBranch = (nextBranchId: string | null, nextSubBranchId: string | null) => {
    setBranchContext(nextBranchId, nextSubBranchId);
    // Refresh all live modules immediately to reflect the newly selected branch/sub-branch scope
    setTimeout(() => {
      qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== "topbar-branches",
      });
    }, 0);
  };

  const handleBranchChange = (newBranchId: string) => {
    if (!newBranchId) {
      switchBranch(null, null);
      return;
    }
    const target = branches.find((b) => b.id === newBranchId);
    const fullAccess = hasFullAccessToBranch(newBranchId);
    const autoSub = !fullAccess && target?.subBranches?.length ? target.subBranches[0].id : null;
    switchBranch(newBranchId, autoSub);
  };

  const handleLogout = async () => {
    try {
      await apiClient.post("/api/auth/logout");
    } catch {
      // ignore
    }
    const wasClient = Boolean(user?.linkedClientId);
    clearSession();
    toast.success("Signed out");
    window.location.href = wasClient ? "/client-login" : "/login";
  };

  return (
    <>
      <header
        style={{ left: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }}
        className="fixed top-0 right-0 h-16 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#121826]/95 backdrop-blur-md shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] px-3 sm:px-4 flex items-center justify-between gap-3 transition-[left] duration-200"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={() => (isMobile ? setMobileDrawerOpen(true) : toggleSidebar())}
            title="Toggle Navigation"
          >
            <Menu size={18} />
          </Button>

          <div
            className={`${
              isSidebarCollapsed ? "hidden lg:flex" : "hidden 2xl:flex"
            } items-center gap-2 px-2.5 py-1 rounded-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs shrink-0`}
          >
            <div
              style={{ backgroundColor: company?.accentColorHex || "#2563eb" }}
              className="w-6 h-6 rounded-sm text-white flex items-center justify-center shrink-0 shadow-xs"
            >
              <Building2 size={13} />
            </div>
            <div className="leading-tight min-w-0">
              <p className="text-[11px] font-extrabold text-foreground uppercase truncate max-w-[150px]">
                {company?.name || "Saampark ERP"}
              </p>
              <p className="text-[10px] text-muted-foreground truncate max-w-[150px]">
                {activeBranch
                  ? `${activeBranch.name}${activeSubBranch ? ` / ${activeSubBranch.name}` : ""}`
                  : "HQ (All Branches)"}
              </p>
            </div>
          </div>

          <div className="flex items-center min-w-0 shrink">
            <div className="relative flex items-center shrink-0">
              {restricted ? (
                <Lock size={12} className="absolute left-2.5 text-amber-600 pointer-events-none" />
              ) : (
                <GitBranch size={13} className="absolute left-2.5 text-blue-600 pointer-events-none" />
              )}
              <select
                value={activeBranchId ?? ""}
                onChange={(e) => handleBranchChange(e.target.value)}
                disabled={restricted && branches.length <= 1}
                className={`inputField h-8 pl-7 pr-6 w-32 sm:w-40 text-xs font-semibold bg-white dark:bg-slate-900 truncate ${
                  subBranches.length > 0 ? "sm:rounded-r-none sm:border-r-0" : ""
                }`}
                title={restricted ? "Scoped to your assigned branch(es)" : "Switch Active Branch"}
              >
                {!restricted && <option value="">Branches (All)</option>}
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
                onChange={(e) => switchBranch(activeBranchId, e.target.value || null)}
                disabled={!canPickAllSubs && subBranches.length <= 1}
                className="inputField h-8 px-2.5 w-32 lg:w-36 text-xs font-semibold bg-slate-50/70 dark:bg-slate-900/90 hidden sm:block rounded-l-none truncate shrink-0"
                title="Switch Active Sub-Branch"
              >
                {canPickAllSubs && <option value="">All Sub-Branches</option>}
                {subBranches.map((sb) => (
                  <option key={sb.id} value={sb.id}>
                    {sb.subBranchCode} — {sb.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative hidden md:flex items-center shrink-0">
            <CalendarRange size={13} className="absolute left-2.5 text-indigo-600 pointer-events-none" />
            <select
              value={activeFinancialYear}
              onChange={(e) => {
                setFinancialYear(e.target.value);
                setTimeout(() => {
                  qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "topbar-branches" });
                }, 0);
              }}
              className="inputField h-8 pl-7 pr-5 w-[120px] text-xs font-bold bg-white dark:bg-slate-900"
              title="Filter ERP data by Financial Year"
            >
              {FINANCIAL_YEAR_OPTIONS.map((fy) => (
                <option key={fy.value} value={fy.value}>
                  {fy.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {user?.isSuperAdmin && (
            <button
              type="button"
              disabled={openingGroup}
              onClick={async () => {
                const rawUrl = process.env.NEXT_PUBLIC_GROUP_LOGIN_URL || "http://localhost:3000/login";
                let groupOrigin = "http://localhost:3000";
                try {
                  groupOrigin = new URL(rawUrl).origin;
                } catch {
                  groupOrigin = rawUrl.replace(/\/login\/?$/i, "").replace(/\/+$/, "");
                }
                setOpeningGroup(true);
                try {
                  const res = await apiClient.post<{ handoffToken: string }>("/api/auth/group-sso", {});
                  if (res.data?.handoffToken) {
                    window.location.href = `${groupOrigin}/auth/handoff?token=${encodeURIComponent(res.data.handoffToken)}`;
                    return;
                  }
                } catch {
                  // fallback to direct dashboard route if handoff unavailable
                } finally {
                  setOpeningGroup(false);
                }
                window.location.href = `${groupOrigin}/dashboard`;
              }}
              className="hidden 2xl:inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-60"
            >
              <ExternalLink size={12} /> {openingGroup ? "Opening..." : "Group Portal"}
            </button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              triggerReload();
              await qc.invalidateQueries();
              await qc.refetchQueries({ type: "active" });
              toast.success("Module refreshed");
            }}
            title="Reload current screen & fetch latest data"
            className="h-8 px-2 xl:px-2.5"
          >
            <RefreshCw size={13} className={isFetchingAny ? "animate-spin text-primary" : "text-primary"} />
            <span className="hidden xl:inline">Reload</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSearchOpen(true)}
            title="Global Search by Number / Code (Ctrl + K)"
            className="h-8 border border-slate-200/80 dark:border-slate-700 px-2"
          >
            <Search size={14} />
            <span className="hidden xl:inline text-[10.5px] font-mono text-muted-foreground">Ctrl+K</span>
          </Button>

          <div className="relative" ref={notifRef}>
            <Button variant="ghost" size="icon" onClick={() => setNotifOpen((v) => !v)} title="Live Alerts & Approvals" className="relative h-8 w-8">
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
              className="h-8 w-8"
              title="Switch Light / Dark Mode"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {resolvedTheme === "dark" ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
            </Button>
          )}

          <Link href={user?.linkedClientId ? `/clients/${user.linkedClientId}` : "/my-profile"} title="Open My Profile, KYC & Change Requests" className="hidden sm:flex items-center gap-2 pl-2 border-l border-border hover:opacity-85 transition-opacity">
            <UserAvatar name={user?.fullName} avatarUrl={user?.avatarUrl} size="md" showName={false} />
            <div className="hidden xl:block leading-tight max-w-[130px]">
              <p className="text-xs font-bold text-foreground truncate">{user?.fullName}</p>
              <p className="text-[10px] text-muted-foreground truncate">{activeRole?.name}</p>
            </div>
          </Link>

          <Button variant="secondary" size="sm" onClick={handleLogout} title="Logout" className="h-8 px-2 lg:px-2.5">
            <LogOut size={13} />
            <span className="hidden lg:inline">Logout</span>
          </Button>
        </div>
      </header>

      <CommandSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
