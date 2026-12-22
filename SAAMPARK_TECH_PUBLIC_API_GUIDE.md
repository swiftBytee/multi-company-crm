# Saampark Technology & Research — Public Website & E-Commerce Purchase API Guide

Complete developer reference for integrating Saampark Tech's unauthenticated public APIs into `https://saampark.com` (or any Next.js / React / mobile storefront). Every request schema, response payload, status code, and error code below is verified directly against **`saampark-erp-backend` (`v2.16`)**.

---

## 1. Base URL, Headers, Multi-Tenancy & Conventions

| Setting | Value / Behavior |
| :--- | :--- |
| **Local Base URL** | `http://localhost:5002/api/v1/public` |
| **Production Base URL** | `https://api.saampark.com/api/v1/public` |
| **Authentication** | None required for `/api/v1/public/*` (order status & verification use per-order `accessToken`) |
| **Multi-Tenant Header** | `X-Tenant-Domain: saampark.com` (optional if `Origin` / `Host` matches a registered tenant domain; falls back to `DEFAULT_TENANT_DOMAIN`) |
| **CORS Policy** | Open CORS (`Access-Control-Allow-Origin: *`, `credentials: false`, methods `GET, POST, HEAD, OPTIONS`, headers `Content-Type, X-Tenant-Domain, X-Razorpay-Signature`). **Do not** pass `credentials: "include"`. |
| **Caching Policy** | Read-only catalog/team/announcements/portfolio send `Cache-Control: public, max-age=60, stale-while-revalidate=120` (Branches: `max-age=120`). Verification, enquiries, and all checkout routes send `Cache-Control: no-store`. |
| **Uploaded Media URLs** | Relative paths such as `/uploads/services/cover.webp`, `/uploads/order-proofs/proof.png`, or `/uploads/hr-docs/...` must be prefixed with the API origin (e.g. `https://api.saampark.com/uploads/...`). Static uploads serve `Cross-Origin-Resource-Policy: cross-origin`. |
| **Document Numbering** | Generated records follow `Prefix-FY-YYSeq` (e.g., `ORD-2026/27-2601`, `LD-2026/27-2601`, `INV-2026/27-2601`, `RCP-2026/27-2601`, `PRJ-2026/27-2601`). |

### Standard Success Envelope

```json
{
  "success": true,
  "message": "Human-readable status message",
  "data": {},
  "meta": null
}
```

Paginated endpoints populate `meta`:

```json
{
  "page": 1,
  "limit": 12,
  "total": 24,
  "totalPages": 2
}
```

### Standard Error Envelope

```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Published service not found",
  "details": {}
}
```

*(Note: `details` is included on `VALIDATION_ERROR`, `UNIQUE_CONFLICT`, or `FK_CONSTRAINT` responses and omitted otherwise.)*

### Global Failure Responses (Apply to All Endpoints)

| HTTP | `code` | When It Happens |
| :-: | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Request body fails Zod validation (`details` lists per-field error arrays) |
| `404` | `TENANT_NOT_FOUND` | `X-Tenant-Domain` / `Origin` / `Host` does not match any active tenant company |
| `404` | `NOT_FOUND` | Unknown HTTP method or URL path |
| `502` | `GROUP_API_UNREACHABLE` | Tenant pool resolver cannot reach the Master Group API |
| `500` | `INTERNAL_ERROR` | Unexpected database/runtime error |

**Sample `404 TENANT_NOT_FOUND`:**
```json
{
  "success": false,
  "code": "TENANT_NOT_FOUND",
  "message": "No active company configured for domain 'unknown.example.com'"
}
```

### Security & Privacy Guarantees

- Only active & published services (`isActive: true`, `isPublishedOnWeb: true`), active categories, active branches, active staff, completed projects, and published non-expired announcements (`publishAt <= now`) are exposed.
- Zero PII or internal secrets are ever returned on public routes: no personal emails, mobile numbers, salaries, PAN/KYC numbers, bank account numbers, geofence IP lists, SMTP/WABA keys, or Razorpay secrets.

---

## 2. Quick Endpoint Index (19 Endpoints)

### Part A — Public Website Catalog, Company Info & Verification (`GET`)

| # | Method | Endpoint | Primary Purpose | Cache |
| :-: | :-: | :--- | :--- | :--- |
| 1 | `GET` | `/api/v1/public/overview` | Homepage hero counters, company metadata & accepted payment modes | `60s` |
| 2 | `GET` | `/api/v1/public/categories` | Navigation menu & category filter pills with live service counts | `60s` |
| 3 | `GET` | `/api/v1/public/services` | Storefront services grid with search, filters, sorting & pagination | `60s` |
| 4 | `GET` | `/api/v1/public/services/:slugOrId` | Complete service landing page (plans, GST breakdown, deliverables) | `60s` |
| 5 | `GET` | `/api/v1/public/services/:slugOrId/deliverables` | Plan comparison & monthly/one-time deliverables matrix tab | `60s` |
| 6 | `GET` | `/api/v1/public/services/:slugOrId/payment-methods` | State-aware GST/HSN breakdown, multi-cycle discounts & 50/50 split | `60s` |
| 7 | `GET` | `/api/v1/public/branches` | Contact Us office & branch locations directory (with sub-branches) | `120s` |
| 8 | `GET` | `/api/v1/public/team` | About Us specialists & leadership directory (zero PII) | `60s` |
| 9 | `GET` | `/api/v1/public/team/:idOrCode` | Individual specialist public profile page | `60s` |
| 10 | `GET` | `/api/v1/public/announcements` | Public notice board & latest company announcements | `60s` |
| 11 | `GET` | `/api/v1/public/portfolio` | Completed delivered projects showcase | `60s` |
| 12 | `GET` | `/api/v1/public/certificates/verify/:certificateNumber` | Public Client Certificate authenticity verification | `no-store` |
| 13 | `GET` | `/api/v1/public/verify/:documentNumberOrToken` | Universal QR verification (Invoices, Receipts, Certs, IDs, Letters) | `no-store` |

### Part B — Public Website Enquiries & E-Commerce Checkout (`POST` / `GET`)

| # | Method | Endpoint | Primary Purpose | Cache |
| :-: | :-: | :--- | :--- | :--- |
| 14 | `POST` | `/api/v1/public/enquiries` | Contact / Request Quote form → auto-creates CRM Lead + sends ACK | `no-store` |
| 15 | `POST` | `/api/v1/public/checkout/quote-preview` | Live cart calculator (multi-cycle discounts, CGST+SGST vs IGST, 50/50) | `no-store` |
| 16 | `POST` | `/api/v1/public/checkout/orders` | Creates server-verified `ORD-...` + live Razorpay order or UPI details | `no-store` |
| 17 | `POST` | `/api/v1/public/checkout/submit-payment-proof` | Submits manual UPI/Bank UTR + optional proof screenshot for Admin review | `no-store` |
| 18 | `POST` | `/api/v1/public/checkout/verify` | Verifies Razorpay HMAC-SHA256 signature & queues/provisions delivery | `no-store` |
| 19 | `GET` | `/api/v1/public/checkout/orders/:orderNo` | Token-protected order tracking, invoice, receipt & provisioned status | `no-store` |

---

## 3. Detailed Reference — Part A (Public Catalog & Verification)

---

### 3.1 Company Overview & Live Stats

`GET /api/v1/public/overview`

**Purpose:** Powers the marketing homepage hero counters, footer brand info, default currency/state metadata, and accepted payment methods badges in a single lightweight request.

**Parameters:** None.

