# Confirmed Business Requirements & Edge Cases

1. **Single Login, Conditional Popups & Cross-Domain SSO**
   - Super Admin (`isSuperAdmin = true`) enters Group Control Plane directly.
   - Standard users see a Company Selection Popup (`companies[]` with branding/palette).
   - Conditional Role Popup appears _only_ if 2+ roles are assigned in the selected company; skipped automatically for 1 role.
   - 30-second single-use `SsoAuthCode` (SHA-256 hashed) hands off silently to `/api/auth/callback` with zero second login.
   - Thousands of dynamic `GLOBAL` or `COMPANY_SPECIFIC` roles mapped locally per tenant via `TenantRolePermission`.

2. **Multi-Branch, Sub-Branch, Theme Palette, Multi-Level SMTP & Billing Studio**
   - Indian address fields (`postOffice`, `policeStation`, `district`, `city`, `state`, `stateCode`, `pincode`) on branches/sub-branches/leads/clients.
   - Configurable `ThemePaletteConfig` at `COMPANY`, `BRANCH`, and `SUB_BRANCH` levels with `useParentTheme` inheritance.
   - Independent `SmtpConfig` per Company/Branch/Sub-Branch × `EmailPurpose` (`DEFAULT`, `SALES_QUOTATION`, `BILLING_INVOICE`, `HR_PAYROLL`, `SUPPORT`, `MARKETING`); fallback chain: `SUB_BRANCH (purpose)` -> `SUB_BRANCH (DEFAULT)` -> `BRANCH (purpose)` -> `BRANCH (DEFAULT)` -> `COMPANY (purpose)` -> `COMPANY (DEFAULT)`.
   - Separate GST vs. Non-GST `BillingDesignProfile` (prefixes, layout styles, bank accounts, UPI IDs, Multer-uploaded payment QRs, themes, terms, logo, signatory, signature, stamp).
   - Atomic `DocumentSequence` counters scoped via non-null `scopeKey`.

3. **Service Catalog, Unlimited Deliverable Tasks & Decoupled Schedules**
   - 8 core categories + `Legal & Compliance Services`.
   - `DeliverableTaskMaster` allows unlimited Digital Marketing / service task types (Reels, Static Posts, Carousels, Meta Ads, Google Ads, SEO Blogs, Backlinks, GMB Posts, Video Shoots, Reports, custom tasks) with custom per-plan defaults and per-client overrides (`EngagementDeliverableConfig`).
   - `SUBSCRIPTION_ADVANCE` (e.g., 12-mo ₹2,999/mo with 2-mo advance clears payment at Month 10 while delivering all 12 months), `EQUAL_EMI`, and `CUSTOM_SPLIT` schedules; partial shortfall rolls forward optionally.

4. **CRM Pipeline, Stage History, Auto-Lock & Client Email OTP for `WON`**
   - Three-tier lead ownership (`telecallerId`, `ownerId`, `assignedToId`), color tags, vertical labels.
   - `LeadStageHistory` preserves every transition including loop-backs (`PROPOSAL_SENT -> NEGOTIATION -> PROPOSAL_SENT -> WON`) with prior-stage duration.
   - Hourly cron auto-locks overdue leads (`reminderDate < today`, excluding `WON`/`LOST`); Admins unlock with reason and audit.
   - Three-way quotation closure: email action link (`publicActionToken`), Client Portal acceptance, or Admin manual `WON` gated by a 6-digit Client Email OTP (`request-won-otp`).

5. **Projects, Unassign-with-Reason, Grand Total Commissions & Project Tickets**
   - Individual user and `Team` pod assignments.
   - Commission basis defaults to `GRAND_TOTAL` (post-GST).
   - Two-step full-payment gate: active -> `PENDING_COMPLETION`; `COMPLETED` with `balanceDue > 0` -> `AWAITING_CLIENT_PAYMENT`; final receipt (`balanceDue <= 0`) -> `ELIGIBLE`.
   - Recurring Digital Marketing commissions require Admin **Verify & Mark Eligible** (`CycleCommissionVerification`).
   - Unassigning anyone anytime requires mandatory `reason` (min 5 chars), preserves audit (`isActive: false`, `unassignedAt`, `unassignedById`, `unassignedReason`), emails user, deactivates allocation, and marks pending earnings `FORFEITED_UNASSIGNED`.
   - Client Portal project tickets email all active assignees/team members; if unassigned, sends `[UNASSIGNED ALERT]` broadcast (currently to all active non-client staff).

