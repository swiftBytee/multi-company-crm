"use client";

import * as React from "react";
import { Clock, X } from "lucide-react";
import { parseTime12Hr } from "@/common/utility/timeFormat";

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

export function Time12HrInput({
  value,
  onChange,
  disabled = false,
}: {
  value?: string | null;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const parsed = React.useMemo(() => parseTime12Hr(value), [value]);

  const hour = parsed?.hour ?? "";
  const minute = parsed?.minute ?? "00";
  const period: "AM" | "PM" = parsed?.period ?? "AM";

  const emit = (nextH: string, nextM: string, nextP: "AM" | "PM") => {
    if (!nextH) {
      onChange("");
      return;
    }
    onChange(`${nextH}:${nextM || "00"} ${nextP}`);
  };

  return (
    <div className="flex items-center gap-1">
      <div className="relative flex items-center flex-1 min-w-0">
        <Clock size={12} className="absolute left-2 text-muted-foreground pointer-events-none" />
        <select
          value={hour}
          disabled={disabled}
          onChange={(e) => emit(e.target.value, minute, period)}
          className="inputField h-9 pl-6 pr-1.5 text-xs font-mono font-semibold"
          aria-label="Hour (12-hour)"
        >
          <option value="">HH</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
      </div>

      <span className="font-bold text-muted-foreground">:</span>

      <select
        value={hour ? minute : ""}
        disabled={disabled || !hour}
        onChange={(e) => emit(hour || "10", e.target.value || "00", period)}
        className="inputField h-9 px-2 w-[62px] text-xs font-mono font-semibold shrink-0"
        aria-label="Minute"
      >
        {!hour && <option value="">MM</option>}
        {MINUTES.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>

      <div className="inline-flex rounded-sm border border-border overflow-hidden shrink-0 h-9">
        {(["AM", "PM"] as const).map((p) => {
          const active = Boolean(hour) && period === p;
          return (
            <button
              key={p}
              type="button"
              disabled={disabled}
              onClick={() => emit(hour || "10", minute, p)}
              className={`px-2 text-[11px] font-extrabold transition-colors cursor-pointer ${
                active
                  ? "bg-primary text-white"
                  : "bg-surface text-muted-foreground hover:bg-muted"
              }`}
            >
              {p}
            </button>
          );
        })}
      </div>

      {hour && !disabled && (
        <button
          type="button"
          onClick={() => onChange("")}
          title="Clear time"
          className="h-8 w-7 rounded-sm text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center cursor-pointer shrink-0"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
