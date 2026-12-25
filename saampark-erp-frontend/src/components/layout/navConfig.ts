import {
  LayoutDashboard, Target, Receipt, UserCheck, Award, UserCircle2,
  ShieldCheck, Bell, Settings, Handshake, Layers, BarChart3, ListChecks, ShoppingBag, MessageSquare,
  type LucideIcon,
} from "lucide-react";

export interface ErpNavSubItem {
  name: string;
  href: string;
  moduleCode: string;
  subItems?: ErpNavSubItem[];
}

export interface ErpNavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  moduleCode: string;
  subItems?: ErpNavSubItem[];
}

export const ERP_NAV_ITEMS: ErpNavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard, moduleCode: "DASHBOARD" },
  { name: "Daily Tasks", href: "/tasks", icon: ListChecks, moduleCode: "TASKS" },
  { name: "My Profile & KYC", href: "/my-profile", icon: UserCircle2, moduleCode: "SELF_PROFILE" },
  {
    name: "CRM",
    href: "/clients",
    icon: Target,
    moduleCode: "CLIENTS",
    subItems: [
      { name: "Leads Pipeline", href: "/leads", moduleCode: "LEADS" },
      { name: "Clients (360°)", href: "/clients", moduleCode: "CLIENTS" },
      { name: "WhatsApp Inbox", href: "/whatsapp", moduleCode: "WHATSAPP" },
      { name: "Support Tickets", href: "/tickets", moduleCode: "SUPPORT" },
    ],
  },
  {
    name: "Sales & Billing",
    href: "/invoices",
    icon: Receipt,
    moduleCode: "BILLING",
    subItems: [
      { name: "Service Catalog & Plans", href: "/services", moduleCode: "SERVICES" },
      { name: "Quotations & Estimates", href: "/quotations", moduleCode: "QUOTATIONS" },
      { name: "Invoices (GST/Non-GST)", href: "/invoices", moduleCode: "INVOICES" },
      { name: "Accounts & Revenue", href: "/accounts?tab=accounts", moduleCode: "ACCOUNTS" },
      { name: "Company Expenses", href: "/accounts?tab=expenses", moduleCode: "EXPENSES" },
      { name: "My Recurring Bills", href: "/recurring-expenses", moduleCode: "RECURRING_EXPENSES" },
    ],
  },
  { name: "E-Commerce Store", href: "/ecommerce", icon: ShoppingBag, moduleCode: "ECOMMERCE" },
  {
    name: "Services",
    href: "/projects",
    icon: Layers,
    moduleCode: "PROJECTS",
    subItems: [
      { name: "Projects", href: "/projects", moduleCode: "PROJECTS" },
      {
        name: "Subscription",
        href: "/engagements",
        moduleCode: "SUBSCRIPTIONS",
        subItems: [
          { name: "Retainers & AMC", href: "/engagements?track=retainers", moduleCode: "SUBSCRIPTIONS" },
          { name: "Digital Marketing", href: "/engagements?track=digital-marketing", moduleCode: "SUBSCRIPTIONS" },
        ],
      },
      { name: "Legal & Compliance", href: "/legal-services", moduleCode: "LEGAL_SERVICES" },
    ],
  },
  {
    name: "WhatsApp",
    href: "/whatsapp",
    icon: MessageSquare,
    moduleCode: "WHATSAPP",
    subItems: [
      { name: "Dashboard", href: "/whatsapp?tab=dashboard", moduleCode: "WHATSAPP" },
      { name: "Inbox", href: "/whatsapp?tab=inbox", moduleCode: "WHATSAPP" },
      { name: "Notifications", href: "/whatsapp?tab=notifications", moduleCode: "WHATSAPP" },
      { name: "Contacts", href: "/whatsapp?tab=contacts", moduleCode: "WHATSAPP" },
      { name: "Pipelines", href: "/whatsapp?tab=pipelines", moduleCode: "WHATSAPP" },
      { name: "Broadcasts", href: "/whatsapp?tab=broadcasts", moduleCode: "WHATSAPP" },
      { name: "Automations", href: "/whatsapp?tab=automations", moduleCode: "WHATSAPP" },
      { name: "Flows", href: "/whatsapp?tab=flows", moduleCode: "WHATSAPP" },
      { name: "AI Agents", href: "/whatsapp?tab=agents", moduleCode: "WHATSAPP" },
      { name: "Settings", href: "/whatsapp?tab=settings", moduleCode: "WHATSAPP" },
    ],
  },
  { name: "Partners & Referrals", href: "/partners", icon: Handshake, moduleCode: "PARTNERS" },
  {
    name: "HR & Field Sales",
    href: "/hr",
    icon: UserCheck,
    moduleCode: "HR",
    subItems: [
      { name: "HR & Employees", href: "/hr", moduleCode: "HR" },
      { name: "Staff 360° Profiles", href: "/users", moduleCode: "HR" },
      { name: "Team KYC Verification", href: "/kyc-verification", moduleCode: "HR" },
      { name: "5m Selfie Attendance", href: "/attendance", moduleCode: "ATTENDANCE" },
      { name: "Field Route Tracking", href: "/field-tracking", moduleCode: "FIELD_TRACKING" },
      { name: "Payroll & Payslips", href: "/payroll", moduleCode: "PAYROLL" },
      { name: "Hire-to-Retire HRM", href: "/hrm-lifecycle", moduleCode: "HRM_LIFECYCLE" },
    ],
  },
  { name: "Reports & Analytics", href: "/reports", icon: BarChart3, moduleCode: "REPORTS" },
  { name: "ID Cards & Certs", href: "/documents", icon: Award, moduleCode: "ID_CARDS" },
  { name: "Reminders & Counts", href: "/reminders", icon: Bell, moduleCode: "REMINDERS" },
  { name: "Approvals Queue", href: "/approvals", icon: ShieldCheck, moduleCode: "APPROVALS" },
  {
    name: "Organization & Access",
    href: "/settings",
    icon: Settings,
    moduleCode: "SETTINGS",
    subItems: [
      { name: "Branches & Geofence", href: "/branches", moduleCode: "SETTINGS" },
      { name: "Team Profiles (360°)", href: "/users", moduleCode: "USERS" },
      { name: "Roles & Team Access", href: "/rbac", moduleCode: "USERS" },
      { name: "Theme & Billing Studio", href: "/settings", moduleCode: "SETTINGS" },
      { name: "Collab & Recycle Bin", href: "/collab", moduleCode: "COLLABORATION" },
    ],
  },
];
