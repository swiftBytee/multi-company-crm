export interface ParsedTime12Hr {
  hour: string;
  minute: string;
  period: "AM" | "PM";
}

export function parseTime12Hr(raw?: string | null): ParsedTime12Hr | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase();
  if (!s) return null;

  // Match 12-hour format: "11:30 AM", "4:05PM", "02:15 PM"
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = Number(m12[1]);
    const min = Math.min(59, Math.max(0, Number(m12[2])));
    if (h < 1 || h > 12) h = ((h % 12) + 12) % 12 || 12;
    return {
      hour: String(h).padStart(2, "0"),
      minute: String(min).padStart(2, "0"),
      period: m12[3] as "AM" | "PM",
    };
  }

  // Match 24-hour format: "14:30", "09:05", "00:15"
  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h24 = Number(m24[1]);
    const min = Math.min(59, Math.max(0, Number(m24[2])));
    if (h24 >= 0 && h24 <= 23) {
      const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      return {
        hour: String(h12).padStart(2, "0"),
        minute: String(min).padStart(2, "0"),
        period,
      };
    }
  }

  return null;
}

export function formatTime12Hr(raw?: string | null): string {
  if (!raw) return "";
  const p = parseTime12Hr(raw);
  if (!p) return raw.trim();
  return `${p.hour}:${p.minute} ${p.period}`;
}
