# Actionable TODO Checklist

## Immediate Local Setup

- [ ] Apply TS7053 fix in `saampark-erp-backend/src/modules/sales/sales.routes.ts` and re-run `npm run build`
- [ ] Run `npm run build` in `saampark-group-backend` and confirm zero errors
- [ ] Copy `.env.example` to `.env` in both repos; generate random JWT secrets, matching `INTERNAL_SSO_SECRET`, and 64-hex encryption keys
- [ ] Create MySQL databases `saampark_group_db` and `saampark_tech_db` (utf8mb4)
- [ ] Run `npx prisma validate && npx prisma generate && npx prisma db push && npm run prisma:seed` in both repos
- [ ] Import both Postman JSON files and run the end-to-end smoke flow from `POSTMAN_GUIDE.md`

## Operational Configuration

- [ ] Update Head Office branch GPS coordinates and test 5m geofence radius with mobile + desktop devices
- [ ] Configure real SMTP credentials for Group (`PUT /api/smtp`) and Company/Branch/Sub-Branch (`PUT /api/org/smtp`) and send test emails
- [ ] Upload logo, signature, stamp, and separate GST / Non-GST UPI QR images via Billing Studio upload endpoint
- [ ] Confirm FY 2026-27 Income Tax, PF, ESIC, and WB PT slabs with CA and update via `PUT /api/hrm-lifecycle/statutory/rules`
- [ ] Register Meta WABA config (`PUT /api/whatsapp/configs`) and HTTPS webhook URL
- [ ] Update `CompanyGeneralSetting.publicVerifyBaseUrl` to live domain before issuing production QR documents

## Pre-Production Hardening

- [ ] Narrow `POST /api/projects/tickets` unassigned fallback broadcast to exact Group role slugs via internal Group API lookup
- [ ] Add startup tenant-pool warmup so hourly cron jobs execute even after a server restart with zero prior HTTP traffic
- [ ] Wire automated Meta WABA template / SMS / in-app socket dispatch inside `src/core/reminders/reminder.service.ts`
- [ ] Add strict Zod schemas to the remaining admin `PATCH`/`POST` routes noted in `ISSUES.md`
- [ ] Attach `requirePermission(moduleCode, action)` consistently across worker-accessible routes
- [ ] Configure daily backups for MySQL databases and `/uploads/` directory + Nginx/Caddy HTTPS reverse proxy
