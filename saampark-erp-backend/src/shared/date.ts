export function getFinancialYear(date = new Date(), startMonth = 4): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const startYear = month >= startMonth ? year : year - 1;
  const endYY = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endYY}`;
}

export function addCycles(date: Date, unit: string, count: number, customDays?: number | null): Date {
  const d = new Date(date.getTime());
  switch (unit) {
    case "MONTHLY":
      d.setMonth(d.getMonth() + count);
      break;
    case "QUARTERLY":
      d.setMonth(d.getMonth() + count * 3);
      break;
    case "HALF_YEARLY":
      d.setMonth(d.getMonth() + count * 6);
      break;
    case "YEARLY":
      d.setFullYear(d.getFullYear() + count);
      break;
    case "CUSTOM_DAYS":
      d.setDate(d.getDate() + (customDays ?? 30) * count);
      break;
    default:
      break;
  }
  return d;
}

export function startOfDayUtc(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function daysBetweenUtc(a: Date, b: Date): number {
  const ms = startOfDayUtc(b).getTime() - startOfDayUtc(a).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000));
}
