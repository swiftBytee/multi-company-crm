# Next.js Frontend Integration Guide

Target stack: **Next.js (TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form, Zod)**.

- **Response Envelope:** Success `{ success: true, message, data, meta? }` · Error `{ success: false, code, message, details? }`.
- **Required Headers (`:5002`):** Always send `X-Tenant-Domain: window.location.host` and `credentials: "include"` (or `Authorization: Bearer <token>`). Never expose `INTERNAL_SSO_SECRET` in client bundles.
- **Control Plane Login (`crm.saampark.com`):** `/login` -> `POST :5001/api/auth/login` -> `CompanyPickerModal` -> `POST :5001/api/auth/select-context` -> conditional `RolePickerModal` if `requiresRolePicker: true` -> redirect to `data.redirectUrl`.
- **Tenant `/auth/callback`:** Read `?code=` -> `POST :5002/api/auth/callback` -> store `user.id` (`TenantUserRef.id`), `activeRole`, `company.enabledModules`, and `permissions[]`. Filter sidebar by both `enabledModules` and `canView`.
- **Dynamic Theme Palette:** Call `GET /api/org/theme/effective?branchId=&subBranchId=` and map `primaryHex`, `primaryForegroundHex`, `secondaryHex`, `accentHex`, `sidebarBgHex`, `sidebarTextHex`, `sidebarActiveBgHex`, `headerBgHex`, `surfaceBgHex`, `cardBgHex`, `borderHex` to CSS custom properties + `data-theme`.
- **Public Pages (No Auth):** `/public/verify?type=&id=&token=` (`GET /api/documents/public/verify`) and `/proposals/[token]` (`GET` / `POST /respond`).
- **Uploads (`FormData`, never Base64):** Omit manual `Content-Type` header. Render stored `/uploads/...` paths as `${NEXT_PUBLIC_ERP_API_URL}${fileUrl}`.
- **Camera & GPS:** Capture live frame via `getUserMedia` + `<canvas>.toBlob()` (avoid gallery picker); call `geolocation.getCurrentPosition(..., { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })`; display `details.distanceFromOfficeM` & `details.accuracyMeters` on `403 OUT_OF_GEOFENCE`.
- **Client Portal (`user.linkedClientId !== null`):** Consume `/api/profiles/clients/:id`, `/api/sales/quotations`, `/api/engagements`, `/api/billing/invoices`, `/api/projects/tickets`, `/api/legal-services/records`, `/api/documents/certificates`.
- **360° Profiles & Personal Bills:** `/clients/[id]` -> `GET /api/profiles/clients/:id`; `/users/[id]` -> `GET /api/profiles/users/:id`; personal bills -> `GET /api/recurring-expenses/schedules?ownerScope=PERSONAL_OWN`.
