import "dotenv/config";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { PrismaClient, RoleScope, CompanyStatus } from "@prisma/client";

const prisma = new PrismaClient();

function encryptSecret(plainText: string): string {
  const keyHex = process.env.DB_CREDENTIAL_ENCRYPTION_KEY;
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("DB_CREDENTIAL_ENCRYPTION_KEY must be a 64-char hex string (32 bytes).");
  }
  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

async function main() {
  console.log("Seeding Saampark Group Control Plane DB...");

  const defaultRoles = [
    { name: "Super Admin", slug: "super-admin", description: "Full unrestricted access across group and companies", isSystem: true },
    { name: "Admin", slug: "admin", description: "Company and branch administrative access", isSystem: true },
    { name: "Project Monitor", slug: "project-monitor", description: "Monitors project progress, teams, and client tickets", isSystem: false },
    { name: "Developer", slug: "developer", description: "Software, web, and mobile developer", isSystem: false },
    { name: "Digital Marketer", slug: "digital-marketer", description: "Handles digital marketing campaigns and deliverable logs", isSystem: false },
    { name: "Sales Executive", slug: "sales-executive", description: "Handles leads, visits, routes, and proposals", isSystem: false },
    { name: "HR Manager", slug: "hr-manager", description: "Handles employees, attendance, leaves, payroll, and exit flows", isSystem: false },
    { name: "Accountant", slug: "accountant", description: "Handles GST/Non-GST billing, receipts, expenses, and ledger", isSystem: false },
    { name: "Teacher", slug: "teacher", description: "Reusable global educator role for institute tenants", isSystem: false },
    { name: "Partner / Referrer", slug: "partner-referrer", description: "External partner tracking referred deals and commissions", isSystem: true },
    { name: "Clients", slug: "clients", description: "Client portal access for quotes, progress, tickets, and certificates", isSystem: true },
  ];

  const roleMap = new Map<string, string>();
  for (const r of defaultRoles) {
    const record = await prisma.role.upsert({
      where: { scopeKey_slug: { scopeKey: "GLOBAL", slug: r.slug } },
      update: { name: r.name, description: r.description, isSystem: r.isSystem },
      create: {
        name: r.name,
        slug: r.slug,
        scope: RoleScope.GLOBAL,
        scopeKey: "GLOBAL",
        description: r.description,
        isSystem: r.isSystem,
      },
    });
    roleMap.set(r.slug, record.id);
  }

  const adminEmail = process.env.SEED_SUPER_ADMIN_EMAIL || "superadmin@saampark.com";
  const adminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD || "ChangeMe@2026!";
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const superAdmin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      globalUserCode: "GRP-USR-0001",
      fullName: "Saampark Super Admin",
      email: adminEmail,
      passwordHash,
      isSuperAdmin: true,
      isActive: true,
    },
  });

  const dbHost = process.env.MYSQL_ADMIN_HOST || "127.0.0.1";
  const dbPort = Number(process.env.MYSQL_ADMIN_PORT || 3306);
  const dbUser = process.env.MYSQL_ADMIN_USER || "root";
  const dbPassword = process.env.MYSQL_ADMIN_PASSWORD || "password";
  const techDbName = process.env.SEED_TECH_DB_NAME || "saampark_tech_db";
  const techDomain = process.env.SEED_TECH_PRIMARY_DOMAIN || "localhost:3001";

  const techCompany = await prisma.company.upsert({
    where: { code: "TECH" },
    update: {},
    create: {
      code: "TECH",
      name: "Saampark Technology & Research PVT LTD",
      legalName: "Saampark Technology & Research Private Limited",
      slug: "saampark-tech",
      primaryDomain: techDomain,
      allowedDomainsJson: ["crm.saamparktech.com", "localhost:3001", "127.0.0.1:3001"],
      accentColorHex: "#2563eb",
      themePaletteJson: {
        themeMode: "LIGHT",
        primaryHex: "#2563eb",
        secondaryHex: "#0ea5e9",
        accentHex: "#6366f1",
        sidebarBgHex: "#0f172a",
        surfaceBgHex: "#f8fafc",
      },
      dbHost,
      dbPort,
      dbName: techDbName,
      dbUser,
      dbPasswordEncrypted: encryptSecret(dbPassword),
      enabledModulesJson: [
        "DASHBOARD", "USERS", "CRM", "LEADS", "CLIENTS", "SALES", "QUOTATIONS", "ESTIMATES",
        "SERVICES", "SUBSCRIPTIONS", "DIGITAL_MARKETING", "PROJECTS", "TASKS", "SUPPORT",
        "COMMISSIONS", "BILLING", "INVOICES", "PAYMENTS", "ACCOUNTS", "EXPENSES",
        "RECURRING_EXPENSES", "LEGAL_SERVICES", "PARTNERS", "HR", "ATTENDANCE",
        "FIELD_TRACKING", "PAYROLL", "HRM_LIFECYCLE", "ID_CARDS", "CERTIFICATES",
        "QR_VERIFICATION", "APPROVALS", "WHATSAPP", "REMINDERS", "PROFILES",
        "COLLABORATION", "RECYCLE_BIN", "REPORTS", "SETTINGS",
      ],
      status: CompanyStatus.ACTIVE,
    },
  });

  const superAdminRoleId = roleMap.get("super-admin")!;
  await prisma.userCompanyRole.upsert({
    where: {
      userId_companyId_roleId: {
        userId: superAdmin.id,
        companyId: techCompany.id,
        roleId: superAdminRoleId,
      },
    },
    update: {},
    create: {
      userId: superAdmin.id,
      companyId: techCompany.id,
      roleId: superAdminRoleId,
      isDefault: true,
      assignedById: superAdmin.id,
    },
  });

  console.log(`Seed complete. Super Admin: ${superAdmin.email} | Company 1: ${techCompany.code} (${techCompany.dbName})`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
