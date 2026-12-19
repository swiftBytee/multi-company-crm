import {
  LayoutDashboard,
  Building2,
  Users,
  Mail,
  History,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavSubItem {
  name: string;
  href: string;
}

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  subItems?: NavSubItem[];
}

export const GROUP_NAV_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  {
    name: "Companies & Tenants",
    href: "/companies",
    icon: Building2,
    subItems: [
      { name: "All Companies", href: "/companies" },
      { name: "Launch Company SSO", href: "/dashboard#launcher" },
    ],
  },
  {
    name: "Access Governance",
    href: "/users",
    icon: Users,
    subItems: [
      { name: "Global Users", href: "/users" },
      { name: "Dynamic Roles", href: "/roles" },
    ],
  },
  { name: "Group SMTP", href: "/smtp", icon: Mail },
  { name: "Audit Logs", href: "/audit-logs", icon: History },
  { name: "Settings", href: "/settings", icon: Settings },
];
