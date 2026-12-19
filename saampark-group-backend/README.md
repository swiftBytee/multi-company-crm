# Saampark Group Control Plane Backend (`saampark-group-backend`)

Central authentication, Super Admin governance, dynamic roles (thousands supported), cross-domain SSO one-time code handoff, and automated isolated MySQL database provisioning.

## Quick Start (Windows PowerShell / VS Code)

1. Copy `.env.example` to `.env` and fill in your MySQL credentials and random secrets.
2. Install packages:
   ```bash
   npm install
   ```
3. Generate Prisma client & push schema to `saampark_group_db`:
   ```bash
   npx prisma validate
   npx prisma generate
   npx prisma db push
   ```
4. Seed default roles, Super Admin account, and Company 1 (`TECH` -> `saampark_tech_db`):
   ```bash
   npm run prisma:seed
   ```
5. Start development server:
   ```bash
   npm run dev
   ```
   Runs on `http://localhost:5001`.

## Core Flow

1. `POST /api/auth/login` -> Super Admin goes to dashboard; Standard user receives `companies[]` with `roleCount` and `requiresRolePicker`.
2. `POST /api/auth/select-context` -> Skips role popup automatically if 1 role is assigned; otherwise returns roles for popup. Issues 30s single-use `code` and returns `redirectUrl`.
3. `POST /api/auth/sso/exchange` -> Called server-to-server by `saampark-erp-backend` using `x-internal-sso-secret` to invalidate the code and start a tenant session.
4. `POST /api/companies/internal/resolve-tenant` -> Used by `saampark-erp-backend` connection pool manager to route custom domains to isolated MySQL databases.
