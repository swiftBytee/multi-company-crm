"use client";

import * as React from "react";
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
  className = "",
}: {
  name?: string | null;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md";
  showName?: boolean;
  className?: string;
}) {
  const cleanName = (name || "").trim();
  const sz =
    size === "xs"
      ? "w-5 h-5 text-[9px]"
      : size === "md"
        ? "w-8 h-8 text-xs"
        : "w-6 h-6 text-[10px]";

  if (!cleanName) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-muted-foreground ${className}`}>
        <span className={`${sz} rounded-full bg-muted border border-border flex items-center justify-center font-bold shrink-0`}>
          ?
        </span>
        {showName && <span className="italic text-[11px]">Unassigned</span>}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`} title={cleanName}>
      {avatarUrl ? (
        <img
          src={resolveUploadUrl(avatarUrl)}
          alt={cleanName}
          className={`${sz} rounded-full object-cover border border-border shrink-0`}
        />
      ) : (
        <span className={`${sz} rounded-full ${colorFor(cleanName)} font-extrabold flex items-center justify-center shrink-0 shadow-2xs`}>
          {initialsOf(cleanName)}
        </span>
      )}
      {showName && <span className="truncate font-semibold text-foreground text-[11.5px]">{cleanName}</span>}
    </span>
  );
}
