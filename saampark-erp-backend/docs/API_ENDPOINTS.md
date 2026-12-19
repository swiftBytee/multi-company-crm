# API Endpoints Reference

## Group Control Plane (`http://localhost:5001`)


### `/api/auth` (`src/modules/auth/auth.routes.ts`)
- `POST` `/api/auth/login`
- `POST` `/api/auth/logout`
- `GET` `/api/auth/me`
- `POST` `/api/auth/select-context`
- `POST` `/api/auth/change-password`
- `POST` `/api/auth/sso/exchange`

### `/api/companies` (`src/modules/companies/company.routes.ts`)
- `POST` `/api/companies/internal/resolve-tenant`
- `GET` `/api/companies`
- `GET` `/api/companies/:id`
- `POST` `/api/companies`
- `PATCH` `/api/companies/:id`
- `POST` `/api/companies/:id/provision-db`
- `POST` `/api/companies/:id/test-db`

### `/api/users` (`src/modules/users/user.routes.ts`)
- `GET` `/api/users`
- `POST` `/api/users`
- `PATCH` `/api/users/:id`
- `POST` `/api/users/:id/reset-password`
- `POST` `/api/users/:id/assignments`
- `DELETE` `/api/users/assignments/:assignmentId`

### `/api/roles` (`src/modules/roles/role.routes.ts`)
- `GET` `/api/roles`
- `POST` `/api/roles`
- `PATCH` `/api/roles/:id`
- `DELETE` `/api/roles/:id`

### `/api/smtp` (`src/modules/smtp/smtp.routes.ts`)
- `GET` `/api/smtp`
- `PUT` `/api/smtp`
- `POST` `/api/smtp/test`

### `/api/audit-logs` (`src/modules/audit/audit.routes.ts`)
- `GET` `/api/audit-logs`

## Tenant ERP Backend (`http://localhost:5002`)


### `/api/auth` (`src/core/sso-session/sso.routes.ts`)
- `POST` `/api/auth/callback`
- `GET` `/api/auth/me`
- `POST` `/api/auth/logout`

### `/api/org` (`src/core/organization/org.routes.ts`)
- `GET` `/api/org/theme/effective`
- `GET` `/api/org/settings`
- `PUT` `/api/org/settings`
- `GET` `/api/org/branches`
- `POST` `/api/org/branches`
- `PATCH` `/api/org/branches/:id`
- `GET` `/api/org/sub-branches`
- `POST` `/api/org/sub-branches`
- `PATCH` `/api/org/sub-branches/:id`
- `PUT` `/api/org/theme`
- `GET` `/api/org/smtp`
- `PUT` `/api/org/smtp`
- `POST` `/api/org/smtp/test`
- `GET` `/api/org/billing-profiles`
- `POST` `/api/org/billing-profiles`
- `PATCH` `/api/org/billing-profiles/:id`
- `POST` `/api/org/billing-profiles/:id/upload/:assetField`
- `GET` `/api/org/email-triggers`
- `PATCH` `/api/org/email-triggers/:id`
- `GET` `/api/org/email-logs`

### `/api/rbac` (`src/core/rbac/rbac.routes.ts`)
- `GET` `/api/rbac/modules`
- `GET` `/api/rbac/permissions/:masterRoleId`
- `PUT` `/api/rbac/permissions/:masterRoleId`
- `GET` `/api/rbac/users`
- `PUT` `/api/rbac/users/:userId/branch-access`
- `GET` `/api/rbac/teams`
- `POST` `/api/rbac/teams`

### `/api/approvals` (`src/core/approvals/approval.routes.ts`)
- `GET` `/api/approvals/rules`
- `PATCH` `/api/approvals/rules/:id`
- `GET` `/api/approvals/requests`
- `POST` `/api/approvals/requests/:id/decision`

### `/api/whatsapp` (`src/core/whatsapp/whatsapp.routes.ts`)
- `GET` `/api/whatsapp/webhook`
- `POST` `/api/whatsapp/webhook`
- `GET` `/api/whatsapp/configs`
- `PUT` `/api/whatsapp/configs`
- `GET` `/api/whatsapp/conversations`
- `GET` `/api/whatsapp/conversations/:id/messages`
- `POST` `/api/whatsapp/conversations/:id/send`

### `/api/documents` (`src/core/documents-qr/documents.routes.ts`)
- `GET` `/api/documents/public/verify`
- `GET` `/api/documents/id-cards`
- `POST` `/api/documents/id-cards/issue`
- `POST` `/api/documents/id-cards/:id/revoke`
- `GET` `/api/documents/certificates`
- `POST` `/api/documents/certificates/issue`
- `POST` `/api/documents/letters`
- `GET` `/api/documents/qr-logs`

