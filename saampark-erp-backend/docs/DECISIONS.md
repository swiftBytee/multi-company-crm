# Architectural Decisions Log

- **ADR-001 (Prisma 5.22.0 + Express 4.21.2):** Pinned for rock-solid MySQL schema URL syntax and Express 4 middleware stability.
- **ADR-002 (MySQL Non-Null `scopeKey` Unique Keys):** Replaces nullable multi-column `@@unique([branchId, month, year])` constraints with explicit `scopeKey` strings (`"COMPANY"`, `"BRANCH:<id>"`, `"SUB_BRANCH:<id>"`) because MySQL InnoDB permits duplicate NULL rows in composite unique indexes.
- **ADR-003 (Zero Base64 in DB):** All logos, signatures, stamps, payment QRs, selfies, visit photos, and KYC docs persist on disk via Multer under `/uploads/<folder>/...` and store relative URL paths only.
- **ADR-004 (Two-Step Commission Release):** `Project.status === COMPLETED` moves ledger entries to `AWAITING_CLIENT_PAYMENT` if `balanceDue > 0`; final `PaymentReceipt` bringing `balanceDue == 0` flips both Project and Referral commissions to `ELIGIBLE`.
- **ADR-005 (AES-256-GCM Secret Storage):** Tenant MySQL passwords, SMTP passwords, and WABA access tokens are encrypted at rest using 32-byte hex keys.
- **ADR-006 (Zero-Preload Personal/Recurring Expenses):** `prisma/seed.ts` intentionally seeds zero rows in `RecurringExpenseSchedule`, `RecurringExpenseOccurrence`, or personal `ExpenseCategory`.
