"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  Plus,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { DataTable } from "@/common/components/DataTable";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { KpiCard } from "@/common/components/KpiCard";
import { RowActions } from "@/common/components/RowActions";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Tabs } from "@/common/components/Tabs";
import { UserAvatar } from "@/common/components/UserAvatar";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useModulePermission, useTenantStore } from "@/store/useTenantStore";
import { OrderConfirmModal } from "./components/OrderConfirmModal";
import { ManualOrderModal } from "./components/ManualOrderModal";
import { StorefrontCatalogTab } from "./components/StorefrontCatalogTab";
import {
  DELIVERY_TARGET_META,
  type EcommerceSummaryData,
  type PublicOrderRow,
  type StorefrontServiceRow,
  type WebsiteEnquiryRow,
} from "./types";

const PUBLIC_ENDPOINTS: Array<{ method: "GET" | "POST"; path: string; desc: string }> = [
  { method: "GET", path: "/api/v1/public/overview", desc: "Company metadata, live stats & payment modes" },
  { method: "GET", path: "/api/v1/public/categories", desc: "Active service categories with counts" },
  { method: "GET", path: "/api/v1/public/services", desc: "Published services catalog (filter, sort, paginate)" },
  { method: "GET", path: "/api/v1/public/services/:slugOrId", desc: "Full service landing page with plans & GST" },
  { method: "GET", path: "/api/v1/public/services/:slugOrId/deliverables", desc: "Plan deliverables & feature comparison" },
  { method: "GET", path: "/api/v1/public/services/:slugOrId/payment-methods", desc: "GST/HSN, multi-cycle discounts & 50/50 split" },
  { method: "GET", path: "/api/v1/public/branches", desc: "Public office & branch directory" },
  { method: "GET", path: "/api/v1/public/team", desc: "Sanitized specialists directory (zero PII)" },
  { method: "GET", path: "/api/v1/public/portfolio", desc: "Completed projects showcase" },
  { method: "GET", path: "/api/v1/public/announcements", desc: "Public company announcements" },
  { method: "GET", path: "/api/v1/public/certificates/verify/:certificateNumber", desc: "Client certificate verification" },
  { method: "POST", path: "/api/v1/public/enquiries", desc: "Website quote/contact form → CRM Lead" },
  { method: "POST", path: "/api/v1/public/checkout/quote-preview", desc: "Live cart CGST/SGST/IGST & discount preview" },
  { method: "POST", path: "/api/v1/public/checkout/orders", desc: "Create public order ORD-... (+ Razorpay Order)" },
  { method: "POST", path: "/api/v1/public/checkout/submit-payment-proof", desc: "Upload UPI/bank UTR & proof screenshot" },
  { method: "POST", path: "/api/v1/public/checkout/verify", desc: "Verify Razorpay signature → queues Admin fulfillment" },
  { method: "GET", path: "/api/v1/public/checkout/orders/:orderNo?token=...", desc: "Public order & provisioned status lookup" },
];

