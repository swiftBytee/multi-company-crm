# Next Steps & Local Verification Checklist

- [ ] Copy `.env.example` -> `.env` in both repos with matching `INTERNAL_SSO_SECRET` and 64-hex encryption keys
- [ ] Run `npm install`, `npx prisma validate`, `npx prisma generate`, `npx prisma db push`, and `npm run prisma:seed` in `saampark-group-backend`
- [ ] Run `npm install`, `npx prisma validate`, `npx prisma generate`, `npx prisma db push`, and `npm run prisma:seed` in `saampark-erp-backend`
- [ ] Run `npm run build` (`tsc`) in both repos to confirm zero TypeScript compile errors against generated Prisma Client types
- [ ] Configure real SMTP credentials in `/api/org/smtp` (Company/Branch/Sub-Branch) and test via `POST /api/org/smtp/test`
- [ ] Set real Branch latitude/longitude coordinates in `/api/org/branches` for 5m geofence testing
- [ ] Build Next.js frontends for Control Plane (`crm.saampark.com`) & Company 1 Tenant ERP using the light glassmorphic UI design system
- [ ] Onboard Company 2 schema & routes when ready (`saampark-erp-backend/src/modules/<company2>`)