6. **Partner / Referrer Role & Billing-Side Referral Attribution**
   - Dedicated `Partner / Referrer` role + optional `PartnerProfile` (code, default rate, PAN/GSTIN, bank/UPI).
   - Any user or external contact can refer Leads, Clients, or Invoices.
   - Every `Invoice` supports `isReferred`, `referredByUserId`, `externalReferrerName/Phone`, `referralScope` (`FIRST_INVOICE_ONLY` vs `RECURRING_ALL_INVOICES`), `referralBasis`, `referralCommissionType`, `referralCommissionRate`, `referralCommissionAmount`, and `referralCommissionStatus`.

7. **Full-Time ID Cards, Showcase Certificates & Universal Public QR**
   - Unified `PublicQrDocument` + `QrScanLog` across 11 document types: `QUOTATION`, `ESTIMATE`, `GST_INVOICE`, `NON_GST_INVOICE`, `PAYMENT_RECEIPT`, `PAYSLIP`, `EMPLOYEE_ID_CARD`, `CLIENT_CERTIFICATE`, `OFFICIAL_LETTER`, `FNF_SETTLEMENT`, `DISCIPLINARY_NOTICE`.
   - ID cards strictly restricted to `ACTIVE` + `FULL_TIME` employees unless `allowNonFullTimeOverride: true`; reissuing supersedes prior version; FnF exit auto-revokes active card + QR.
   - Client Showcase Certificates return QR data URL + embeddable HTML badge snippet.

8. **3 Employee Types, 5m Geofence + Selfie Attendance, Sales Route Tracking & Full HRM**
   - Categories: `FIXED_SALARY`, `COMMISSION_BASED` (`OFFICE`/`WFH`/`HYBRID`), `SALES_FIELD`.
   - Backend Haversine check against Branch/Sub-Branch GPS (`5m` default) + live selfie (`multipart/form-data`) + mock-GPS flag + ADMS biometric push (`/iclock/cdata`).
   - Sales route tracking: `FieldShiftSession`, batched offline `SalesRoutePing` (max 200/request), `ClientVisit` check-in/out with distance-from-pin check & `STORE_VISIT` lead history entry, filtered km & fuel allowance calculation.
   - Complete Hire-to-Retire HRM: onboarding checklists, KYC verification, company assets, resignation/clearance/FnF (auto-revokes ID card), reimbursements, HR policies + acknowledgments, announcements, appraisals + salary revision logs, disciplinary notices (QR), ATS recruitment + hire conversion, tax declarations, configurable `StatutoryRuleConfig`, and statutory return batches (`PF_ECR`, `ESIC_CONTRIBUTION`, `PT_RETURN`, `TDS_24Q_SUMMARY`).

9. **Client Legal Services, Unified Reminders, Custom Recurring Tracker & 360° Profiles**
   - Legal & Compliance tracker is strictly **client-facing billable services** (`clientId` required) with dual client + staff reminders and renewal billing (`govtFeePaid` vs `serviceFeeCharged`, `linkedInvoiceId`).
   - `ReminderTracker` + `ReminderDispatchLog` track exact sent/failed counts per channel (`EMAIL`, `WHATSAPP`, `IN_APP`, `SMS`) with `scheduleKey` deduplication.
   - `RecurringExpenseSchedule` starts with **zero preloaded rows**; supports `COMPANY`, `BRANCH`, `SUB_BRANCH`, and private `PERSONAL_OWN` bills, variable amounts, finite EMIs, optional company account debit, and auto next-cycle reminders.
   - Unified 360° profiles for Clients and every User type (`profiles/clients/:clientId`, `profiles/users/:userId`) + scoped `ProfileTimelineNote`.
