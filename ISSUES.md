# Known Issues, Fixes & Production Caveats

## 1. TS7053 in `saampark-erp-backend/src/modules/sales/sales.routes.ts` (Lines 42 & 70)

- **Cause:** `req.body` is typed `any` by Express; indexing `statusMap` with `req.body.action` fails under `strict: true`.
- **Fix:** Narrow right after declaring `statusMap` in `POST /public/quotations/:token/respond`:
  ```ts
  const statusMap = {
    ACCEPT: QuotationStatus.ACCEPTED,
    REQUEST_REVISION: QuotationStatus.REVISED,
    REJECT: QuotationStatus.REJECTED,
  } as const;
  const action = req.body.action as keyof typeof statusMap;
  const nextStatus = statusMap[action];
  ```
