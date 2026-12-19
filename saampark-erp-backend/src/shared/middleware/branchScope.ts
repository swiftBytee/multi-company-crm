import { Request } from "express";

export async function getUserAllowedBranchIds(req: Request): Promise<string[] | null> {
  if (!req.user) return [];
  if (req.user.isSuperAdmin || req.user.activeRoleSlug === "super-admin") return null; // unrestricted
  const rows = await req.tenantDb.userBranchAccess.findMany({
    where: { userId: req.user.sub },
    select: { branchId: true },
  });
  return rows.length > 0 ? Array.from(new Set(rows.map((r) => r.branchId))) : null;
}
