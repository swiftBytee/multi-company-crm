# Saampark Technology & Research — Public Website & E-Commerce Purchase API Guide

Complete integration guide for consuming Saampark Tech's unauthenticated public website catalog, enquiry, verification, and e-commerce checkout APIs from `https://saampark.com` (or any Next.js / React marketing storefront).

---

## 1. Base URL, Headers & Conventions

- **Local Base URL:** `http://localhost:5002/api/v1/public`
- **Production Base URL:** `https://api.saampark.com/api/v1/public`
- **Authentication:** None required for all `/api/v1/public/*` endpoints.
- **CORS Policy:** Open CORS (`Access-Control-Allow-Origin: *`, `credentials: false`, methods `GET, POST, HEAD, OPTIONS`). Do **not** pass `credentials: 'include'` when calling `/api/v1/public/*`.
- **Caching:**
  - Read-only catalog, branch, team, announcement, and portfolio endpoints return `Cache-Control: public, max-age=60, stale-while-revalidate=120`.
  - Verification, enquiry, and checkout endpoints return `Cache-Control: no-store`.

### Standard Success Envelope

```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": {},
  "meta": null
}
```

### Standard Error Envelope

```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Published service not found"
}
```

---

## 2. Complete Endpoint Index (17 Endpoints)

### Part A — Public Catalog, Team, Portfolio & Verification (`GET`)

| # | Method | Endpoint | Use Case |
| :-: | :--- | :--- | :--- |
| 1 | `GET` | `/api/v1/public/overview` | Homepage hero counters, company metadata, accepted payment methods |
| 2 | `GET` | `/api/v1/public/categories` | Service category filter pills / navigation menu |
| 3 | `GET` | `/api/v1/public/services` | Services & packages storefront grid (search, filter, sort, pagination) |
| 4 | `GET` | `/api/v1/public/services/:slugOrId` | Complete service landing page with plans, GST & deliverables |
| 5 | `GET` | `/api/v1/public/services/:slugOrId/deliverables` | Plan comparison & deliverables breakdown tab |
| 6 | `GET` | `/api/v1/public/services/:slugOrId/payment-methods` | GST/HSN breakdown, multi-cycle discounts & 50/50 split schedule |
| 7 | `GET` | `/api/v1/public/branches` | Public office & branch locations directory |
| 8 | `GET` | `/api/v1/public/team` | Sanitized specialists & leadership directory (zero PII) |
| 9 | `GET` | `/api/v1/public/team/:idOrCode` | Individual specialist profile (by UUID or employee code) |
| 10 | `GET` | `/api/v1/public/announcements` | Public notice board & company announcements |
| 11 | `GET` | `/api/v1/public/portfolio` | Completed delivered projects showcase |
| 12 | `GET` | `/api/v1/public/certificates/verify/:certificateNumber` | Public Client Certificate verification widget |
| 12b | `GET` | `/api/v1/public/verify/:documentNumberOrToken` | Universal QR/Document verification (Invoices, Receipts, Certs, IDs) |

### Part B — Public Website Enquiries & E-Commerce Checkout (`POST` / `GET`)

| # | Method | Endpoint | Use Case |
| :-: | :--- | :--- | :--- |
| 13 | `POST` | `/api/v1/public/enquiries` | Public contact / request-quote form → auto-creates CRM Lead |
| 14 | `POST` | `/api/v1/public/checkout/quote-preview` | Live cart GST (CGST+SGST vs IGST), multi-cycle discount & 50/50 preview |
| 15 | `POST` | `/api/v1/public/checkout/orders` | Create `ORD-2026/27-26XX` + live Razorpay Order (or UPI/demo checkout) |
| 16 | `POST` | `/api/v1/public/checkout/verify` | Verify payment signature & auto-provision Client, Portal, Invoice, Receipt & Project/Subscription |
| 17 | `GET` | `/api/v1/public/checkout/orders/:orderNo?token=...` | Public order status, invoice & receipt lookup |

---

## 3. E-Commerce Checkout Flow (3 Steps)

### Step 1: Preview Cart Total & GST
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/quote-preview \
  -H "Content-Type: application/json" \
  -d '{
    "items": [{ "serviceId": "website-development", "quantity": 1 }],
    "billingType": "GST",
    "paymentOption": "SPLIT_50_50",
    "state": "West Bengal"
  }'
```

### Step 2: Create Purchase Order (Generates Razorpay Order if configured)
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/orders \
  -H "Content-Type: application/json" \
  -d '{
    "items": [{ "serviceId": "website-development", "quantity": 1 }],
    "billingType": "GST",
    "paymentOption": "FULL",
    "customer": {
      "fullName": "Rahul Sen",
      "companyName": "Sen Jewellers",
      "email": "rahul@senjewellers.in",
      "phone": "9830012345",
      "state": "West Bengal",
      "city": "Howrah"
    }
  }'
```

### Step 3: Verify Payment & Auto-Provision ERP Delivery
After Razorpay Checkout succeeds (or in local demo mode with `PUBLIC_CHECKOUT_ALLOW_DEMO_CONFIRM=true`):
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/verify \
  -H "Content-Type: application/json" \
  -d '{
    "orderNo": "ORD-2026/27-2601",
    "accessToken": "<accessToken_from_step_2>",
    "gatewayOrderId": "<razorpay_order_id>",
    "gatewayPaymentId": "<razorpay_payment_id>",
    "gatewaySignature": "<razorpay_signature>",
    "paymentMode": "UPI"
  }'
```

On success, the backend atomically creates:
1. **Client** (`CL-2026/27-26XX`) + active **Client 360° Portal Login** (`/client-login`)
2. **GST / Non-GST Invoice** (`INV-2026/27-26XX`) + **Public QR**
3. **Verified Payment Receipt** (`RCP-2026/27-26XX`) + **Account Ledger Credit**
4. **Project** (`PRJ-2026/27-26XX`) and/or **Subscription Engagement** (`ENG-2026/27-26XX` with deliverables & renewal reminders)
5. **Multi-Channel Confirmation** (Email + WhatsApp) with receipt verification link and portal credentials.
