"use client";

import * as React from "react";
import { useWatch, type Control, type UseFormRegister, type UseFormSetValue } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { Input } from "@/common/components/ui/input";
import { Button } from "@/common/components/ui/button";
import type { QuotationFormValues } from "../schemas/quotation.schema";

export interface ServiceLookupItem {
  id: string;
  name: string;
  code: string;
  gstRate: number | string;
  plans: Array<{ id: string; name: string; basePrice: number | string; setupFee: number | string; billingCycle: string; defaultDurationCount: number }>;
}

interface Props {
  index: number;
  control: Control<QuotationFormValues>;
  register: UseFormRegister<QuotationFormValues>;
  setValue: UseFormSetValue<QuotationFormValues>;
  remove: (idx: number) => void;
  canRemove: boolean;
  billingType: "GST" | "NON_GST";
  services: ServiceLookupItem[];
}

const toNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const QuotationItemRowBase: React.FC<Props> = ({
  index,
  control,
  register,
  setValue,
  remove,
  canRemove,
  billingType,
  services,
}) => {
  const currentItem = useWatch({ control, name: `items.${index}` });
  const selectedService = services.find((s) => s.id === currentItem?.serviceId);
  const serviceOptions = services.map((s) => ({ value: s.id, label: s.name, badge: s.code }));
  const planOptions = (selectedService?.plans ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    badge: `₹${Number(p.basePrice).toLocaleString("en-IN")}`,
    subtitle: `${p.billingCycle} • ${p.defaultDurationCount} cycles`,
  }));

  const gross = Math.max(
    0,
    Math.max(0, toNum(currentItem?.unitPrice)) * Math.max(0, toNum(currentItem?.durationCycles)) +
      Math.max(0, toNum(currentItem?.setupFee)) -
      Math.max(0, toNum(currentItem?.discountAmount))
  );
  const gst = billingType === "NON_GST" ? 0 : (gross * Math.max(0, toNum(currentItem?.gstRate))) / 100;
  const lineTotal = gross + gst;

  return (
    <tr className="border-b border-border/70">
      <td className="p-1.5 min-w-[190px]">
        <FormSearchableSelect
          name={`items.${index}.serviceId`}
          control={control}
          options={serviceOptions}
          placeholder="Select service..."
          onOptionSelect={(opt) => {
            const srv = services.find((s) => s.id === opt?.value);
            if (!srv) return;
            setValue(`items.${index}.description`, srv.name, { shouldDirty: true });
            setValue(`items.${index}.gstRate`, billingType === "NON_GST" ? 0 : Number(srv.gstRate || 18), { shouldDirty: true });
            setValue(`items.${index}.planId`, "", { shouldDirty: true });
          }}
        />
      </td>
      <td className="p-1.5 min-w-[165px]">
        <FormSearchableSelect
          name={`items.${index}.planId`}
          control={control}
          options={planOptions}
          isDisabled={!selectedService || planOptions.length === 0}
          placeholder={planOptions.length ? "Optional plan..." : "No plans"}
          onOptionSelect={(opt) => {
            const pl = selectedService?.plans.find((p) => p.id === opt?.value);
            if (!pl) return;
            setValue(`items.${index}.description`, `${selectedService?.name} — ${pl.name}`, { shouldDirty: true });
            setValue(`items.${index}.unitPrice`, Number(pl.basePrice), { shouldDirty: true });
            setValue(`items.${index}.setupFee`, Number(pl.setupFee || 0), { shouldDirty: true });
            setValue(`items.${index}.billingCycle`, pl.billingCycle as QuotationFormValues["items"][number]["billingCycle"], { shouldDirty: true });
            setValue(`items.${index}.durationCycles`, pl.defaultDurationCount || 1, { shouldDirty: true });
          }}
        />
      </td>
      <td className="p-1.5 min-w-[180px]">
        <Input {...register(`items.${index}.description`)} placeholder="Line description" />
      </td>
      <td className="p-1.5 w-20">
        <Input type="number" min={1} {...register(`items.${index}.durationCycles`, { valueAsNumber: true })} />
      </td>
      <td className="p-1.5 w-28">
        <Input type="number" step="0.01" min={0} {...register(`items.${index}.unitPrice`, { valueAsNumber: true })} />
      </td>
      <td className="p-1.5 w-24">
        <Input type="number" step="0.01" min={0} {...register(`items.${index}.setupFee`, { valueAsNumber: true })} />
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
      <td className="p-1.5 w-28 text-right font-mono font-bold text-foreground">
        ₹{lineTotal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
      </td>
      <td className="p-1.5 w-10 text-center">
        <Button variant="ghost" size="icon" disabled={!canRemove} onClick={() => remove(index)} className="text-danger" title="Remove row">
          <Trash2 size={14} />
        </Button>
      </td>
    </tr>
  );
};

export const QuotationItemRow = React.memo(QuotationItemRowBase);
