"use client";

import { ArrowRight, ShieldCheck } from "lucide-react";
import { AppPopup } from "@/common/components/AppPopup";
import type { GroupRoleChoice } from "@/store/useAuthStore";

interface RolePickerModalProps {
  visible: boolean;
  onClose: () => void;
  companyName: string;
  roles: GroupRoleChoice[];
  isLoading: boolean;
  onSelectRole: (role: GroupRoleChoice) => void;
}

export function RolePickerModal({
  visible,
  onClose,
  companyName,
  roles,
  isLoading,
  onSelectRole,
}: RolePickerModalProps) {
  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title="Select Role"
      subtitle={`Multiple roles are assigned in ${companyName}. Pick which workspace to enter.`}
      size="sm"
    >
      <div className="space-y-2">
        {roles.map((role) => (
          <button
            key={role.id}
            type="button"
            disabled={isLoading}
            onClick={() => onSelectRole(role)}
            className="w-full text-left surface-card p-3 flex items-center gap-3 hover:border-primary/60 transition-all cursor-pointer disabled:opacity-60"
          >
            <div className="w-9 h-9 rounded-sm bg-blue-600/10 text-blue-600 border border-blue-500/25 flex items-center justify-center shrink-0">
              <ShieldCheck size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-foreground">{role.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {role.slug} {role.isDefault ? "• Default" : ""}
              </p>
            </div>
            <ArrowRight size={14} className="text-muted-foreground" />
          </button>
        ))}
      </div>
    </AppPopup>
  );
}
