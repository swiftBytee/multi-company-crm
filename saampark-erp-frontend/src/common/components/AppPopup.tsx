"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import { cn } from "@/common/utility/cn";

const sizeMap = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
  full: "max-w-[92vw] h-[90vh]",
};

interface AppPopupProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: keyof typeof sizeMap;
  hideClose?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AppPopup({
  visible,
  onClose,
  title,
  subtitle,
  size = "lg",
  hideClose = false,
  children,
  footer,
}: AppPopupProps) {
  return (
    <Dialog open={visible} onOpenChange={(open) => !open && onClose()}>
      <DialogContent hideClose={hideClose} className={cn(sizeMap[size], "overflow-visible")}>
        <DialogHeader className="bg-muted/40 shrink-0">
          <DialogTitle>{title}</DialogTitle>
          {subtitle && <DialogDescription>{subtitle}</DialogDescription>}
        </DialogHeader>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