**Sample Request**
```bash
curl -s http://localhost:5002/api/v1/public/overview
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public company overview retrieved successfully",
  "data": {
    "company": {
      "name": "Saampark Technology & Research Private Limited",
      "shortName": "Saampark Tech",
      "tagline": "Full-Stack Software, Cloud, Digital Marketing & Business Automation",
      "website": "https://saampark.com",
      "logoUrl": "/uploads/branding/logo_1734500123.png",
      "defaultCurrency": "INR",
      "currencySymbol": "₹",
      "defaultTimezone": "Asia/Kolkata",
      "state": "West Bengal",
      "stateCode": "19",
      "defaultHsnSacCode": "998314"
    },
    "stats": {
      "publishedServicesCount": 16,
      "activeCategoriesCount": 6,
      "activeBranchesCount": 2,
      "activeSpecialistsCount": 18,
      "deliveredProjectsCount": 42,
      "activeRetainersCount": 27,
      "certificatesIssuedCount": 19
    },
    "paymentMethods": {
      "gateway": "RAZORPAY",
      "currency": "INR",
      "checkoutReady": true,
      "requiresAdminVerification": true,
      "methods": [
        {
          "code": "UPI",
          "label": "UPI (Instant Pay / QR)",
          "provider": "RAZORPAY",
          "supportedModes": ["GPay", "PhonePe", "Paytm", "BHIM", "UPI QR / ID"],
          "instantActivation": false,
          "description": "Zero-fee UPI payment with GST tax invoice & dedicated Client 360° Portal."
        },
        {
          "code": "CARD",
          "label": "Credit & Debit Cards",
          "provider": "RAZORPAY",
          "supportedModes": ["Visa", "Mastercard", "RuPay", "Maestro"],
          "instantActivation": false,
          "description": "All major domestic and corporate credit & debit cards supported."
        },
        {
          "code": "NETBANKING",
          "label": "NetBanking",
          "provider": "RAZORPAY",
          "supportedModes": ["SBI", "HDFC", "ICICI", "Axis", "Kotak", "50+ Indian Banks"],
          "instantActivation": false,
          "description": "Direct online bank transfer across all major Indian banks."
        },
        {
          "code": "WALLET",
          "label": "Digital Wallets",
          "provider": "RAZORPAY",
          "supportedModes": ["Paytm", "PhonePe", "Amazon Pay", "Mobikwik", "Freecharge"],
          "instantActivation": false,
          "description": "Pay quickly using supported Indian digital wallets."
        },
        {
          "code": "SPLIT_MILESTONE",
          "label": "50% Kickoff Advance / Milestone Split",
          "provider": "RAZORPAY",
          "supportedModes": ["50% Advance + 50% On Delivery", "Monthly Subscription Retainers"],
          "instantActivation": false,
          "description": "Pay 50% upfront to kick off delivery and pay the remaining 50% on handover."
        }
      ]
    }
  },
  "meta": null
}
```

**Failure Response (`404 Not Found` — Invalid Tenant Domain)**
```json
{
  "success": false,
  "code": "TENANT_NOT_FOUND",
  "message": "No active company configured for domain 'invalid.saampark.com'"
}
```

---

### 3.2 Active Service Categories

`GET /api/v1/public/categories`

**Purpose:** Renders top navigation menus, footer category links, and storefront filter chips with live published service counts. Ordered by `sortOrder ASC`, then `name ASC`.

**Parameters:** None.

**Sample Request**
```bash
curl -s http://localhost:5002/api/v1/public/categories
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public service categories retrieved successfully",
  "data": [
    {
      "id": "a1b2c3d4-1111-4222-8333-444455556666",
      "name": "Website & App Development",
      "slug": "website-app-development",
      "icon": "code",
      "publishedServicesCount": 5
    },
    {
      "id": "b2c3d4e5-2222-4333-8444-555566667777",
      "name": "Digital Marketing & Growth",
      "slug": "digital-marketing-growth",
      "icon": "megaphone",
      "publishedServicesCount": 4
    },
    {
      "id": "c3d4e5f6-3333-4444-8555-666677778888",
      "name": "Legal & Compliance Services",
      "slug": "legal-compliance-services",
      "icon": "scale",
      "publishedServicesCount": 4
    }
  ],
  "meta": null
}
```

**Failure Response (`500 Internal Server Error`)**
```json
{
  "success": false,
  "code": "INTERNAL_ERROR",
  "message": "Internal server error"
}
```

---

### 3.3 Published Services & Packages Catalog

`GET /api/v1/public/services`

**Purpose:** Powers the main e-commerce storefront catalog grid with keyword search, category/type/delivery-target filters, sorting, and pagination.

**Query Parameters**

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `category` | string | — | Filter by category `slug` (e.g. `website-app-development`) or `categoryId` (UUID) |
| `serviceType` | string | — | `ONE_TIME`, `SUBSCRIPTION`, or `HYBRID` |
| `deliveryTarget` | string | — | `PROJECT`, `SUBSCRIPTION_DM`, `SUBSCRIPTION_RETAINER`, `LEGAL_COMPLIANCE`, or `DIRECT_SERVICE` |
| `featured` | `"true"` | — | Only return services marked `isFeatured: true` in ERP `/ecommerce` |
| `hasPlans` | `"true"` | — | Exclude services that have zero active pricing plans (recommended for buyable grids) |
| `search` | string | — | Case-insensitive match across `name`, `code`, `shortDescription`, `description`, and category name |
| `sort` | string | `newest` | `newest`, `price_asc`, `price_desc`, `popular`, `name_asc` (or `title_asc`) |
| `page` | integer | `1` | Page number (`1`–`500`) |
| `limit` | integer | `12` | Items per page (`1`–`50`) |

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/services?category=website-app-development&hasPlans=true&sort=price_asc&page=1&limit=12"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Published services retrieved successfully",
  "data": [
    {
      "id": "9f2a1d80-6c1b-4c21-a88b-889900112233",
      "code": "WEB-ECOM",
      "name": "Full-Stack E-Commerce Website",
      "slug": "full-stack-e-commerce-website",
      "serviceType": "ONE_TIME",
      "deliveryTarget": "PROJECT",
      "shortDescription": "Custom Next.js + Node.js e-commerce store with Razorpay/UPI checkout, GST invoicing & admin panel.",
      "thumbnailUrl": "/uploads/services/web_ecom_cover.webp",
      "deliveryDays": 21,
      "hsnSacCode": "998314",
      "gstRatePercent": 18,
      "currency": "INR",
      "startingPrice": "25000.00",
      "isFeatured": true,
      "category": {
        "id": "a1b2c3d4-1111-4222-8333-444455556666",
        "name": "Website & App Development",
        "slug": "website-app-development",
        "icon": "code"
      },
      "plansSummary": {
        "count": 2,
        "hasSubscriptionPlan": false,
        "hasMultiCycleDiscount": false,
        "startingFromAmount": "25000.00",
        "plans": [
          {
            "id": "11111111-2222-4333-8444-555555555555",
            "name": "Starter Storefront",
            "billingCycle": "ONE_TIME",
            "defaultDurationCount": 1,
            "basePrice": "25000.00",
            "setupFee": "0.00",
            "deliverablesCount": 6,
            "currency": "INR"
          },
          {
            "id": "66666666-7777-4888-8999-000000000000",
            "name": "Enterprise Multi-Vendor",
            "billingCycle": "ONE_TIME",
            "defaultDurationCount": 1,
            "basePrice": "55000.00",
            "setupFee": "5000.00",
            "deliverablesCount": 12,
            "currency": "INR"
          }
        ]
      },
      "stats": {
        "activePlansCount": 2,
        "clientsServedCount": 14
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 1,
    "totalPages": 1
  }
}
```

**Empty Match (`200 OK` — Not an Error)**
```json
{
  "success": true,
  "message": "Published services retrieved successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 0,
    "totalPages": 1
  }
}
```

**Failure Response (`404 Not Found` — Invalid Tenant)**
```json
{
  "success": false,
  "code": "TENANT_NOT_FOUND",
  "message": "No active company configured for domain 'invalid.example.com'"
}
```

---

### 3.4 Full Public Service Details

`GET /api/v1/public/services/:slugOrId`

**Purpose:** Renders a complete service/product detail page (`/services/[slug]`) with full description, cover image, delivery timeline, all active plans, GST-exclusive tax breakdown, 50/50 split advance preview, multi-cycle discount slabs, deliverables list, and supported payment methods.

**Path Parameter:** `slugOrId` — accepts service **slug** (`full-stack-e-commerce-website`), **service code** (`WEB-ECOM`, case-insensitive), or **UUID**.

**Sample Request**
```bash
curl -s http://localhost:5002/api/v1/public/services/full-stack-e-commerce-website
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public service details retrieved successfully",
  "data": {
    "id": "9f2a1d80-6c1b-4c21-a88b-889900112233",
    "code": "WEB-ECOM",
    "name": "Full-Stack E-Commerce Website",
    "slug": "full-stack-e-commerce-website",
    "serviceType": "ONE_TIME",
    "deliveryTarget": "PROJECT",
    "shortDescription": "Custom Next.js + Node.js e-commerce store with Razorpay/UPI checkout, GST invoicing & admin panel.",
    "description": "End-to-end production e-commerce web application including responsive storefront, product catalog, cart & checkout, GST tax invoicing, order tracking, SEO optimization, and 1-year complimentary domain & server setup.",
    "thumbnailUrl": "/uploads/services/web_ecom_cover.webp",
    "deliveryDays": 21,
    "hsnSacCode": "998314",
    "gstRatePercent": 18,
    "startingPrice": "25000.00",
    "currency": "INR",
    "isFeatured": true,
    "category": {
      "id": "a1b2c3d4-1111-4222-8333-444455556666",
      "name": "Website & App Development",
      "slug": "website-app-development",
      "icon": "code"
    },
    "plans": [
      {
        "id": "11111111-2222-4333-8444-555555555555",
        "name": "Starter Storefront",
        "billingCycle": "ONE_TIME",
        "defaultDurationCount": 1,
        "basePrice": "25000.00",
        "setupFee": "0.00",
        "currency": "INR",
        "features": [
          "Responsive Next.js Storefront",
          "Razorpay & UPI Payment Integration",
          "Admin Order & Inventory Panel",
          "6 Months Free Domain & Cloud Server"
        ],
        "taxBreakdown": {
          "hsnSacCode": "998314",
          "gstRatePercent": 18,
          "taxableValue": "25000.00",
          "cgstAmount": "2250.00",
          "sgstAmount": "2250.00",
          "igstAmount": "0.00",
          "gstAmount": "4500.00",
          "totalAmount": "29500.00",
          "currency": "INR",
          "companyState": "West Bengal",
          "pricingMode": "GST_EXCLUSIVE"
        },
        "splitAdvancePreview": [
          {
            "sequenceNumber": 1,
            "label": "50% Kickoff Advance",
            "amount": "14750.00",
            "dueDescription": "Due at checkout (starts project / service after verification)"
          },
          {
            "sequenceNumber": 2,
            "label": "50% On Delivery",
            "amount": "14750.00",
            "dueDescription": "Due upon project completion / handover"
          }
        ],
        "multiCycleDiscounts": [],
        "deliverables": [
          {
            "id": "del-0001",
            "title": "UI/UX Wireframes & Prototype",
            "code": "UI-WIRE",
            "targetCount": 1,
            "unitLabel": "Set",
            "frequency": "ONE_TIME",
            "instructions": "Mobile-first Figma screens approved before coding"
          }
        ]
      }
    ],
    "paymentOptions": {
      "supportedMethods": {
        "gateway": "RAZORPAY",
        "currency": "INR",
        "checkoutReady": true,
        "requiresAdminVerification": true,
        "methods": [
          {
            "code": "UPI",
            "label": "UPI (Instant Pay / QR)",
            "provider": "RAZORPAY",
            "supportedModes": ["GPay", "PhonePe", "Paytm", "BHIM", "UPI QR / ID"],
            "instantActivation": false,
            "description": "Zero-fee UPI payment with GST tax invoice & dedicated Client 360° Portal."
          }
        ]
      }
    },
    "stats": {
      "plansCount": 1,
      "clientsServedCount": 14
    }
  },
  "meta": null
}
```

**Failure Response (`404 Not Found` — Missing or Unpublished Service)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Published service not found"
}
```

