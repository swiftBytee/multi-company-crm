# Complete API Endpoints Reference

## Group Control Plane (`http://localhost:5001` — 28 unique endpoints)

- `GET /health` [PUBLIC]
- **Auth (`/api/auth`):** `POST /login` [PUBLIC], `POST /logout` [PUBLIC], `GET /me` [GROUP], `POST /select-context` [GROUP], `POST /change-password` [GROUP], `POST /sso/exchange` [INTERNAL_SECRET]
- **Companies (`/api/companies`):** `POST /internal/resolve-tenant` [INTERNAL_SECRET], `GET /` [GROUP], `GET /:id` [GROUP], `POST /` [GROUP], `PATCH /:id` [GROUP], `POST /:id/provision-db` [GROUP], `POST /:id/test-db` [GROUP]
- **Users (`/api/users`):** `GET /` [GROUP], `POST /` [GROUP], `PATCH /:id` [GROUP], `POST /:id/reset-password` [GROUP], `POST /:id/assignments` [GROUP], `DELETE /assignments/:assignmentId` [GROUP]
- **Roles (`/api/roles`):** `GET /` [GROUP], `POST /` [GROUP], `PATCH /:id` [GROUP], `DELETE /:id` [GROUP]
- **SMTP (`/api/smtp`):** `GET /` [GROUP], `PUT /` [GROUP], `POST /test` [GROUP]
- **Audit (`/api/audit-logs`):** `GET /` [GROUP]

## Tenant ERP Backend (`http://localhost:5002` — 197 unique endpoints incl. root `/iclock/cdata` aliases)

All routes except `/health`, public endpoints, and `/iclock/cdata` require `X-Tenant-Domain` + `Authorization: Bearer {{tenantToken}}` (or cookie).

