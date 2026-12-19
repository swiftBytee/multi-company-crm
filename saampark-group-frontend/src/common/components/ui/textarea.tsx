"use client";

import * as React from "react";
import { cn } from "@/common/utility/cn";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn("inputField h-auto min-h-[76px] py-2 resize-y", className)}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
