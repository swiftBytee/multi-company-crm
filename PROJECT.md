---

### `PROJECT.md`

```markdown
# Saampark Multi-Company ERP — Project Overview

- **Platform:** Multi-Tenant, Database-per-Tenant SaaS ERP
- **Control Plane:** `crm.saampark.com` (local: `http://localhost:3000` -> API `:5001`, DB: `saampark_group_db`)
- **Company 1:** Saampark Technology & Research PVT LTD (`TECH`, local: `localhost:3001` -> API `:5002`, DB: `saampark_tech_db`)
- **Repository Style:** Separated repositories (no monorepo)

## Repository Responsibilities

1. **`saampark-group-backend/` (Port `5001`)**
   - Central login, Super Admin dashboard APIs, Company registry, automated MySQL DB creation + `prisma db push` provisioner, Dynamic Roles (`GLOBAL` / `COMPANY_SPECIFIC`), User-Company-Role mappings, 30-second single-use SSO auth codes, Group SMTP configs, and `GroupAuditLog`.
2. **`saampark-erp-backend/` (Port `5002`)**
   - Dynamic domain-to-DB routing via `X-Tenant-Domain`, `Origin`, or `Host` header (`poolManager.ts` LRU cache, default max `25` pools, `30` min idle TTL, 5 min domain cache).
   - Separates reusable **Core Tenant Infrastructure** (`src/core/*`) from **Company 1 Domain Modules** (`src/modules/*`) so Company 2 can plug in cleanly.

## Environment Variables

### `saampark-group-backend/.env`

- `NODE_ENV`, `PORT` (`5001`), `MASTER_DATABASE_URL`
- `GROUP_JWT_SECRET`, `GROUP_JWT_EXPIRES_IN` (`12h`), `INTERNAL_SSO_SECRET` (must match ERP backend), `DB_CREDENTIAL_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
- `CORS_ORIGINS`, `MYSQL_ADMIN_HOST`, `MYSQL_ADMIN_PORT`, `MYSQL_ADMIN_USER`, `MYSQL_ADMIN_PASSWORD`
- `ERP_BACKEND_DIR` (default `../saampark-erp-backend`)
- `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_PASSWORD`, `SEED_TECH_DB_NAME`, `SEED_TECH_PRIMARY_DOMAIN`

### `saampark-erp-backend/.env`

- `NODE_ENV`, `PORT` (`5002`), `DATABASE_URL`
- `GROUP_API_URL` (`http://localhost:5001`), `INTERNAL_SSO_SECRET` (must match Group backend)
- `TENANT_JWT_SECRET`, `TENANT_JWT_EXPIRES_IN` (`12h`), `SECRET_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
- `DEFAULT_TENANT_DOMAIN` (`localhost:3001`), `CORS_ORIGINS`, `PUBLIC_VERIFY_BASE_URL`
- `MAX_TENANT_POOLS` (`25`), `TENANT_POOL_IDLE_TTL_MS` (`1800000`)
- `ENABLE_CRON_JOBS` (`true`), `UPLOAD_ROOT` (`./uploads`), `MAX_UPLOAD_SIZE_MB` (`15`)

## Canonical `MODULE_CODES` (`src/config/constants.ts`)

`DASHBOARD`, `USERS`, `LEADS`, `CLIENTS`, `QUOTATIONS`, `ESTIMATES`, `INVOICES`, `PAYMENTS`, `ACCOUNTS`, `EXPENSES`, `RECURRING_EXPENSES`, `SERVICES`, `SUBSCRIPTIONS`, `DIGITAL_MARKETING`, `PROJECTS`, `TASKS`, `SUPPORT`, `COMMISSIONS`, `PARTNERS`, `LEGAL_SERVICES`, `HR`, `ATTENDANCE`, `FIELD_TRACKING`, `PAYROLL`, `HRM_LIFECYCLE`, `ID_CARDS`, `CERTIFICATES`, `QR_VERIFICATION`, `APPROVALS`, `WHATSAPP`, `REMINDERS`, `PROFILES`, `COLLABORATION`, `RECYCLE_BIN`, `REPORTS`, `SETTINGS`
```
