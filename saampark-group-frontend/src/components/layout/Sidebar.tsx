"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, Settings, X } from "lucide-react";
import { cn } from "@/common/utility/cn";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { GROUP_NAV_ITEMS } from "./navConfig";

export function Sidebar() {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const { isSidebarCollapsed, isMobileDrawerOpen, toggleSidebar, setMobileDrawerOpen } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const [openMenus, setOpenMenus] = React.useState<Record<string, boolean>>({
    "Companies & Tenants": true,
    "Access Governance": true,
  });

  const showLabels = isMobile || !isSidebarCollapsed;
  const widthClass = isMobile ? "w-[280px]" : isSidebarCollapsed ? "w-16" : "w-64";

  const handleLinkClick = () => {
    if (isMobile) setMobileDrawerOpen(false);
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
        className={cn(
          "fixed top-0 left-0 h-screen bg-gradient-to-b from-[#0a1229] via-[#0d1736] to-[#080f24] text-slate-200 border-r border-white/10 shadow-[4px_0_28px_-6px_rgba(2,6,23,0.55)] flex flex-col z-50 transition-all duration-200",
          widthClass,
          isMobile && !isMobileDrawerOpen && "-translate-x-full"
        )}
      >
        {/* Brand Header */}
        <div className="h-16 px-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <Link href="/dashboard" onClick={handleLinkClick} className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 flex items-center justify-center shrink-0">
              <img src="/logo.png" alt="Saampark" className="w-full h-full object-contain drop-shadow-[0_2px_10px_rgba(59,130,246,0.45)]" />
            </div>
            {showLabels && (
              <div className="min-w-0">
                <p className="text-xs font-black tracking-wider text-white uppercase truncate">SAAMPARK</p>
                <p className="text-[10px] font-semibold tracking-widest text-blue-300 uppercase truncate">
                  Group Control
                </p>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="p-1.5 rounded-sm text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close navigation"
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

        {/* Navigation Links with Connected Tree-Branch Submenu Connectors */}
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-1">
          {GROUP_NAV_ITEMS.map((item) => {
            const hasSub = Boolean(item.subItems?.length);
            const isActive =
              pathname === item.href ||
              (item.subItems?.some((s) => pathname === s.href.split("#")[0]) ?? false);
            const isOpen = Boolean(openMenus[item.name]);
            const Icon = item.icon;

            return (
              <div key={item.name}>
                {hasSub && showLabels ? (
                  <button
                    type="button"
                    onClick={() => setOpenMenus((p) => ({ ...p, [item.name]: !p[item.name] }))}
                    className={cn(
                      "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-xs font-semibold transition-all cursor-pointer",
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm ring-1 ring-white/15"
                        : "text-slate-200 hover:bg-slate-800/80 hover:text-white"
                    )}
                  >
                    <Icon size={16} className="shrink-0" />
                    <span className="truncate flex-1 text-left">{item.name}</span>
                    <ChevronDown
                      size={14}
                      className={cn("shrink-0 transition-transform duration-150", isOpen && "rotate-180")}
                    />
                  </button>
                ) : (
                  <Link
                    href={item.href}
                    onClick={handleLinkClick}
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

                {/* Tree/Chain submenu branch lines + circular nodes */}
                {hasSub && isOpen && showLabels && (
                  <div className="relative ml-4 pl-4 mt-1 mb-1.5 space-y-0.5 before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-2.5 before:w-px before:bg-slate-700/80">
                    {item.subItems!.map((sub) => {
                      const subActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.name}
                          href={sub.href}
                          onClick={handleLinkClick}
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
        </nav>

        {/* Pinned Bottom User Profile Strip */}
        {user && (
          <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/60 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <Link
                href="/settings"
                onClick={handleLinkClick}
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
                      {user.isSuperAdmin ? "Super Admin" : "Group User"}
                    </p>
                  </div>
                )}
              </Link>
              {showLabels && (
                <Link
                  href="/settings"
                  onClick={handleLinkClick}
                  className="p-1.5 rounded-sm text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
                  title="Account Settings"
                >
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
