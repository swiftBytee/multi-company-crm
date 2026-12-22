"use client";

import { useCallback, useEffect, useMemo } from "react";
import type { Control, FieldErrors, FieldValues, Path, UseFormRegister, UseFormSetValue, UseFormWatch } from "react-hook-form";
import { Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { INDIAN_STATE_OPTIONS, findStateByName } from "@/common/constants/indianStates";
import { usePincodeLookup } from "@/common/hooks/usePincodeLookup";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Button } from "./ui/button";
import { SearchableSelect } from "./SearchableSelect";

interface IndianAddressFieldsProps<T extends FieldValues> {
  register: UseFormRegister<T>;
  control: Control<T>;
  setValue: UseFormSetValue<T>;
  watch: UseFormWatch<T>;
  errors?: FieldErrors<T>;
  addressFieldName?: Path<T>;
  hasStateCodeField?: boolean;
  isReadOnly?: boolean;
  requiredAddress?: boolean;
}

export function IndianAddressFields<T extends FieldValues>({
  register,
  setValue,
  watch,
  errors,
  addressFieldName = "address" as Path<T>,
  hasStateCodeField = true,
  isReadOnly = false,
  requiredAddress = false,
}: IndianAddressFieldsProps<T>) {
  const { lookup, loading, error, postOffices, policeStations } = usePincodeLookup();

  const pincodeVal = String(watch("pincode" as Path<T>) ?? "");
  const postOfficeVal = String(watch("postOffice" as Path<T>) ?? "");
  const policeStationVal = String(watch("policeStation" as Path<T>) ?? "");
  const stateVal = String(watch("state" as Path<T>) ?? "");
  const stateCodeVal = hasStateCodeField ? String(watch("stateCode" as Path<T>) ?? "") : "";

  const applyPincodeResult = useCallback(
    async (pin: string, showToast = false) => {
      const result = await lookup(pin);
      if (!result) return;
      setValue("city" as Path<T>, result.city as never, { shouldValidate: true });
      const firstPs = result.policeStation || (result.postOffices[0]?.block && result.postOffices[0].block !== "NA" ? result.postOffices[0].block : result.city);
      if (firstPs) {
        setValue("policeStation" as Path<T>, firstPs as never, { shouldValidate: true });
      }
      setValue("district" as Path<T>, result.district as never, { shouldValidate: true });
      setValue("state" as Path<T>, result.state as never, { shouldValidate: true });
      if (hasStateCodeField && result.stateCode) {
        setValue("stateCode" as Path<T>, result.stateCode as never, { shouldValidate: true });
      }
      if (result.postOffices.length > 0) {
        setValue("postOffice" as Path<T>, result.postOffices[0].name as never, { shouldValidate: true });
      }
      if (showToast) {
        toast.success(`Address populated for ${result.pincode} (${result.district}, ${result.state})`);
      }
    },
    [lookup, setValue, hasStateCodeField]
  );

  // Auto-lookup smoothly when user types a 6-digit Indian pincode
  useEffect(() => {
    if (isReadOnly) return;
    const digits = pincodeVal.replace(/\D/g, "");
    if (digits.length === 6) {
      const t = setTimeout(() => {
        void applyPincodeResult(digits, false);
      }, 250);
      return () => clearTimeout(t);
    }
  }, [pincodeVal, isReadOnly, applyPincodeResult]);

  const postOfficeOptions = useMemo(
    () =>
      postOffices.map((po) => ({
        value: po.name,
        label: po.name,
        badge: po.branchType,
        subtitle: `PS/Block: ${po.policeStation || (po.block !== "NA" ? po.block : po.district)} • ${po.district}`,
      })),
    [postOffices]
  );

  const policeStationOptions = useMemo(() => {
    const uniq = Array.from(new Set([...policeStations, ...(policeStationVal ? [policeStationVal] : [])])).filter(Boolean);
    return uniq.map((ps) => ({ value: ps, label: ps, badge: "Block / PS" }));
  }, [policeStations, policeStationVal]);

  const addrErr = (errors as Record<string, { message?: string }> | undefined)?.[addressFieldName as string]?.message;
  const stateErr = (errors as Record<string, { message?: string }> | undefined)?.state?.message;
  const pinErr = (errors as Record<string, { message?: string }> | undefined)?.pincode?.message;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Pincode FIRST so India Post auto-fills the rest! */}
        <div>
          <Label required={requiredAddress}>Pincode (Auto-Fill)</Label>
          <div className="flex gap-1.5">
            <Input
              {...register("pincode" as Path<T>)}
              disabled={isReadOnly}
              maxLength={6}
              placeholder="e.g. 711101"
              leftIcon={loading ? <Loader2 size={13} className="animate-spin text-primary" /> : <MapPin size={13} />}
            />
            {!isReadOnly && (
              <Button
                variant="secondary"
                size="icon"
                title="Lookup via India Post API"
                disabled={loading || pincodeVal.replace(/\D/g, "").length !== 6}
                onClick={() => void applyPincodeResult(pincodeVal, true)}
              >
                <Search size={13} />
              </Button>
            )}
          </div>
          {pinErr && <p className="text-[11px] text-danger mt-0.5">{pinErr}</p>}
          {error && <p className="text-[11px] text-amber-600 mt-0.5">{error}</p>}
        </div>

        {/* 2. Post Office (searchable dropdown when India Post returns matches, else free input) */}
        <div>
          <Label>Post Office</Label>
          {postOfficeOptions.length > 0 && !isReadOnly ? (
            <SearchableSelect
              options={postOfficeOptions}
              value={postOfficeVal}
              onChange={(val) => {
                setValue("postOffice" as Path<T>, val as never, { shouldValidate: true });
                const matchedPo = postOffices.find((p) => p.name === val);
                if (matchedPo) {
                  const ps = matchedPo.policeStation || (matchedPo.block && matchedPo.block !== "NA" ? matchedPo.block : matchedPo.district);
                  if (ps) setValue("policeStation" as Path<T>, ps as never, { shouldValidate: true });
                  if (matchedPo.block && matchedPo.block !== "NA") {
                    setValue("city" as Path<T>, matchedPo.block as never, { shouldValidate: true });
                  }
                }
              }}
              placeholder="Select Post Office..."
              searchPlaceholder="Search post office..."
            />
          ) : (
            <Input {...register("postOffice" as Path<T>)} disabled={isReadOnly} placeholder="Auto-filled from pincode" />
          )}
        </div>

        {/* 3. Police Station / Block (Dropdown from India Post API like Post Office!) */}
        <div>
          <Label>Police Station / Block</Label>
          {policeStationOptions.length > 0 && !isReadOnly ? (
            <SearchableSelect
              options={policeStationOptions}
              value={policeStationVal}
              onChange={(val) => setValue("policeStation" as Path<T>, val as never, { shouldValidate: true })}
              placeholder="Select Police Station / Block..."
              searchPlaceholder="Search police station / block..."
            />
          ) : (
            <Input {...register("policeStation" as Path<T>)} disabled={isReadOnly} placeholder="Auto-filled from pincode" />
          )}
        </div>

        {/* 4. City / Block */}
        <div>
          <Label required={requiredAddress}>City / Town / Block</Label>
          <Input {...register("city" as Path<T>)} disabled={isReadOnly} placeholder="Auto-filled from pincode" />
        </div>

        {/* 5. District */}
        <div>
          <Label>District</Label>
          <Input {...register("district" as Path<T>)} disabled={isReadOnly} placeholder="Auto-filled from pincode" />
        </div>

        {/* 6. Searchable State Name Dropdown (auto-sets GST stateCode!) */}
        <div className="sm:col-span-2">
          <Label required={requiredAddress}>
            State {hasStateCodeField && stateCodeVal ? `(GST Code: ${stateCodeVal})` : ""}
          </Label>
          <SearchableSelect
            options={INDIAN_STATE_OPTIONS}
            value={stateVal}
            isDisabled={isReadOnly}
            placeholder="Search Indian State / UT..."
            searchPlaceholder="Type state name or GST code (e.g. West Bengal or 19)..."
            onChange={(val) => {
              setValue("state" as Path<T>, val as never, { shouldValidate: true });
              if (hasStateCodeField) {
                const st = findStateByName(val);
                setValue("stateCode" as Path<T>, (st?.code ?? "") as never, { shouldValidate: true });
              }
            }}
          />
          {stateErr && <p className="text-[11px] text-danger mt-0.5">{stateErr}</p>}
        </div>

        {/* Hidden registered stateCode so RHF submits exact 2-digit GST code automatically */}
        {hasStateCodeField && (
          <div>
            <Label>GST State Code</Label>
            <Input
              {...register("stateCode" as Path<T>)}
              readOnly
              disabled
              placeholder="Auto"
              className="font-mono text-center"
            />
          </div>
        )}

        {/* 7. Street / Building Address */}
        <div className="sm:col-span-2 lg:col-span-4">
          <Label required={requiredAddress}>Street / Building / Landmark Address</Label>
          <Input
            {...register(addressFieldName)}
            disabled={isReadOnly}
            placeholder="Shop/Flat No., Building, Road, Landmark"
          />
          {addrErr && <p className="text-[11px] text-danger mt-0.5">{addrErr}</p>}
        </div>
      </div>
    </div>
  );
}
