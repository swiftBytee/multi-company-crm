import path from "path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { sendSuccess } from "./shared/response";
import { tenantResolver } from "./shared/middleware/tenantResolver";
import { notFoundHandler, errorHandler } from "./shared/middleware/errorHandler";

// Core routes
import ssoRoutes from "./core/sso-session/sso.routes";
import orgRoutes from "./core/organization/org.routes";
import rbacRoutes from "./core/rbac/rbac.routes";
import approvalRoutes from "./core/approvals/approval.routes";
import whatsappRoutes from "./core/whatsapp/whatsapp.routes";
import documentsRoutes from "./core/documents-qr/documents.routes";
import reminderRoutes from "./core/reminders/reminder.routes";
import collabRoutes from "./core/audit-files/fileAndCollab.routes";

// Company 1 Domain routes
import servicesRoutes from "./modules/services/services.routes";
import crmRoutes from "./modules/crm/crm.routes";
import salesRoutes from "./modules/sales/sales.routes";
import engagementRoutes from "./modules/engagements/engagement.routes";
import projectRoutes from "./modules/projects/project.routes";
import billingRoutes from "./modules/billing/billing.routes";
import hrRoutes from "./modules/hr/hr.routes";
import fieldRoutes from "./modules/field-tracking/field.routes";
import lifecycleRoutes from "./modules/hrm-lifecycle/lifecycle.routes";
import partnerRoutes from "./modules/partners/partner.routes";
import legalRoutes from "./modules/legal-services/legal.routes";
import recurringRoutes from "./modules/recurring-expenses/recurring.routes";
import profileRoutes from "./modules/profiles/profile.routes";
import reportsRoutes from "./modules/reports/reports.routes";
import clientLeadsRoutes from "./modules/client-leads/clientLeads.routes";
import vaultRoutes from "./modules/vault/vault.routes";
import publicStorefrontRoutes from "./modules/public-storefront/public.routes";
import ecommerceAdminRoutes from "./modules/public-storefront/ecommerceAdmin.routes";
import kycRoutes from "./modules/kyc/kyc.routes";

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: env.corsOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.text({ type: "text/plain" })); // Supports ADMS biometric /iclock/cdata raw lines

// Serve uploaded files (/uploads/...) — strictly no Base64 bloat in DB
app.use("/uploads", express.static(path.resolve(process.cwd(), env.UPLOAD_ROOT)));

app.get("/health", (_req, res) => {
  return sendSuccess(res, { service: "saampark-erp-backend", status: "OK", time: new Date().toISOString() });
});

// Dynamically resolve isolated tenant MySQL database pool by domain / X-Tenant-Domain header
app.use(tenantResolver);

// Core Tenant Routes
app.use("/api/auth", ssoRoutes);
app.use("/api/org", orgRoutes);
app.use("/api/rbac", rbacRoutes);
app.use("/api/approvals", approvalRoutes);
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/documents", documentsRoutes);
app.use("/api/reminders", reminderRoutes);
app.use("/api/collab", collabRoutes);

// Company 1 Domain Routes
app.use("/api/services", servicesRoutes);
app.use("/api/crm", crmRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/engagements", engagementRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/hr", hrRoutes);
app.use("/api/field-tracking", fieldRoutes);
app.use("/api/hrm-lifecycle", lifecycleRoutes);
app.use("/api/partners", partnerRoutes);
app.use("/api/legal-services", legalRoutes);
app.use("/api/recurring-expenses", recurringRoutes);
app.use("/api/profiles", profileRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/client-leads", clientLeadsRoutes);
app.use("/api/vault", vaultRoutes);
app.use("/api/ecommerce", ecommerceAdminRoutes);
app.use("/api/kyc", kycRoutes);

// Public Unauthenticated Website & E-Commerce Purchase APIs (for saampark.com)
app.use("/api/v1/public", publicStorefrontRoutes);

// Direct root alias for ZKTeco / Realtime ADMS hardware pointing at /iclock/cdata
app.use("/iclock", (req, res, next) => {
  req.url = `/iclock${req.url}`;
  return hrRoutes(req, res, next);
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
