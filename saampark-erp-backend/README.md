# Saampark Multi-Tenant ERP Backend (`saampark-erp-backend`)

Database-per-tenant ERP API serving **Company 1: Saampark Technology & Research PVT LTD** (`saampark_tech_db`) and future company tenants via dynamic domain routing from `saampark-group-backend`.

## Quick Start (Windows PowerShell / VS Code)

1. Start `saampark-group-backend` first on port `5001` (with `saampark_group_db` migrated & seeded).
2. Create empty MySQL database `saampark_tech_db` (or trigger `POST /api/companies/:id/provision-db` from Group Control Plane).
3. Copy `.env.example` to `.env` — ensure `INTERNAL_SSO_SECRET` matches `saampark-group-backend/.env`.
4. Install packages & push schema:
   ```bash
   npm install
   npx prisma validate
   npx prisma generate
   npx prisma db push
   npm run prisma:seed
   ```
5. Start development server:
   ```bash
   npm run dev
   ```
   Runs on `http://localhost:5002`.

## Key Modules Mounted

- `/api/auth` — Cross-domain SSO `/callback` code exchange & session `/me`
- `/api/org` — Settings, Branches, Sub-Branches, Theme Palette Studio, Multi-Level SMTP Fallback, Billing Design Studio (separate GST & Non-GST bank/QR/layout), Email Triggers & Logs
- `/api/rbac` — Dynamic Role Permissions (1,000s of roles), Branch Access, Teams
- `/api/services` — Service Categories, Services, Dynamic Deliverable Task Master, Plans & Duration Discount Rules
- `/api/crm` — Tags, Leads (3-tier owner, Stage History, Auto-Lock/Unlock, Client Email OTP for `WON`), Clients & Portal Conversion
- `/api/sales` — Quotations/Estimates (GST/Non-GST, Discount Approval Gate, Email Accept/Revise/Reject links, Client Portal comments)
- `/api/engagements` — Decoupled Subscriptions (12-mo/2-mo advance clearing at Mo 10 while delivering Mo 12), Equal EMIs, Custom Splits, Shortfall Roll-Forward, Multi-Task Deliverable Progress (`2/5`), Admin Cycle Commission Verification
- `/api/projects` — Projects, Team/User Assign & Unassign with Mandatory Reason, Grand Total % Commissions (two-step Full-Payment Gate), My Earnings, Tasks, Client Project Tickets + Unassigned Broadcast
- `/api/billing` — GST (CGST/SGST vs IGST) & Non-GST Invoices, Billing-Side Referral Controls, Split Receipts (auto-releases Project & Referral commissions), Financial Accounts Ledger, Expenses
- `/api/hr` — Departments, Designations, Shifts, Holidays, 3 Employee Categories, `/iclock/cdata` ADMS Biometric Push, 5m Geofence + Live Selfie Attendance, Leaves, Salary Structures, Advances, Payroll Runs & QR Payslips
- `/api/field-tracking` — Salesperson Field Sessions, Batched Offline GPS Route Pings, Client Visit Check-In/Out & Route Playback
- `/api/hrm-lifecycle` — KYC Documents, Onboarding Checklists, Company Assets, Resignation/Clearance/FnF (auto-revokes ID card), Reimbursements, Policies, Announcements, Appraisals, Warnings, ATS Recruitment & Hire Conversion, Tax Declarations & Statutory Return Batches
- `/api/partners` — Partner/Referrer Profiles, My Referrals Dashboard & Payout Approval/Disbursement
- `/api/legal-services` — Client-facing Legal & Compliance Services (ITR, GST, Trade License, Trademark, etc.) with Dual Client+Staff Reminders & Renewal Billing
- `/api/recurring-expenses` — Custom Zero-Preload Recurring Expense & Personal Bill Reminder Tracker
- `/api/reminders` — Unified Reminder Tracker & Sent-Count Audit Engine (all reminder types)
- `/api/documents` — Full-Time Employee ID Cards, Client Showcase Certificates & Embeddable Badges, Official Letters, Universal Public QR Verify (`/api/documents/public/verify`)
- `/api/profiles` — 360° Aggregator Profiles for Clients & All User Types + Timeline Notes
- `/api/approvals`, `/api/whatsapp`, `/api/collab` — Super Admin Approvals, Two-Way WABA Chat w/ Retention Purge, Events, Notes, Messages, Files, Activity Logs & Recycle Bin
