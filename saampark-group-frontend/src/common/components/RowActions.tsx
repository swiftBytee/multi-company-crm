"use client";

import { Eye, Pencil, Trash2 } from "lucide-react";
import { Button } from "./ui/button";

interface ExtraAction {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  title?: string;
  className?: string;
}

export function RowActions({
  onView,
  onEdit,
  onDelete,
  disableDelete,
  extraActions,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  disableDelete?: boolean;
  extraActions?: ExtraAction[];
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      {extraActions?.map((act) => (
        <Button
          key={act.label}
          variant="ghost"
          size="icon"
          title={act.title ?? act.label}
          onClick={act.onClick}
          className={act.className}
        >
          {act.icon}
        </Button>
      ))}
      {onView && (
        <Button variant="ghost" size="icon" title="View" onClick={onView}>
          <Eye size={14} />
        </Button>
      )}
      {onEdit && (
        <Button variant="ghost" size="icon" title="Edit" onClick={onEdit}>
          <Pencil size={14} />
        </Button>
      )}
      {onDelete && (
        <Button
          variant="ghost"
          size="icon"
          title="Delete"
          disabled={disableDelete}
          onClick={onDelete}
          className="text-danger hover:bg-rose-500/10 hover:text-danger"
        >
          <Trash2 size={14} />
        </Button>
      )}
    </div>
  );
}
