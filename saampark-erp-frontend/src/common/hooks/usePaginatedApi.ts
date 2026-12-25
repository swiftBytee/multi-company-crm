"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiClient } from "@/common/utility/apiClient";
import { normalizePaginationMeta, type PaginatedResult } from "@/common/constants/types";

export function usePaginatedApi<T, S = Record<string, unknown>>(
  queryKeyBase: readonly unknown[],
  url: string,
  params: Record<string, unknown>,
  options?: { enabled?: boolean; refetchInterval?: number | false }
) {
  return useQuery({
    queryKey: [...queryKeyBase, params],
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    refetchInterval: options?.refetchInterval ?? false,
    queryFn: async (): Promise<PaginatedResult<T, S>> => {
      const res = await apiClient.get<T[]>(url, params);
      const items = Array.isArray(res.data) ? res.data : [];
      const meta = normalizePaginationMeta(
        res.meta,
        items.length,
        Number(params.page || 1),
        Number(params.limit || 15)
      );
      return { items, meta: meta as PaginatedResult<T, S>["meta"] };
    },
  });
}