---

### 3.5 Service Deliverables & Plan Comparison Matrix

`GET /api/v1/public/services/:slugOrId/deliverables`

**Purpose:** Lightweight endpoint for rendering a "What's Included / Compare Plans" accordion or comparison table tab (especially useful for Digital Marketing monthly packages like Reels, Posts, Ads, SEO tasks).

**Path Parameter:** `slugOrId` — service `slug`, `code`, or `UUID`.

**Sample Request**
```bash
curl -s http://localhost:5002/api/v1/public/services/DM-GROWTH/deliverables
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public service deliverables retrieved successfully",
  "data": {
    "service": {
      "id": "77777777-8888-4999-8aaa-bbbbccccdddd",
      "code": "DM-GROWTH",
      "name": "360° Digital Marketing Retainer",
      "slug": "360-digital-marketing-retainer",
      "serviceType": "SUBSCRIPTION",
      "deliveryTarget": "SUBSCRIPTION_DM",
      "deliveryDays": 3
    },
    "plans": [
      {
        "id": "aaaa1111-2222-4333-8444-555566667777",
        "name": "Growth Monthly",
        "billingCycle": "MONTHLY",
        "defaultDurationCount": 3,
        "basePrice": "15000.00",
        "features": ["Dedicated Account Manager", "Monthly Performance PDF Report", "Private Client Leads CRM (3M+)"],
        "deliverables": [
          {
            "id": "dt-01",
            "title": "Instagram / Facebook Reels",
            "code": "SM-REEL",
            "targetCount": 8,
            "unitLabel": "Reels",
            "frequency": "PER_CYCLE",
            "instructions": "1080x1920 edited short-form videos with captions"
          },
          {
            "id": "dt-02",
            "title": "Static Graphic Creatives",
            "code": "SM-POST",
            "targetCount": 12,
            "unitLabel": "Posts",
            "frequency": "PER_CYCLE",
            "instructions": "Brand-consistent creatives for FB, IG & LinkedIn"
          }
        ]
      }
    ]
  },
  "meta": null
}
```

**Failure Response (`404 Not Found`)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Published service not found"
}
```

---

### 3.6 Service Payment Plans, GST & Split Schedule

`GET /api/v1/public/services/:slugOrId/payment-methods`

**Purpose:** Powers the pricing/checkout sidebar on a service landing page. Dynamically computes **Intra-State (`CGST + SGST`)** vs **Inter-State (`IGST`)** tax based on `?stateCode=`, returns multi-cycle discount slabs (e.g., 10% off on 3+ months, 15% off on 6+ months), and calculates the 50/50 split advance schedule.

**Parameters**

| Parameter | In | Type | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `slugOrId` | path | string | required | Service `slug`, `code`, or `UUID` |
| `stateCode` | query | string | Company HQ state (`19`) | 2-digit Indian GST State Code (e.g. `19` = West Bengal → CGST+SGST; `27` = Maharashtra → IGST) |

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/services/360-digital-marketing-retainer/payment-methods?stateCode=27"
```

**Success Response (`200 OK` — Inter-State IGST Example)**
```json
{
  "success": true,
  "message": "Public service payment plans and methods retrieved successfully",
  "data": {
    "service": {
      "id": "77777777-8888-4999-8aaa-bbbbccccdddd",
      "code": "DM-GROWTH",
      "name": "360° Digital Marketing Retainer",
      "slug": "360-digital-marketing-retainer",
      "hsnSacCode": "998361",
      "gstRatePercent": 18
    },
    "paymentPlans": [
      {
        "id": "aaaa1111-2222-4333-8444-555566667777",
        "name": "Growth Monthly",
        "billingCycle": "MONTHLY",
        "defaultDurationCount": 3,
        "unitPrice": "15000.00",
        "setupFee": "0.00",
        "currency": "INR",
        "taxBreakdown": {
          "hsnSacCode": "998361",
          "gstRatePercent": 18,
          "taxableValue": "15000.00",
          "cgstAmount": "0.00",
          "sgstAmount": "0.00",
          "igstAmount": "2700.00",
          "gstAmount": "2700.00",
          "totalAmount": "17700.00",
          "currency": "INR",
          "companyState": "West Bengal",
          "pricingMode": "GST_EXCLUSIVE"
        },
        "splitBreakdown": [
          {
            "sequenceNumber": 1,
            "label": "50% Kickoff Advance",
            "amount": "8850.00",
            "dueDescription": "Due at checkout (starts project / service after verification)"
          },
          {
            "sequenceNumber": 2,
            "label": "50% On Delivery",
            "amount": "8850.00",
            "dueDescription": "Due upon project completion / handover"
          }
        ],
        "multiCycleDiscounts": [
          {
            "minCycles": 3,
            "maxCycles": 5,
            "discountType": "PERCENTAGE",
            "discountValue": "10.00",
            "label": "Quarterly Bundle — 10% Off"
          },
          {
            "minCycles": 6,
            "maxCycles": null,
            "discountType": "PERCENTAGE",
            "discountValue": "15.00",
            "label": "Half-Yearly Bundle — 15% Off"
          }
        ]
      }
    ],
    "supportedPaymentMethods": {
      "gateway": "RAZORPAY",
      "currency": "INR",
      "checkoutReady": true,
      "requiresAdminVerification": true,
      "methods": [
        {
          "code": "UPI",
          "label": "UPI (Instant Pay / QR)",
          "provider": "RAZORPAY",
          "supportedModes": ["GPay", "PhonePe", "Paytm", "BHIM", "UPI QR / ID"],
          "instantActivation": false,
          "description": "Zero-fee UPI payment with GST tax invoice & dedicated Client 360° Portal."
        }
      ]
    }
  },
  "meta": null
}
```