- `GET /health` [PUBLIC]
- **SSO (`/api/auth`):** `POST /callback` [PUBLIC w/ SSO code], `GET /me`, `POST /logout` [PUBLIC]
- **Org, Theme, SMTP & Billing Studio (`/api/org`):** `GET /theme/effective`, `GET /settings`, `PUT /settings`, `GET /branches`, `POST /branches`, `PATCH /branches/:id`, `GET /sub-branches`, `POST /sub-branches`, `PATCH /sub-branches/:id`, `PUT /theme`, `GET /smtp`, `PUT /smtp`, `POST /smtp/test`, `GET /billing-profiles`, `POST /billing-profiles`, `PATCH /billing-profiles/:id`, `POST /billing-profiles/:id/upload/:assetField` [form-data], `GET /email-triggers`, `PATCH /email-triggers/:id`, `GET /email-logs`
- **RBAC (`/api/rbac`):** `GET /modules`, `GET /permissions/:masterRoleId`, `PUT /permissions/:masterRoleId`, `GET /users`, `PUT /users/:userId/branch-access`, `GET /teams`, `POST /teams`
- **Approvals (`/api/approvals`):** `GET /rules`, `PATCH /rules/:id`, `GET /requests`, `POST /requests/:id/decision`
- **WhatsApp (`/api/whatsapp`):** `GET /webhook` [PUBLIC], `POST /webhook` [PUBLIC], `GET /configs`, `PUT /configs`, `GET /conversations`, `GET /conversations/:id/messages`, `POST /conversations/:id/send`
- **Documents & QR (`/api/documents`):** `GET /public/verify` [PUBLIC], `GET /id-cards`, `POST /id-cards/issue`, `POST /id-cards/:id/revoke`, `GET /certificates`, `POST /certificates/issue`, `POST /letters`, `GET /qr-logs`
- **Reminders (`/api/reminders`):** `GET /`, `POST /`, `GET /:id/logs`, `POST /:id/send-now`, `PATCH /:id/status`
- **Collab, Files & Recycle Bin (`/api/collab`):** `POST /files/upload` [form-data], `GET /files`, `GET /events`, `POST /events`, `GET /notes`, `POST /notes`, `GET /messages`, `POST /messages`, `GET /activity-logs`, `GET /recycle-bin`, `POST /recycle-bin/:id/restore`, `DELETE /recycle-bin/:id/purge`
- **Services (`/api/services`):** `GET /categories`, `POST /categories`, `GET /deliverable-tasks`, `POST /deliverable-tasks`, `PATCH /deliverable-tasks/:id`, `GET /`, `POST /`, `POST /:serviceId/plans`, `POST /discounts`
- **CRM (`/api/crm`):** `GET /tags`, `POST /tags`, `GET /leads`, `GET /leads/:id`, `POST /leads`, `POST /leads/:id/request-won-otp`, `POST /leads/:id/stage`, `POST /leads/:id/unlock`, `POST /leads/:id/convert`, `DELETE /leads/:id`, `GET /clients`, `POST /clients`, `PATCH /clients/:id`
- **Sales (`/api/sales`):** `GET /public/quotations/:token` [PUBLIC], `POST /public/quotations/:token/respond` [PUBLIC], `GET /quotations`, `POST /quotations`, `POST /quotations/:id/send`, `POST /quotations/:id/portal-action`
- **Engagements (`/api/engagements`):** `GET /`, `POST /`, `POST /installments/:id/record-payment`, `GET /my-deliverables`, `POST /deliverables/:id/log`, `POST /cycles/:cycleId/verify-commission`
- **Projects, Tasks & Tickets (`/api/projects`):** `GET /`, `POST /`, `POST /:id/assign`, `POST /assignments/:assignmentId/unassign`, `POST /:id/commissions`, `PATCH /:id/status`, `GET /my-earnings`, `GET /tasks`, `POST /tasks`, `PATCH /tasks/:id/status`, `GET /tickets`, `POST /tickets`, `POST /tickets/:id/messages`, `PATCH /tickets/:id/status`
- **Billing, Accounts & Expenses (`/api/billing`):** `GET /invoices`, `POST /invoices`, `PATCH /invoices/:id/referral`, `POST /receipts`, `GET /accounts`, `POST /accounts`, `GET /expense-categories`, `POST /expense-categories`, `GET /expenses`, `POST /expenses`
- **HR, Attendance & Payroll (`/api/hr` + root `/iclock`):** `GET /iclock/cdata` [PUBLIC], `POST /iclock/cdata` [PUBLIC], `GET /api/hr/iclock/cdata` [PUBLIC], `POST /api/hr/iclock/cdata` [PUBLIC], `GET /departments`, `POST /departments`, `POST /designations`, `GET /shifts`, `POST /shifts`, `GET /holidays`, `POST /holidays`, `GET /employees`, `POST /employees`, `POST /attendance/punch` [form-data], `GET /attendance/daily`, `GET /leave-types`, `POST /leaves/apply`, `POST /leaves/:id/review`, `POST /salary-structures`, `POST /advances`, `POST /payroll/run`, `POST /payroll/:id/disburse`
- **Field Tracking (`/api/field-tracking`):** `POST /sessions/start` [form-data], `POST /pings`, `POST /sessions/:id/end` [form-data], `GET /sessions/:id/route`, `POST /visits/check-in` [form-data], `POST /visits/:id/check-out`
- **Hire-to-Retire HRM (`/api/hrm-lifecycle`):** `POST /documents` [form-data], `PATCH /documents/:id/verify`, `PATCH /onboarding-tasks/:id`, `GET /assets`, `POST /assets`, `POST /assets/:id/allocate`, `POST /asset-allocations/:id/return`, `POST /resignations`, `PATCH /clearance/:id`, `POST /resignations/:id/fnf`, `GET /reimbursement-categories`, `POST /reimbursements`, `PATCH /reimbursements/:id/review`, `GET /policies`, `POST /policies`, `POST /policies/:id/acknowledge`, `GET /announcements`, `POST /announcements`, `POST /appraisals/cycles`, `POST /warnings`, `GET /jobs`, `POST /jobs`, `POST /jobs/:jobId/candidates`, `POST /candidates/:id/interviews`, `POST /candidates/:id/hire-convert`, `GET /statutory/rules`, `PUT /statutory/rules`, `POST /tax-declarations`, `POST /statutory/generate-batch`
- **Partners (`/api/partners`):** `GET /`, `POST /`, `GET /my-referrals`, `POST /earnings/:id/payout`
- **Legal Services (`/api/legal-services`):** `GET /categories`, `POST /categories`, `GET /records`, `POST /records`, `POST /records/:id/renew` [form-data]
- **Recurring Expenses (`/api/recurring-expenses`):** `GET /schedules`, `POST /schedules`, `POST /occurrences/:id/mark-paid`
- **360° Profiles (`/api/profiles`):** `GET /clients/:clientId`, `GET /users/:userId`, `POST /notes`
