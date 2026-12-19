import { ApiResponse } from "@/common/constants/types";
import { storageService } from "./storageService";

export const GROUP_TOKEN_KEY = "saampark_group_token";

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

const getBaseUrl = () =>
  (process.env.NEXT_PUBLIC_GROUP_API_URL || "http://localhost:5001").replace(/\/+$/, "");

function buildUrl(path: string, params?: Record<string, unknown>): string {
  const url = new URL(`${getBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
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
    headers?: Record<string, string>;
  }
): Promise<ApiResponse<T>> {
  const token = options?.token ?? storageService.getRaw(GROUP_TOKEN_KEY);
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options?.headers ?? {}),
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
  get: <T>(path: string, params?: Record<string, unknown>) =>
    request<T>("GET", path, { params }),
  post: <T>(path: string, body?: unknown, params?: Record<string, unknown>) =>
    request<T>("POST", path, { body, params }),
  put: <T>(path: string, body?: unknown) =>
    request<T>("PUT", path, { body }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>("PATCH", path, { body }),
  delete: <T>(path: string) =>
    request<T>("DELETE", path),
};