export function EcommerceHubIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const perm = useModulePermission("ECOMMERCE");
  const { activeBranchId } = useTenantStore();

  const [tab, setTab] = useState("orders");
  const [confirmOrder, setConfirmOrder] = useState<PublicOrderRow | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [apiPreview, setApiPreview] = useState<string>("");

  const { data: summary } = useQuery({
    queryKey: ["erp-ecommerce-summary", activeBranchId],
    queryFn: async () => (await apiClient.get<EcommerceSummaryData>("/api/ecommerce/summary")).data,
  });

  const ordersTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const catalogTbl = useServerTableState({ defaultLimit: 12 });
  const enqTbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "createdAt" });
  const { data: ordersRes, isLoading: loadingOrders, isFetching: fetchingOrders, refetch: refetchOrders } = usePaginatedApi<PublicOrderRow>(["erp-ecommerce-orders", activeBranchId], "/api/ecommerce/orders", ordersTbl.queryParams);
  const { data: catalogRes, isFetching: fetchingCatalog } = usePaginatedApi<StorefrontServiceRow>(["erp-ecommerce-catalog"], "/api/ecommerce/catalog", catalogTbl.queryParams);
  const { data: enqRes, isLoading: loadingEnquiries, isFetching: fetchingEnq } = usePaginatedApi<WebsiteEnquiryRow>(["erp-ecommerce-enquiries", activeBranchId], "/api/ecommerce/enquiries", enqTbl.queryParams, { enabled: tab === "enquiries" });
  const orders = ordersRes?.items ?? [];
  const catalog = catalogRes?.items ?? [];
  const enquiries = enqRes?.items ?? [];

  const cancelMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/ecommerce/orders/${id}/cancel`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-orders"] });
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-summary"] });
      toast.success("Order cancelled");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Cancel failed"),
  });

  const orderColumns = useMemo<ColumnDef<PublicOrderRow>[]>(
    () => [
      {
        accessorKey: "orderNo",
        header: "Order & Buyer",
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="min-w-[190px]">
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-extrabold text-primary">{o.orderNo}</span>
                <Badge tone={o.billingType === "GST" ? "blue" : "slate"}>{o.billingType}</Badge>
              </div>
              <p className="font-bold text-foreground">{o.companyName || o.customerName}</p>
              <p className="text-[10.5px] text-muted-foreground font-mono">{o.phone} • {o.email}</p>
            </div>
          );
        },
      },
      {
        id: "items",
        header: "Purchased Service(s) & Target",
        cell: ({ row }) => {
          const items = row.original.itemsJson ?? [];
          return (
            <div className="space-y-1 min-w-[200px]">
              {items.map((it, idx) => {
                const meta = DELIVERY_TARGET_META[it.deliveryTarget] ?? DELIVERY_TARGET_META.PROJECT;
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-1">
                    <span className="font-semibold text-foreground">{it.serviceName}</span>
                    {it.quantity > 1 && <span className="font-mono text-[10px] text-muted-foreground">×{it.quantity}</span>}
                    <Badge tone={meta.tone}>{meta.shortLabel}</Badge>
                  </div>
                );
              })}
            </div>
          );
        },
      },
      {
        id: "payment",
        header: "Payment & Proof",
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="font-mono text-[11px] space-y-0.5">
              <p className="font-extrabold text-foreground">
                ₹{Number(o.grandTotal).toLocaleString("en-IN")}
                {o.paymentOption === "SPLIT_50_50" && (
                  <span className="text-[10px] font-normal text-purple-600 ml-1">(50% Adv: ₹{Number(o.payableNowAmount).toLocaleString("en-IN")})</span>
                )}
              </p>
              <p className="text-[10.5px] text-muted-foreground">
                {o.paymentMode || o.gateway}{o.paymentReference ? ` • ${o.paymentReference}` : ""}
              </p>
              {o.paymentProofUrl && (
                <a href={resolveUploadUrl(o.paymentProofUrl)} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5 text-[10px]">
                  Proof Image <ExternalLink size={9} />
                </a>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status & Circle",
        cell: ({ row }) => {
          const o = row.original;
          const artifacts = o.fulfillmentSummaryJson ?? [];
          return (
            <div className="space-y-1">
              <StatusBadge status={o.status} />
              {o.status === "CONFIRMED_FULFILLED" && artifacts.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {artifacts.map((a) => (
                    <Link key={a.id} href={a.href} className="px-1.5 py-0.5 rounded-sm bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[9.5px] font-bold hover:underline">
                      {a.code}
                    </Link>
                  ))}
                </div>
              )}
              {o.verifiedBy && <UserAvatar name={o.verifiedBy.fullName} avatarUrl={o.verifiedBy.avatarUrl} size="xs" />}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const o = row.original;
          const canConfirm = perm.canEdit && ["PENDING_PAYMENT", "PAYMENT_SUBMITTED", "PAID_PENDING_FULFILLMENT"].includes(o.status);
          return (
            <div className="flex items-center justify-end gap-1.5">
              {canConfirm && (
                <Button size="sm" variant="success" className="h-7 px-2.5 text-[11px]" onClick={() => setConfirmOrder(o)}>
                  <ShieldCheck size={12} /> Verify &amp; Confirm
                </Button>
              )}
              <RowActions
                extraActions={[
                  {
                    label: o.status === "CONFIRMED_FULFILLED" ? "View Complete Circle" : "Inspect & Verify",
                    icon: <Eye size={13} className="text-primary" />,
                    onClick: () => setConfirmOrder(o),
                  },
                  ...(o.invoiceId
                    ? [{ label: "Open Invoice", icon: <ExternalLink size={13} className="text-indigo-600" />, onClick: () => window.open(`/invoices/${o.invoiceId}`, "_self") }]
                    : []),
                  ...(perm.canDelete && o.status !== "CONFIRMED_FULFILLED" && o.status !== "CANCELLED"
                    ? [
                        {
                          label: "Cancel Order",
                          icon: <Ban size={13} className="text-danger" />,
                          onClick: async () => {
                            const ok = await confirm({ title: `Cancel order ${o.orderNo}?`, message: "Order will be marked cancelled and cannot be fulfilled.", confirmLabel: "Cancel Order" });
                            if (ok) cancelMut.mutate(o.id);
                          },
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          );
        },
      },
    ],
    [cancelMut, confirm, perm.canDelete, perm.canEdit]
  );

  const enquiryColumns = useMemo<ColumnDef<WebsiteEnquiryRow>[]>(
    () => [
      {
        accessorKey: "leadCode",
        header: "Lead & Prospect",
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-foreground">{row.original.businessName}</p>
            <p className="text-[10.5px] font-mono text-muted-foreground">{row.original.leadCode} • {row.original.primaryContact} • {row.original.phone}</p>
          </div>
        ),
      },
      {
        id: "cat",
        header: "Interest & Note",
        cell: ({ row }) => (
          <div className="max-w-[260px]">
            <Badge tone="blue">{row.original.interestedCat?.name || "General Enquiry"}</Badge>
            {row.original.reminderNotes && <p className="text-[11px] text-muted-foreground truncate mt-0.5">{row.original.reminderNotes}</p>}
          </div>
        ),
      },
      { accessorKey: "status", header: "Stage", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { id: "assignee", header: "Assigned To", cell: ({ row }) => <UserAvatar name={row.original.assignedTo?.fullName} avatarUrl={row.original.assignedTo?.avatarUrl} size="xs" /> },
      { accessorKey: "createdAt", header: "Received", cell: ({ row }) => <span className="font-mono text-[11px]">{String(row.original.createdAt).slice(0, 10)}</span> },
      {
        id: "go",
        header: () => <span className="ml-auto">Pipeline</span>,
        cell: () => (
          <div className="flex justify-end">
            <Link href="/leads"><Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]">Open CRM</Button></Link>
          </div>
        ),
      },
    ],
    []
  );

  const testPublicOverview = async () => {
    try {
      const base = (process.env.NEXT_PUBLIC_ERP_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5002").replace(/\/+$/, "");
      const res = await fetch(`${base}/api/v1/public/overview`);
      const json = await res.json();
      setApiPreview(JSON.stringify(json, null, 2));
      toast.success("Public API /api/v1/public/overview responded 200 OK!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Public API test failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <ShoppingBag size={18} className="text-primary" /> E-Commerce &amp; Public Storefront Command Center
          </h1>
          <p className="text-xs text-muted-foreground">
            Verify public storefront payments, confirm orders to auto-provision Projects, Digital Marketing, Retainers &amp; Legal Services, and control public catalog listings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {perm.canCreate && (
            <Button size="sm" onClick={() => setManualOpen(true)}>
              <Plus size={14} /> Log / Test Store Order
            </Button>
          )}
        </div>
      </div>

      {/* 4 Colorful 3D KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard
          icon={Clock}
          colorClass="bg-gradient-to-br from-amber-500 to-orange-600"
          value={summary?.awaitingVerification ?? 0}
          label="Awaiting Payment Verification"
          badgeText={`${summary?.pendingPayment ?? 0} Pending Checkout`}
          badgeTone={(summary?.awaitingVerification ?? 0) > 0 ? "rose" : "emerald"}
        />
        <KpiCard
          icon={TrendingUp}
          colorClass="bg-gradient-to-br from-emerald-500 to-teal-600"
          value={`₹${(summary?.confirmedRevenue ?? 0).toLocaleString("en-IN")}`}
          label="Confirmed E-Commerce Revenue"
          badgeText={`${summary?.confirmedOrders ?? 0} Fulfilled Orders`}
          badgeTone="emerald"
        />
        <KpiCard
          icon={Layers}
          colorClass="bg-gradient-to-br from-violet-500 to-purple-600"
          value={summary?.provisionedDeliveriesCount ?? 0}
          label="Auto-Provisioned Deliveries"
          badgeText="Projects + DM + AMC + Legal"
          badgeTone="purple"
        />
        <KpiCard
          icon={Globe}
          colorClass="bg-gradient-to-br from-blue-500 to-indigo-600"
          value={`${summary?.publishedServices ?? 0} / ${summary?.totalServices ?? 0}`}
          label="Published Storefront Services"
          badgeText={`${summary?.websiteEnquiries ?? 0} Web Enquiries`}
          badgeTone="blue"
        />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "orders", label: `Orders & Verification (${ordersRes?.meta.total ?? orders.length})` },
          { id: "catalog", label: `Storefront Catalog & Routing (${catalogRes?.meta.total ?? catalog.length})` },
          { id: "enquiries", label: `Website Enquiries (${enqRes?.meta.total ?? summary?.websiteEnquiries ?? 0})` },
          { id: "api", label: "Public APIs & Gateway" },
        ]}
      />

      {tab === "orders" && (
        <DataTable
          columns={orderColumns}
          data={orders}
          isLoading={loadingOrders}
          serverPagination={ordersTbl.bindServerPagination(ordersRes?.meta, fetchingOrders)}
          onRefresh={() => void refetchOrders()}
          dateFieldKey="createdAt"
          exportFilename="ecommerce-orders.csv"
          quickFilters={[
            {
              id: "status",
              label: "Order Statuses",
              options: [
                { value: "PAYMENT_SUBMITTED", label: "Payment Submitted (Verify)" },
                { value: "PAID_PENDING_FULFILLMENT", label: "Gateway Paid (Confirm)" },
                { value: "PENDING_PAYMENT", label: "Pending Payment" },
                { value: "CONFIRMED_FULFILLED", label: "Confirmed & Fulfilled" },
                { value: "REJECTED", label: "Rejected" },
                { value: "CANCELLED", label: "Cancelled" },
              ],
            },
          ]}
          searchPlaceholder="Search order no (ORD-...), UTR, phone, buyer, service..."
        />
      )}

      {tab === "catalog" && (
        <div className="space-y-3">
          <StorefrontCatalogTab services={catalog} canEdit={perm.canEdit} />
          <PaginationBar page={catalogTbl.page} limit={catalogTbl.limit} total={catalogRes?.meta.total ?? catalog.length} totalPages={catalogRes?.meta.totalPages} isFetching={fetchingCatalog} onPageChange={catalogTbl.setPage} onLimitChange={catalogTbl.setLimit} pageSizeOptions={[6, 12, 24, 50]} />
        </div>
      )}

      {tab === "enquiries" && (
        <DataTable
          columns={enquiryColumns}
          data={enquiries}
          isLoading={loadingEnquiries}
          serverPagination={enqTbl.bindServerPagination(enqRes?.meta, fetchingEnq)}
          dateFieldKey="createdAt"
          exportFilename="website-enquiries.csv"
          searchPlaceholder="Search lead code, name, phone, email..."
        />
      )}

      {tab === "api" && (
        <div className="space-y-4 text-xs">
          <div className="card-3d p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold text-sm">Public E-Commerce Gateway &amp; Verification Policy</h3>
                <Badge tone={summary?.gatewayStatus.razorpayConfigured ? "emerald" : "amber"}>
                  {summary?.gatewayStatus.razorpayConfigured ? "Razorpay Live Configured" : "Manual UPI / Proof Mode"}
                </Badge>
                <Badge tone="blue">
                  {summary?.gatewayStatus.autoFulfillEnabled ? "Auto-Fulfill ON" : "Admin Verification Required (Recommended)"}
                </Badge>
              </div>
              <p className="text-muted-foreground">
                Consume these unauthenticated endpoints from <code className="font-mono text-primary">https://saampark.com</code> (CORS open, no credentials header). Every verified order enters the Verification Queue above and provisions Projects, DM Subscriptions, Retainers, and Legal Services upon confirmation.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void testPublicOverview()}>
              <CheckCircle2 size={13} className="text-emerald-600" /> Test Live Public API
            </Button>
          </div>

          {apiPreview && (
            <pre className="p-3 rounded-sm border border-border bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-64">
              {apiPreview}
            </pre>
          )}

          <div className="card-3d overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted border-b border-border">
                <tr><th className="p-2.5 text-left">Method</th><th className="p-2.5 text-left">Public Endpoint</th><th className="p-2.5 text-left">Purpose</th><th className="p-2.5 text-right">Copy</th></tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {PUBLIC_ENDPOINTS.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td className="p-2.5"><Badge tone={ep.method === "GET" ? "blue" : "emerald"}>{ep.method}</Badge></td>
                    <td className="p-2.5 font-mono font-bold text-primary">{ep.path}</td>
                    <td className="p-2.5 text-muted-foreground">{ep.desc}</td>
                    <td className="p-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2"
                        onClick={() => {
                          const base = (process.env.NEXT_PUBLIC_ERP_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5002").replace(/\/+$/, "");
                          void navigator.clipboard.writeText(`${base}${ep.path}`);
                          toast.success("Endpoint URL copied");
                        }}
                      >
                        <Copy size={11} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <OrderConfirmModal order={confirmOrder} onClose={() => setConfirmOrder(null)} />
      <ManualOrderModal visible={manualOpen} services={catalog} onClose={() => setManualOpen(false)} />
    </div>
  );
}
