"use client";

import { useCallback, useState } from "react";
import { apiClient } from "@/common/utility/apiClient";

export interface GstinLookupResult {
  gstin: string;
  checksumValid: boolean;
  pan: string;
  stateCode: string;
  state: string;
  entityType: "INDIVIDUAL" | "ORGANIZATION";
  constitutionOfBusiness: string;
  tradeName: string | null;
  legalName: string | null;
  proprietorName: string | null;
  gstStatus: string | null;
  taxpayerType: string | null;
  registrationDate: string | null;
  address: string | null;
  pincode: string | null;
  city: string | null;
  district: string | null;
  source: string;
  liveLookupHint?: string;
}

export function useGstinLookup() {
  const [loading, setLoading] = useState(false);

  const lookup = useCallback(async (rawGstin: string): Promise<GstinLookupResult | null> => {
    const clean = rawGstin.trim().toUpperCase();
    if (clean.length !== 15) return null;
    setLoading(true);
    try {
      const res = await apiClient.get<GstinLookupResult>(`/api/org/gstin/${encodeURIComponent(clean)}`);
      return res.data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { lookup, loading };
}
