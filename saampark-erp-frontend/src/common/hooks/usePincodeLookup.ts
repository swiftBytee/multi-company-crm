"use client";

import { useCallback, useRef, useState } from "react";
import { apiClient } from "@/common/utility/apiClient";

export interface PostOfficeItem {
  name: string;
  branchType: string;
  block: string;
  policeStation?: string;
  district: string;
  state: string;
}

export interface PincodeLookupResult {
  pincode: string;
  city: string;
  policeStation?: string;
  policeStations?: string[];
  district: string;
  state: string;
  stateCode: string;
  country: string;
  postOffices: PostOfficeItem[];
}

export function usePincodeLookup() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postOffices, setPostOffices] = useState<PostOfficeItem[]>([]);
  const [policeStations, setPoliceStations] = useState<string[]>([]);
  const lastFetchedRef = useRef<string>("");

  const lookup = useCallback(async (rawPincode: string): Promise<PincodeLookupResult | null> => {
    const pin = rawPincode.replace(/\D/g, "").slice(0, 6);
    if (pin.length !== 6) {
      setError(null);
      return null;
    }
    if (lastFetchedRef.current === pin && postOffices.length > 0) {
      return null;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<PincodeLookupResult>(`/api/org/pincode/${pin}`);
      lastFetchedRef.current = pin;
      const pos = res.data.postOffices ?? [];
      setPostOffices(pos);
      const blocks =
        res.data.policeStations && res.data.policeStations.length > 0
          ? res.data.policeStations
          : Array.from(
              new Set(
                pos
                  .map((p) => (p.policeStation || (p.block && p.block !== "NA" ? p.block : p.district) || "").trim())
                  .filter(Boolean)
              )
            ).sort((a, b) => a.localeCompare(b));
      setPoliceStations(blocks);
      return res.data;
    } catch (err) {
      setPostOffices([]);
      setPoliceStations([]);
      setError(err instanceof Error ? err.message : "Unable to look up pincode");
      return null;
    } finally {
      setLoading(false);
    }
  }, [postOffices.length]);

  const resetLookup = useCallback(() => {
    lastFetchedRef.current = "";
    setPostOffices([]);
    setPoliceStations([]);
    setError(null);
  }, []);

  return { lookup, loading, error, postOffices, policeStations, resetLookup };
}
