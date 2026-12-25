export type OperationMode =
  | "Add"
  | "Edit"
  | "View"
  | "Delete"
  | "Approve"
  | "Confirmed"
  | "Print";

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  summary?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  code?: string;
  data: T;
  meta?: Partial<PaginationMeta> & {
    [key: string]: unknown;
  };
  details?: unknown;
}

export interface PaginatedResult<T, S = Record<string, unknown>> {
  items: T[];
  meta: PaginationMeta & { summary?: S };
}

export function normalizePaginationMeta(
  meta?: Partial<PaginationMeta>,
  fallbackCount = 0,
  fallbackPage = 1,
  fallbackLimit = 15
): PaginationMeta {
  const total = typeof meta?.total === "number" ? meta.total : fallbackCount;
  const limit = typeof meta?.limit === "number" && meta.limit > 0 ? meta.limit : fallbackLimit;
  const page = typeof meta?.page === "number" && meta.page > 0 ? meta.page : fallbackPage;
  const totalPages =
    typeof meta?.totalPages === "number" && meta.totalPages > 0
      ? meta.totalPages
      : Math.max(1, Math.ceil(total / limit));
  return {
    ...meta,
    total,
    page,
    limit,
    totalPages,
    hasNextPage: typeof meta?.hasNextPage === "boolean" ? meta.hasNextPage : page < totalPages,
    hasPrevPage: typeof meta?.hasPrevPage === "boolean" ? meta.hasPrevPage : page > 1,
  };
}

export interface SelectOption {
  label: string;
  value: string;
  subtitle?: string;
}
