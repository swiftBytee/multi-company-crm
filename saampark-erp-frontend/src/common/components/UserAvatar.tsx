"use client";

import type { ComponentType } from "react";
import {
  Award,
  Briefcase,
  Code2,
  Cpu,
  Crown,
  Flame,
  Gem,
  Heart,
  Rocket,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { resolveUploadUrl } from "@/common/utility/apiClient";

const PALETTES = [
  "bg-blue-600 text-white",
  "bg-emerald-600 text-white",
  "bg-indigo-600 text-white",
  "bg-violet-600 text-white",
  "bg-amber-600 text-white",
  "bg-rose-600 text-white",
  "bg-cyan-600 text-white",
  "bg-teal-600 text-white",
];

export const PRESET_AVATAR_ICONS: Array<{ id: string; label: string; icon: ComponentType<{ size?: number }> }> = [
  { id: "User", label: "Person", icon: User },
  { id: "Rocket", label: "Rocket", icon: Rocket },
  { id: "Code2", label: "Developer", icon: Code2 },
  { id: "Briefcase", label: "Business", icon: Briefcase },
  { id: "Crown", label: "Leader", icon: Crown },
  { id: "ShieldCheck", label: "Admin", icon: ShieldCheck },
  { id: "Sparkles", label: "Creative", icon: Sparkles },
  { id: "Cpu", label: "Tech", icon: Cpu },
  { id: "Award", label: "Achiever", icon: Award },
  { id: "Gem", label: "Diamond", icon: Gem },
  { id: "Flame", label: "Energy", icon: Flame },
  { id: "Heart", label: "Care", icon: Heart },
];

export const PRESET_AVATAR_COLORS = [
  "#2563eb",
  "#4f46e5",
  "#7c3aed",
  "#059669",
  "#0891b2",
  "#d97706",
  "#e11d48",
  "#0f172a",
];

const ICON_MAP: Record<string, ComponentType<{ size?: number }>> = Object.fromEntries(
  PRESET_AVATAR_ICONS.map((i) => [i.id, i.icon])
);

export function parsePresetAvatar(avatarUrl?: string | null): { iconId: string; color: string } | null {
  if (!avatarUrl || !avatarUrl.startsWith("icon:")) return null;
  const parts = avatarUrl.split(":");
  const iconId = parts[1] || "User";
  const color = parts[2] || "#2563eb";
  return { iconId, color };
}

function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTES[h % PALETTES.length];
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function UserAvatar({
  name,
  avatarUrl,
  size = "sm",
  showName = true,
  rounded = "full",
  className = "",
}: {
  name?: string | null;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  showName?: boolean;
  rounded?: "full" | "xl";
  className?: string;
}) {
  const cleanName = (name || "").trim();
  const sz =
    size === "xs"
      ? "w-5 h-5 text-[9px]"
      : size === "md"
        ? "w-8 h-8 text-xs"
        : size === "lg"
          ? "w-12 h-12 text-base"
          : size === "xl"
            ? "w-16 h-16 text-2xl"
            : "w-6 h-6 text-[10px]";
  const iconPx = size === "xs" ? 11 : size === "sm" ? 13 : size === "md" ? 16 : size === "lg" ? 22 : 30;
  const radiusCls = rounded === "xl" ? "rounded-xl" : "rounded-full";

  if (!cleanName && !avatarUrl) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-muted-foreground ${className}`}>
        <span className={`${sz} ${radiusCls} bg-muted border border-border flex items-center justify-center font-bold shrink-0`}>
          ?
        </span>
        {showName && <span className="italic text-[11px]">Unassigned</span>}
      </span>
    );
  }

  const preset = parsePresetAvatar(avatarUrl);
  const PresetIcon = preset ? (ICON_MAP[preset.iconId] ?? User) : null;

  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`} title={cleanName || "User"}>
      {preset && PresetIcon ? (
        <span
          style={{ backgroundColor: preset.color }}
          className={`${sz} ${radiusCls} text-white flex items-center justify-center shrink-0 shadow-xs border border-white/25`}
        >
          <PresetIcon size={iconPx} />
        </span>
      ) : avatarUrl ? (
        <img
          src={resolveUploadUrl(avatarUrl)}
          alt={cleanName || "User"}
          className={`${sz} ${radiusCls} object-cover border border-border shrink-0`}
        />
      ) : (
        <span className={`${sz} ${radiusCls} ${colorFor(cleanName || "U")} font-extrabold flex items-center justify-center shrink-0 shadow-2xs`}>
          {initialsOf(cleanName || "U")}
        </span>
      )}
      {showName && <span className="truncate font-semibold text-foreground text-[11.5px]">{cleanName}</span>}
    </span>
  );
}