### `/api/reminders` (`src/core/reminders/reminder.routes.ts`)
- `GET` `/api/reminders`
- `POST` `/api/reminders`
- `GET` `/api/reminders/:id/logs`
- `POST` `/api/reminders/:id/send-now`
- `PATCH` `/api/reminders/:id/status`

### `/api/collab` (`src/core/audit-files/fileAndCollab.routes.ts`)
- `POST` `/api/collab/files/upload`
- `GET` `/api/collab/files`
- `GET` `/api/collab/events`
- `POST` `/api/collab/events`
- `GET` `/api/collab/notes`
- `POST` `/api/collab/notes`
- `GET` `/api/collab/messages`
- `POST` `/api/collab/messages`
- `GET` `/api/collab/activity-logs`
- `GET` `/api/collab/recycle-bin`
- `POST` `/api/collab/recycle-bin/:id/restore`
- `DELETE` `/api/collab/recycle-bin/:id/purge`

### `/api/services` (`src/modules/services/services.routes.ts`)
- `GET` `/api/services/categories`
- `POST` `/api/services/categories`
- `GET` `/api/services/deliverable-tasks`
- `POST` `/api/services/deliverable-tasks`
- `PATCH` `/api/services/deliverable-tasks/:id`
- `GET` `/api/services`
- `POST` `/api/services`
- `POST` `/api/services/:serviceId/plans`
- `POST` `/api/services/discounts`

### `/api/crm` (`src/modules/crm/crm.routes.ts`)
- `GET` `/api/crm/tags`
- `POST` `/api/crm/tags`
- `GET` `/api/crm/leads`
- `GET` `/api/crm/leads/:id`
- `POST` `/api/crm/leads`
- `POST` `/api/crm/leads/:id/request-won-otp`
- `POST` `/api/crm/leads/:id/stage`
- `POST` `/api/crm/leads/:id/unlock`
- `POST` `/api/crm/leads/:id/convert`
- `DELETE` `/api/crm/leads/:id`
- `GET` `/api/crm/clients`
- `POST` `/api/crm/clients`
- `PATCH` `/api/crm/clients/:id`

### `/api/sales` (`src/modules/sales/sales.routes.ts`)
- `GET` `/api/sales/public/quotations/:token`
- `POST` `/api/sales/public/quotations/:token/respond`
- `GET` `/api/sales/quotations`
- `POST` `/api/sales/quotations`
- `POST` `/api/sales/quotations/:id/send`
- `POST` `/api/sales/quotations/:id/portal-action`

### `/api/engagements` (`src/modules/engagements/engagement.routes.ts`)
- `GET` `/api/engagements`
- `POST` `/api/engagements`
- `POST` `/api/engagements/installments/:id/record-payment`
- `GET` `/api/engagements/my-deliverables`
- `POST` `/api/engagements/deliverables/:id/log`
- `POST` `/api/engagements/cycles/:cycleId/verify-commission`

### `/api/projects` (`src/modules/projects/project.routes.ts`)
- `GET` `/api/projects`
- `POST` `/api/projects`
- `POST` `/api/projects/:id/assign`
- `POST` `/api/projects/assignments/:assignmentId/unassign`
- `POST` `/api/projects/:id/commissions`
- `PATCH` `/api/projects/:id/status`
- `GET` `/api/projects/my-earnings`
- `GET` `/api/projects/tasks`
- `POST` `/api/projects/tasks`
- `PATCH` `/api/projects/tasks/:id/status`
- `GET` `/api/projects/tickets`
- `POST` `/api/projects/tickets`
- `POST` `/api/projects/tickets/:id/messages`
- `PATCH` `/api/projects/tickets/:id/status`

### `/api/billing` (`src/modules/billing/billing.routes.ts`)
- `GET` `/api/billing/invoices`
- `POST` `/api/billing/invoices`
- `PATCH` `/api/billing/invoices/:id/referral`
- `POST` `/api/billing/receipts`
- `GET` `/api/billing/accounts`
- `POST` `/api/billing/accounts`
- `GET` `/api/billing/expense-categories`
- `POST` `/api/billing/expense-categories`
- `GET` `/api/billing/expenses`
- `POST` `/api/billing/expenses`

