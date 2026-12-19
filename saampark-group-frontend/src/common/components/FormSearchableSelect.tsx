"use client";

import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import { SearchableSelect, type SearchableOption } from "./SearchableSelect";

interface FormSearchableSelectProps<T extends FieldValues> {
  name: Path<T>;
  control: Control<T>;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  isDisabled?: boolean;
  isClearable?: boolean;
  isLoading?: boolean;
  onOptionSelect?: (option?: SearchableOption) => void;
}

export function FormSearchableSelect<T extends FieldValues>({
  name,
  control,
  options,
  placeholder,
  searchPlaceholder,
  isDisabled,
  isClearable,
  isLoading,
  onOptionSelect,
}: FormSearchableSelectProps<T>) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <div className="w-full">
          <SearchableSelect
            options={options}
            value={String(field.value ?? "")}
            onChange={(val, opt) => {
              field.onChange(val);
              onOptionSelect?.(opt);
            }}
            placeholder={placeholder}
            searchPlaceholder={searchPlaceholder}
            isDisabled={isDisabled}
            isClearable={isClearable}
            isLoading={isLoading}
            hasError={Boolean(fieldState.error)}
          />
          {fieldState.error && (
            <p className="text-[11px] text-danger mt-0.5">{fieldState.error.message}</p>
          )}
        </div>
      )}
    />
  );
}
