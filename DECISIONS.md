# Architectural Decision Records (ADRs)

- **ADR-001 (Separated Repositories):** Control Plane (`saampark-group-backend`) and Tenant ERP (`saampark-erp-backend`) are independent repositories with separate `package.json`, `.env`, and Prisma clients.
- **ADR-002 (Prisma `5.22.0` + Express `4.21.2`):** Pinned for predictable MySQL `DATABASE_URL` schema syntax and stable Express 4 TypeScript types.
- **ADR-003 (LRU Tenant Connection Pool):** `poolManager.ts` resolves domains via Group API (5-minute cache) and caps active `PrismaClient` instances (`MAX_TENANT_POOLS`, default `25`) with idle eviction.
- **ADR-004 (Non-Null `scopeKey` Unique Constraints):** Avoids MySQL InnoDB's nullable-composite-unique duplicate pitfall across `Role`, `DocumentSequence`, `UserBranchAccess`, `ThemePaletteConfig`, `SmtpConfig`, `PayrollRun`, `ExpenseCategory`, and `StatutoryReturnBatch`.
- **ADR-005 (Zero Base64 in DB):** Multer saves files to `/uploads/<folder>/...` (15 MB cap, MIME allowlist) and stores relative URL paths only.
- **ADR-006 (AES-256-GCM Secret Encryption):** Tenant DB passwords, SMTP passwords, and Meta WABA tokens are encrypted at rest (`iv:tag:cipherText`) and stripped from API responses.
- **ADR-007 (Two-Step Full-Payment Commission Gate):** Both Project and Referral commissions require `balanceDue <= 0` before moving to `ELIGIBLE`. Recurring DM cycles use an explicit Admin verification gate.
- **ADR-008 (Server-Side Haversine & GPS Filtering):** Office 5m checks run server-side using server UTC time; route distance ignores `isMockLocation`, `accuracyMeters > 50`, and single-hop teleports outside `[3m, 50km]`.
- **ADR-009 (DB-Driven Dynamic Configs):** Discounts, email triggers, approval rules, deliverable tasks, legal categories, and Indian tax/statutory slabs live in database tables rather than hardcoded code.
- **ADR-010 (Zero-Preload Recurring Tracker):** `prisma/seed.ts` intentionally seeds zero rows in `RecurringExpenseSchedule`, `RecurringExpenseOccurrence`, or personal `ExpenseCategory`.
- **ADR-011 (Unified `PublicQrDocument` Registry):** Single verification lookup table with `QrScanLog` audit covering all 11 verifiable document types.