### `/api/hr` (`src/modules/hr/hr.routes.ts`)
- `GET` `/api/hr/iclock/cdata`
- `POST` `/api/hr/iclock/cdata`
- `GET` `/api/hr/departments`
- `POST` `/api/hr/departments`
- `POST` `/api/hr/designations`
- `GET` `/api/hr/shifts`
- `POST` `/api/hr/shifts`
- `GET` `/api/hr/holidays`
- `POST` `/api/hr/holidays`
- `GET` `/api/hr/employees`
- `POST` `/api/hr/employees`
- `POST` `/api/hr/attendance/punch`
- `GET` `/api/hr/attendance/daily`
- `GET` `/api/hr/leave-types`
- `POST` `/api/hr/leaves/apply`
- `POST` `/api/hr/leaves/:id/review`
- `POST` `/api/hr/salary-structures`
- `POST` `/api/hr/advances`
- `POST` `/api/hr/payroll/run`
- `POST` `/api/hr/payroll/:id/disburse`

### `/api/field-tracking` (`src/modules/field-tracking/field.routes.ts`)
- `POST` `/api/field-tracking/sessions/start`
- `POST` `/api/field-tracking/pings`
- `POST` `/api/field-tracking/sessions/:id/end`
- `GET` `/api/field-tracking/sessions/:id/route`
- `POST` `/api/field-tracking/visits/check-in`
- `POST` `/api/field-tracking/visits/:id/check-out`

### `/api/hrm-lifecycle` (`src/modules/hrm-lifecycle/lifecycle.routes.ts`)
- `POST` `/api/hrm-lifecycle/documents`
- `PATCH` `/api/hrm-lifecycle/documents/:id/verify`
- `PATCH` `/api/hrm-lifecycle/onboarding-tasks/:id`
- `GET` `/api/hrm-lifecycle/assets`
- `POST` `/api/hrm-lifecycle/assets`
- `POST` `/api/hrm-lifecycle/assets/:id/allocate`
- `POST` `/api/hrm-lifecycle/asset-allocations/:id/return`
- `POST` `/api/hrm-lifecycle/resignations`
- `PATCH` `/api/hrm-lifecycle/clearance/:id`
- `POST` `/api/hrm-lifecycle/resignations/:id/fnf`
- `GET` `/api/hrm-lifecycle/reimbursement-categories`
- `POST` `/api/hrm-lifecycle/reimbursements`
- `PATCH` `/api/hrm-lifecycle/reimbursements/:id/review`
- `GET` `/api/hrm-lifecycle/policies`
- `POST` `/api/hrm-lifecycle/policies`
- `POST` `/api/hrm-lifecycle/policies/:id/acknowledge`
- `GET` `/api/hrm-lifecycle/announcements`
- `POST` `/api/hrm-lifecycle/announcements`
- `POST` `/api/hrm-lifecycle/appraisals/cycles`
- `POST` `/api/hrm-lifecycle/warnings`
- `GET` `/api/hrm-lifecycle/jobs`
- `POST` `/api/hrm-lifecycle/jobs`
- `POST` `/api/hrm-lifecycle/jobs/:jobId/candidates`
- `POST` `/api/hrm-lifecycle/candidates/:id/interviews`
- `GET` `/api/hrm-lifecycle/statutory/rules`
- `PUT` `/api/hrm-lifecycle/statutory/rules`
- `POST` `/api/hrm-lifecycle/tax-declarations`
- `POST` `/api/hrm-lifecycle/statutory/generate-batch`
- `POST` `/api/hrm-lifecycle/candidates/:id/hire-convert`

### `/api/partners` (`src/modules/partners/partner.routes.ts`)
- `GET` `/api/partners`
- `POST` `/api/partners`
- `GET` `/api/partners/my-referrals`
- `POST` `/api/partners/earnings/:id/payout`

### `/api/legal-services` (`src/modules/legal-services/legal.routes.ts`)
- `GET` `/api/legal-services/categories`
- `POST` `/api/legal-services/categories`
- `GET` `/api/legal-services/records`
- `POST` `/api/legal-services/records`
- `POST` `/api/legal-services/records/:id/renew`

### `/api/recurring-expenses` (`src/modules/recurring-expenses/recurring.routes.ts`)
- `GET` `/api/recurring-expenses/schedules`
- `POST` `/api/recurring-expenses/schedules`
- `POST` `/api/recurring-expenses/occurrences/:id/mark-paid`

### `/api/profiles` (`src/modules/profiles/profile.routes.ts`)
- `GET` `/api/profiles/clients/:clientId`
- `GET` `/api/profiles/users/:userId`
- `POST` `/api/profiles/notes`
