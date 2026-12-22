"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";

interface DupData {
  leads: Array<{ id: string; leadCode: string; businessName: string; phone: string; status: string; owner?: { fullName: string } | null }>;
  clients: Array<{ id: string; clientCode: string; companyName: string; phone: string; gstin?: string | null }>;
}

export function DuplicateWarningBanner({
  phone,
  gstin,
  email,
  excludeId,
}: {
  phone?: string | null;
  gstin?: string | null;
  email?: string | null;
  excludeId?: string | null;
}) {
  const [dups, setDups] = useState<DupData>({ leads: [], clients: [] });

  useEffect(() => {
    const cleanPhone = (phone || "").replace(/\D/g, "");
    const cleanGstin = (gstin || "").trim();
    const cleanEmail = (email || "").trim();
    if (cleanPhone.length < 7 && cleanGstin.length < 10 && !cleanEmail.includes("@")) {
      setDups({ leads: [], clients: [] });
      return;
    }
    const timer = setTimeout(() => {
      apiClient
        .get<DupData>("/api/crm/duplicates", {
          phone: cleanPhone.length >= 7 ? cleanPhone : undefined,
          gstin: cleanGstin.length >= 10 ? cleanGstin : undefined,
          email: cleanEmail.includes("@") ? cleanEmail : undefined,
          excludeId: excludeId || undefined,
        })
        .then((res) => setDups(res.data || { leads: [], clients: [] }))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [phone, gstin, email, excludeId]);

  const total = dups.leads.length + dups.clients.length;
  if (total === 0) return null;

  return (
    <div className="p-2.5 rounded-sm border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 space-y-1">
      <p className="font-extrabold inline-flex items-center gap-1.5">
        <AlertTriangle size={14} className="text-amber-600 shrink-0" />
        Possible Duplicate Found ({total} matching record{total === 1 ? "" : "s"} by Phone / GSTIN / Email):
      </p>
      <div className="space-y-0.5 pl-5 text-[11px]">
        {dups.clients.map((c) => (
          <p key={c.id}>Client <strong>{c.clientCode} — {c.companyName}</strong> ({c.phone}{c.gstin ? ` • GSTIN ${c.gstin}` : ""})</p>
        ))}
        {dups.leads.map((l) => (
          <p key={l.id}>Lead <strong>{l.leadCode} — {l.businessName}</strong> ({l.phone} • {l.status}{l.owner?.fullName ? ` • Owner: ${l.owner.fullName}` : ""})</p>
        ))}
      </div>
    </div>
  );
}
