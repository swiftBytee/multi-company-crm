"use client";

import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/common/utility/cn";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn("inputField h-auto min-h-[76px] py-2 resize-y", className)}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
