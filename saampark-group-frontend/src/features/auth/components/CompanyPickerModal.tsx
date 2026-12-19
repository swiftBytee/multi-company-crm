"use client";

import { ArrowRight, Building2, Shield } from "lucide-react";
import { AppPopup } from "@/common/components/AppPopup";
import { Button } from "@/common/components/ui/button";
import { Badge } from "@/common/components/ui/badge";
import type { GroupCompanyChoice } from "@/store/useAuthStore";

interface CompanyPickerModalProps {
  visible: boolean;
  onClose: () => void;
  companies: GroupCompanyChoice[];
  isSuperAdmin: boolean;
  isLoading: boolean;
  onSelectCompany: (choice: GroupCompanyChoice) => void;
  onEnterControlPlane: () => void;
}

export function CompanyPickerModal({
  visible,
  onClose,
  companies,
  isSuperAdmin,
  isLoading,
  onSelectCompany,
  onEnterControlPlane,
}: CompanyPickerModalProps) {
  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="Select Company Workspace"
      subtitle="Choose a company to open via Single Sign-On (no second login needed)."
      size="md"
      footer={
        isSuperAdmin ? (
          <Button variant="secondary" size="sm" onClick={onEnterControlPlane}>
            <Shield size={14} /> Open Group Control Plane
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-2.5">
        {companies.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">
            No active companies assigned to this account yet.
          </p>
        ) : (
          companies.map((entry) => {
            const accent = entry.company.accentColorHex || "#2563eb";
            return (
              <button
                key={entry.company.id}
                type="button"
                disabled={isLoading}
                onClick={() => onSelectCompany(entry)}
                className="w-full text-left surface-card p-3.5 flex items-center gap-3 hover:border-primary/60 transition-all cursor-pointer disabled:opacity-60"
              >
                <div
                  style={{ backgroundColor: accent }}
                  className="w-10 h-10 rounded-sm text-white flex items-center justify-center shrink-0 font-black text-xs shadow-sm"
                >
                  {entry.company.code.slice(0, 3)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-foreground truncate">{entry.company.name}</p>
                    <Badge tone="blue">{entry.company.code}</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {entry.company.primaryDomain} • {entry.roleCount}{" "}
                    {entry.roleCount === 1 ? "Role" : "Roles"}
                    {entry.requiresRolePicker ? " (role picker next)" : " (direct launch)"}
                  </p>
                </div>
                <ArrowRight size={15} className="text-muted-foreground shrink-0" />
              </button>
            );
          })
        )}
        {isSuperAdmin && (
          <button
            type="button"
            onClick={onEnterControlPlane}
            className="w-full text-left border border-dashed border-primary/50 bg-primary/5 p-3 rounded-sm flex items-center gap-3 hover:bg-primary/10 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-sm bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Building2 size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-foreground">Group Control Plane Console</p>
              <p className="text-[11px] text-muted-foreground">Manage companies, DB provisioning, users, roles & SMTP</p>
            </div>
            <ArrowRight size={15} className="text-primary shrink-0" />
          </button>
        )}
      </div>
    </AppPopup>
  );
}
