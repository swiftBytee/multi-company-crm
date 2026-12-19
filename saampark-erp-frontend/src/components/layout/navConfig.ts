import {
  LayoutDashboard, Target, Receipt, Scale, UserCheck, Award,
  ShieldCheck, Bell, Settings, Handshake, FolderKanban, BarChart3,
  type LucideIcon,
} from "lucide-react";

export interface ErpNavSubItem {
  name: string;
  href: string;
  moduleCode: string;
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
  {
    name: "CRM",
    href: "/clients",
    icon: Target,
    moduleCode: "CLIENTS",
    subItems: [
      { name: "Leads Pipeline", href: "/leads", moduleCode: "LEADS" },
      { name: "Clients (360°)", href: "/clients", moduleCode: "CLIENTS" },
      { name: "WhatsApp Inbox", href: "/whatsapp", moduleCode: "WHATSAPP" },
    ],
  },
  {
    name: "Sales & Billing",
    href: "/invoices",
    icon: Receipt,
    moduleCode: "BILLING",
    subItems: [
      { name: "Quotations & Estimates", href: "/quotations", moduleCode: "QUOTATIONS" },
      { name: "Invoices (GST/Non-GST)", href: "/invoices", moduleCode: "INVOICES" },
      { name: "Accounts & Expenses", href: "/accounts", moduleCode: "ACCOUNTS" },
      { name: "My Recurring Bills", href: "/recurring-expenses", moduleCode: "RECURRING_EXPENSES" },
    ],
  },
  {
    name: "Delivery & Projects",
    href: "/projects",
    icon: FolderKanban,
    moduleCode: "PROJECTS",
    subItems: [
      { name: "Services & Plans", href: "/services", moduleCode: "SERVICES" },
      { name: "Subscriptions (DM)", href: "/engagements", moduleCode: "SUBSCRIPTIONS" },
      { name: "Projects & Commissions", href: "/projects", moduleCode: "PROJECTS" },
      { name: "Support Tickets", href: "/tickets", moduleCode: "SUPPORT" },
    ],
  },
  { name: "Client Legal Services", href: "/legal-services", icon: Scale, moduleCode: "LEGAL_SERVICES" },
  { name: "Partners & Referrals", href: "/partners", icon: Handshake, moduleCode: "PARTNERS" },
  {
    name: "HR & Field Sales",
    href: "/hr",
    icon: UserCheck,
    moduleCode: "HR",
    subItems: [
      { name: "HR & Employees", href: "/hr", moduleCode: "HR" },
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
      { name: "Roles & Team Access", href: "/rbac", moduleCode: "USERS" },
      { name: "Theme, SMTP & Billing", href: "/settings", moduleCode: "SETTINGS" },
      { name: "Collab & Recycle Bin", href: "/collab", moduleCode: "COLLABORATION" },
    ],
  },
];
