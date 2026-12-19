"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { useTenantStore } from "@/store/useTenantStore";

interface ThemePalette {
  themeMode: "LIGHT" | "DARK" | "SYSTEM";
  primaryHex: string;
  primaryForegroundHex: string;
  secondaryHex: string;
  accentHex: string;
  sidebarBgHex: string;
  sidebarTextHex: string;
  sidebarActiveBgHex: string;
  headerBgHex: string;
  surfaceBgHex: string;
  cardBgHex: string;
  borderHex: string;
}

export function TenantThemeSync() {
  const { token, activeBranchId, activeSubBranchId } = useTenantStore();

  const { data: theme } = useQuery({
    queryKey: ["effective-theme", activeBranchId, activeSubBranchId],
    enabled: Boolean(token),
    queryFn: async () =>
      (
        await apiClient.get<ThemePalette | null>("/api/org/theme/effective", {
          branchId: activeBranchId ?? undefined,
          subBranchId: activeSubBranchId ?? undefined,
        })
      ).data,
  });

  React.useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.style.setProperty("--primary", theme.primaryHex);
    root.style.setProperty("--primary-foreground", theme.primaryForegroundHex);
    root.style.setProperty("--accent", theme.accentHex);
    root.style.setProperty("--sidebar-bg", theme.sidebarBgHex);
    root.style.setProperty("--sidebar-text", theme.sidebarTextHex);
    root.style.setProperty("--sidebar-active", theme.sidebarActiveBgHex);
  }, [theme]);

  return null;
}
