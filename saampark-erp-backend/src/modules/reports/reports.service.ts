import { parseFinancialYearRange } from "../../shared/date";

export function parseDateRange(req: import("express").Request) {
  const fy = parseFinancialYearRange(req.query.financialYear ? String(req.query.financialYear) : null);
  const rawFrom = req.query.from ? new Date(String(req.query.from)) : fy?.gte ?? null;
  const rawTo = req.query.to ? new Date(String(req.query.to) + "T23:59:59.999Z") : fy?.lte ?? null;
  const branchId = req.query.branchId ? String(req.query.branchId) : undefined;
  return {
    branchId,
    from: rawFrom && !isNaN(rawFrom.getTime()) ? rawFrom : undefined,
    to: rawTo && !isNaN(rawTo.getTime()) ? rawTo : undefined,
  };
}
