"use client";

import { create } from "zustand";

interface UIState {
  isSidebarCollapsed: boolean;
  isMobileDrawerOpen: boolean;
  reloadTick: number;
  toggleSidebar: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  triggerReload: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  isSidebarCollapsed: false,
  isMobileDrawerOpen: false,
  reloadTick: 0,
  toggleSidebar: () => set((s) => ({ isSidebarCollapsed: !s.isSidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ isMobileDrawerOpen: open }),
  triggerReload: () => set((s) => ({ reloadTick: s.reloadTick + 1 })),
}));
