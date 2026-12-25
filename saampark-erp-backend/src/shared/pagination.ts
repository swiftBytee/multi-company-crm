import { Request, Response } from "express";
import { sendSuccess } from "./response";

export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
  take: number;
  all: boolean;
  search: string;
  month: string;
  dateFrom: string;
  dateTo: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  [key: string]: unknown;
}

export function parsePagination(
  req: Request,
  options?: {
    defaultLimit?: number;
    maxLimit?: number;
    defaultSortBy?: string;
    defaultSortOrder?: "asc" | "desc";
  }
): PaginationParams {
  const defaultLimit = options?.defaultLimit ?? 15;
  const maxLimit = options?.maxLimit ?? 100;
  const all = String(req.query.all || "").trim().toLowerCase() === "true";

  const rawPage = Number.parseInt(String(req.query.page || "1"), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const rawLimit = Number.parseInt(String(req.query.limit || ""), 10);
  const limit = all
    ? Math.min(2000, Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 1000)
    : Math.min(maxLimit, Math.max(1, Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : defaultLimit));

  const sortOrder =
    String(req.query.sortOrder || options?.defaultSortOrder || "desc")
      .trim()
      .toLowerCase() === "asc"
      ? "asc"
      : "desc";

  return {
    page: all ? 1 : page,
    limit,
    skip: all ? 0 : (page - 1) * limit,
    take: limit,
    all,
    search: String(req.query.search || "").trim(),
    month: String(req.query.month || "").trim(),
    dateFrom: String(req.query.dateFrom || "").trim(),
    dateTo: String(req.query.dateTo || "").trim(),
    sortBy: String(req.query.sortBy || options?.defaultSortBy || "").trim(),
    sortOrder,
  };
}

export function buildDateRangeFilter(
  params: Pick<PaginationParams, "month" | "dateFrom" | "dateTo">
): { gte?: Date; lte?: Date } | null {
  if (/^\d{4}-\d{2}$/.test(params.month)) {
    const [y, m] = params.month.split("-").map(Number);
    return {
      gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0)),
      lte: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)),
    };
  }
  const range: { gte?: Date; lte?: Date } = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)) {
    range.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)) {
    range.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
  }
  return range.gte || range.lte ? range : null;
}

export function mergeDateRanges(
  a?: { gte?: Date; lte?: Date } | null,
  b?: { gte?: Date; lte?: Date } | null
): { gte?: Date; lte?: Date } | null {
  if (!a && !b) return null;
  if (!a) return b ?? null;
  if (!b) return a;
  const gte = a.gte && b.gte ? (a.gte > b.gte ? a.gte : b.gte) : (a.gte ?? b.gte);
  const lte = a.lte && b.lte ? (a.lte < b.lte ? a.lte : b.lte) : (a.lte ?? b.lte);
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}

export function pickOrderBy(
  params: PaginationParams,
  allowedFields: readonly string[],
  fallback: Record<string, "asc" | "desc"> | Array<Record<string, "asc" | "desc">>
): Record<string, "asc" | "desc"> | Array<Record<string, "asc" | "desc">> {
  if (params.sortBy && allowedFields.includes(params.sortBy)) {
    return { [params.sortBy]: params.sortOrder };
  }
  return fallback;
}

export function buildPaginationMeta(
  total: number,
  params: PaginationParams,
  extraMeta?: Record<string, unknown>
): PaginationMeta {
  const safeTotal = Math.max(0, total);
  const effectiveLimit = Math.max(1, params.limit);
  const totalPages = Math.max(1, Math.ceil(safeTotal / effectiveLimit));
  return {
    page: params.page,
    limit: effectiveLimit,
    total: safeTotal,
    totalPages,
    hasNextPage: params.page < totalPages,
    hasPrevPage: params.page > 1,
    ...(extraMeta ?? {}),
  };
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  total: number,
  params: PaginationParams,
  extraMeta?: Record<string, unknown>,
  message = "Success"
) {
  return sendSuccess(res, items, message, 200, buildPaginationMeta(total, params, extraMeta));
}

export function paginateArray<T>(
  rows: T[],
  params: PaginationParams
): { items: T[]; total: number } {
  const total = rows.length;
  if (params.all) {
    return { items: rows.slice(0, params.take), total };
  }
  return { items: rows.slice(params.skip, params.skip + params.take), total };
}
