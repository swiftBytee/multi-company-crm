import { Router } from "express";
import { requireAuth } from "../../shared/middleware/auth";
import { requirePermission } from "../../shared/middleware/rbac";
import * as reportsController from "./reports.controller";

const router = Router();

router.use(requireAuth, requirePermission("REPORTS", "canView"));

// 1. GSTR-1 / GST vs Non-GST Sales Tax Register
router.get("/gst-summary", reportsController.listGstSummary);

// 2. Receivables Aging Report (Current, 1-30, 31-60, 61-90, 90+ Days)
router.get("/receivables-aging", reportsController.listReceivablesAging);

// 3. CRM Sales Funnel & Field Visit Conversion Report
router.get("/sales-funnel", reportsController.listSalesFunnel);

// 4. Commissions & Referral Payouts Report (Project + Recurring DM + Referral)
router.get("/commissions-payout", reportsController.listCommissionsPayout);

// 5. Monthly Attendance Summary Report
router.get("/attendance-monthly", reportsController.listAttendanceMonthly);

router.get("/branch-performance", reportsController.listBranchPerformance);

export default router;
