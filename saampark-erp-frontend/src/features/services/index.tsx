"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckSquare, FolderTree, Layers, Package, Plus } from "lucide-react";
import { DataTable } from "@/common/components/DataTable";
import { KpiCard } from "@/common/components/KpiCard";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import {
  useDeliverableTasks,
  usePaginatedDeliverableTasks,
  usePaginatedServiceCategories,
  usePaginatedServicesList,
  useServiceCategories,
  useServicesList,
  type DeliverableTask,
  type ServiceCat,
  type ServiceItem,
  type ServicePlanItem,
} from "./hooks/useServices";
import { ServiceCatalogModals } from "./components/ServiceCatalogModals";

interface FlatPlanRow extends ServicePlanItem {
  serviceId: string;
  serviceName: string;
  serviceCode: string;
  categoryName: string;
}

export function ServicesIndex() {
  const [tab, setTab] = useState("services");
  const [modal, setModal] = useState<"category" | "service" | "task" | "plan" | "discount" | null>(null);

  const srvTbl = useServerTableState({ defaultLimit: 15 });
  const taskTbl = useServerTableState({ defaultLimit: 15 });
  const catTbl = useServerTableState({ defaultLimit: 15 });
  const { data: categories = [] } = useServiceCategories();
  const { data: services = [] } = useServicesList();
  const { data: tasks = [] } = useDeliverableTasks();
  const { data: srvRes, isLoading: loadingServices, isFetching: fetchingSrv } = usePaginatedServicesList(srvTbl.queryParams);
  const { data: taskRes, isLoading: loadingTasks, isFetching: fetchingTasks } = usePaginatedDeliverableTasks(taskTbl.queryParams);
  const { data: catRes, isLoading: loadingCats, isFetching: fetchingCats } = usePaginatedServiceCategories(catTbl.queryParams);

  const flatPlans = useMemo<FlatPlanRow[]>(
    () =>
      services.flatMap((s) =>
        s.plans.map((p) => ({
          ...p,
          serviceId: s.id,
          serviceName: s.name,
          serviceCode: s.code,
          categoryName: s.category.name,
        }))
      ),
    [services]
  );

  const serviceColumns = useMemo<ColumnDef<ServiceItem>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Service",
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-foreground">{row.original.name}</p>
            <p className="text-[11px] font-mono text-muted-foreground">{row.original.code}</p>
          </div>
        ),
      },
      {
        id: "category",
        header: "Category",
        cell: ({ row }) => <Badge tone="purple">{row.original.category.name}</Badge>,
      },
      {
        accessorKey: "serviceType",
        header: "Billing Model",
        cell: ({ row }) => (
          <Badge tone={row.original.serviceType === "SUBSCRIPTION" ? "blue" : row.original.serviceType === "ONE_TIME" ? "emerald" : "amber"}>
            {row.original.serviceType.replaceAll("_", " ")}
          </Badge>
        ),
      },
      {
        id: "tax",
        header: "HSN / GST",
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {row.original.hsnSacCode || "—"} • <strong>{Number(row.original.gstRate)}%</strong>
          </span>
        ),
      },
      {
        id: "plans",
        header: "Configured Plans",
        cell: ({ row }) =>
          row.original.plans.length === 0 ? (
            <span className="text-muted-foreground text-[11px]">No plans yet</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {row.original.plans.map((p) => (
                <Badge key={p.id} tone="emerald">
                  {p.name} (₹{Number(p.basePrice).toLocaleString("en-IN")})
                </Badge>
              ))}
            </div>
          ),
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: () => (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => setModal("plan")}>
              <Plus size={12} /> Add Plan
            </Button>
          </div>
        ),
      },
    ],
    []
  );

  const planColumns = useMemo<ColumnDef<FlatPlanRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Plan Name",
        cell: ({ row }) => (
          <div>
            <p className="font-bold text-foreground">{row.original.name}</p>
            <p className="text-[11px] text-muted-foreground">{row.original.serviceName} ({row.original.serviceCode})</p>
          </div>
        ),
      },
      {
        accessorKey: "categoryName",
        header: "Category",
        cell: ({ row }) => <Badge tone="purple">{row.original.categoryName}</Badge>,
      },
      {
        id: "cycle",
        header: "Cycle & Duration",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold">
            {row.original.billingCycle} × {row.original.defaultDurationCount}
          </span>
        ),
      },
      {
        accessorKey: "basePrice",
        header: "Price & Setup",
        cell: ({ row }) => (
          <div>
            <p className="font-mono font-extrabold text-primary">₹{Number(row.original.basePrice).toLocaleString("en-IN")}</p>
            {Number(row.original.setupFee || 0) > 0 && (
              <p className="text-[10.5px] text-muted-foreground">+ ₹{Number(row.original.setupFee).toLocaleString("en-IN")} setup</p>
            )}
          </div>
        ),
      },
      {
        id: "deliverables",
        header: "Deliverables Included",
        cell: ({ row }) =>
          row.original.deliverableTemplates && row.original.deliverableTemplates.length > 0 ? (
            <div className="flex flex-wrap gap-1 max-w-md">
              {row.original.deliverableTemplates.map((d) => (
                <Badge key={d.id} tone="emerald">
                  {d.targetCount} {d.unitLabel} — {d.customTitle || d.taskMaster.name}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-muted-foreground text-[11px]">—</span>
          ),
      },
      {
        id: "discounts",
        header: "Duration Slabs",
        cell: ({ row }) =>
          row.original.discountRules && row.original.discountRules.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {row.original.discountRules.map((dr) => (
                <Badge key={dr.id} tone="amber">
                  {dr.minCycles}+ cyc: {Number(dr.discountValue)}{dr.discountType === "PERCENTAGE" ? "%" : "₹"}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-muted-foreground text-[11px]">None</span>
          ),
      },
    ],
    []
  );

  const taskColumns = useMemo<ColumnDef<DeliverableTask>[]>(
    () => [
      { accessorKey: "code", header: "Task Code", cell: ({ row }) => <span className="font-mono font-bold text-primary">{row.original.code}</span> },
      { accessorKey: "name", header: "Deliverable Task Name", cell: ({ row }) => <span className="font-bold text-foreground">{row.original.name}</span> },
      { accessorKey: "defaultUnitLabel", header: "Default Unit", cell: ({ row }) => <Badge tone="blue">{row.original.defaultUnitLabel}</Badge> },
      {
        accessorKey: "requiresProofUrl",
        header: "Proof Policy",
        cell: ({ row }) => <Badge tone={row.original.requiresProofUrl ? "emerald" : "slate"}>{row.original.requiresProofUrl ? "Proof URL Required" : "Optional"}</Badge>,
      },
      {
        accessorKey: "defaultEstimatedMinutes",
        header: "Est. Effort",
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.defaultEstimatedMinutes ? `${row.original.defaultEstimatedMinutes} mins` : "—"}</span>,
      },
    ],
    []
  );

  const categoryColumns = useMemo<ColumnDef<ServiceCat>[]>(
    () => [
      { accessorKey: "sortOrder", header: "#", cell: ({ row }) => <span className="font-mono text-muted-foreground">{row.original.sortOrder}</span> },
      { accessorKey: "name", header: "Category Name", cell: ({ row }) => <span className="font-bold text-foreground">{row.original.name}</span> },
      { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.slug}</span> },
      {
        id: "count",
        header: "Services Linked",
        cell: ({ row }) => <Badge tone="purple">{row.original._count?.services ?? 0} Services</Badge>,
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Layers size={18} className="text-primary" /> Service Catalog, Plans &amp; Dynamic Tasks
          </h1>
          <p className="text-xs text-muted-foreground">
            Manage services, tiered pricing plans, duration discount slabs &amp; dynamic deliverable task masters in standard table views.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setModal("category")}><Plus size={13} /> Category</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("task")}><Plus size={13} /> Task Master</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("discount")}><Plus size={13} /> Discount Slab</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("plan")}><Plus size={13} /> Plan</Button>
          <Button size="sm" onClick={() => setModal("service")}><Plus size={13} /> New Service</Button>
        </div>
      </div>

      {/* Top Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiCard icon={Layers} colorClass="bg-gradient-to-br from-blue-500 to-indigo-600" value={services.length} label="Active Services" badgeText="Master Catalog" badgeTone="blue" />
        <KpiCard icon={Package} colorClass="bg-gradient-to-br from-emerald-500 to-teal-600" value={flatPlans.length} label="Pricing Plans" badgeText="Multi-Cycle & Slabs" badgeTone="emerald" />
        <KpiCard icon={CheckSquare} colorClass="bg-gradient-to-br from-violet-500 to-purple-600" value={tasks.length} label="Deliverable Tasks" badgeText="DM & Retainers" badgeTone="purple" />
        <KpiCard icon={FolderTree} colorClass="bg-gradient-to-br from-amber-500 to-orange-600" value={categories.length} label="Service Categories" badgeText="Core + Legal" badgeTone="amber" />
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "services", label: `Services Master (${services.length})` },
          { id: "plans", label: `Pricing Plans (${flatPlans.length})` },
          { id: "tasks", label: `Deliverable Tasks (${tasks.length})` },
          { id: "categories", label: `Categories (${categories.length})` },
        ]}
      />

      {tab === "services" && (
        <DataTable columns={serviceColumns} data={srvRes?.items ?? []} isLoading={loadingServices} serverPagination={srvTbl.bindServerPagination(srvRes?.meta, fetchingSrv)} searchPlaceholder="Search service name, code, HSN..." />
      )}
      {tab === "plans" && (
        <DataTable columns={planColumns} data={flatPlans} isLoading={loadingServices} searchPlaceholder="Search plan name, service, deliverables..." />
      )}
      {tab === "tasks" && (
        <DataTable columns={taskColumns} data={taskRes?.items ?? []} isLoading={loadingTasks} serverPagination={taskTbl.bindServerPagination(taskRes?.meta, fetchingTasks)} searchPlaceholder="Search deliverable task code, name, unit..." />
      )}
      {tab === "categories" && (
        <DataTable columns={categoryColumns} data={catRes?.items ?? []} isLoading={loadingCats} serverPagination={catTbl.bindServerPagination(catRes?.meta, fetchingCats)} searchPlaceholder="Search categories..." />
      )}

      <ServiceCatalogModals modal={modal} onClose={() => setModal(null)} categories={categories} services={services} tasks={tasks} />
    </div>
  );
}
