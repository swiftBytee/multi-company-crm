"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Lock, PanelLeftClose, PanelLeftOpen, Settings, X } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { cn } from "@/common/utility/cn";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useTenantStore } from "@/store/useTenantStore";
import { ERP_NAV_ITEMS, type ErpNavSubItem } from "./navConfig";

function matchNavHref(href: string, pathname: string, search: string): boolean {
  const [basePath, queryStr] = href.split("?");
  const pathMatches =
    pathname === basePath ||
    (basePath !== "/dashboard" && pathname.startsWith(basePath + "/"));
  if (!pathMatches) return false;
  if (!queryStr) return true;
  const targetParams = new URLSearchParams(queryStr);
  const currentParams = new URLSearchParams(search);
  for (const [k, v] of targetParams.entries()) {
    if (currentParams.get(k) !== v) return false;
  }
  return true;
}

function hasVisibleSubItem(items: ErpNavSubItem[] | undefined, canView: (code: string) => boolean): boolean {
  if (!items?.length) return false;
  return items.some((s) => canView(s.moduleCode) || hasVisibleSubItem(s.subItems, canView));
}

function isBranchActive(items: ErpNavSubItem[] | undefined, pathname: string, search: string): boolean {
  if (!items?.length) return false;
  return items.some((s) => matchNavHref(s.href, pathname, search) || isBranchActive(s.subItems, pathname, search));
}

function SidebarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams?.toString() ?? "";
  const isMobile = useIsMobile();
  const { isSidebarCollapsed, isMobileDrawerOpen, toggleSidebar, setMobileDrawerOpen } = useUIStore();
  const { user, activeRole, company, permissions, canViewModule } = useTenantStore();
  const { data: privateLeadsAccess } = useQuery({
    queryKey: ["client-private-leads-access", user?.linkedClientId],
    enabled: Boolean(user?.linkedClientId),
    queryFn: async () => (await apiClient.get<{ eligible: boolean }>("/api/client-leads/access-status")).data,
  });
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    CRM: true,
    "Sales & Billing": true,
    Services: true,
    "Services/Subscription": true,
    "Organization & Access": true,
  });

  const showLabels = isMobile || !isSidebarCollapsed;
  const widthClass = isMobile ? "w-[280px]" : isSidebarCollapsed ? "w-16" : "w-64";

  const visibleItems = useMemo(
    () =>
      ERP_NAV_ITEMS.filter((item) => {
        if (item.subItems?.length) {
          return hasVisibleSubItem(item.subItems, canViewModule) || canViewModule(item.moduleCode);
        }
        return canViewModule(item.moduleCode);
      }),
    [canViewModule, user, activeRole, company, permissions]
  );

  const toggleMenu = (key: string) => {
    setOpenMenus((p) => ({ ...p, [key]: !p[key] }));
  };

  return (
    <>
      {isMobile && isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px]"
          onClick={() => setMobileDrawerOpen(false)}
        />
      )}

      <aside
        style={{ backgroundColor: "var(--sidebar-bg, #0A1128)" }}
        className={cn(
          "fixed top-0 left-0 h-screen text-slate-200 border-r border-slate-800/80 flex flex-col z-50 transition-all duration-200",
          widthClass,
          isMobile && !isMobileDrawerOpen && "-translate-x-full"
        )}
      >
        <div className="h-16 px-3 border-b border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          <Link href="/dashboard" onClick={() => isMobile && setMobileDrawerOpen(false)} className="flex items-center gap-2.5 min-w-0">
            <div
              style={{ backgroundColor: company?.accentColorHex || "#2563eb" }}
              className="w-9 h-9 rounded-sm border border-white/15 flex items-center justify-center font-black text-white text-xs shrink-0 shadow-sm"
            >
              {(company?.code || "ERP").slice(0, 3)}
            </div>
            {showLabels && (
              <div className="min-w-0">
                <p className="text-xs font-black tracking-wider text-white uppercase truncate">
                  {company?.name || "SAAMPARK ERP"}
                </p>
                <p className="text-[10px] font-semibold tracking-widest text-blue-300 uppercase truncate">
                  {activeRole?.name || "Workspace"}
                </p>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="p-1.5 rounded-sm text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleSidebar}
              className="p-1.5 rounded-sm text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
              title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isSidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-1">
          {visibleItems.map((item) => {
            const subItems = (item.subItems ?? []).filter(
              (s) => canViewModule(s.moduleCode) || hasVisibleSubItem(s.subItems, canViewModule)
            );
            const hasSub = subItems.length > 0;
            const isActive =
              matchNavHref(item.href, pathname, searchString) ||
              isBranchActive(subItems, pathname, searchString);
            const isOpen = Boolean(openMenus[item.name]);
            const Icon = item.icon;

            return (
              <div key={item.name}>
                {hasSub && showLabels ? (
                  <button
                    type="button"
                    onClick={() => toggleMenu(item.name)}
                    className={cn(
                      "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-xs font-semibold transition-all cursor-pointer",
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm ring-1 ring-white/15"
                        : "text-slate-200 hover:bg-slate-800/80 hover:text-white"
                    )}
                  >
                    <Icon size={16} className="shrink-0" />
                    <span className="truncate flex-1 text-left">{item.name}</span>
                    <ChevronDown size={14} className={cn("shrink-0 transition-transform", isOpen && "rotate-180")} />
                  </button>
                ) : (
                  <Link
                    href={item.href}
                    onClick={() => isMobile && setMobileDrawerOpen(false)}
                    title={!showLabels ? item.name : undefined}
                    className={cn(
                      "flex items-center gap-2.5 py-2 rounded-sm text-xs font-semibold transition-all",
                      showLabels ? "px-2.5" : "justify-center px-0",
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm ring-1 ring-white/15"
                        : "text-slate-200 hover:bg-slate-800/80 hover:text-white"
                    )}
                  >
                    <Icon size={16} className="shrink-0" />
                    {showLabels && <span className="truncate">{item.name}</span>}
                  </Link>
                )}

                {/* Level-2 tree branch with optional Level-3 nested accordion */}
                {hasSub && isOpen && showLabels && (
                  <div className="relative ml-4 pl-4 mt-1 mb-1.5 space-y-0.5 before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-2.5 before:w-px before:bg-slate-700/80">
                    {subItems.map((sub) => {
                      const nested = (sub.subItems ?? []).filter((n) => canViewModule(n.moduleCode));
                      const hasNested = nested.length > 0;
                      const subKey = `${item.name}/${sub.name}`;
                      const subOpen = Boolean(openMenus[subKey]);
                      const subActive =
                        matchNavHref(sub.href, pathname, searchString) ||
                        isBranchActive(nested, pathname, searchString);

                      if (hasNested) {
                        return (
                          <div key={subKey} className="relative">
                            <button
                              type="button"
                              onClick={() => toggleMenu(subKey)}
                              className={cn(
                                "relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-[11.5px] font-medium transition-colors cursor-pointer",
                                "before:content-[''] before:absolute before:-left-4 before:top-1/2 before:w-3 before:h-px before:bg-slate-700/80",
                                subActive
                                  ? "text-white bg-blue-600/25 font-semibold"
                                  : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                              )}
                            >
                              <span
                                className={cn(
                                  "w-1.5 h-1.5 rounded-full shrink-0",
                                  subActive ? "bg-blue-400 ring-2 ring-blue-400/30" : "bg-slate-500"
                                )}
                              />
                              <span className="truncate flex-1 text-left">{sub.name}</span>
                              <ChevronDown size={12} className={cn("shrink-0 transition-transform", subOpen && "rotate-180")} />
                            </button>

                            {subOpen && (
                              <div className="relative ml-3.5 pl-3.5 mt-0.5 mb-1 space-y-0.5 before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-2 before:w-px before:bg-slate-700/70">
                                {nested.map((leaf) => {
                                  const leafActive = matchNavHref(leaf.href, pathname, searchString);
                                  return (
                                    <Link
                                      key={leaf.href}
                                      href={leaf.href}
                                      onClick={() => isMobile && setMobileDrawerOpen(false)}
                                      className={cn(
                                        "relative flex items-center gap-2 px-2 py-1.5 rounded-sm text-[11px] font-medium transition-colors",
                                        "before:content-[''] before:absolute before:-left-3.5 before:top-1/2 before:w-2.5 before:h-px before:bg-slate-700/70",
                                        leafActive
                                          ? "text-white bg-blue-600/35 font-semibold border-l-2 border-blue-400"
                                          : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          "w-1 h-1 rounded-full shrink-0",
                                          leafActive ? "bg-blue-300" : "bg-slate-500"
                                        )}
                                      />
                                      <span className="truncate">{leaf.name}</span>
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => isMobile && setMobileDrawerOpen(false)}
                          className={cn(
                            "relative flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-[11.5px] font-medium transition-colors",
                            "before:content-[''] before:absolute before:-left-4 before:top-1/2 before:w-3 before:h-px before:bg-slate-700/80",
                            subActive
                              ? "text-white bg-blue-600/30 font-semibold border-l-2 border-blue-400"
                              : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                          )}
                        >
                          <span
                            className={cn(
                              "w-1.5 h-1.5 rounded-full shrink-0",
                              subActive ? "bg-blue-400 ring-2 ring-blue-400/30" : "bg-slate-500"
                            )}
                          />
                          <span className="truncate">{sub.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {Boolean(user?.isSuperAdmin) && (
            <Link
              href="/vault"
              onClick={() => isMobile && setMobileDrawerOpen(false)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-sm text-xs font-semibold transition-colors mt-1",
                pathname === "/vault" ? "bg-rose-600 text-white shadow-sm" : "text-rose-200 hover:text-white hover:bg-rose-500/20"
              )}
            >
              <Lock size={15} className="shrink-0" />
              {showLabels && <span className="truncate">Records &amp; Secrets Vault</span>}
            </Link>
          )}
          {Boolean(user?.linkedClientId && privateLeadsAccess?.eligible) && (
            <Link
              href="/my-leads"
              onClick={() => isMobile && setMobileDrawerOpen(false)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-sm text-xs font-semibold transition-colors mt-1",
                pathname === "/my-leads" ? "bg-purple-600 text-white shadow-sm" : "text-purple-200 hover:text-white hover:bg-purple-500/20"
              )}
            >
              <Lock size={15} className="shrink-0" />
              {showLabels && <span className="truncate">My Private Leads</span>}
            </Link>
          )}
        </nav>

        {user && (
          <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/60 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/users/${user.id}`}
                onClick={() => isMobile && setMobileDrawerOpen(false)}
                className={cn(
                  "flex items-center gap-2 min-w-0 flex-1 p-1 rounded-sm hover:bg-slate-800/70 transition-colors",
                  !showLabels && "justify-center"
                )}
              >
                <div className="relative w-8 h-8 rounded-full bg-blue-600/25 border border-blue-400/40 text-blue-200 flex items-center justify-center font-bold text-xs shrink-0">
                  {user.fullName.slice(0, 1).toUpperCase()}
                  <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-[#0A1128]" />
                </div>
                {showLabels && (
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">{user.fullName}</p>
                    <p className="text-[10px] text-emerald-400 font-medium truncate">
                      {activeRole?.name || "Active"}
                    </p>
                  </div>
                )}
              </Link>
              {showLabels && (
                <Link href="/settings" className="p-1.5 rounded-sm text-slate-400 hover:text-white hover:bg-slate-800">
                  <Settings size={14} />
                </Link>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}

export function Sidebar() {
  return (
    <Suspense fallback={null}>
      <SidebarInner />
    </Suspense>
  );
}
