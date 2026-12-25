"use client";

import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, ShieldCheck, ShieldPlus } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { formatDateDMY } from "@/common/utility/dateFormat";
import type { GlobalUserRecord } from "../schemas/user.schema";

export function UserTable({
  data,
  isLoading,
  onEdit,
  onResetPassword,
  onManageRoles,
  onChangeContactOtp,
}: {
  data: GlobalUserRecord[];
  isLoading: boolean;
  onEdit: (u: GlobalUserRecord) => void;
  onResetPassword: (u: GlobalUserRecord) => void;
  onManageRoles: (u: GlobalUserRecord) => void;
  onChangeContactOtp: (u: GlobalUserRecord) => void;
}) {
  const columns = React.useMemo<ColumnDef<GlobalUserRecord>[]>(
    () => [
      {
        accessorKey: "fullName",
        header: "User",
        cell: ({ row }) => (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-foreground">{row.original.fullName}</span>
              {row.original.isSuperAdmin ? (
                <Badge tone="purple">Super Admin</Badge>
              ) : row.original.canAccessGroupPanel ? (
                <Badge tone="amber">Group Panel</Badge>
              ) : (
                <Badge tone="slate">Company Only</Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {row.original.globalUserCode} • {row.original.email}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Phone & DOB",
        cell: ({ row }) => (
          <div>
            <p className="font-mono">{row.original.phone || "—"}</p>
            {row.original.dateOfBirth && (
              <p className="text-[10.5px] text-muted-foreground font-mono">
                DOB: {formatDateDMY(row.original.dateOfBirth)}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "assignments",
        header: "Companies & Roles",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1 max-w-md">
            {row.original.companyRoles.length === 0 ? (
              <span className="text-muted-foreground">None</span>
            ) : (
              row.original.companyRoles.map((a) => (
                <Badge key={a.id} tone="blue">
                  {a.company.code}: {a.role.name}
                </Badge>
              ))
            )}
          </div>
        ),
      },
      {
        accessorKey: "isActive",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.isActive ? "ACTIVE" : "INACTIVE"} />,
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onEdit={() => onEdit(row.original)}
            extraActions={[
              {
                label: "OTP Contact",
                title: "Change Email or Mobile with OTP",
                icon: <ShieldCheck size={14} className="text-emerald-600" />,
                onClick: () => onChangeContactOtp(row.original),
              },
              {
                label: "Roles",
                title: "Manage Company & Role Assignments",
                icon: <ShieldPlus size={14} className="text-blue-600" />,
                onClick: () => onManageRoles(row.original),
              },
              {
                label: "Reset Password",
                title: "Reset Password",
                icon: <KeyRound size={14} className="text-amber-600" />,
                onClick: () => onResetPassword(row.original),
              },
            ]}
          />
        ),
      },
    ],
    [onEdit, onResetPassword, onManageRoles, onChangeContactOtp]
  );

  return <DataTable columns={columns} data={data} isLoading={isLoading} searchPlaceholder="Search user, email, phone, code..." />;
}
