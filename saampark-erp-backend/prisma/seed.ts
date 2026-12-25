import "dotenv/config";
import { PrismaClient, ServiceType, BillingCycleUnit, DeliverableFrequency } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Company 1 (Saampark Technology & Research PVT LTD) tenant DB...");

  // 1. General Settings (singleton)
  const existingSetting = await prisma.companyGeneralSetting.findFirst();
  if (!existingSetting) {
    await prisma.companyGeneralSetting.create({
      data: {
        companyName: "Saampark Technology & Research PVT LTD",
        legalName: "Saampark Technology & Research Private Limited",
        tagline: "Technology, Digital Growth & Business Compliance",
        primaryEmail: "info@saamparktech.com",
        primaryPhone: "+91 90000 00000",
        website: "https://saamparktech.com",
        currencyCode: "INR",
        currencySymbol: "₹",
        financialYearStartMonth: 4,
        timezone: "Asia/Kolkata",
        publicVerifyBaseUrl: process.env.PUBLIC_VERIFY_BASE_URL || "http://localhost:3001/public/verify",
        routePingRetentionDays: 90,
        defaultFuelRatePerKm: 5.0,
      },
    });
  }

  // 2. Default Head Office Branch
  const hq = await prisma.branch.upsert({
    where: { branchCode: "BR-HQ" },
    update: {},
    create: {
      branchCode: "BR-HQ",
      name: "Head Office",
      phone: "+91 90000 00000",
      email: "info@saamparktech.com",
      address: "Head Office Address (Update in Settings)",
      city: "Midnapore",
      district: "Paschim Medinipur",
      state: "West Bengal",
      stateCode: "19",
      pincode: "721101",
      geofenceRadiusMeters: 5,
      enforceStrictGeofence: true,
      isHeadOffice: true,
      useParentTheme: true,
    },
  });

  // 3. Company Default Theme Palette
  await prisma.themePaletteConfig.upsert({
    where: { scopeKey: "COMPANY" },
    update: {},
    create: {
      scopeLevel: "COMPANY",
      scopeKey: "COMPANY",
      paletteName: "Saampark Light Glass",
      themeMode: "LIGHT",
      primaryHex: "#2563eb",
      primaryForegroundHex: "#ffffff",
      secondaryHex: "#0ea5e9",
      accentHex: "#6366f1",
      sidebarBgHex: "#0f172a",
      sidebarTextHex: "#e2e8f0",
      sidebarActiveBgHex: "#2563eb",
      headerBgHex: "#ffffff",
      surfaceBgHex: "#f8fafc",
      cardBgHex: "#ffffff",
      borderHex: "#e2e8f0",
    },
  });

  // 4. Default Billing Design Profile (separate GST & Non-GST styles)
  const existingProfile = await prisma.billingDesignProfile.findFirst({ where: { branchId: hq.id, isDefault: true } });
  if (!existingProfile) {
    await prisma.billingDesignProfile.create({
      data: {
        branchId: hq.id,
        profileName: "HQ Default Billing Profile",
        billingEntityName: "Saampark Technology & Research Private Limited",
        addressLine: "Head Office Address (Update in Billing Studio)",
        city: "Midnapore",
        state: "West Bengal",
        stateCode: "19",
        pincode: "721101",
        brandTitle: "SAAMPARK",
        brandSubtitle: "TECHNOLOGY & RESEARCH PRIVATE LIMITED",
        trademarkSymbol: "TM",
        authorizedSignatory: "Authorized Signatory",
        authorizedSignatoryTitle: "Branch Manager",
        digitalAuthNote: "DIGITALLY AUTHORIZED",
        gstInvoicePrefix: "INV",
        gstLayoutStyle: "CLASSIC_GST",
        gstThemeConfigJson: {
          documentTitle: "TAX INVOICE",
          schemeLabel: "Tax Invoice",
          paymentSectionTitle: "BANK & UPI PAYMENT DETAILS",
          settlementBadgeText: "Instant Settlement",
          acceptedMethods: ["GPay", "PhonePe", "Paytm", "NEFT/IMPS"],
          primaryHex: "#006d77",
          softBgHex: "#f0fdfa",
          borderTintHex: "#99e2d8",
          badgeAccentHex: "#d97706",
          showGstin: true,
          showClientGstin: true,
          showCin: true,
          showMsme: true,
          showCertificationBadge: true,
          showBranchBanner: true,
          showPrimaryCategoryCard: true,
          showVerifyQr: true,
          showHsnColumn: false,
          showTaxColumn: true,
          showAmountInWords: true,
          showBankDetails: true,
          showUpiIdText: true,
          showPaymentQr: true,
          showAcceptedMethods: true,
          showSettlementBadge: true,
          showSplitSchedule: true,
          showReceiptsTable: true,
          showTerms: true,
          showCustomerSignature: true,
          showCompanyStamp: true,
          showAuthorizedSignature: true,
          showFooterBar: true,
        },
        gstTermsAndConditions: "1. E.& O.E.\n2. Total payment due to be paid within due date to avoid suspension/cancellation.\n3. Please include the invoice number in your payment notes.",
        nonGstInvoicePrefix: "NG",
        nonGstLayoutStyle: "MINIMAL_NONGST",
        nonGstThemeConfigJson: {
          documentTitle: "NORMAL INVOICE",
          schemeLabel: "Normal Invoice",
          paymentSectionTitle: "UPI PAYMENT DETAILS",
          settlementBadgeText: "Instant Settlement",
          acceptedMethods: [],
          primaryHex: "#0088cc",
          softBgHex: "#eef8ff",
          borderTintHex: "#bae6fd",
          badgeAccentHex: "#d97706",
          showGstin: false,
          showClientGstin: false,
          showCin: true,
          showMsme: true,
          showCertificationBadge: true,
          showBranchBanner: true,
          showPrimaryCategoryCard: true,
          showVerifyQr: true,
          showHsnColumn: false,
          showTaxColumn: true,
          showAmountInWords: true,
          showBankDetails: false,
          showUpiIdText: false,
          showPaymentQr: true,
          showAcceptedMethods: false,
          showSettlementBadge: true,
          showSplitSchedule: true,
          showReceiptsTable: true,
          showTerms: true,
          showCustomerSignature: true,
          showCompanyStamp: true,
          showAuthorizedSignature: true,
          showFooterBar: true,
        },
        nonGstTermsAndConditions: "1. E.& O.E.\n2. Total payment due to be paid within due date to avoid suspension/cancellation.\n3. Please include the invoice number in your payment notes.",
        isDefault: true,
      },
    });
  }

  // 5. Service Categories (8 core + Legal & Compliance Services)
  const categories = [
    { name: "Website Development", slug: "website-development", sortOrder: 1 },
    { name: "Software Development", slug: "software-development", sortOrder: 2 },
    { name: "Android/iOS Application", slug: "android-ios-application", sortOrder: 3 },
    { name: "Digital Marketing", slug: "digital-marketing", sortOrder: 4 },
    { name: "Domain service", slug: "domain-service", sortOrder: 5 },
    { name: "Cloud service", slug: "cloud-service", sortOrder: 6 },
    { name: "Maintenance service", slug: "maintenance-service", sortOrder: 7 },
    { name: "Cloud & Maintenance service", slug: "cloud-and-maintenance-service", sortOrder: 8 },
    { name: "Legal & Compliance Services", slug: "legal-compliance-services", sortOrder: 9 },
  ];
  const catMap = new Map<string, string>();
  for (const c of categories) {
    const rec = await prisma.serviceCategory.upsert({
      where: { slug: c.slug },
      update: { sortOrder: c.sortOrder },
      create: c,
    });
    catMap.set(c.slug, rec.id);
  }

  // 6. Dynamic Deliverable Task Master catalog (Digital Marketing & unlimited tasks)
  const dmCatId = catMap.get("digital-marketing")!;
  const taskCatalog = [
    { code: "DM-REEL", name: "Instagram / YouTube Reels", defaultUnitLabel: "Reels", sortOrder: 1 },
    { code: "DM-STATIC", name: "Static Graphic Posts", defaultUnitLabel: "Posts", sortOrder: 2 },
    { code: "DM-CAROUSEL", name: "Carousel Posts", defaultUnitLabel: "Carousels", sortOrder: 3 },
    { code: "DM-META-AD", name: "Meta Lead / Traffic Ad Campaigns", defaultUnitLabel: "Campaigns", sortOrder: 4 },
    { code: "DM-GOOGLE-AD", name: "Google Search / Display Ads", defaultUnitLabel: "Campaigns", sortOrder: 5 },
    { code: "DM-SEO-BLOG", name: "SEO Blog Articles", defaultUnitLabel: "Blogs", sortOrder: 6 },
    { code: "DM-BACKLINK", name: "Off-Page Backlink Outreach", defaultUnitLabel: "Backlinks", sortOrder: 7 },
    { code: "DM-GMB-POST", name: "Google Business Profile Posts", defaultUnitLabel: "Posts", sortOrder: 8 },
    { code: "DM-VIDEO-SHOOT", name: "On-Site Shoot & Editing", defaultUnitLabel: "Sessions", sortOrder: 9 },
    { code: "DM-REPORT", name: "Monthly Analytics Report", defaultUnitLabel: "Reports", sortOrder: 10 },
  ];
  const taskMap = new Map<string, string>();
  for (const t of taskCatalog) {
    const rec = await prisma.deliverableTaskMaster.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, categoryId: dmCatId, requiresProofUrl: true },
    });
    taskMap.set(t.code, rec.id);
  }

  // 7. Sample Digital Marketing Service & Plan (12-mo ₹2,999/mo reference plan)
  const dmService = await prisma.serviceMaster.upsert({
    where: { code: "SRV-DM-GROWTH" },
    update: {},
    create: {
      categoryId: dmCatId,
      code: "SRV-DM-GROWTH",
      name: "Social Media & Digital Growth",
      serviceType: ServiceType.SUBSCRIPTION,
      hsnSacCode: "998314",
      gstRate: 18.0,
    },
  });

  const existingPlan = await prisma.servicePlan.findFirst({ where: { serviceId: dmService.id, name: "Growth Plan 2999" } });
  if (!existingPlan) {
    await prisma.servicePlan.create({
      data: {
        serviceId: dmService.id,
        name: "Growth Plan 2999",
        billingCycle: BillingCycleUnit.MONTHLY,
        defaultDurationCount: 12,
        basePrice: 2999.0,
        setupFee: 0.0,
        deliverableTemplates: {
          create: [
            { taskMasterId: taskMap.get("DM-REEL")!, targetCount: 5, unitLabel: "Reels", frequency: DeliverableFrequency.PER_CYCLE, sortOrder: 1 },
            { taskMasterId: taskMap.get("DM-STATIC")!, targetCount: 8, unitLabel: "Posts", frequency: DeliverableFrequency.PER_CYCLE, sortOrder: 2 },
            { taskMasterId: taskMap.get("DM-REPORT")!, targetCount: 1, unitLabel: "Reports", frequency: DeliverableFrequency.PER_CYCLE, sortOrder: 3 },
          ],
        },
      },
    });
  }

  // 8. Client Legal & Compliance Categories (client-facing billable services)
  const legalCatId = catMap.get("legal-compliance-services")!;
  const legalCats = [
    { code: "LGL-ITR", name: "Income Tax Filing (ITR)", defaultReminderOffsetsJson: [60, 30, 15, 7, 3, 1, 0], defaultRequiredDocsJson: ["PAN", "Aadhaar", "Bank Statement", "AIS/TIS", "Form 16"] },
    { code: "LGL-GST", name: "GST Registration & Returns", defaultReminderOffsetsJson: [15, 7, 3, 1, 0], defaultRequiredDocsJson: ["Sales Register", "Purchase Register", "Bank Statement"] },
    { code: "LGL-TRADE", name: "Trade License", defaultReminderOffsetsJson: [60, 30, 15, 7, 1, 0], defaultRequiredDocsJson: ["Previous License", "Electricity Bill", "Rent Agreement / Deed"] },
    { code: "LGL-TM", name: "Trademark Registration / Renewal", defaultReminderOffsetsJson: [90, 60, 30, 15, 7, 0], defaultRequiredDocsJson: ["Brand Logo", "MSME/Udyam", "Signed TM-48"] },
    { code: "LGL-ROC", name: "ROC / MCA Annual Compliance", defaultReminderOffsetsJson: [60, 30, 15, 7, 0], defaultRequiredDocsJson: ["Audited Financials", "Board Resolution", "DSC"] },
  ];
  for (const lc of legalCats) {
    const srvCode = `SRV-${lc.code}`;
    const srv = await prisma.serviceMaster.upsert({
      where: { code: srvCode },
      update: {},
      create: {
        categoryId: legalCatId,
        code: srvCode,
        name: lc.name,
        serviceType: ServiceType.HYBRID,
        hsnSacCode: "998231",
        gstRate: 18.0,
      },
    });
    await prisma.legalDocCategory.upsert({
      where: { code: lc.code },
      update: {},
      create: { ...lc, defaultServiceId: srv.id },
    });
  }

  // 9. Super Admin Approval Rules
  const approvalRules = [
    { actionCode: "QUOTATION_DISCOUNT", label: "Quotation discount above threshold", thresholdAmount: 10 },
    { actionCode: "INVOICE_CANCEL", label: "Cancel issued invoice" },
    { actionCode: "EXPENSE_CLAIM", label: "Company/branch expense claim", thresholdAmount: 5000 },
    { actionCode: "LEAVE_REQUEST", label: "Employee leave approval" },
    { actionCode: "SALARY_ADVANCE", label: "Employee salary advance / loan" },
    { actionCode: "PAYROLL_RUN", label: "Monthly payroll run final approval" },
    { actionCode: "LEAD_UNLOCK", label: "Unlock overdue / won lead" },
    { actionCode: "FNF_SETTLEMENT", label: "Employee Full & Final settlement approval" },
    { actionCode: "REIMBURSEMENT_CLAIM", label: "Employee reimbursement above threshold", thresholdAmount: 2500 },
    { actionCode: "COMMISSION_PAYOUT", label: "Commission / referral payout approval" },
    { actionCode: "USER_CREATE", label: "New User Creation & KYC Onboarding" },
  ];
  for (const r of approvalRules) {
    await prisma.approvalRule.upsert({
      where: { actionCode: r.actionCode },
      update: {},
      create: { ...r, requiresSuperAdmin: true, isActive: true },
    });
  }

  // 10. Email Trigger Rules
  const triggers = [
    { eventCode: "LEAD_CREATED", label: "New Lead Created", subjectTemplate: "New lead recorded: {{leadName}}" },
    { eventCode: "LEAD_STAGE_CHANGED", label: "Lead Stage Updated", subjectTemplate: "Lead update: {{leadName}} -> {{toStatus}}" },
    { eventCode: "PROPOSAL_SENT", label: "Quotation / Proposal Sent", subjectTemplate: "Proposal {{quotationNo}} from {{companyName}}" },
    { eventCode: "PROPOSAL_ACCEPTED", label: "Quotation Accepted by Client", subjectTemplate: "Proposal {{quotationNo}} Accepted" },
    { eventCode: "LEAD_WON_OTP", label: "Client Email OTP to Mark WON", subjectTemplate: "Verification OTP to confirm order: {{otp}}" },
    { eventCode: "PROJECT_CREATED", label: "Project Created", subjectTemplate: "Project Kickoff: {{projectCode}} - {{title}}" },
    { eventCode: "PROJECT_ASSIGNED", label: "Assigned to Project", subjectTemplate: "You were assigned to {{projectCode}}" },
    { eventCode: "PROJECT_UNASSIGNED", label: "Unassigned from Project", subjectTemplate: "Assignment removed: {{projectCode}}" },
    { eventCode: "PROJECT_COMPLETED", label: "Project Completed", subjectTemplate: "Project Completed: {{projectCode}}" },
    { eventCode: "TICKET_CREATED", label: "Client Ticket Raised", subjectTemplate: "New Support Ticket {{ticketNo}}" },
    { eventCode: "TICKET_UNASSIGNED_ALERT", label: "Unassigned Project Ticket Broadcast", subjectTemplate: "[URGENT] Unassigned Ticket {{ticketNo}}" },
    { eventCode: "TICKET_REPLIED", label: "Ticket Reply Added", subjectTemplate: "Reply on Ticket {{ticketNo}}" },
    { eventCode: "INVOICE_CREATED", label: "Invoice Issued", subjectTemplate: "Invoice {{invoiceNo}} issued" },
    { eventCode: "PAYMENT_RECEIVED", label: "Payment Receipt Issued", subjectTemplate: "Payment Receipt {{receiptNo}}" },
    { eventCode: "COMMISSION_ELIGIBLE", label: "Commission Marked Eligible", subjectTemplate: "Your commission is now Eligible for payout" },
  ];
  for (const tr of triggers) {
    await prisma.emailTriggerRule.upsert({
      where: { eventCode: tr.eventCode },
      update: {},
      create: { ...tr, notifyClient: true, notifyAssignedTeam: true, notifyFallbackRolesOnEmpty: true },
    });
  }

  // 11. Core HR Masters: Shift, Leave Types, Reimbursement Categories, Onboarding Templates, Statutory Config
  const existingShift = await prisma.shiftMaster.findFirst({ where: { name: "General Day Shift (10 AM - 7 PM)" } });
  if (!existingShift) {
    await prisma.shiftMaster.create({
      data: {
        name: "General Day Shift (10 AM - 7 PM)",
        startTime: "10:00",
        endTime: "19:00",
        graceMinutes: 15,
        halfDayMinutes: 240,
        fullDayMinutes: 480,
        weeklyOffDaysJson: ["SUNDAY"],
      },
    });
  }

  const leaveTypes = [
    { name: "Casual Leave", code: "CL", annualQuota: 12, isPaid: true, allowCarryForward: false },
    { name: "Sick Leave", code: "SL", annualQuota: 10, isPaid: true, allowCarryForward: false },
    { name: "Earned Leave", code: "EL", annualQuota: 15, isPaid: true, allowCarryForward: true },
    { name: "Leave Without Pay", code: "LWP", annualQuota: 365, isPaid: false, allowCarryForward: false },
  ];
  for (const lt of leaveTypes) {
    await prisma.leaveTypeMaster.upsert({ where: { code: lt.code }, update: {}, create: lt });
  }

  const reimbCats = [
    { name: "Travel & Fuel", maxMonthlyLimit: 10000, requiresBill: true },
    { name: "Client Meal & Hospitality", maxMonthlyLimit: 5000, requiresBill: true },
    { name: "Internet & Mobile", maxMonthlyLimit: 2000, requiresBill: true },
    { name: "Medical", maxMonthlyLimit: 5000, requiresBill: true },
  ];
  for (const rc of reimbCats) {
    await prisma.reimbursementCategory.upsert({ where: { name: rc.name }, update: {}, create: rc });
  }

  const existingOnboarding = await prisma.onboardingTemplate.findFirst({ where: { name: "Office Full-Time Onboarding" } });
  if (!existingOnboarding) {
    await prisma.onboardingTemplate.create({
      data: {
        name: "Office Full-Time Onboarding",
        employeeCategory: "FIXED_SALARY",
        isDefault: true,
        items: {
          create: [
            { title: "Collect & verify KYC documents (PAN, Aadhaar, Degree, Cheque)", ownerRoleLabel: "HR", dueOffsetDays: 1, sortOrder: 1 },
            { title: "Enroll biometric fingerprint & configure 5m selfie attendance", ownerRoleLabel: "HR", dueOffsetDays: 1, sortOrder: 2 },
            { title: "Provision SSO login & work email", ownerRoleLabel: "IT Admin", dueOffsetDays: 1, sortOrder: 3 },
            { title: "Allocate company laptop / assets", ownerRoleLabel: "IT Admin", dueOffsetDays: 2, sortOrder: 4 },
            { title: "Sign NDA & HR policies", ownerRoleLabel: "HR", dueOffsetDays: 3, sortOrder: 5 },
          ],
        },
      },
    });
  }

  // Configurable FY 2026-27 Statutory Rule Placeholders (Update slabs via Settings API if rules change)
  const statutoryConfigs = [
    {
      financialYear: "2026-27",
      ruleType: "PF_RATES",
      configJson: { employeeRatePercent: 12, employerRatePercent: 12, wageCeilingMonthly: 15000 },
    },
    {
      financialYear: "2026-27",
      ruleType: "ESIC_RATES",
      configJson: { employeeRatePercent: 0.75, employerRatePercent: 3.25, grossCeilingMonthly: 21000 },
    },
    {
      financialYear: "2026-27",
      ruleType: "PT_SLABS_WB",
      configJson: [
        { min: 0, max: 10000, tax: 0 },
        { min: 10001, max: 15000, tax: 110 },
        { min: 15001, max: 25000, tax: 130 },
        { min: 25001, max: 40000, tax: 150 },
        { min: 40001, max: null, tax: 200 },
      ],
    },
    {
      financialYear: "2026-27",
      ruleType: "TDS_NEW_SLABS",
      configJson: { standardDeduction: 75000, slabsNote: "Update slabs from official Income Tax Act FY 2026-27 via Settings API" },
    },
  ];
  for (const sc of statutoryConfigs) {
    await prisma.statutoryRuleConfig.upsert({
      where: { financialYear_ruleType: { financialYear: sc.financialYear, ruleType: sc.ruleType } },
      update: {},
      create: sc,
    });
  }

  const defaultUnits = [
    { name: "Project", code: "PRJ", sortOrder: 1 },
    { name: "Monthly", code: "MON", sortOrder: 2 },
    { name: "Weekly", code: "WK", sortOrder: 3 },
    { name: "Nos", code: "NOS", sortOrder: 4 },
    { name: "Hours", code: "HRS", sortOrder: 5 },
    { name: "Days", code: "DAYS", sortOrder: 6 },
    { name: "Pack", code: "PACK", sortOrder: 7 },
  ];
  for (const u of defaultUnits) {
    await prisma.unitMaster.upsert({ where: { code: u.code }, update: {}, create: u });
  }

  // IMPORTANT: Zero preloaded rows in RecurringExpenseSchedule / RecurringExpenseOccurrence / personal ExpenseCategory!
  console.log("Tenant DB seed complete (recurring expense tracker intentionally left empty / custom-only).");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
