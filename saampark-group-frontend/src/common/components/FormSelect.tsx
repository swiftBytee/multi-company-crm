"use client";

import * as React from "react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { SelectOption } from "@/common/constants/types";
import { cn } from "@/common/utility/cn";

interface FormSelectProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  options: SelectOption[];
  placeholder?: string;
  isDisabled?: boolean;
  isClearable?: boolean;
  className?: string;
}

export function FormSelect<T extends FieldValues>({
  name,
  control,
  options,
  placeholder = "Select...",
  isDisabled = false,
  isClearable = false,
  className,
}: FormSelectProps<T>) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <div className="w-full">
          <select
            value={field.value ?? ""}
            onChange={(e) => field.onChange(e.target.value)}
            onBlur={field.onBlur}
            disabled={isDisabled}
            className={cn(
              "inputField pr-7",
              fieldState.error && "border-danger",
              className
            )}
          >
            {(isClearable || !field.value) && <option value="">{placeholder}</option>}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {fieldState.error && (
            <p className="text-[11px] text-danger mt-0.5">{fieldState.error.message}</p>
          )}
        </div>
      )}
    />
  );
}
