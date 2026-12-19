"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { LogOut, Menu, Moon, Shield, Sun } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { useIsMobile } from "@/common/hooks/useIsMobile";
import { useUIStore } from "@/store/useUIStore";
import { useAuthStore } from "@/store/useAuthStore";
import { Button } from "@/common/components/ui/button";

export function Topbar() {
  const router = useRouter();
  const isMobile = useIsMobile();
  const { resolvedTheme, setTheme } = useTheme();
  const { isSidebarCollapsed, toggleSidebar, setMobileDrawerOpen } = useUIStore();
  const { user, clearSession } = useAuthStore();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const handleLogout = async () => {
    try {
      await apiClient.post("/api/auth/logout");
    } catch {
      // ignore
    }
    clearSession();
    toast.success("Logged out cleanly");
    router.replace("/login");
  };

  return (
    <header
      style={{ left: isMobile ? 0 : isSidebarCollapsed ? 64 : 256 }}
      className="fixed top-0 right-0 h-16 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-[#121826]/95 backdrop-blur-md shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] px-4 flex items-center justify-between gap-3 transition-[left] duration-200"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Button variant="ghost" size="icon" onClick={() => (isMobile ? setMobileDrawerOpen(true) : toggleSidebar())}>
          <Menu size={18} />
        </Button>
        <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="w-6 h-6 rounded-sm bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
            <Shield size={13} />
          </div>
          <div className="leading-tight">
            <p className="text-[11px] font-extrabold text-foreground truncate">SAAMPARK GROUP CONTROL PLANE</p>
            <p className="text-[10px] text-muted-foreground truncate">Central Auth • Companies • Dynamic Roles • SSO</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {mounted && (
          <Button
            variant="ghost"
            size="icon"
            title="Toggle Light / Dark Mode"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
          </Button>
        )}
        {user && (
          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-border">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-sm">
              {user.fullName.slice(0, 1).toUpperCase()}
            </div>
            <div className="leading-tight mr-1">
              <p className="text-xs font-bold text-foreground">{user.fullName}</p>
              <p className="text-[10px] text-muted-foreground">{user.isSuperAdmin ? "Super Administrator" : "Group User"}</p>
            </div>
          </div>
        )}
        <Button variant="secondary" size="sm" onClick={handleLogout}>
          <LogOut size={14} /> Logout
        </Button>
      </div>
    </header>
  );
}
