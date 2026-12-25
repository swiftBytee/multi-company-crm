"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/common/components/ui/button";
import type { OperationMode } from "@/common/constants/types";
import { useGlobalUsers } from "./hooks/useUsers";
import type { GlobalUserRecord } from "./schemas/user.schema";
import { UserTable } from "./components/UserTable";
import { UserForm } from "./components/UserForm";
import { UserAssignmentsModal } from "./components/UserAssignmentsModal";
import { ResetPasswordModal } from "./components/ResetPasswordModal";
import { ChangeContactOtpModal } from "./components/ChangeContactOtpModal";

export function UsersIndex() {
  const { data = [], isLoading } = useGlobalUsers();
  const [formState, setFormState] = React.useState<{ visible: boolean; mode: OperationMode; record: GlobalUserRecord | null }>({
    visible: false, mode: "Add", record: null,
  });
  const [roleTarget, setRoleTarget] = React.useState<GlobalUserRecord | null>(null);
  const [pwdTarget, setPwdTarget] = React.useState<GlobalUserRecord | null>(null);
  const [contactTarget, setContactTarget] = React.useState<GlobalUserRecord | null>(null);

  const freshRoleTarget = roleTarget ? data.find((u) => u.id === roleTarget.id) ?? roleTarget : null;
  const freshContactTarget = contactTarget ? data.find((u) => u.id === contactTarget.id) ?? contactTarget : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">Users &amp; Company Access</h1>
          <p className="text-xs text-muted-foreground">Company-scoped user accounts, DOB, OTP-verified email/mobile changes &amp; multi-company roles.</p>
        </div>
        <Button size="sm" onClick={() => setFormState({ visible: true, mode: "Add", record: null })}>
          <Plus size={14} /> Add User
        </Button>
      </div>

      <UserTable
        data={data}
        isLoading={isLoading}
        onEdit={(record) => setFormState({ visible: true, mode: "Edit", record })}
        onManageRoles={setRoleTarget}
        onResetPassword={setPwdTarget}
        onChangeContactOtp={setContactTarget}
      />

      <UserForm
        visible={formState.visible}
        mode={formState.mode}
        record={formState.record}
        onClose={() => setFormState({ visible: false, mode: "Add", record: null })}
      />

      <UserAssignmentsModal
        visible={Boolean(freshRoleTarget)}
        user={freshRoleTarget}
        onClose={() => setRoleTarget(null)}
      />

      <ResetPasswordModal
        visible={Boolean(pwdTarget)}
        user={pwdTarget}
        onClose={() => setPwdTarget(null)}
      />

      <ChangeContactOtpModal
        visible={Boolean(freshContactTarget)}
        user={freshContactTarget}
        onClose={() => setContactTarget(null)}
      />
    </div>
  );
}
