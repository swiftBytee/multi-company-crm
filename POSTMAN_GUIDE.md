# Postman Import & End-to-End Test Guide

1. Import **`saampark-full-api.postman_collection.json`** and **`saampark-local.postman_environment.json`**.
2. Select **`Saampark Local (5001 / 5002)`** in Postman's environment dropdown.
3. Set `internalSsoSecret` in the environment to match `INTERNAL_SSO_SECRET` in BOTH `.env` files, and verify `superAdminEmail` / `superAdminPassword`.
4. Ensure both servers are running (`:5001/health` and `:5002/health`).
5. **Run in order (scripts auto-populate IDs & tokens):**
   - `01 - Group Control Plane` -> `Auth & SSO` -> `Login (Global)` -> `Select Context — Step 1` (saves 30s `ssoCode`)
   - `02 - Tenant ERP Core` -> `SSO Session` -> `SSO Callback (Exchange 30s Code)` (saves `tenantToken`, `tenantUserId`) -> `Get Current Tenant Session (/me)`
   - `Organization` -> `List Branches` (`branchId`) -> `List Billing Profiles` (`billingProfileId`)
   - `03 - Company 1 Business Modules` -> `Services` -> `List Services` (`serviceId`, `planId`) -> `List Deliverable Task Master` (`taskMasterId`)
   - `CRM` -> `Create Lead` (`leadId`) -> `Request Client Email OTP` -> `Convert Lead to Client` (`clientId`)
   - `Sales` -> `Create Quotation` (`quotationId`, `quotationActionToken`) -> `Get Public Quotation`
   - `Engagements` -> `Create Engagement — SUBSCRIPTION_ADVANCE` (`engagementId`) -> `List Service Engagements` (`installmentId`, `cycleId`, `deliverableId`)
   - `Projects` -> `Create Project` (`projectId`) -> `Assign User` (`assignmentId`) -> `Setup Project Commissions` -> `Update Project Status (-> COMPLETED)`
   - `Billing` -> `Create Financial Account` (`financialAccountId`) -> `Create GST Invoice` (`invoiceId`) -> `Record Payment Receipt` -> check `Projects` -> `Get My Earnings` (`ELIGIBLE`)
   - `HR` -> `Create Employee Profile` (`employeeId`) -> `Attendance Punch (form-data)` (pick a local JPEG/PNG before sending)
   - `Field Tracking` -> `Start Field Session` (`fieldSessionId`) -> `Ingest Batched GPS Route Pings` -> `Visit Check-In` (`visitId`) -> `Visit Check-Out` -> `End Field Shift Session`
   - `Legal Services` -> `List Legal Service Categories` (`legalCategoryId`) -> `Create Client Legal Compliance Record` (`legalRecordId`)
   - `Recurring Expenses` -> `Create Custom Recurring Schedule` (`recurringScheduleId`, `recurringOccurrenceId`) -> `Mark Occurrence Paid`
   - `360° Unified Profiles` -> `Get 360° Client Profile` & `Get 360° User Profile`
