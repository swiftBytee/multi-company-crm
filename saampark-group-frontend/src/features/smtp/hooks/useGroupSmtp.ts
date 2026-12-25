"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import type { GroupSmtpRecord, GroupSmtpValues } from "../schemas/smtp.schema";

export function useGroupSmtpList(enabled = true) {
  return useQuery({
    queryKey: ["group-smtp"],
    enabled,
    queryFn: async () => (await apiClient.get<GroupSmtpRecord[]>("/api/smtp")).data,
  });
}

export function useUpsertGroupSmtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: GroupSmtpValues) =>
      apiClient.put("/api/smtp", { ...v, replyToEmail: v.replyToEmail || null }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["group-smtp"] }),
  });
}

export function useTestGroupSmtp() {
  return useMutation({
    mutationFn: async (payload: { purpose: string; toEmail: string }) =>
      apiClient.post("/api/smtp/test", payload),
  });
}
