import { Badge, type BadgeTone } from "./ui/badge";

const statusTones: Record<string, BadgeTone> = {
  ACTIVE: "emerald",
  VERIFIED: "emerald",
  APPROVED: "emerald",
  PAID: "emerald",
  ELIGIBLE: "blue",
  GLOBAL: "blue",
  COMPANY_SPECIFIC: "purple",
  PROVISIONING: "amber",
  PENDING: "amber",
  PENDING_PAYMENT: "amber",
  NOT_STARTED: "slate",
  IN_PROGRESS: "blue",
  SUBMITTED: "purple",
  CLEARED: "emerald",
  FLAGGED: "rose",
  PAYMENT_SUBMITTED: "purple",
  PAID_PENDING_FULFILLMENT: "blue",
  CONFIRMED_FULFILLED: "emerald",
  FAILED: "rose",
  CANCELLED: "slate",
  EXPIRED: "slate",
  SUSPENDED: "rose",
  ARCHIVED: "slate",
  DISABLED: "rose",
  INACTIVE: "rose",
  REJECTED: "rose",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = statusTones[status.toUpperCase()] ?? "slate";
  return <Badge tone={tone}>{label ?? status.replaceAll("_", " ")}</Badge>;
}
