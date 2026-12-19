/**
 * Saampark Multi-Company ERP — Automated End-to-End Smoke Test
 * Requires Node 20+ and both backends running (:5001 & :5002).
 *
 * Usage (PowerShell):
 *   $env:SMOKE_EMAIL="superadmin@saampark.com"
 *   $env:SMOKE_PASSWORD="ChangeMe@2026!"
 *   npm run smoke-test
 */

const GROUP_URL = process.env.GROUP_API_URL || "http://localhost:5001";
const ERP_URL = process.env.ERP_API_URL || "http://localhost:5002";
const DOMAIN = process.env.DEFAULT_TENANT_DOMAIN || "localhost:3001";
const EMAIL = process.env.SMOKE_EMAIL || "superadmin@saampark.com";
const PASSWORD = process.env.SMOKE_PASSWORD || "ChangeMe@2026!";

let passed = 0;
let failed = 0;

async function step(name, fn) {
  try {
    const info = await fn();
    passed++;
    console.log(`  [PASS] ${name}${info ? ` — ${info}` : ""}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name} — ${err.message}`);
  }
}

async function req(base, path, { method = "GET", token, tenant = false, body } = {}) {
  const headers = {};
  if (tenant) headers["X-Tenant-Domain"] = DOMAIN;
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

console.log("\n=== Saampark ERP End-to-End Smoke Test ===");
console.log(`Group: ${GROUP_URL} | ERP: ${ERP_URL} | Domain: ${DOMAIN}\n`);

let groupToken = "";
let companyId = "";
let ssoCode = "";
let tenantToken = "";
let branchId = "";
let clientId = "";

await step("1. Group /health", async () => {
  const r = await req(GROUP_URL, "/health");
  if (r.status !== 200 || !r.json.success) throw new Error(`HTTP ${r.status}`);
  return r.json.data.status;
});

await step("2. ERP /health", async () => {
  const r = await req(ERP_URL, "/health");
  if (r.status !== 200 || !r.json.success) throw new Error(`HTTP ${r.status}`);
  return r.json.data.status;
});

await step("3. Group Super Admin Login", async () => {
  const r = await req(GROUP_URL, "/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  if (r.status !== 200 || !r.json.data?.token) throw new Error(r.json.message || `HTTP ${r.status}`);
  groupToken = r.json.data.token;
  companyId = r.json.data.companies?.[0]?.company?.id || "";
  if (!companyId) throw new Error("No active company found for Super Admin");
  return `companyId=${companyId.slice(0, 8)}...`;
});

await step("4. Group Select Context -> 30s SSO Code", async () => {
  const r = await req(GROUP_URL, "/api/auth/select-context", {
    method: "POST",
    token: groupToken,
    body: { companyId, targetDomain: DOMAIN },
  });
  if (r.status !== 200 || !r.json.data?.code) throw new Error(r.json.message || `HTTP ${r.status}`);
  ssoCode = r.json.data.code;
  return "code issued";
});

await step("5. ERP SSO Callback -> Tenant Session", async () => {
  const r = await req(ERP_URL, "/api/auth/callback", {
    method: "POST",
    tenant: true,
    body: { code: ssoCode, domain: DOMAIN },
  });
  if (r.status !== 200 || !r.json.data?.token) throw new Error(r.json.message || `HTTP ${r.status}`);
  tenantToken = r.json.data.token;
  return `user=${r.json.data.user.fullName}`;
});

await step("6. Negative: Reuse Same SSO Code Blocked (401)", async () => {
  const r = await req(ERP_URL, "/api/auth/callback", {
    method: "POST",
    tenant: true,
    body: { code: ssoCode, domain: DOMAIN },
  });
  if (r.status !== 401) throw new Error(`Expected 401, got ${r.status}`);
  return r.json.code;
});

await step("7. ERP Live Dashboard Summary", async () => {
  const r = await req(ERP_URL, "/api/org/dashboard/summary", { token: tenantToken, tenant: true });
  if (r.status !== 200 || !r.json.data?.financials) throw new Error(r.json.message || `HTTP ${r.status}`);
  return `invoiced=₹${r.json.data.financials.totalInvoiced}`;
});

await step("8. ERP Live Role Sync Dropdown (GET /api/rbac/roles)", async () => {
  const r = await req(ERP_URL, "/api/rbac/roles", { token: tenantToken, tenant: true });
  if (r.status !== 200 || !Array.isArray(r.json.data)) throw new Error(r.json.message || `HTTP ${r.status}`);
  return `${r.json.data.length} roles synced`;
});

await step("9. India Post Pincode Lookup Proxy (711101)", async () => {
  const r = await req(ERP_URL, "/api/org/pincode/711101", { token: tenantToken, tenant: true });
  if (r.status !== 200 || r.json.data?.stateCode !== "19") throw new Error(r.json.message || `HTTP ${r.status}`);
  return `${r.json.data.district}, ${r.json.data.state} (GST ${r.json.data.stateCode})`;
});

await step("10. Branches & Clients Lookup", async () => {
  const b = await req(ERP_URL, "/api/org/branches", { token: tenantToken, tenant: true });
  if (b.status !== 200 || !b.json.data?.length) throw new Error("No branches");
  branchId = b.json.data[0].id;
  const c = await req(ERP_URL, "/api/crm/clients", { token: tenantToken, tenant: true });
  clientId = c.json.data?.[0]?.id || "";
  return `branches=${b.json.data.length}, clients=${c.json.data?.length ?? 0}`;
});

if (clientId) {
  await step("11. Multi-Source Billable Sources Endpoint", async () => {
    const r = await req(ERP_URL, `/api/billing/billable-sources/${clientId}`, { token: tenantToken, tenant: true });
    if (r.status !== 200 || !r.json.data) throw new Error(r.json.message || `HTTP ${r.status}`);
    return `projects=${r.json.data.projects.length}, engagements=${r.json.data.engagements.length}, legal=${r.json.data.legalRecords.length}`;
  });
}

await step("12. Reports: GST Summary, Aging, Funnel, Commissions, Attendance", async () => {
  for (const ep of [
    "/api/reports/gst-summary",
    "/api/reports/receivables-aging",
    "/api/reports/sales-funnel",
    "/api/reports/commissions-payout",
    "/api/reports/attendance-monthly",
  ]) {
    const r = await req(ERP_URL, ep, { token: tenantToken, tenant: true });
    if (r.status !== 200) throw new Error(`${ep} -> HTTP ${r.status}`);
  }
  return "all 5 report endpoints 200 OK";
});

console.log(`\n=== Result: ${passed} passed, ${failed} failed ===\n`);
process.exit(failed > 0 ? 1 : 0);
