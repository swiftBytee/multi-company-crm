import { Request } from "express";
import { AppError } from "../errors";

export interface BranchAccessEntry {
  branchId: string;
  subBranchId: string | null;
  isDefault: boolean;
}

export interface ResolvedBranchScope {
  unrestricted: boolean;
  allowedBranchIds: string[];
  fullBranchIds: string[];
  allowedSubBranchIdsByBranch: Record<string, string[]>;
  entries: BranchAccessEntry[];
}

export interface BranchScopeWhere {
  branchId?: string | { in: string[] };
  subBranchId?: string | { in: string[] };
  AND?: Array<{
    OR: Array<{
      branchId: string | { in: string[] };
      subBranchId?: string | { in: string[] };
    }>;
  }>;
}

export interface BranchOnlyWhere {
  branchId?: string | { in: string[] };
}

type ScopedRequest = Request & { _resolvedBranchScope?: ResolvedBranchScope };

export async function resolveUserBranchScope(req: Request): Promise<ResolvedBranchScope> {
  const sReq = req as ScopedRequest;
  if (sReq._resolvedBranchScope) return sReq._resolvedBranchScope;

  if (
    !req.user ||
    req.user.isSuperAdmin ||
    req.user.activeRoleSlug === "super-admin" ||
    Boolean(req.user.linkedClientId)
  ) {
    const scope: ResolvedBranchScope = {
      unrestricted: true,
      allowedBranchIds: [],
      fullBranchIds: [],
      allowedSubBranchIdsByBranch: {},
      entries: [],
    };
    sReq._resolvedBranchScope = scope;
    return scope;
  }

  const rows = await req.tenantDb.userBranchAccess.findMany({
    where: { userId: req.user.sub },
    select: { branchId: true, subBranchId: true, isDefault: true },
  });

  if (rows.length === 0) {
    const scope: ResolvedBranchScope = {
      unrestricted: true,
      allowedBranchIds: [],
      fullBranchIds: [],
      allowedSubBranchIdsByBranch: {},
      entries: [],
    };
    sReq._resolvedBranchScope = scope;
    return scope;
  }

  const allowedBranchSet = new Set<string>();
  const fullBranchSet = new Set<string>();
  const subMap: Record<string, Set<string>> = {};

  for (const r of rows) {
    allowedBranchSet.add(r.branchId);
    if (!r.subBranchId) {
      fullBranchSet.add(r.branchId);
    } else {
      if (!subMap[r.branchId]) subMap[r.branchId] = new Set<string>();
      subMap[r.branchId].add(r.subBranchId);
    }
  }

  const allowedSubBranchIdsByBranch: Record<string, string[]> = {};
  for (const [bId, set] of Object.entries(subMap)) {
    allowedSubBranchIdsByBranch[bId] = Array.from(set);
  }

  const scope: ResolvedBranchScope = {
    unrestricted: false,
    allowedBranchIds: Array.from(allowedBranchSet),
    fullBranchIds: Array.from(fullBranchSet),
    allowedSubBranchIdsByBranch,
    entries: rows,
  };
  sReq._resolvedBranchScope = scope;
  return scope;
}

export async function getUserAllowedBranchIds(req: Request): Promise<string[] | null> {
  const scope = await resolveUserBranchScope(req);
  return scope.unrestricted ? null : scope.allowedBranchIds;
}

function readRequestedIds(req: Request, options?: { requestedBranchId?: string; requestedSubBranchId?: string }) {
  const hdrBranch =
    typeof req.headers["x-active-branch-id"] === "string" && req.headers["x-active-branch-id"].trim()
      ? req.headers["x-active-branch-id"].trim()
      : undefined;
  const hdrSubBranch =
    typeof req.headers["x-active-sub-branch-id"] === "string" && req.headers["x-active-sub-branch-id"].trim()
      ? req.headers["x-active-sub-branch-id"].trim()
      : undefined;

  const requestedBranchId =
    options?.requestedBranchId !== undefined
      ? options.requestedBranchId || undefined
      : req.query.branchId
        ? String(req.query.branchId)
        : hdrBranch;

  const requestedSubBranchId =
    options?.requestedSubBranchId !== undefined
      ? options.requestedSubBranchId || undefined
      : req.query.subBranchId
        ? String(req.query.subBranchId)
        : hdrSubBranch;

  return { requestedBranchId, requestedSubBranchId };
}