**Failure Response (`404 Not Found`)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Published service not found"
}
```

---

### 3.7 Public Office & Branch Directory

`GET /api/v1/public/branches`

**Purpose:** Renders the "Contact Us / Our Offices" page with Head Office listed first, including active sub-branches. Never exposes internal geofence coordinates/IPs.

**Parameters:** None.

**Sample Request**
```bash
curl -s http://localhost:5002/api/v1/public/branches
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public branch directory retrieved successfully",
  "data": [
    {
      "id": "br-001",
      "branchCode": "HWH-HQ",
      "name": "Howrah Head Office",
      "phone": "+919830000001",
      "email": "info@saampark.com",
      "address": "Shibpur, Howrah",
      "city": "Howrah",
      "district": "Howrah",
      "state": "West Bengal",
      "stateCode": "19",
      "pincode": "711102",
      "isHeadOffice": true,
      "subBranches": [
        {
          "id": "sbr-001",
          "subBranchCode": "KOL-SLT",
          "name": "Salt Lake Delivery Center",
          "city": "Kolkata",
          "state": "West Bengal",
          "phone": "+919830000002",
          "email": "kolkata@saampark.com"
        }
      ]
    }
  ],
  "meta": null
}
```

**Failure Response (`404 Not Found` — Invalid Tenant)**
```json
{
  "success": false,
  "code": "TENANT_NOT_FOUND",
  "message": "No active company configured for domain 'invalid.example.com'"
}
```

---

### 3.8 Public Team / Specialists Directory

`GET /api/v1/public/team`

**Purpose:** Powers the "Meet Our Team" page with strictly sanitized public fields (name, avatar, designation, department, branch city, active project count). Zero personal email, phone, salary, or KYC data is ever returned.

**Query Parameters**

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `search` | string | — | Matches `fullName`, `employeeCode`, `designation`, or `department` |
| `department` | string | — | Filters by department name substring |
| `page` | integer | `1` | Page number (`1`–`500`) |
| `limit` | integer | `12` | Results per page (`1`–`50`) |

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/team?department=Engineering&page=1&limit=12"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public team directory retrieved successfully",
  "data": [
    {
      "id": "usr-1111-2222-4333-8444-555566667777",
      "employeeCode": "EMP-2026/27-2601",
      "fullName": "Mehebub Ali",
      "avatarUrl": "/uploads/hr-docs/avatar_mehebub.jpg",
      "designation": "Full-Stack Software Engineer",
      "department": "Engineering",
      "branchCity": "Howrah",
      "activeProjectsCount": 4
    }
  ],
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 1,
    "totalPages": 1
  }
}
```

**Failure Response (`500 Internal Server Error`)**
```json
{
  "success": false,
  "code": "INTERNAL_ERROR",
  "message": "Internal server error"
}
```

---

### 3.9 Individual Specialist Profile

`GET /api/v1/public/team/:idOrCode`

**Purpose:** Renders a public team member bio card by `userId` (UUID) or `employeeCode` (case-insensitive, e.g., `EMP-2026/27-2601`).

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/team/EMP-2026%2F27-2601"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public specialist profile retrieved successfully",
  "data": {
    "id": "usr-1111-2222-4333-8444-555566667777",
    "employeeCode": "EMP-2026/27-2601",
    "fullName": "Mehebub Ali",
    "avatarUrl": "/uploads/hr-docs/avatar_mehebub.jpg",
    "designation": "Full-Stack Software Engineer",
    "department": "Engineering",
    "branch": {
      "name": "Howrah Head Office",
      "city": "Howrah",
      "state": "West Bengal"
    },
    "joinedYear": 2026,
    "stats": {
      "projectsContributedCount": 9
    }
  },
  "meta": null
}
```

**Failure Response (`404 Not Found`)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Public team member not found"
}
```

---

### 3.10 Public Announcements & Notice Board

`GET /api/v1/public/announcements`

**Purpose:** Displays published, non-expired company announcements (`publishAt <= now` and `expiresAt > now` or `null`), ordered by pinned status first, then newest first.

**Query Parameters:** `page` (default `1`, max `200`), `limit` (default `10`, max `50`).

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/announcements?page=1&limit=5"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public announcements retrieved successfully",
  "data": [
    {
      "id": "ann-0001",
      "title": "New Year Launch Offer — 1 Year Free Domain & Cloud Server",
      "body": "All custom website & ERP builds booked this month include 1 year of complimentary domain registration and managed cloud hosting.",
      "priority": "HIGH",
      "isPinned": true,
      "attachmentUrl": null,
      "publishAt": "2026-12-20T06:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 5,
    "total": 1,
    "totalPages": 1
  }
}
```

**Failure Response (`500 Internal Server Error`)**
```json
{
  "success": false,
  "code": "INTERNAL_ERROR",
  "message": "Internal server error"
}
```

---

### 3.11 Delivered Portfolio Showcase

`GET /api/v1/public/portfolio`

**Purpose:** Showcases completed (`status = COMPLETED`) projects on the website's "Our Work / Portfolio" page with sanitized client name, city/state, project summary, and live URL.

**Query Parameters:** `limit` (default `12`, max `30`).

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/portfolio?limit=6"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public delivered portfolio retrieved successfully",
  "data": [
    {
      "id": "prj-1111-2222-4333-8444-555566667777",
      "projectCode": "PRJ-2026/27-2604",
      "title": "Roy Motors EV Dealership Portal",
      "summary": "Multi-branch EV showroom inventory, EMI calculator, lead CRM, and online booking platform.",
      "liveUrl": "https://roymotors.in",
      "completedAt": "2026-12-10T11:20:00.000Z",
      "clientName": "Roy Motors Pvt Ltd",
      "clientLocation": "Howrah, West Bengal"
    }
  ],
  "meta": null
}
```

**Failure Response (`500 Internal Server Error`)**
```json
{
  "success": false,
  "code": "INTERNAL_ERROR",
  "message": "Internal server error"
}
```

---

### 3.12 Public Client Certificate Verification

`GET /api/v1/public/certificates/verify/:certificateNumber`

