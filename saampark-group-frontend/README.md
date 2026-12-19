# Saampark Group Control Plane Frontend (`saampark-group-frontend`)

Central login, conditional Company & Role popups, SSO handoff, and Super Admin governance console built with **Next.js 16, Tailwind CSS v4, shadcn/ui (Radix Dialog), React Hook Form, Zod, Zustand & TanStack Query**.

## Quick Start (Windows PowerShell / VS Code)

1. Ensure `saampark-group-backend` is running on `http://localhost:5001`.
2. Copy `.env.example` to `.env.local`.
3. Install & run:
   ```powershell
   npm install
   npm run typecheck
   npm run dev
   ```
4. Open `http://localhost:3000/login` and sign in with your seeded Super Admin credentials.

## Coding Architecture

Matches the modular `sample.txt` style with **zero legacy clutter** and **`rounded-sm` standard styling**:
- `src/app/` — Thin route wrappers only
- `src/features/<module>/` — `index.tsx` (bare minimum), `schemas/`, `constants/`, `hooks/`, `components/`
- `src/common/` — Shared `AppPopup`, `FormSelect`, `DataTable`, `KpiCard`, `StatusBadge`, `useConfirm`, `useKeyboardShortcuts`, `apiClient`
- `src/components/layout/` — Dark navy `#0A1128` Sidebar with connected tree/chain submenu branch lines + translucent Topbar
