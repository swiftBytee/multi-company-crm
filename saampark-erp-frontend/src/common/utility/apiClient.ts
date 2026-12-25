import type { ApiResponse } from "@/common/constants/types";
import { storageService } from "./storageService";

export const TENANT_TOKEN_KEY = "saampark_tenant_token";
export const ACTIVE_BRANCH_STORAGE_KEY = "saampark_active_branch";
export const ACTIVE_SUB_BRANCH_STORAGE_KEY = "saampark_active_sub_branch";

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, message: string, code = "API_ERROR", details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const getErpBaseUrl = () =>
  (process.env.NEXT_PUBLIC_ERP_API_URL || "http://localhost:5002").replace(/\/+$/, "");

export const getTenantDomain = () => {
  if (typeof window !== "undefined" && window.location.host) {
    return window.location.host;
  }
  return process.env.NEXT_PUBLIC_DEFAULT_TENANT_DOMAIN || "localhost:3001";
};

export const resolveUploadUrl = (relativeOrFull?: string | null): string => {
  if (!relativeOrFull) return "";
  if (/^https?:\/\//i.test(relativeOrFull)) return relativeOrFull;
  return `${getErpBaseUrl()}${relativeOrFull.startsWith("/") ? relativeOrFull : `/${relativeOrFull}`}`;
};

function buildUrl(path: string, params?: Record<string, unknown>): string {
  const url = new URL(`${getErpBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

async function request<T>(
  method: string,
  path: string,
  options?: {
    body?: unknown;
    params?: Record<string, unknown>;
    token?: string | null;
    domain?: string;
    skipAuth?: boolean;
  }
): Promise<ApiResponse<T>> {
  const token = options?.skipAuth ? null : (options?.token ?? storageService.getRaw(TENANT_TOKEN_KEY));
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;

  const activeBranch = options?.skipAuth ? null : storageService.get<string | null>(ACTIVE_BRANCH_STORAGE_KEY, null);
  const activeSubBranch = options?.skipAuth ? null : storageService.get<string | null>(ACTIVE_SUB_BRANCH_STORAGE_KEY, null);

  const headers: Record<string, string> = {
    "X-Tenant-Domain": options?.domain || getTenantDomain(),
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeBranch ? { "X-Active-Branch-Id": activeBranch } : {}),
    ...(activeSubBranch ? { "X-Active-Sub-Branch-Id": activeSubBranch } : {}),
  };

  const res = await fetch(buildUrl(path, options?.params), {
    method,
    headers,
    credentials: "include",
    body:
      options?.body === undefined
        ? undefined
        : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  });

  const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;

  if (!res.ok || !payload?.success) {
    if (
      res.status === 401 &&
      !options?.skipAuth &&
      typeof window !== "undefined" &&
      !window.location.pathname.startsWith("/login") &&
      !window.location.pathname.startsWith("/client-login") &&
      !window.location.pathname.startsWith("/auth/callback") &&
      !window.location.pathname.startsWith("/public") &&
      !window.location.pathname.startsWith("/proposals")
    ) {
      storageService.remove(TENANT_TOKEN_KEY);
      storageService.remove("saampark_tenant_user");
      storageService.remove("saampark_tenant_role");
      storageService.remove("saampark_tenant_company");
      storageService.remove("saampark_tenant_perms");
      window.location.href = "/login";
    }
    throw new ApiError(
      res.status,
      payload?.message || `Request failed (${res.status})`,
      payload?.code || "REQUEST_FAILED",
      payload?.details
    );
  }

  return payload;
}

export const apiClient = {
  get: <T>(path: string, params?: Record<string, unknown>, opts?: { skipAuth?: boolean; domain?: string }) =>
    request<T>("GET", path, { params, ...opts }),
  post: <T>(path: string, body?: unknown, params?: Record<string, unknown>, opts?: { skipAuth?: boolean; domain?: string }) =>
    request<T>("POST", path, { body, params, ...opts }),
  put: <T>(path: string, body?: unknown) =>
    request<T>("PUT", path, { body }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>("PATCH", path, { body }),
  delete: <T>(path: string) =>
    request<T>("DELETE", path),
};