**Purpose:** Powers a public certificate authenticity lookup widget. Accepts either the human-readable `certificateNo` or the QR `publicVerifyToken`. Always responds with `Cache-Control: no-store` so revocations appear immediately.

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/certificates/verify/CERT-2026%2F27-2601"
```

**Success Response (`200 OK` — Valid Certificate)**
```json
{
  "success": true,
  "message": "Certificate verification lookup completed",
  "data": {
    "valid": true,
    "certificateNumber": "CERT-2026/27-2601",
    "status": "ACTIVE",
    "certificateTitle": "Certificate of Digital Transformation Excellence",
    "recipientName": "Roy Motors Pvt Ltd",
    "clientName": "Roy Motors Pvt Ltd",
    "clientCode": "CL-2026/27-2602",
    "awardedForSummary": "Successful deployment of enterprise ERP & EV e-commerce suite.",
    "issuedAt": "2026-12-12T09:00:00.000Z",
    "validUntil": null,
    "revokedAt": null,
    "revocationReason": null,
    "publicVerificationPath": "/public/verify?type=CLIENT_CERTIFICATE&id=CERT-2026%2F27-2601&token=f3a9d..."
  },
  "meta": null
}
```

**Success Response (`200 OK` — Revoked Certificate)**
```json
{
  "success": true,
  "message": "Certificate verification lookup completed",
  "data": {
    "valid": false,
    "certificateNumber": "CERT-2026/27-2601",
    "status": "REVOKED",
    "certificateTitle": "Certificate of Digital Transformation Excellence",
    "recipientName": "Roy Motors Pvt Ltd",
    "clientName": "Roy Motors Pvt Ltd",
    "clientCode": "CL-2026/27-2602",
    "awardedForSummary": "Successful deployment of enterprise ERP & EV e-commerce suite.",
    "issuedAt": "2026-12-12T09:00:00.000Z",
    "validUntil": null,
    "revokedAt": "2026-12-20T14:30:00.000Z",
    "revocationReason": "Re-issued under updated legal entity name",
    "publicVerificationPath": "/public/verify?type=CLIENT_CERTIFICATE&id=CERT-2026%2F27-2601&token=f3a9d..."
  },
  "meta": null
}
```

**Failure Response (`404 Not Found`)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Certificate not found"
}
```

---

### 3.13 Universal Public Document & QR Verification

`GET /api/v1/public/verify/:documentNumberOrToken`

**Purpose:** Verifies **any** official Saampark ERP QR-registered document (`GST_INVOICE`, `NON_GST_INVOICE`, `PAYMENT_RECEIPT`, `QUOTATION`, `ESTIMATE`, `EMPLOYEE_ID_CARD`, `CLIENT_CERTIFICATE`, `PAYSLIP`, `OFFICIAL_LETTER`) by its document number or QR `verifyToken`.

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/verify/RCP-2026%2F27-2601"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Public document verification completed",
  "data": {
    "valid": true,
    "docType": "PAYMENT_RECEIPT",
    "documentNumber": "RCP-2026/27-2601",
    "holderName": "Sen Jewellers",
    "statusLabel": "VERIFIED PAYMENT",
    "issuedDate": "2026-12-22T10:45:00.000Z",
    "summary": {
      "invoiceNo": "INV-2026/27-2601",
      "amount": 29500,
      "paymentMode": "UPI"
    },
    "publicVerificationPath": "/public/verify?type=PAYMENT_RECEIPT&id=RCP-2026%2F27-2601&token=8a1c..."
  },
  "meta": null
}
```

**Failure Response (`404 Not Found`)**
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "No matching verified document found"
}
```

---

## 4. Detailed Reference — Part B (Public Enquiries & E-Commerce Checkout)

---

### 4.1 Submit Website Enquiry / Request a Quote

`POST /api/v1/public/enquiries`

**Purpose:** Captures public "Contact Us", "Request Custom Quote", or "Book a Free Consultation" forms directly into the ERP **CRM Leads Pipeline** (`status: NEW`, source defaults to `"Website Enquiry"`), logs the initial `LeadStageHistory`, appears in `/ecommerce → Website Enquiries`, and sends an automated Email & WhatsApp acknowledgment to the prospect.

**Request Body Schema (`application/json`)**

