# Saampark Multi-Tenant Database Schema Summary

- **`saampark_group_db` (7 models, 2 enums):**
  - **Enums:** `CompanyStatus`, `RoleScope`
  - **Models:** `Company`, `User`, `Role`, `UserCompanyRole`, `SsoAuthCode`, `GroupSmtpConfig`, `GroupAuditLog`

- **`saampark_tech_db` (127 models, 90 enums):**
  - **1. Organization, Themes, SMTP & Billing Studio:** `CompanyGeneralSetting`, `Branch`, `SubBranch`, `ThemePaletteConfig`, `SmtpConfig`, `EmailDispatchLog`, `BillingDesignProfile`, `DocumentSequence`
  - **2. Users, Dynamic RBAC & Teams:** `TenantUserRef`, `UserBranchAccess`, `TenantRolePermission`, `Team`, `TeamMember`
  - **3. Services & Dynamic Tasks:** `ServiceCategory`, `ServiceMaster`, `DeliverableTaskMaster`, `ServicePlan`, `SubscriptionDiscountMaster`, `PlanDeliverableTemplate`
  - **4. CRM & Sales:** `CrmTag`, `Lead`, `LeadStageHistory`, `ClientActionOtp`, `LeadTagMap`, `Client`, `ClientContact`, `ClientTagMap`, `Quotation`, `QuotationItem`, `QuotationComment`
  - **5. Engagements, Installments & Deliverables:** `ServiceEngagement`, `EngagementDeliverableConfig`, `PaymentInstallment`, `ServiceCycle`, `CycleDeliverable`, `DeliverableLog`
  - **6. Projects, Commissions, Tasks & Tickets:** `Project`, `ProjectAssignment`, `CommissionTemplateMaster`, `ProjectCommissionAllocation`, `EngagementCommissionAllocation`, `CycleCommissionVerification`, `UserEarningLedger`, `ProjectMilestone`, `Task`, `SupportTicket`, `SupportTicketMessage`
  - **7. Billing, Accounts & Expenses:** `Invoice`, `InvoiceItem`, `PaymentReceipt`, `FinancialAccount`, `AccountTransaction`, `ExpenseCategory`, `Expense`
  - **8. Core HR, Attendance, Payroll & Field Tracking:** `Department`, `Designation`, `ShiftMaster`, `HolidayCalendar`, `EmployeeProfile`, `BiometricDevice`, `AttendancePunchLog`, `DailyAttendance`, `AttendanceRegularization`, `LeaveTypeMaster`, `EmployeeLeaveBalance`, `LeaveRequest`, `SalaryStructure`, `EmployeeAdvanceLoan`, `PayrollRun`, `Payslip`, `FieldShiftSession`, `SalesRoutePing`, `ClientVisit`
  - **9. Approvals, Email Triggers & WhatsApp:** `ApprovalRule`, `ApprovalRequest`, `EmailTriggerRule`, `WhatsAppConfig`, `WhatsAppConversation`, `WhatsAppMessage`
  - **10. Collaboration, Recycle Bin & Audit:** `CalendarEvent`, `UserNote`, `InternalMessage`, `FileAttachment`, `RecycleBinEntry`, `ActivityLog`
  - **11. ID Cards, Showcase Certificates & Universal QR:** `IdCardDesignTemplate`, `EmployeeIdCard`, `CertificateDesignTemplate`, `ClientCertificate`, `OfficialLetter`, `PublicQrDocument`, `QrScanLog`
  - **12. Full Hire-to-Retire HRM:** `EmployeeDocument`, `OnboardingTemplate`, `OnboardingTemplateItem`, `EmployeeOnboardingTask`, `CompanyAsset`, `EmployeeAssetAllocation`, `ResignationRequest`, `ExitClearanceItem`, `FnfSettlement`, `ReimbursementCategory`, `ReimbursementClaim`, `HrPolicy`, `PolicyAcknowledgment`, `CompanyAnnouncement`, `AnnouncementReadReceipt`, `AppraisalCycle`, `PerformanceReview`, `SalaryRevisionLog`, `DisciplinaryNotice`, `JobOpening`, `JobCandidate`, `InterviewRound`, `StatutoryRuleConfig`, `EmployeeTaxDeclaration`, `TaxDeclarationItem`, `StatutoryReturnBatch`
  - **13. Partners, Client Legal Services, Reminders & Profiles:** `PartnerProfile`, `LegalDocCategory`, `LegalComplianceRecord`, `LegalRenewalHistory`, `ReminderTracker`, `ReminderDispatchLog`, `ProfileTimelineNote`
  - **14. Custom Recurring Expense Tracker (Zero Preload):** `RecurringExpenseSchedule`, `RecurringExpenseOccurrence`
