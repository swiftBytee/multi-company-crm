"use client";

import * as React from "react";
import { Layers, Plus } from "lucide-react";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { useDeliverableTasks, useServiceCategories, useServicesList } from "./hooks/useServices";
import { ServiceCatalogModals } from "./components/ServiceCatalogModals";

export function ServicesIndex() {
  const [tab, setTab] = React.useState("services");
  const [modal, setModal] = React.useState<"category" | "service" | "task" | "plan" | "discount" | null>(null);
  const { data: categories = [] } = useServiceCategories();
  const { data: services = [] } = useServicesList();
  const { data: tasks = [] } = useDeliverableTasks();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Layers size={18} className="text-primary" /> Services, Plans &amp; Dynamic Tasks</h1>
          <p className="text-xs text-muted-foreground">8 core + Legal categories, unlimited DeliverableTaskMaster catalog, plans &amp; duration discount slabs.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setModal("category")}><Plus size={13} /> Category</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("task")}><Plus size={13} /> Task Master</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("discount")}><Plus size={13} /> Discount Slab</Button>
          <Button variant="secondary" size="sm" onClick={() => setModal("plan")}><Plus size={13} /> Plan</Button>
          <Button size="sm" onClick={() => setModal("service")}><Plus size={13} /> New Service</Button>
        </div>
      </div>

      <Tabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: "services", label: `Services & Plans (${services.length})` },
          { id: "tasks", label: `Dynamic Deliverable Tasks (${tasks.length})` },
          { id: "categories", label: `Categories (${categories.length})` },
        ]}
      />

      {tab === "services" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {services.map((s) => (
            <div key={s.id} className="card-3d p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-foreground">{s.name}</p>
                  <p className="text-[11px] text-muted-foreground">{s.category.name} • {s.code} • HSN {s.hsnSacCode || "—"} • GST {Number(s.gstRate)}%</p>
                </div>
                <Badge tone="blue">{s.serviceType}</Badge>
              </div>
              <div className="space-y-2">
                {s.plans.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No pricing plans added yet.</p>
                ) : (
                  s.plans.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-sm bg-muted/40 border border-border text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold">
                        <span>{p.name} ({p.billingCycle} × {p.defaultDurationCount})</span>
                        <span className="text-primary">₹{Number(p.basePrice).toLocaleString("en-IN")}</span>
                      </div>
                      {p.deliverableTemplates && p.deliverableTemplates.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {p.deliverableTemplates.map((d) => (
                            <Badge key={d.id} tone="emerald">
                              {d.targetCount} {d.unitLabel} — {d.customTitle || d.taskMaster.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "tasks" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tasks.map((t) => (
            <div key={t.id} className="card-3d p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-foreground">{t.name}</p>
                <p className="text-[11px] font-mono text-muted-foreground">{t.code} • Unit: {t.defaultUnitLabel}</p>
              </div>
              <Badge tone={t.requiresProofUrl ? "blue" : "slate"}>{t.requiresProofUrl ? "Proof Req" : "Optional"}</Badge>
            </div>
          ))}
        </div>
      )}

      {tab === "categories" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {categories.map((c) => (
            <div key={c.id} className="card-3d p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold">{c.name}</p>
                <p className="text-[11px] font-mono text-muted-foreground">{c.slug}</p>
              </div>
              <Badge tone="purple">{c._count?.services ?? 0} services</Badge>
            </div>
          ))}
        </div>
      )}

      <ServiceCatalogModals modal={modal} onClose={() => setModal(null)} categories={categories} services={services} tasks={tasks} />
    </div>
  );
}