| Field | Type | Required | Rules / Notes |
| :--- | :--- | :-: | :--- |
| `businessName` | string | Yes | Min 2 chars |
| `primaryContact` | string | Yes | Min 1 char (person's full name) |
| `phone` | string | Yes | Min 6 chars |
| `secondaryPhone` | string | No | Optional alternate number |
| `whatsappPhone` | string | No | Defaults to `phone` if omitted |
| `email` | string | No | Valid email or `""` |
| `city` | string | No | Optional city |
| `state` | string | No | Optional state |
| `interestedCategorySlugOrId` | string | No | Category `slug` or `UUID` |
| `estimatedBudget` | number | No | `>= 0` (INR) |
| `message` | string | No | Saved to `reminderNotes` & stage history |
| `source` | string | No | Defaults to `"Website Enquiry"` |

**Sample Request**
```bash
curl -s -X POST http://localhost:5002/api/v1/public/enquiries \
  -H "Content-Type: application/json" \
  -d '{
    "businessName": "Shree Ganesh Hardware",
    "primaryContact": "Subir Das",
    "phone": "9830011223",
    "email": "subir@ganeshhardware.in",
    "city": "Howrah",
    "state": "West Bengal",
    "interestedCategorySlugOrId": "website-app-development",
    "estimatedBudget": 40000,
    "message": "Need a B2B catalogue website with WhatsApp enquiry button"
  }'
```

**Success Response (`201 Created`)**
```json
{
  "success": true,
  "message": "Enquiry submitted successfully",
  "data": {
    "enquiryId": "e91a2b3c-4444-4555-8666-777788889999",
    "leadCode": "LD-2026/27-2605",
    "status": "NEW"
  },
  "meta": null
}
```

**Failure Response (`400 Bad Request` — Validation Error)**
```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Validation failed",
  "details": {
    "businessName": ["String must contain at least 2 character(s)"],
    "phone": ["String must contain at least 6 character(s)"],
    "email": ["Invalid email"]
  }
}
```

**Failure Response (`500 Internal Server Error` — No Active Branch Configured)**
```json
{
  "success": false,
  "code": "ERROR",
  "message": "No active company branch configured"
}
```

---

### 4.2 Live Cart & GST Quote Preview

`POST /api/v1/public/checkout/quote-preview`

**Purpose:** Server-authoritative cart pricing engine. Never compute final GST or discounts on the frontend—send the user's cart items, billing type, state, and payment option (`FULL` vs `SPLIT_50_50`) here to display exact line totals, multi-cycle discounts (`SubscriptionDiscountMaster`), Intra-State (`CGST + SGST`) vs Inter-State (`IGST`) tax, round-off, and payable-now amount before creating an order.

**Request Body Schema (`application/json`)**

| Field | Type | Required | Rules / Default |
| :--- | :--- | :-: | :--- |
| `items` | array | Yes | `1`–`20` items: `{ serviceId: string (slug/code/UUID), planId?: UUID, quantity?: int (1–36, default 1) }` |
| `billingType` | string | No | `"GST"` (default) or `"NON_GST"` |
| `paymentOption` | string | No | `"FULL"` (default) or `"SPLIT_50_50"` |
| `state` | string | No | Customer state name (e.g. `"West Bengal"`, `"Maharashtra"`) |
| `stateCode` | string | No | 2-digit GST state code (takes priority over `state`) |

**Sample Request**
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/quote-preview \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      { "serviceId": "full-stack-e-commerce-website", "planId": "11111111-2222-4333-8444-555555555555", "quantity": 1 },
      { "serviceId": "360-digital-marketing-retainer", "planId": "aaaa1111-2222-4333-8444-555566667777", "quantity": 3 }
    ],
    "billingType": "GST",
    "paymentOption": "SPLIT_50_50",
    "state": "West Bengal"
  }'
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Checkout quote preview calculated",
  "data": {
    "currency": "INR",
    "billingType": "GST",
    "paymentOption": "SPLIT_50_50",
    "placeOfSupplyStateCode": "19",
    "isIntraState": true,
    "items": [
      {
        "serviceId": "9f2a1d80-6c1b-4c21-a88b-889900112233",
        "serviceCode": "WEB-ECOM",
        "serviceName": "Full-Stack E-Commerce Website",
        "serviceType": "ONE_TIME",
        "deliveryTarget": "PROJECT",
        "deliveryDays": 21,
        "categoryId": "a1b2c3d4-1111-4222-8333-444455556666",
        "categorySlug": "website-app-development",
        "planId": "11111111-2222-4333-8444-555555555555",
        "planName": "Starter Storefront",
        "billingCycle": "ONE_TIME",
        "hsnSacCode": "998314",
        "unitLabel": "Project",
        "quantity": 1,
        "unitRate": 25000,
        "setupFee": 0,
        "discountAmount": 0,
        "taxableAmount": 25000,
        "gstRate": 18,
        "cgstAmount": 2250,
        "sgstAmount": 2250,
        "igstAmount": 0,
        "totalAmount": 29500
      },
      {
        "serviceId": "77777777-8888-4999-8aaa-bbbbccccdddd",
        "serviceCode": "DM-GROWTH",
        "serviceName": "360° Digital Marketing Retainer",
        "serviceType": "SUBSCRIPTION",
        "deliveryTarget": "SUBSCRIPTION_DM",
        "deliveryDays": 3,
        "categoryId": "b2c3d4e5-2222-4333-8444-555566667777",
        "categorySlug": "digital-marketing-growth",
        "planId": "aaaa1111-2222-4333-8444-555566667777",
        "planName": "Growth Monthly",
        "billingCycle": "MONTHLY",
        "hsnSacCode": "998361",
        "unitLabel": "Monthly",
        "quantity": 3,
        "unitRate": 15000,
        "setupFee": 0,
        "discountAmount": 4500,
        "taxableAmount": 40500,
        "gstRate": 18,
        "cgstAmount": 3645,
        "sgstAmount": 3645,
        "igstAmount": 0,
        "totalAmount": 47790
      }
    ],
    "summary": {
      "subtotal": "65500.00",
      "discountAmount": "4500.00",
      "cgstAmount": "5895.00",
      "sgstAmount": "5895.00",
      "igstAmount": "0.00",
      "roundOffAmount": "0.00",
      "grandTotal": "77290.00",
      "payableNowAmount": "38645.00",
      "balanceAfterAdvance": "38645.00"
    }
  },
  "meta": null
}
```

**Failure Responses**

*`404 Not Found` — Invalid or unpublished service in cart:*
```json
{
  "success": false,
  "code": "RESOURCE_NOT_FOUND",
  "message": "Service 'unknown-slug' not found or unpublished"
}
```

*`400 Bad Request` — Service has no active plan:*
```json
{
  "success": false,
  "code": "NO_ACTIVE_PLAN",
  "message": "Service 'Custom Consulting' does not have an active purchasable pricing plan"
}
```

*`400 Bad Request` — Zero total order:*
```json
{
  "success": false,
  "code": "ZERO_TOTAL_ORDER",
  "message": "Order total must be greater than ₹0"
}
```

*`400 Bad Request` — Empty cart / validation error:*
```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Validation failed",
  "details": {
    "items": ["Array must contain at least 1 element(s)"]
  }
}
```

---

### 4.3 Create Public E-Commerce Order

`POST /api/v1/public/checkout/orders`

**Purpose:** Creates a persistent `PublicPurchaseOrder` (`ORD-2026/27-26XX`, status `PENDING_PAYMENT`, 30-minute expiry) using server-calculated prices.
- If `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` are set in backend `.env`, it also creates a live **Razorpay Order** and returns `razorpay: { keyId, orderId, amountPaise, currency }` so your storefront can open Razorpay Checkout immediately.
- If Razorpay keys are blank, it returns `gateway: "DIRECT_UPI_VERIFY"` along with `upiDetails: { upiId, paymentQrUrl }` so the buyer can pay via UPI and submit their UTR/proof in step 4.4.
- **Important:** Store `orderNo` and `accessToken` in browser `sessionStorage` / URL state — `accessToken` is required to submit payment proof, verify Razorpay, or check order status.

**Request Body Schema (`application/json`)**

| Field | Type | Required | Rules / Notes |
| :--- | :--- | :-: | :--- |
| `items` | array | Yes | `1`–`20` cart items (`{ serviceId, planId?, quantity? }`) |
| `billingType` | string | No | `"GST"` (default) or `"NON_GST"` |
| `paymentOption` | string | No | `"FULL"` (default) or `"SPLIT_50_50"` |
| `customer.fullName` | string | Yes | Min 2 chars |
| `customer.companyName` | string | No | Defaults to `customer.fullName` |
| `customer.email` | string | Yes | Valid email (also used as Client 360° Portal login email) |
| `customer.phone` | string | Yes | Min 6 chars |
| `customer.whatsappPhone` | string | No | Defaults to `customer.phone` |
| `customer.gstin` | string | No | 15-char Indian GSTIN (auto-uppercased; first 2 digits auto-derive `stateCode`) |
| `customer.billingAddress` | string | No | Street / office address |
| `customer.city` | string | No | City |
| `customer.state` | string | No | State name |
| `customer.stateCode` | string | No | 2-digit GST state code |
| `customer.pincode` | string | No | 6-digit PIN code |
| `notes` | string | No | Special project/delivery instructions |

**Sample Request**
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/orders \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      { "serviceId": "full-stack-e-commerce-website", "planId": "11111111-2222-4333-8444-555555555555", "quantity": 1 }
    ],
    "billingType": "GST",
    "paymentOption": "FULL",
    "customer": {
      "fullName": "Rahul Sen",
      "companyName": "Sen Jewellers",
      "email": "rahul@senjewellers.in",
      "phone": "9830012345",
      "gstin": "19ABCDE1234F1Z5",
      "billingAddress": "42 GT Road, Shibpur",
      "city": "Howrah",
      "state": "West Bengal",
      "pincode": "711102"
    },
    "notes": "Please include gold-rate ticker widget on homepage"
  }'
```

**Success Response (`201 Created` — When Razorpay Is Configured)**
```json
{
  "success": true,
  "message": "Public purchase order created",
  "data": {
    "orderId": "ord-uuid-1111-2222-4333-8444-555566667777",
    "orderNo": "ORD-2026/27-2601",
    "accessToken": "7e9c3a40-b2d1-4a88-9f12-3456789abcde",
    "status": "PENDING_PAYMENT",
    "gateway": "RAZORPAY",
    "expiresAt": "2026-12-22T18:25:00.000Z",
    "summary": {
      "subtotal": "25000.00",
      "discountAmount": "0.00",
      "cgstAmount": "2250.00",
      "sgstAmount": "2250.00",
      "igstAmount": "0.00",
      "grandTotal": "29500.00",
      "payableNowAmount": "29500.00",
      "currency": "INR"
    },
    "razorpay": {
      "keyId": "rzp_live_xxxxxxxxxxxx",
      "orderId": "order_Q8xYz123456789",
      "amountPaise": 2950000,
      "currency": "INR"
    },
    "upiDetails": null
  },
  "meta": null
}
```

**Success Response (`201 Created` — When Direct UPI Mode Is Active)**
```json
{
  "success": true,
  "message": "Public purchase order created",
  "data": {
    "orderId": "ord-uuid-1111-2222-4333-8444-555566667777",
    "orderNo": "ORD-2026/27-2601",
    "accessToken": "7e9c3a40-b2d1-4a88-9f12-3456789abcde",
    "status": "PENDING_PAYMENT",
    "gateway": "DIRECT_UPI_VERIFY",
    "expiresAt": "2026-12-22T18:25:00.000Z",
    "summary": {
      "subtotal": "25000.00",
      "discountAmount": "0.00",
      "cgstAmount": "2250.00",
      "sgstAmount": "2250.00",
      "igstAmount": "0.00",
      "grandTotal": "29500.00",
      "payableNowAmount": "29500.00",
      "currency": "INR"
    },
    "razorpay": null,
    "upiDetails": {
      "upiId": "saamparktech@hdfcbank",
      "paymentQrUrl": "/uploads/branding/upi_qr.png"
    }
  },
  "meta": null
}
```

**Failure Responses**

*`400 Bad Request` — Validation failure:*
```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Validation failed",
  "details": {
    "customer": ["Required"]
  }
}
```

*`502 Bad Gateway` — Razorpay API rejected order creation:*
```json
{
  "success": false,
  "code": "GATEWAY_ORDER_FAILED",
  "message": "Unable to initialize Razorpay order"
}
```

---

### 4.4 Submit Manual UPI / Bank Transfer Payment Proof

`POST /api/v1/public/checkout/submit-payment-proof`

