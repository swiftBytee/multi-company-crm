export function downloadCsv<T extends Record<string, unknown>>(
  filename: string,
  headers: Array<{ key: keyof T; label: string }>,
  rows: T[]
): void {
  const esc = (val: unknown) => {
    const str = val === null || val === undefined ? "" : String(val);
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const lines = [
    headers.map((h) => esc(h.label)).join(","),
    ...rows.map((r) => headers.map((h) => esc(r[h.key])).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