export async function buildBranchScopeWhere(
  req: Request,
  options?: { requestedBranchId?: string; requestedSubBranchId?: string }
): Promise<BranchScopeWhere> {
  const scope = await resolveUserBranchScope(req);
  const { requestedBranchId, requestedSubBranchId } = readRequestedIds(req, options);

  if (scope.unrestricted) {
    return {
      ...(requestedBranchId ? { branchId: requestedBranchId } : {}),
      ...(requestedSubBranchId ? { subBranchId: requestedSubBranchId } : {}),
    };
  }

  if (requestedBranchId) {
    if (!scope.allowedBranchIds.includes(requestedBranchId)) {
      throw new AppError(403, "You do not have access to this branch", "BRANCH_ACCESS_DENIED");
    }
    const hasFullBranch = scope.fullBranchIds.includes(requestedBranchId);
    const allowedSubs = scope.allowedSubBranchIdsByBranch[requestedBranchId] ?? [];

    if (requestedSubBranchId) {
      if (!hasFullBranch && !allowedSubs.includes(requestedSubBranchId)) {
        throw new AppError(403, "You do not have access to this sub-branch", "SUB_BRANCH_ACCESS_DENIED");
      }
      return { branchId: requestedBranchId, subBranchId: requestedSubBranchId };
    }

    if (hasFullBranch) {
      return { branchId: requestedBranchId };
    }
    return { branchId: requestedBranchId, subBranchId: { in: allowedSubs } };
  }

  const orClauses: Array<{ branchId: string | { in: string[] }; subBranchId?: string | { in: string[] } }> = [];
  if (scope.fullBranchIds.length > 0) {
    orClauses.push({ branchId: { in: scope.fullBranchIds } });
  }
  for (const [bId, subIds] of Object.entries(scope.allowedSubBranchIdsByBranch)) {
    if (!scope.fullBranchIds.includes(bId) && subIds.length > 0) {
      orClauses.push({ branchId: bId, subBranchId: { in: subIds } });
    }
  }

  if (requestedSubBranchId) {
    const matchingBranches = scope.allowedBranchIds.filter(
      (bId) => scope.fullBranchIds.includes(bId) || (scope.allowedSubBranchIdsByBranch[bId] ?? []).includes(requestedSubBranchId)
    );
    if (matchingBranches.length === 0) {
      throw new AppError(403, "You do not have access to this sub-branch", "SUB_BRANCH_ACCESS_DENIED");
    }
    return { branchId: { in: matchingBranches }, subBranchId: requestedSubBranchId };
  }

  if (orClauses.length === 1) {
    return orClauses[0];
  }
  return { AND: [{ OR: orClauses }] };
}

export async function buildBranchOnlyWhere(
  req: Request,
  options?: { requestedBranchId?: string }
): Promise<BranchOnlyWhere> {
  const scope = await resolveUserBranchScope(req);
  const { requestedBranchId } = readRequestedIds(req, options);

  if (scope.unrestricted) {
    return requestedBranchId ? { branchId: requestedBranchId } : {};
  }

  if (requestedBranchId) {
    if (!scope.allowedBranchIds.includes(requestedBranchId)) {
      throw new AppError(403, "You do not have access to this branch", "BRANCH_ACCESS_DENIED");
    }
    return { branchId: requestedBranchId };
  }

  return { branchId: { in: scope.allowedBranchIds } };
}

export async function assertBranchAccess(
  req: Request,
  branchId: string,
  subBranchId?: string | null
): Promise<void> {
  const scope = await resolveUserBranchScope(req);
  if (scope.unrestricted) return;

  if (!scope.allowedBranchIds.includes(branchId)) {
    throw new AppError(403, "You do not have access to this branch", "BRANCH_ACCESS_DENIED");
  }

  const hasFullBranch = scope.fullBranchIds.includes(branchId);
  if (hasFullBranch) return;

  const allowedSubs = scope.allowedSubBranchIdsByBranch[branchId] ?? [];
  if (!subBranchId || !allowedSubs.includes(subBranchId)) {
    throw new AppError(
      403,
      "Your access under this branch is restricted to specific sub-branch(es)",
      "SUB_BRANCH_ACCESS_DENIED"
    );
  }
}