**Purpose:** Used when a buyer pays via UPI QR / NEFT / IMPS instead of Razorpay Checkout. Accepts `multipart/form-data` (for uploading a payment screenshot/PDF) or `application/json`, saves the UTR & proof URL (`/uploads/order-proofs/...`), and moves the order status to **`PAYMENT_SUBMITTED`** so SuperAdmin or authorized staff can verify and confirm it inside ERP `/ecommerce`.

**Request Fields (`multipart/form-data` or `application/json`)**

| Field | Type | Required | Description |
| :--- | :--- | :-: | :--- |
| `orderNo` | string | Yes | Order number from Step 4.3 (`ORD-2026/27-2601`) |
| `accessToken` | string | Yes | `accessToken` from Step 4.3 |
| `paymentMode` | string | No | `"UPI"` (default), `"BANK_TRANSFER"`, `"CARD"`, etc. |
| `paymentReference` | string | Yes | Min 3 chars — UTR / Bank Transaction ID |
| `amountPaid` | number | No | Defaults to `order.payableNowAmount` |
| `notes` | string | No | Optional buyer remark |
| `proofFile` | file | No | Payment screenshot/PDF (PNG/JPG/WebP/PDF, max `MAX_UPLOAD_SIZE_MB`) |

**Sample Request (`multipart/form-data`)**
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/submit-payment-proof \
  -F "orderNo=ORD-2026/27-2601" \
  -F "accessToken=7e9c3a40-b2d1-4a88-9f12-3456789abcde" \
  -F "paymentMode=UPI" \
  -F "paymentReference=UTR435619283746" \
  -F "amountPaid=29500" \
  -F "proofFile=@./upi-screenshot.png"
```

**Success Response (`200 OK`)**
```json
{
  "success": true,
  "message": "Payment proof submitted — pending SuperAdmin / Admin verification",
  "data": {
    "orderNo": "ORD-2026/27-2601",
    "status": "PAYMENT_SUBMITTED",
    "paymentReference": "UTR435619283746",
    "paymentProofUrl": "/uploads/order-proofs/1734865123456_upi-screenshot.png"
  },
  "meta": null
}
```

**Idempotent Response (`200 OK` — If Already Fulfilled)**
```json
{
  "success": true,
  "message": "Order already confirmed & fulfilled",
  "data": {
    "orderNo": "ORD-2026/27-2601",
    "status": "CONFIRMED_FULFILLED"
  },
  "meta": null
}
```

**Failure Responses**

*`404 Not Found` — Wrong `orderNo` or `accessToken`:*
```json
{
  "success": false,
  "code": "ORDER_NOT_FOUND",
  "message": "Order not found or invalid access token"
}
```

*`400 Bad Request` — Unsupported file type rejected by Multer:*
```json
{
  "success": false,
  "code": "INVALID_FILE_TYPE",
  "message": "Unsupported file type: application/x-msdownload"
}
```

---

### 4.5 Verify Online Payment (Razorpay Callback)

`POST /api/v1/public/checkout/verify`

**Purpose:** Called by your storefront immediately after Razorpay Checkout returns `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature`.
- Cryptographically verifies the HMAC-SHA256 signature (`HMAC_SHA256(gatewayOrderId + "|" + gatewayPaymentId, RAZORPAY_KEY_SECRET)`).
- **Default (`PUBLIC_ORDER_AUTO_FULFILL=false`):** Sets status to **`PAID_PENDING_FULFILLMENT`** so SuperAdmin / authorized staff in `/ecommerce` can assign the Financial Account & Delivery Team and click **Verify & Confirm** to close the circle.
- **Zero-Touch Mode (`PUBLIC_ORDER_AUTO_FULFILL=true`):** Immediately executes `fulfillPublicOrder()` and returns the newly provisioned Client, Invoice, Receipt, Projects/Subscriptions/Legal records, and Client Portal credentials.
- **Dev Demo Mode (`NODE_ENV !== "production"` & `PUBLIC_CHECKOUT_ALLOW_DEMO_CONFIRM=true`):** Allows testing without Razorpay keys.

**Request Body Schema (`application/json`)**

| Field | Type | Required | Description |
| :--- | :--- | :-: | :--- |
| `orderNo` | string | Yes | Order number (`ORD-...`) |
| `accessToken` | string | Yes | Order `accessToken` |
| `gatewayOrderId` | string | Conditional | Required for Razorpay (`razorpay_order_id`) |
| `gatewayPaymentId` | string | Conditional | Required for Razorpay (`razorpay_payment_id`) |
| `gatewaySignature` | string | Conditional | Required for Razorpay (`razorpay_signature`) |
| `paymentMode` | string | No | Defaults to `"UPI"` |

**Sample Request**
```bash
curl -s -X POST http://localhost:5002/api/v1/public/checkout/verify \
  -H "Content-Type: application/json" \
  -d '{
    "orderNo": "ORD-2026/27-2601",
    "accessToken": "7e9c3a40-b2d1-4a88-9f12-3456789abcde",
    "gatewayOrderId": "order_Q8xYz123456789",
    "gatewayPaymentId": "pay_Q8xYz987654321",
    "gatewaySignature": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "paymentMode": "UPI"
  }'
