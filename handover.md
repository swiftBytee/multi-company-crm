# Handover Notes

- **Group Control Plane (`saampark-group-backend`):** Port `5001`, DB `saampark_group_db`.
- **Company 1 ERP (`saampark-erp-backend`):** Port `5002`, DB `saampark_tech_db`.
- Keep both folders side-by-side inside the same parent directory so `ERP_BACKEND_DIR="../saampark-erp-backend"` resolves during `POST /api/companies/:id/provision-db`.

## Seed Defaults

- **Super Admin Email:** `SEED_SUPER_ADMIN_EMAIL` (default `superadmin@saampark.com`)
- **Super Admin Password:** `SEED_SUPER_ADMIN_PASSWORD` (placeholder in `.env.example` — replace immediately)
- **Company 1 Seed:** `TECH` (`saampark_tech_db`, allowed domains `crm.saamparktech.com`, `localhost:3001`, `127.0.0.1:3001`)
- **Recurring Bills:** Zero preloaded rows by design.

## Cron Jobs (`src/jobs/cron.ts`)

- **Hourly (`0 * * * *`):** Purge expired `WhatsAppMessage`, purge expired `SalesRoutePing`, auto-lock overdue `Lead` records (`reminderDate < today`), run `processDueReminders(db)`.
- **Daily Midnight IST (`30 18 * * *` UTC):** Auto-close active `FieldShiftSession` records to `AUTO_CLOSED`.

## Biometric Hardware (ZKTeco / Realtime ADMS)

- Point device push URL to `http(s)://<host>:<port>/iclock/cdata`.
- Map terminal enrollment PIN to `EmployeeProfile.biometricDevicePin` and register serial number in `BiometricDevice`.
- Open inbound TCP port in Windows Firewall when testing locally on LAN.
