"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import {
  useCreateDeliverableTask,
  useCreateDiscountSlab,
  useCreatePlan,
  useCreateService,
  useCreateServiceCategory,
  type DeliverableTask,
  type ServiceCat,
  type ServiceItem,
} from "../hooks/useServices";

export function ServiceCatalogModals({
  modal,
  onClose,
  categories,
  services,
  tasks,
}: {
  modal: "category" | "service" | "task" | "plan" | "discount" | null;
  onClose: () => void;
  categories: ServiceCat[];
  services: ServiceItem[];
  tasks: DeliverableTask[];
}) {
  const createCat = useCreateServiceCategory();
  const createSrv = useCreateService();
  const createTask = useCreateDeliverableTask();
  const createPlan = useCreatePlan();
  const createDisc = useCreateDiscountSlab();

  const [catName, setCatName] = React.useState("");
  const [srvCatId, setSrvCatId] = React.useState("");
  const [srvName, setSrvName] = React.useState("");
  const [srvCode, setSrvCode] = React.useState("");
  const [srvType, setSrvType] = React.useState("SUBSCRIPTION");
  const [srvHsn, setSrvHsn] = React.useState("998314");
  const [srvGst, setSrvGst] = React.useState(18);

  const [taskCode, setTaskCode] = React.useState("");
  const [taskName, setTaskName] = React.useState("");
  const [taskUnit, setTaskUnit] = React.useState("Nos");

  const [planServiceId, setPlanServiceId] = React.useState("");
  const [planName, setPlanName] = React.useState("");
  const [planCycle, setPlanCycle] = React.useState("MONTHLY");
  const [planDuration, setPlanDuration] = React.useState(12);
  const [planPrice, setPlanPrice] = React.useState(2999);
  const [planSetup, setPlanSetup] = React.useState(0);
  const [planTasks, setPlanTasks] = React.useState<Array<{ taskMasterId: string; targetCount: number; unitLabel: string }>>([]);

  const [discPlanId, setDiscPlanId] = React.useState("");
  const [discMin, setDiscMin] = React.useState(12);
  const [discType, setDiscType] = React.useState("PERCENTAGE");
  const [discVal, setDiscVal] = React.useState(10);
  const [discLabel, setDiscLabel] = React.useState("Annual Saver");

  const catOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  const srvOptions = services.map((s) => ({ value: s.id, label: s.name, badge: s.code }));
  const taskOptions = tasks.map((t) => ({ value: t.id, label: t.name, badge: t.code, subtitle: `Unit: ${t.defaultUnitLabel}` }));
  const allPlans = services.flatMap((s) => s.plans.map((p) => ({ value: p.id, label: `${s.name} — ${p.name}`, badge: `₹${Number(p.basePrice)}` })));

  const save = async () => {
    try {
      if (modal === "category") {
        await createCat.mutateAsync({ name: catName });
        toast.success("Service category created");
        setCatName("");
      } else if (modal === "service") {
        await createSrv.mutateAsync({ categoryId: srvCatId, name: srvName, code: srvCode, serviceType: srvType, hsnSacCode: srvHsn, gstRate: srvGst });
        toast.success("Service created");
      } else if (modal === "task") {
        await createTask.mutateAsync({ categoryId: srvCatId || null, code: taskCode, name: taskName, defaultUnitLabel: taskUnit, requiresProofUrl: true });
        toast.success("Deliverable task master created");
      } else if (modal === "plan") {
        if (!planServiceId) return toast.error("Select a service");
        await createPlan.mutateAsync({
          serviceId: planServiceId,
          body: {
            name: planName,
            billingCycle: planCycle,
            defaultDurationCount: planDuration,
            basePrice: planPrice,
            setupFee: planSetup,
            deliverableTemplates: planTasks.filter((t) => t.taskMasterId).map((t) => ({ ...t, frequency: "PER_CYCLE" })),
          },
        });
        toast.success("Service plan created");
      } else if (modal === "discount") {
        await createDisc.mutateAsync({ planId: discPlanId || null, minCycles: discMin, discountType: discType, discountValue: discVal, label: discLabel });
        toast.success("Duration discount slab added");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    }
  };

  if (!modal) return null;

  return (
    <AppPopup
      visible={Boolean(modal)}
      onClose={onClose}
      title={
        modal === "category" ? "New Service Category"
          : modal === "service" ? "New Service Master"
            : modal === "task" ? "New Dynamic Deliverable Task"
              : modal === "plan" ? "New Service Plan & Deliverables"
                : "New Duration Discount Slab"
      }
      size={modal === "plan" ? "lg" : "md"}
      footer={
        <>
          <Button onClick={save}>Save</Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      {modal === "category" && (
        <div className="space-y-3">
          <div><Label required>Category Name</Label><Input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="e.g. AI Automation Services" /></div>
        </div>
      )}

      {modal === "service" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label required>Category</Label><SearchableSelect options={catOptions} value={srvCatId} onChange={setSrvCatId} placeholder="Search category..." /></div>
          <div><Label required>Service Name</Label><Input value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="Custom ERP Build" /></div>
          <div><Label required>Service Code</Label><Input value={srvCode} onChange={(e) => setSrvCode(e.target.value)} placeholder="SRV-ERP-01" /></div>
          <div>
            <Label>Service Type</Label>
            <SearchableSelect isClearable={false} value={srvType} onChange={setSrvType} options={[{ value: "SUBSCRIPTION", label: "Subscription" }, { value: "ONE_TIME", label: "One-Time" }, { value: "HYBRID", label: "Hybrid" }]} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>HSN/SAC</Label><Input value={srvHsn} onChange={(e) => setSrvHsn(e.target.value)} /></div>
            <div><Label>GST %</Label><Input type="number" value={srvGst} onChange={(e) => setSrvGst(Number(e.target.value))} /></div>
          </div>
        </div>
      )}

      {modal === "task" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label>Category (Optional)</Label><SearchableSelect options={catOptions} value={srvCatId} onChange={setSrvCatId} placeholder="Select category..." /></div>
          <div><Label required>Task Code</Label><Input value={taskCode} onChange={(e) => setTaskCode(e.target.value)} placeholder="DM-PR-PRESS" /></div>
          <div><Label required>Unit Label</Label><Input value={taskUnit} onChange={(e) => setTaskUnit(e.target.value)} placeholder="Reels / Posts / Blogs" /></div>
          <div className="sm:col-span-2"><Label required>Task Name</Label><Input value={taskName} onChange={(e) => setTaskName(e.target.value)} placeholder="Digital PR Article" /></div>
        </div>
      )}

      {modal === "plan" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2"><Label required>Service</Label><SearchableSelect options={srvOptions} value={planServiceId} onChange={setPlanServiceId} placeholder="Search service..." /></div>
            <div><Label required>Plan Name</Label><Input value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Growth 2999" /></div>
            <div>
              <Label>Billing Cycle</Label>
              <SearchableSelect isClearable={false} value={planCycle} onChange={setPlanCycle} options={[{ value: "MONTHLY", label: "Monthly" }, { value: "QUARTERLY", label: "Quarterly" }, { value: "YEARLY", label: "Yearly" }, { value: "ONE_TIME", label: "One-Time" }]} />
            </div>
            <div><Label>Default Cycles</Label><Input type="number" value={planDuration} onChange={(e) => setPlanDuration(Number(e.target.value))} /></div>
            <div><Label>Base Price (₹)</Label><Input type="number" value={planPrice} onChange={(e) => setPlanPrice(Number(e.target.value))} /></div>
            <div><Label>Setup Fee (₹)</Label><Input type="number" value={planSetup} onChange={(e) => setPlanSetup(Number(e.target.value))} /></div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border">
            <div className="flex items-center justify-between">
              <Label>Monthly Deliverable Tasks (Unlimited)</Label>
              <Button size="sm" variant="secondary" onClick={() => setPlanTasks((p) => [...p, { taskMasterId: "", targetCount: 5, unitLabel: "Nos" }])}>
                <Plus size={12} /> Add Deliverable
              </Button>
            </div>
            {planTasks.map((pt, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_90px_100px_36px] gap-2 items-center">
                <SearchableSelect
                  options={taskOptions}
                  value={pt.taskMasterId}
                  onChange={(val) => {
                    const t = tasks.find((x) => x.id === val);
                    setPlanTasks((prev) => prev.map((r, i) => (i === idx ? { ...r, taskMasterId: val, unitLabel: t?.defaultUnitLabel || r.unitLabel } : r)));
                  }}
                  placeholder="Pick task..."
                />
                <Input type="number" min={1} value={pt.targetCount} onChange={(e) => setPlanTasks((p) => p.map((r, i) => (i === idx ? { ...r, targetCount: Number(e.target.value) } : r)))} />
                <Input value={pt.unitLabel} onChange={(e) => setPlanTasks((p) => p.map((r, i) => (i === idx ? { ...r, unitLabel: e.target.value } : r)))} />
                <Button variant="ghost" size="icon" className="text-danger" onClick={() => setPlanTasks((p) => p.filter((_, i) => i !== idx))}>
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {modal === "discount" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label>Target Plan (Blank = Global Slab)</Label><SearchableSelect options={allPlans} value={discPlanId} onChange={setDiscPlanId} placeholder="All plans..." /></div>
          <div><Label required>Min Cycles</Label><Input type="number" value={discMin} onChange={(e) => setDiscMin(Number(e.target.value))} /></div>
          <div><Label>Discount Type</Label><SearchableSelect isClearable={false} value={discType} onChange={setDiscType} options={[{ value: "PERCENTAGE", label: "Percentage (%)" }, { value: "FLAT", label: "Flat (₹)" }]} /></div>
          <div><Label required>Value</Label><Input type="number" value={discVal} onChange={(e) => setDiscVal(Number(e.target.value))} /></div>
          <div><Label>Label</Label><Input value={discLabel} onChange={(e) => setDiscLabel(e.target.value)} /></div>
        </div>
      )}
    </AppPopup>
  );
}