```

**Success Response (`200 OK` — Standard Admin Verification Queue Mode)**
```json
{
  "success": true,
  "message": "Payment verified — queued for admin confirmation & delivery provisioning",
  "data": {
    "orderNo": "ORD-2026/27-2601",
    "status": "PAID_PENDING_FULFILLMENT",
    "paymentReference": "pay_Q8xYz987654321",
    "message": "Payment verified! Order is queued for admin fulfillment & team assignment."
  },
  "meta": null
}
```

**Success Response (`200 OK` — When `PUBLIC_ORDER_AUTO_FULFILL=true`)**
```json
{
  "success": true,
  "message": "Payment verified & service provisioned successfully",
  "data": {
    "orderNo": "ORD-2026/27-2601",
    "status": "CONFIRMED_FULFILLED",
    "paidAt": "2026-12-22T17:58:10.000Z",
    "verifiedAt": "2026-12-22T17:58:10.000Z",
    "client": {
      "id": "cli-001",
      "clientCode": "CL-2026/27-2608",
      "companyName": "Sen Jewellers"
    },
    "invoice": {
      "id": "inv-001",
      "invoiceNo": "INV-2026/27-2612",
      "status": "PAID",
      "balanceDue": "0.00"
    },
    "receipt": {
      "id": "rcp-001",
      "receiptNo": "RCP-2026/27-2610",
      "verifyUrl": "http://localhost:3001/public/verify?type=PAYMENT_RECEIPT&id=RCP-2026%2F27-2610&token=..."
    },
    "provisioned": [
      {
        "module": "PROJECT",
        "entityType": "Project",
        "id": "prj-001",
        "code": "PRJ-2026/27-2607",
        "title": "Full-Stack E-Commerce Website (Starter Storefront)",
        "href": "/projects/prj-001",
        "serviceName": "Full-Stack E-Commerce Website"
      }
    ],
    "clientPortal": {
      "loginUrl": "http://localhost:3001/client-login",
      "email": "rahul@senjewellers.in",
      "temporaryPassword": "K9mP4x@7Qw"
    }
  },
  "meta": null
}
```

**Failure Responses**

*`404 Not Found` — Invalid order or token:*
```json
{
  "success": false,
  "code": "ORDER_NOT_FOUND",
  "message": "Purchase order not found or invalid access token"
}
```

*`400 Bad Request` — Missing or mismatched Razorpay parameters:*
```json
{
  "success": false,
  "code": "PAYMENT_VERIFICATION_FAILED",
  "message": "Missing or mismatched Razorpay payment verification parameters"
}
```

*`400 Bad Request` — Tampered/invalid Razorpay signature (also marks order `FAILED`):*
```json
{
  "success": false,
  "code": "INVALID_SIGNATURE",
  "message": "Invalid payment signature — verification rejected"
}
```

*`400 Bad Request` — Called in production without Razorpay keys configured:*
```json
{
  "success": false,
  "code": "GATEWAY_NOT_CONFIGURED",
  "message": "Use /checkout/submit-payment-proof for UPI verification or configure Razorpay keys"
}
```

---

### 4.6 Public Order Status & Provisioning Tracker

`GET /api/v1/public/checkout/orders/:orderNo?token=<accessToken>`

**Purpose:** Powers the storefront's "Order Confirmation / Track My Order" screen. Shows live order status, payment reference, generated Invoice & Receipt numbers, and the complete list of provisioned ERP deliverables once SuperAdmin/Admin confirms the order.

**Parameters**

| Parameter | In | Type | Required | Description |
| :--- | :--- | :--- | :-: | :--- |
| `orderNo` | path | string | Yes | URL-encoded order number (`ORD-2026%2F27-2601`) |
| `token` | query | string | Yes | `accessToken` returned by `POST /checkout/orders` |

**Sample Request**
```bash
curl -s "http://localhost:5002/api/v1/public/checkout/orders/ORD-2026%2F27-2601?token=7e9c3a40-b2d1-4a88-9f12-3456789abcde"
```

**Success Response (`200 OK` — Fulfilled Order)**
```json
{
  "success": true,
  "message": "Order status retrieved",
  "data": {
    "orderNo": "ORD-2026/27-2601",
    "status": "CONFIRMED_FULFILLED",
    "customerName": "Rahul Sen",
    "companyName": "Sen Jewellers",
    "billingType": "GST",
    "paymentOption": "FULL",
    "grandTotal": "29500.00",
    "payableNowAmount": "29500.00",
    "amountReceived": "29500.00",
    "paymentReference": "pay_Q8xYz987654321",
    "paidAt": "2026-12-22T17:58:10.000Z",
    "verifiedAt": "2026-12-22T18:05:00.000Z",
    "items": [
      {
        "serviceId": "9f2a1d80-6c1b-4c21-a88b-889900112233",
        "serviceCode": "WEB-ECOM",
        "serviceName": "Full-Stack E-Commerce Website",
        "planName": "Starter Storefront",
        "quantity": 1,
        "totalAmount": 29500
      }
    ],
    "provisioned": [
      {
        "module": "PROJECT",
        "entityType": "Project",
        "id": "prj-001",
        "code": "PRJ-2026/27-2607",
        "title": "Full-Stack E-Commerce Website (Starter Storefront)",
        "href": "/projects/prj-001",
        "serviceName": "Full-Stack E-Commerce Website"
      }
    ],
    "invoice": {
      "invoiceNo": "INV-2026/27-2612",
      "status": "PAID",
      "grandTotal": "29500.00",
      "balanceDue": "0.00",
      "publicVerifyToken": "c2f8a1...",
      "billingType": "GST"
    },
    "receipt": {
      "receiptNo": "RCP-2026/27-2610",
      "amount": "29500.00",
      "paidAt": "2026-12-22T18:05:00.000Z",
      "publicVerifyToken": "9d4b22..."
    }
  },
  "meta": null
}
```

**Failure Response (`404 Not Found` — Missing/Invalid Token or Order)**
```json
{
  "success": false,
  "code": "ORDER_NOT_FOUND",
  "message": "Order not found or invalid access token"
}
```

---

## 5. Order Status Lifecycle & Complete-Circle ERP Mapping

### Order Status Flow (`PublicOrderStatus`)

| Status | Meaning | Next Step |
| :--- | :--- | :--- |
| `PENDING_PAYMENT` | Order created via `POST /checkout/orders`; awaiting payment | Buyer pays via Razorpay (`/checkout/verify`) or UPI (`/checkout/submit-payment-proof`) |
| `PAYMENT_SUBMITTED` | Buyer uploaded UTR / bank transfer proof screenshot | SuperAdmin / Admin reviews in ERP `/ecommerce` → **Confirm** or **Reject** |
| `PAID_PENDING_FULFILLMENT` | Razorpay signature verified (`PUBLIC_ORDER_AUTO_FULFILL=false`) | SuperAdmin / Admin selects Financial Account & Delivery Team in `/ecommerce` → **Confirm** |
| `CONFIRMED_FULFILLED` | Payment confirmed & ERP records atomically provisioned | Client logs into `/client-login`; ERP team executes in Projects / DM / Retainers / Legal |
| `REJECTED` | Admin rejected invalid/unmatched payment proof | Customer notified via Email & WhatsApp with rejection reason |
| `FAILED` | Razorpay signature mismatch detected | Buyer retries checkout |
| `CANCELLED` | Admin cancelled an unfulfilled order | Terminal state |
| `EXPIRED` | Order passed 30-minute checkout window unpaid | Buyer creates a fresh order |

### Complete-Circle ERP Module Provisioning

When an order is confirmed (`CONFIRMED_FULFILLED`), the backend atomically creates:
1. **Client (`CL-...`)** + active **Client 360° Portal** (`/client-login`) credentials
2. **GST / Non-GST Invoice (`INV-...` / `BOS-...`)** + **Public QR**
3. **Payment Receipt (`RCP-...`)** + **Financial Account Credit** + **Public QR**
4. **Delivery Module Record per Line Item** based on `ServiceMaster.deliveryTarget`:
   - `PROJECT` → **Projects Module** (`PRJ-...`, 3 starter milestones, assigned lead/team)
   - `SUBSCRIPTION_DM` → **Digital Marketing** (`ENG-...`, Cycle 1 deliverables cloned from plan templates, renewal reminders)
   - `SUBSCRIPTION_RETAINER` → **Retainers & Cloud/AMC** (`ENG-...`, `domainOrServerMeta`, 60-day renewal alerts)
   - `LEGAL_COMPLIANCE` → **Legal & Compliance** (`LGL-...`, `DOCS_PENDING`, compliance expiry reminders)
   - `DIRECT_SERVICE` → Billed on Invoice & Receipt without spawning a project/engagement

---

## 6. Quick Frontend Integration Helper (Next.js / TypeScript)

```ts
const PUBLIC_API_ORIGIN = process.env.NEXT_PUBLIC_SAAMPARK_API_URL || "http://localhost:5002";
const BASE = `${PUBLIC_API_ORIGIN}/api/v1/public`;

async function publicFetch<T>(path: string, init?: RequestInit): Promise<{ success: boolean; message: string; data: T; meta: Record<string, unknown> | null }> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
    // IMPORTANT: Do NOT set credentials: "include" on /api/v1/public/*
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.message || `API Error (${res.status})`);
  }
  return json;
}

export function resolvePublicAssetUrl(relativePath: string | null): string | null {
  if (!relativePath) return null;
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  return `${PUBLIC_API_ORIGIN}${relativePath}`;
}

export const saamparkPublicApi = {
  getOverview: () => publicFetch("/overview"),
  getCategories: () => publicFetch("/categories"),
  getServices: (qs?: Record<string, string>) =>
    publicFetch(`/services${qs ? `?${new URLSearchParams(qs)}` : ""}`),
  getServiceDetail: (slugOrId: string) =>
    publicFetch(`/services/${encodeURIComponent(slugOrId)}`),
  previewCart: (body: { items: Array<{ serviceId: string; planId?: string; quantity: number }>; billingType?: "GST" | "NON_GST"; paymentOption?: "FULL" | "SPLIT_50_50"; state?: string; stateCode?: string }) =>
    publicFetch("/checkout/quote-preview", { method: "POST", body: JSON.stringify(body) }),
  createOrder: (body: Record<string, unknown>) =>
    publicFetch("/checkout/orders", { method: "POST", body: JSON.stringify(body) }),
  submitUpiProof: (formData: FormData) =>
    publicFetch("/checkout/submit-payment-proof", { method: "POST", body: formData }),
  verifyPayment: (body: { orderNo: string; accessToken: string; gatewayOrderId?: string; gatewayPaymentId?: string; gatewaySignature?: string; paymentMode?: string }) =>
    publicFetch("/checkout/verify", { method: "POST", body: JSON.stringify(body) }),
  getOrderStatus: (orderNo: string, accessToken: string) =>
    publicFetch(`/checkout/orders/${encodeURIComponent(orderNo)}?token=${encodeURIComponent(accessToken)}`),
  submitEnquiry: (body: Record<string, unknown>) =>
    publicFetch("/enquiries", { method: "POST", body: JSON.stringify(body) }),
};
```
