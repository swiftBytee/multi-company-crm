"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { CompanyFormValues, CompanyRecord } from "../schemas/company.schema";

export const COMPANIES_KEY = ["group-companies"] as const;

export function useCompanies() {
  return useQuery({
    queryKey: COMPANIES_KEY,
    queryFn: async () => (await apiClient.get<CompanyRecord[]>("/api/companies")).data,
  });
}

function toDomains(text?: string): string[] {
  return (text || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function useCreateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: CompanyFormValues) =>
      (
        await apiClient.post<CompanyRecord>("/api/companies", {
          code: v.code,
          name: v.name,
          legalName: v.legalName,
          primaryDomain: v.primaryDomain,
          allowedDomains: toDomains(v.allowedDomainsText),
          logoUrl: v.logoUrl || null,
          accentColorHex: v.accentColorHex,
          themePaletteJson: { themeMode: "LIGHT", primaryHex: v.accentColorHex },
          dbHost: v.dbHost,
          dbPort: Number(v.dbPort),
          dbName: v.dbName,
          dbUser: v.dbUser,
          dbPassword: v.dbPassword || "",
          enabledModules: v.enabledModules,
          autoProvisionDb: v.autoProvisionDb,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: COMPANIES_KEY }),
  });
}

export function useUpdateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: CompanyFormValues }) =>
      (
        await apiClient.patch<CompanyRecord>(`/api/companies/${id}`, {
          name: values.name,
          legalName: values.legalName,
          primaryDomain: values.primaryDomain,
          allowedDomains: toDomains(values.allowedDomainsText),
          logoUrl: values.logoUrl || null,
          accentColorHex: values.accentColorHex,
          enabledModules: values.enabledModules,
          status: values.status,
        })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: COMPANIES_KEY }),
  });
}

export function useProvisionCompanyDb() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<{ provisioned: boolean; dbName: string }>(`/api/companies/${id}/provision-db`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: COMPANIES_KEY }),
  });
}

export function useTestCompanyDb() {
  return useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<{ connected: boolean; dbName: string }>(`/api/companies/${id}/test-db`)).data,
  });
}
