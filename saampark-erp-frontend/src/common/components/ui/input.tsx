"use client";

import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/common/utility/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  wrapperClassName?: string;
}

const WIDTH_TOKEN_RE = /^(?:[a-z]+:)*(?:w-|min-w-|max-w-|flex-|shrink-|grow-)/;

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, wrapperClassName, type = "text", leftIcon, rightIcon, ...props }, ref) => {
    const tokens = (className || "").split(/\s+/).filter(Boolean);
    const widthClasses = tokens.filter((t) => WIDTH_TOKEN_RE.test(t));
    const innerClasses = tokens.filter((t) => !WIDTH_TOKEN_RE.test(t));
    const hasExplicitWidth = widthClasses.some((t) => /^(?:[a-z]+:)*w-/.test(t));

    return (
      <div className={cn("relative flex items-center", hasExplicitWidth ? "" : "w-full", widthClasses.join(" "), wrapperClassName)}>
        {leftIcon && (
          <span className="absolute left-3 text-slate-500 dark:text-slate-400 pointer-events-none flex items-center">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          type={type}
          className={cn(
            "inputField w-full",
            leftIcon && "pl-9",
            rightIcon && "pr-10",
            innerClasses.join(" ")
          )}
          {...props}
        />
        {rightIcon && (
          <span className="absolute right-3 flex items-center">{rightIcon}</span>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";
