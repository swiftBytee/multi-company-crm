"use client";

import * as React from "react";
import {
  useWatch,
  type Control,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";
import { Trash2 } from "lucide-react";
import { SearchableSelect, type SearchableOption } from "@/common/components/SearchableSelect";
import { Input } from "@/common/components/ui/input";
import { Button } from "@/common/components/ui/button";
import type { InvoiceFormValues } from "../schemas/invoice.schema";

interface ServiceOpt {
  id: string;
  name: string;
  code: string;
  hsnSacCode: string | null;
  gstRate: number | string;
}

interface DmTaskOpt {
  id: string;
  code: string;
  name: string;
  defaultUnitLabel: string;
}

interface Props {
  index: number;
  control: Control<InvoiceFormValues>;
  register: UseFormRegister<InvoiceFormValues>;
  setValue: UseFormSetValue<InvoiceFormValues>;
  remove: (idx: number) => void;
  canRemove: boolean;
  billingType: "GST" | "NON_GST";
  services: ServiceOpt[];
  deliverableTasks: DmTaskOpt[];
}

const toNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const InvoiceItemRowBase: React.FC<Props> = ({
  index,
  control,
  register,
  setValue,
  remove,
  canRemove,
  billingType,
  services,
  deliverableTasks,
}) => {
  const currentItem = useWatch({ control, name: `items.${index}` });

  const catalogOptions = React.useMemo<SearchableOption[]>(() => {
    const srvOpts: SearchableOption[] = services.map((s) => ({
      value: `SRV:${s.id}`,
      label: s.name,
      badge: "Service",
      subtitle: `${s.code} • HSN ${s.hsnSacCode || "998314"} • GST ${Number(s.gstRate)}%`,
    }));
    const dmOpts: SearchableOption[] = deliverableTasks.map((t) => ({
      value: `DM:${t.id}`,
      label: t.name,
      badge: "Digital Mkt",
      subtitle: `${t.code} • Unit: ${t.defaultUnitLabel}`,
    }));
    return [...dmOpts, ...srvOpts];
  }, [services, deliverableTasks]);

  const pickerValue = currentItem?.deliverableTaskId
    ? `DM:${currentItem.deliverableTaskId}`
    : currentItem?.serviceId
      ? `SRV:${currentItem.serviceId}`
      : "";

  const qty = Math.max(0, toNum(currentItem?.quantity));
  const rate = Math.max(0, toNum(currentItem?.unitRate));
  const disc = Math.max(0, toNum(currentItem?.discountAmount));
  const gstRate = Math.max(0, toNum(currentItem?.gstRate));

  const taxable = Math.max(0, qty * rate - disc);
  const tax = billingType === "NON_GST" ? 0 : (taxable * gstRate) / 100;
  const total = taxable + tax;

  return (
    <tr className="border-b border-border/70">
      <td className="p-1.5 min-w-[205px]">
        <SearchableSelect
          options={catalogOptions}
          value={pickerValue}
          placeholder="Optional: Service / DM Task / Custom"
          searchPlaceholder="Search Reels, Ads, SEO, Service..."
          onChange={(val) => {
            if (!val) {
              setValue(`items.${index}.serviceId`, "", { shouldDirty: true });
              setValue(`items.${index}.deliverableTaskId`, "", { shouldDirty: true });
              setValue(`items.${index}.itemType`, "CUSTOM", { shouldDirty: true });
              return;
            }
            if (val.startsWith("SRV:")) {
              const id = val.slice(4);
              const srv = services.find((s) => s.id === id);
              setValue(`items.${index}.itemType`, "SERVICE", { shouldDirty: true });
              setValue(`items.${index}.serviceId`, id, { shouldDirty: true });
              setValue(`items.${index}.deliverableTaskId`, "", { shouldDirty: true });
              if (srv) {
                setValue(`items.${index}.description`, srv.name, { shouldDirty: true });
                if (srv.hsnSacCode) setValue(`items.${index}.hsnSacCode`, srv.hsnSacCode, { shouldDirty: true });
                setValue(`items.${index}.gstRate`, billingType === "NON_GST" ? 0 : Number(srv.gstRate || 18), { shouldDirty: true });
              }
            } else if (val.startsWith("DM:")) {
              const id = val.slice(3);
              const task = deliverableTasks.find((t) => t.id === id);
              setValue(`items.${index}.itemType`, "DIGITAL_MARKETING", { shouldDirty: true });
              setValue(`items.${index}.deliverableTaskId`, id, { shouldDirty: true });
              setValue(`items.${index}.serviceId`, "", { shouldDirty: true });
              if (task) {
                setValue(`items.${index}.description`, `${task.name} (${task.defaultUnitLabel})`, { shouldDirty: true });
                setValue(`items.${index}.hsnSacCode`, "998365", { shouldDirty: true });
                setValue(`items.${index}.gstRate`, billingType === "NON_GST" ? 0 : 18, { shouldDirty: true });
              }
            }
          }}
        />
      </td>
      <td className="p-1.5 min-w-[210px]">
        <Input {...register(`items.${index}.description`)} placeholder="Project milestone, DM Reels/Ads, Legal fee, or Custom item" />
      </td>
      <td className="p-1.5 w-24">
        <Input {...register(`items.${index}.hsnSacCode`)} placeholder="998314" className="font-mono" />
      </td>
      <td className="p-1.5 w-18">
        <Input type="number" min={1} {...register(`items.${index}.quantity`, { valueAsNumber: true })} />
      </td>
      <td className="p-1.5 w-28">
        <Input type="number" step="0.01" min={0} {...register(`items.${index}.unitRate`, { valueAsNumber: true })} />
      </td>
      <td className="p-1.5 w-24">
        <Input type="number" step="0.01" min={0} {...register(`items.${index}.discountAmount`, { valueAsNumber: true })} />
      </td>
      <td className="p-1.5 w-20">
        <Input
          type="number"
          step="0.01"
          min={0}
          max={28}
          disabled={billingType === "NON_GST"}
          {...register(`items.${index}.gstRate`, { valueAsNumber: true })}
        />
      </td>
      <td className="p-1.5 w-28 text-right font-mono font-bold">
        ₹{total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
      </td>
      <td className="p-1.5 w-10 text-center">
        <Button variant="ghost" size="icon" disabled={!canRemove} onClick={() => remove(index)} className="text-danger">
          <Trash2 size={14} />
        </Button>
      </td>
    </tr>
  );
};

export const InvoiceItemRow = React.memo(InvoiceItemRowBase);
