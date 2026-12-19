# Handover Notes

- Default Group Super Admin seed email: `superadmin@saampark.com` (password from `SEED_SUPER_ADMIN_PASSWORD` in `.env`).
- Change all placeholder secrets (`GROUP_JWT_SECRET`, `TENANT_JWT_SECRET`, `INTERNAL_SSO_SECRET`, `DB_CREDENTIAL_ENCRYPTION_KEY`, `SECRET_ENCRYPTION_KEY`) before production deployment.
- Remember that `POST /api/companies/:id/provision-db` executes `prisma db push` against the newly created DB using `ERP_BACKEND_DIR` path; keep both repos side-by-side or set the absolute path in `.env`.
