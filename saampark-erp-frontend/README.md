# Saampark Multi-Tenant ERP Frontend (`saampark-erp-frontend`)

Company 1 tenant workspace (**Next.js 16, Tailwind CSS v4, shadcn/ui + Radix Dialog, React Hook Form, Zod, Zustand & TanStack Query**) matching the **`sample.txt` modular coding style** and **`rounded-sm` standard visual system**.

## Quick Start (Windows PowerShell / VS Code)

1. Ensure `saampark-group-backend` (`:5001`) and `saampark-erp-backend` (`:5002`) are running, with matching `INTERNAL_SSO_SECRET`.
2. Copy `.env.example` to `.env.local`.
3. Install & run:
   ```powershell
   npm install
   npm run typecheck
   npm run dev
   ```
4. Launch from `http://localhost:3000/login` -> pick **Saampark Technology & Research PVT LTD (`TECH`)** -> lands automatically on `http://localhost:3001/auth/callback?code=...` -> redirects straight to `/dashboard` with zero second login!

## Sprint 1 Live Pages Included

- `/auth/callback` — Single-use 30s SSO code exchange
- `/dashboard` — Role-aware KPI overview + Client Portal shortcut
- `/branches` — Branch CRUD with Indian address fields & 5m GPS geofence settings
- `/settings` — Dynamic Theme Palette Studio, Multi-Level SMTP Fallback (+ test), GST/Non-GST Billing Design Studio (Multer uploads)
- `/rbac` — Tenant Users, Role Permission Matrix & Teams
- `/clients` & `/clients/[id]` — Clients table/form + full 360° Client Profile
- `/users/[id]` — 360° User Profile (earning summary, projects, status badges)
- `/reminders` — Unified Reminder Tracker & exact sent counts
- `/recurring-expenses` — Zero-preload Custom Recurring Expense & private `PERSONAL_OWN` bill tracker
- `/public/verify` — Universal public QR verification page (no login)
- `/proposals/[token]` — Public email quotation Accept / Revise / Reject page (no login)

All remaining Company 1 sidebar links render clean `ModulePendingView` pages with zero 404s, ready to wire module-by-module in Sprint 2.
