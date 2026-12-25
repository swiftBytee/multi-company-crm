"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Plus, Save, Send, Sparkles, SplitSquareHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { LoadOverlay } from "@/common/components/LoadOverlay";
import { SectionHeading } from "@/common/components/SectionHeading";
import { FormSearchableSelect } from "@/common/components/FormSearchableSelect";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";
import { SHORTCUTS } from "@/common/constants/shortcuts";
import { useKeyboardShortcuts } from "@/common/hooks/useKeyboardShortcuts";
import { useTenantStore } from "@/store/useTenantStore";
import { invoiceSchema, type InvoiceFormValues } from "../schemas/invoice.schema";
import { emptyInvoiceItem, INVOICE_SOURCE_TABS, makeInvoiceDefaults } from "../constants/invoiceFormDefaults";
import { useBillableSources, useCreateInvoice, useInvoiceById, useUpdateInvoice } from "../hooks/useInvoices";
import { InvoiceItemRow, type InvoiceServiceOpt } from "./InvoiceItemRow";

export interface InvoicePrefill {
  sourceType?: InvoiceFormValues["sourceType"];
  clientId?: string;
  projectId?: string;
  engagementId?: string;
  quotationId?: string;
  legalRecordId?: string;
}

const toNum = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const addDaysIso = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export function InvoiceForm({
  visible,
  editId,
  onClose,
  prefill,
}: {
  visible: boolean;
  editId?: string | null;
  onClose: () => void;
  prefill?: InvoicePrefill | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const activeBranchId = useTenantStore((s) => s.activeBranchId);
  const activeSubBranchId = useTenantStore((s) => s.activeSubBranchId);
  const createMut = useCreateInvoice();
  const updateMut = useUpdateInvoice();
  const isEditing = Boolean(editId);
  const { data: editDetail, isLoading: loadingEdit } = useInvoiceById(visible && editId ? editId : null);
  const appliedPrefillRef = useRef(false);
  const initializedOpenRef = useRef(false);
  const hydratedEditIdRef = useRef<string | null>(null);

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; branchCode: string; subBranches?: Array<{ id: string; name: string; subBranchCode: string }> }>>("/api/org/branches")).data,
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["settings-billing"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; profileName: string; stateCode: string }>>("/api/org/billing-profiles")).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", null],
    enabled: visible,
    queryFn: async () =>
      (await apiClient.get<Array<{ id: string; companyName: string; clientCode: string; state?: string | null; stateCode?: string | null }>>("/api/crm/clients", { all: "true" })).data,
  });
  const { data: users = [] } = useQuery({
    queryKey: ["rbac-users"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; email: string }>>("/api/rbac/users", { all: "true" })).data,
  });
  const { data: globalServices = [] } = useQuery({
    queryKey: ["erp-services"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<InvoiceServiceOpt[]>("/api/services", { all: "true" })).data,
  });
  const { data: globalTasks = [] } = useQuery({
    queryKey: ["srv-tasks"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; code: string; name: string; defaultUnitLabel: string }>>("/api/services/deliverable-tasks", { all: "true" })).data,
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["srv-categories"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; slug: string }>>("/api/services/categories", { all: "true" })).data,
  });
  const { data: units = [] } = useQuery({
    queryKey: ["org-units"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string; code: string }>>("/api/org/units")).data,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["rbac-teams"],
    enabled: visible,
    queryFn: async () => (await apiClient.get<Array<{ id: string; name: string }>>("/api/rbac/teams", { all: "true" })).data,
  });
  const [advSplitAmt, setAdvSplitAmt] = useState<string>("");
  const [remMonthsCount, setRemMonthsCount] = useState<string>("");
  const [instantMode, setInstantMode] = useState(false);
  const [showAssigneeBox, setShowAssigneeBox] = useState(false);
  const submitSendRef = useRef<boolean>(false);
  const [instantClient, setInstantClient] = useState({ companyName: "", primaryContact: "", phone: "", email: "", dateOfBirth: "", gstin: "", city: "", state: "West Bengal", stateCode: "19" });

  const { control, register, handleSubmit, reset, watch, setValue } = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: makeInvoiceDefaults(),
  });
  const { fields, append, remove, replace } = useFieldArray({ control, name: "items" });
  const {
    fields: splitFields,
    append: appendSplit,
    remove: removeSplit,
    replace: replaceSplits,
  } = useFieldArray({ control, name: "paymentSplits" });

  const sourceType = watch("sourceType");
  const billingType = watch("billingType");
  const profileId = watch("billingProfileId");
  const clientId = watch("clientId");
  const projectId = watch("projectId") || "";
  const engagementId = watch("engagementId") || "";
  const quotationId = watch("quotationId") || "";
  const legalRecordId = watch("legalRecordId") || "";
  const installmentIds = watch("installmentIds") || [];
  const isReferred = watch("isReferred");
  const referralBasis = watch("referralBasis");
  const referralType = watch("referralCommissionType");
  const referralRate = watch("referralCommissionRate");
  const discountType = watch("discountType");
  const discountValue = watch("discountValue");

  // Live reactive array subscriptions (no stale refs!)
  const watchedItems = useWatch({ control, name: "items" });
  const items = watchedItems ?? [];
  const watchedSplits = useWatch({ control, name: "paymentSplits" });
  const splits = watchedSplits ?? [];

  const { data: sources } = useBillableSources(visible ? clientId : null);

  useEffect(() => {
    if (!visible) {
      initializedOpenRef.current = false;
      appliedPrefillRef.current = false;
      hydratedEditIdRef.current = null;
      return;
    }
    if (isEditing) return;
    if (initializedOpenRef.current) return;
    initializedOpenRef.current = true;

    const base = makeInvoiceDefaults(activeBranchId || branches[0]?.id || "", profiles[0]?.id || "");
    reset({
      ...base,
      subBranchId: activeSubBranchId || "",
      ...(prefill?.sourceType ? { sourceType: prefill.sourceType } : {}),
      ...(prefill?.clientId ? { clientId: prefill.clientId } : {}),
      ...(prefill?.projectId ? { projectId: prefill.projectId } : {}),
      ...(prefill?.engagementId ? { engagementId: prefill.engagementId } : {}),
      ...(prefill?.quotationId ? { quotationId: prefill.quotationId } : {}),
      ...(prefill?.legalRecordId ? { legalRecordId: prefill.legalRecordId } : {}),
    });
  }, [visible, isEditing, activeBranchId, activeSubBranchId, branches, profiles, prefill, reset]);

  // Hydrate ALL invoice fields when opening in Full Edit Mode (only before payment!)
  useEffect(() => {
    if (!visible || !editId || !editDetail) return;
    if (hydratedEditIdRef.current === editDetail.id) return;
    hydratedEditIdRef.current = editDetail.id;

    const raw = editDetail as unknown as {
      branchId?: string;
      subBranchId?: string | null;
      billingProfileId?: string;
      clientId?: string;
      projectId?: string | null;
      engagementId?: string | null;
      quotationId?: string | null;
      legalRecordId?: string | null;
      primaryCategoryId?: string | null;
      referredByUserId?: string | null;
      items: Array<{
        itemType?: string;
        serviceId?: string | null;
        deliverableTaskId?: string | null;
        description: string;
        hsnSacCode?: string | null;
        unitLabel?: string | null;
        quantity: number;
        unitRate: number | string;
        discountAmount?: number | string;
        gstRate: number | string;
      }>;
    };

    const existingSplits = Array.isArray(editDetail.paymentScheduleJson)
      ? editDetail.paymentScheduleJson.map((sp) => ({
          label: sp.label,
          dueDate: String(sp.dueDate || "").slice(0, 10),
          amount: Number(sp.amount || 0),
          notes: sp.notes || "",
        }))
      : [];

    reset({
      ...makeInvoiceDefaults(raw.branchId || editDetail.branch?.id || "", raw.billingProfileId || editDetail.billingProfile?.id || ""),
      sourceType: editDetail.sourceType,
      billingType: editDetail.billingType,
      branchId: raw.branchId || editDetail.branch?.id || "",
      subBranchId: raw.subBranchId || editDetail.subBranch?.id || "",
      billingProfileId: raw.billingProfileId || editDetail.billingProfile?.id || "",
      clientId: raw.clientId || editDetail.client?.id || "",
      primaryCategoryId: raw.primaryCategoryId || editDetail.primaryCategory?.id || categories[0]?.id || "",
      projectId: raw.projectId || editDetail.project?.id || "",
      engagementId: raw.engagementId || editDetail.engagement?.id || "",
      quotationId: raw.quotationId || editDetail.quotation?.id || "",
      legalRecordId: raw.legalRecordId || editDetail.legalRecord?.id || "",
      autoProvisionDelivery: false,
      dueDate: String(editDetail.dueDate).slice(0, 10),
      showDueDate: editDetail.showDueDate !== false,
      sendImmediately: false,
      discountType: editDetail.discountType === "PERCENTAGE" ? "PERCENTAGE" : "FLAT",
      discountValue: Number(editDetail.discountValue || 0),
      notes: editDetail.notes || "",
      isReferred: Boolean(editDetail.isReferred),
      referredByUserId: raw.referredByUserId || editDetail.referredByUser?.id || "",
      externalReferrerName: editDetail.externalReferrerName || "",
      externalReferrerPhone: editDetail.externalReferrerPhone || "",
      referralScope: editDetail.referralScope === "RECURRING_ALL_INVOICES" ? "RECURRING_ALL_INVOICES" : "FIRST_INVOICE_ONLY",
      referralBasis: editDetail.referralBasis === "PRE_GST_BASE" ? "PRE_GST_BASE" : "GRAND_TOTAL",
      referralCommissionType: editDetail.referralCommissionType === "FIXED" ? "FIXED" : "PERCENTAGE",
      referralCommissionRate: Number(editDetail.referralCommissionRate || 0),
      referralNotes: editDetail.referralNotes || "",
      paymentSplits: existingSplits,
      items: (raw.items ?? []).map((it) => ({
        itemType: (["SERVICE", "PROJECT", "DIGITAL_MARKETING", "LEGAL", "CUSTOM"].includes(it.itemType || "") ? it.itemType : "CUSTOM") as InvoiceFormValues["items"][number]["itemType"],
        serviceId: it.serviceId || "",
        deliverableTaskId: it.deliverableTaskId || "",
        description: it.description,
        hsnSacCode: editDetail.billingType === "NON_GST" ? "" : (it.hsnSacCode || ""),
        unitLabel: it.unitLabel || "Nos",
        quantity: Math.max(1, Number(it.quantity || 1)),
        unitRate: Number(it.unitRate || 0),
        discountAmount: Number(it.discountAmount || 0),
        gstRate: editDetail.billingType === "NON_GST" ? 0 : Number(it.gstRate || 0),
      })),
    });
  }, [visible, editId, editDetail, categories, reset]);

  useEffect(() => {
    if (!visible || isEditing) return;
    if (!watch("branchId") && (activeBranchId || branches[0]?.id)) {
      setValue("branchId", activeBranchId || branches[0].id);
    }
    if (!watch("billingProfileId") && profiles[0]?.id) {
      setValue("billingProfileId", profiles[0].id);
    }
  }, [visible, isEditing, activeBranchId, branches, profiles, watch, setValue]);

  const applyProject = useCallback(
    (pid: string) => {
      const proj = sources?.projects.find((p) => p.id === pid);
      if (!proj) return;
      setValue("projectId", proj.id);
      setValue("engagementId", proj.engagementId || "");
      const rate = proj.engagement ? Number(proj.engagement.unitCyclePrice || proj.engagement.totalContractValue || 0) : 0;
      const bType = proj.engagement?.billingType ?? billingType;
      setValue("billingType", bType);
      const milestoneDesc = proj.milestones.length ? ` (${proj.milestones.map((m) => m.title).join(", ")})` : "";
      replace([
        {
          itemType: "PROJECT",
          serviceId: "",
          deliverableTaskId: "",
          description: `${proj.projectCode}: ${proj.title}${milestoneDesc}`,
          hsnSacCode: "998314",
          unitLabel: "Project",
          quantity: 1,
          unitRate: rate,
          discountAmount: 0,
          gstRate: bType === "NON_GST" ? 0 : Number(proj.engagement?.gstRate ?? 18),
        },
      ]);
    },
    [sources, setValue, replace, billingType]
  );

  const applyEngagement = useCallback(
    (eid: string) => {
      const eng = sources?.engagements.find((e) => e.id === eid);
      if (!eng) return;
      setValue("engagementId", eng.id);
      setValue("billingType", eng.billingType);
      const unpaid = eng.installments.filter((i) => i.status !== "PAID" && !i.invoiceId);
      const firstUnpaid = unpaid[0];
      if (firstUnpaid) {
        setValue("installmentIds", [firstUnpaid.id]);
        replace([
          {
            itemType: "DIGITAL_MARKETING",
            serviceId: eng.service.id,
            deliverableTaskId: "",
            description: `${eng.engagementCode} — ${eng.service.name}${eng.plan ? ` (${eng.plan.name})` : ""} • ${firstUnpaid.label}`,
            hsnSacCode: eng.service.hsnSacCode || "998365",
            unitLabel: "Monthly",
            quantity: 1,
            unitRate: Number(firstUnpaid.baseAmount),
            discountAmount: 0,
            gstRate: eng.billingType === "NON_GST" ? 0 : Number(eng.gstRate || 18),
          },
        ]);
      } else {
        setValue("installmentIds", []);
        replace([
          {
            itemType: "DIGITAL_MARKETING",
            serviceId: eng.service.id,
            deliverableTaskId: "",
            description: `${eng.engagementCode} — ${eng.service.name}${eng.plan ? ` (${eng.plan.name})` : ""}`,
            hsnSacCode: eng.service.hsnSacCode || "998365",
            unitLabel: "Monthly",
            quantity: 1,
            unitRate: Number(eng.unitCyclePrice || 0),
            discountAmount: 0,
            gstRate: eng.billingType === "NON_GST" ? 0 : Number(eng.gstRate || 18),
          },
        ]);
      }
    },
    [sources, setValue, replace]
  );

  const applyQuotation = useCallback(
    (qid: string) => {
      const q = sources?.quotations.find((x) => x.id === qid);
      if (!q) return;
      setValue("quotationId", q.id);
      setValue("billingType", q.billingType);
      setValue("discountType", q.discountType);
      setValue("discountValue", Number(q.discountValue || 0));
      replace(
        q.items.map((it) => ({
          itemType: "SERVICE" as const,
          serviceId: it.serviceId,
          deliverableTaskId: "",
          description: it.description,
          hsnSacCode: it.service?.hsnSacCode || "998314",
          unitLabel: "Nos",
          quantity: Math.max(1, it.durationCycles),
          unitRate: Number(it.unitPrice) + (it.durationCycles === 1 ? Number(it.setupFee || 0) : 0),
          discountAmount: Number(it.discountAmount || 0),
          gstRate: q.billingType === "NON_GST" ? 0 : Number(it.gstRate || 18),
        }))
      );
    },
    [sources, setValue, replace]
  );

  const applyLegalRecord = useCallback(
    (lid: string) => {
      const rec = sources?.legalRecords.find((l) => l.id === lid);
      if (!rec) return;
      setValue("legalRecordId", rec.id);
      const latestRenewal = rec.renewalHistory[0];
      setValue("legalRenewalId", latestRenewal && !latestRenewal.linkedInvoiceId ? latestRenewal.id : "");
      const svcFee = Number(latestRenewal?.serviceFeeCharged || 0);
      const govtFee = Number(latestRenewal?.govtFeePaid || 0);
      const rows: InvoiceFormValues["items"] = [
        {
          itemType: "LEGAL",
          serviceId: rec.service?.id || "",
          deliverableTaskId: "",
          description: `${rec.recordCode} — ${rec.title} (${rec.category.name} Professional Fee)`,
          hsnSacCode: rec.service?.hsnSacCode || "998211",
          unitLabel: "Project",
          quantity: 1,
          unitRate: svcFee,
          discountAmount: 0,
          gstRate: billingType === "NON_GST" ? 0 : Number(rec.service?.gstRate ?? 18),
        },
      ];
      if (govtFee > 0) {
        rows.push({
          itemType: "LEGAL",
          serviceId: "",
          deliverableTaskId: "",
          description: `Statutory Govt Fee / Challan Reimbursement${latestRenewal?.acknowledgmentNo ? ` (ARN: ${latestRenewal.acknowledgmentNo})` : ""}`,
          hsnSacCode: "998211",
          unitLabel: "Nos",
          quantity: 1,
          unitRate: govtFee,
          discountAmount: 0,
          gstRate: 0,
        });
      }
      replace(rows);
    },
    [sources, setValue, replace, billingType]
  );

  useEffect(() => {
    if (!visible || !sources || !prefill || appliedPrefillRef.current) return;
    appliedPrefillRef.current = true;
    if (prefill.projectId) applyProject(prefill.projectId);
    else if (prefill.engagementId) applyEngagement(prefill.engagementId);
    else if (prefill.quotationId) applyQuotation(prefill.quotationId);
    else if (prefill.legalRecordId) applyLegalRecord(prefill.legalRecordId);
  }, [visible, sources, prefill, applyProject, applyEngagement, applyQuotation, applyLegalRecord]);

  useKeyboardShortcuts(
    { [SHORTCUTS.SAVE]: () => formRef.current?.requestSubmit(), [SHORTCUTS.EXIT]: onClose },
    visible
  );

  const selectedProfile = profiles.find((p) => p.id === profileId);
  const selectedClient = clients.find((c) => c.id === clientId);
  const selectedEngagement = sources?.engagements.find((e) => e.id === engagementId);
  const isIntraState = !selectedClient?.stateCode || selectedClient.stateCode === selectedProfile?.stateCode;

  const toggleInstallment = (instId: string) => {
    if (!selectedEngagement) return;
    const nextIds = installmentIds.includes(instId)
      ? installmentIds.filter((id) => id !== instId)
      : [...installmentIds, instId];
    setValue("installmentIds", nextIds);
    const chosen = selectedEngagement.installments.filter((i) => nextIds.includes(i.id));
    if (chosen.length > 0) {
      replace(
        chosen.map((ins) => ({
          itemType: "DIGITAL_MARKETING" as const,
          serviceId: selectedEngagement.service.id,
          deliverableTaskId: "",
          description: `${selectedEngagement.engagementCode} — ${selectedEngagement.service.name} • ${ins.label}`,
          hsnSacCode: selectedEngagement.service.hsnSacCode || "998365",
          unitLabel: "Monthly",
          quantity: 1,
          unitRate: Number(ins.baseAmount),
          discountAmount: 0,
          gstRate: selectedEngagement.billingType === "NON_GST" ? 0 : Number(selectedEngagement.gstRate || 18),
        }))
      );
    }
  };

  const importCycleDeliverables = () => {
    const cycle = selectedEngagement?.serviceCycles[0];
    if (!selectedEngagement || !cycle || cycle.deliverables.length === 0) {
      toast.error("No deliverables found in Cycle 1 of this subscription");
      return;
    }
    replace(
      cycle.deliverables.map((d) => ({
        itemType: "DIGITAL_MARKETING" as const,
        serviceId: selectedEngagement.service.id,
        deliverableTaskId: d.taskMasterId || "",
        description: `${d.title} — ${d.targetCount} ${d.unitLabel} (${cycle.cycleLabel})`,
        hsnSacCode: "998365",
        unitLabel: d.unitLabel || "Nos",
        quantity: d.targetCount,
        unitRate: 0,
        discountAmount: 0,
        gstRate: billingType === "NON_GST" ? 0 : 18,
      }))
    );
    toast.success(`Imported ${cycle.deliverables.length} Digital Marketing deliverable lines`);
  };

  // Direct live calculation (no stale useMemo!)
  const safeDiscountValue = Math.max(0, toNum(discountValue));
  const safeReferralRate = Math.max(0, toNum(referralRate));

  let sub = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  for (const it of items) {
    const taxable = Math.max(
      0,
      Math.max(0, toNum(it?.quantity)) * Math.max(0, toNum(it?.unitRate)) -
        Math.max(0, toNum(it?.discountAmount))
    );
    sub += taxable;
    if (billingType === "GST") {
      const tax = (taxable * Math.max(0, toNum(it?.gstRate))) / 100;
      if (isIntraState) {
        cgst += tax / 2;
        sgst += tax / 2;
      } else {
        igst += tax;
      }
    }
  }
  const disc =
    discountType === "PERCENTAGE" ? (sub * safeDiscountValue) / 100 : Math.min(sub, safeDiscountValue);
  const grand = Math.round(Math.max(0, sub - disc + cgst + sgst + igst));
  const basis = referralBasis === "PRE_GST_BASE" ? Math.max(0, sub - disc) : grand;
  const refAmt = isReferred
    ? referralType === "PERCENTAGE"
      ? (basis * safeReferralRate) / 100
      : safeReferralRate
    : 0;
  const summary = { sub, disc, cgst, sgst, igst, grand, refAmt };

  // Split billing preset builders
  const splitAllocated = Math.round(splits.reduce((s, sp) => s + Math.max(0, toNum(sp?.amount)), 0) * 100) / 100;
  const splitDelta = Math.round((summary.grand - splitAllocated) * 100) / 100;
  const showDueDateChecked = Boolean(watch("showDueDate"));

  useEffect(() => {
    if (splitFields.length > 0 && !showDueDateChecked) {
      setValue("showDueDate", true);
    }
  }, [splitFields.length, showDueDateChecked, setValue]);

  const applySplitPreset = (ratios: Array<{ label: string; pct: number; daysOffset: number }>) => {
    if (summary.grand <= 0) {
      toast.error("Enter line item rate first so split amounts can be calculated");
      return;
    }
    let allocated = 0;
    const rows = ratios.map((r, idx) => {
      const isLast = idx === ratios.length - 1;
      const amt = isLast
        ? Math.max(1, Math.round((summary.grand - allocated) * 100) / 100)
        : Math.round(((summary.grand * r.pct) / 100) * 100) / 100;
      allocated += amt;
      return { label: r.label, dueDate: addDaysIso(r.daysOffset), amount: amt, notes: "" };
    });
    replaceSplits(rows);
  };

  const onSubmit = async (values: InvoiceFormValues) => {
    if (!instantMode && !values.clientId) { toast.error("Select an existing client or switch on Instant New Client."); return; }
    if (instantMode && (instantClient.companyName.trim().length < 2 || instantClient.primaryContact.trim().length < 1 || instantClient.phone.trim().length < 6)) { toast.error("Enter Company/Client Name, Contact Person & Phone for Instant Billing."); return; }
    if (!values.primaryCategoryId) { toast.error("Please select an Invoice Category before issuing the invoice."); return; }
    if (summary.grand <= 0) {
      toast.error("Invoice Grand Total must be greater than ₹0 — verify line item rates.");
      return;
    }
    if (values.paymentSplits.length > 0 && Math.abs(splitDelta) > 1) {
      toast.error(`Split billing total (₹${splitAllocated.toFixed(2)}) must match Grand Total (₹${summary.grand})`);
      return;
    }
    try {
      const normalized: InvoiceFormValues = {
        ...values,
        discountValue: Math.max(0, toNum(values.discountValue)),
        referralCommissionRate: Math.max(0, toNum(values.referralCommissionRate)),
        items: values.items.map((it) => ({
          ...it,
          quantity: Math.max(1, toNum(it.quantity)),
          unitRate: Math.max(0, toNum(it.unitRate)),
          discountAmount: Math.max(0, toNum(it.discountAmount)),
          gstRate: values.billingType === "NON_GST" ? 0 : Math.max(0, toNum(it.gstRate)),
        })),
        paymentSplits: values.paymentSplits.map((sp) => ({
          ...sp,
          amount: Math.max(0, toNum(sp.amount)),
        })),
      };
      if (editId) {
        const updated = await updateMut.mutateAsync({
          id: editId,
          body: {
            sourceType: normalized.sourceType,
            billingType: normalized.billingType,
            branchId: normalized.branchId,
            subBranchId: normalized.subBranchId || null,
            billingProfileId: normalized.billingProfileId,
            clientId: normalized.clientId,
            primaryCategoryId: normalized.primaryCategoryId || null,
            projectId: normalized.projectId || null,
            engagementId: normalized.engagementId || null,
            quotationId: normalized.quotationId || null,
            legalRecordId: normalized.legalRecordId || null,
            dueDate: normalized.dueDate,
            showDueDate: normalized.showDueDate || normalized.paymentSplits.length > 0,
            sendImmediately: submitSendRef.current,
            discountType: normalized.discountType,
            discountValue: normalized.discountValue,
            notes: normalized.notes || null,
            isReferred: normalized.isReferred,
            referredByUserId: normalized.isReferred && normalized.referredByUserId ? normalized.referredByUserId : null,
            externalReferrerName: normalized.isReferred && !normalized.referredByUserId ? normalized.externalReferrerName || null : null,
            externalReferrerPhone: normalized.isReferred && !normalized.referredByUserId ? normalized.externalReferrerPhone || null : null,
            referralScope: normalized.referralScope,
            referralBasis: normalized.referralBasis,
            referralCommissionType: normalized.isReferred ? normalized.referralCommissionType : null,
            referralCommissionRate: normalized.isReferred ? normalized.referralCommissionRate : null,
            referralNotes: normalized.referralNotes || null,
            paymentSplits: normalized.paymentSplits,
            items: normalized.items.map((it) => ({
              ...it,
              hsnSacCode: normalized.billingType === "NON_GST" ? null : (it.hsnSacCode || null),
              unitLabel: it.unitLabel || "Nos",
              serviceId: it.serviceId || null,
              deliverableTaskId: it.deliverableTaskId || null,
            })),
          },
        });
        toast.success(`Invoice ${updated.invoiceNo} fully updated (₹${Number(updated.grandTotal).toLocaleString("en-IN")})`);
        onClose();
        return;
      }

      const inv = await createMut.mutateAsync({
        ...normalized,
        showDueDate: normalized.showDueDate || normalized.paymentSplits.length > 0,
        sendImmediately: submitSendRef.current,
        clientId: instantMode ? "" : normalized.clientId,
        instantClient: instantMode ? { companyName: instantClient.companyName.trim(), primaryContact: instantClient.primaryContact.trim(), phone: instantClient.phone.trim(), email: instantClient.email.trim() || null, dateOfBirth: instantClient.dateOfBirth || null, gstin: instantClient.gstin.trim() || null, city: instantClient.city.trim() || null, state: instantClient.state.trim() || null, stateCode: instantClient.stateCode.trim() || null } : null,
      });
      const extras: string[] = [];
      if (inv.instantCreatedClient) extras.push(`Client ${inv.instantCreatedClient.clientCode} created + portal emailed`);
      if (inv.dispatched) extras.push("Bill Sent");
      if (inv.autoCreated?.project) extras.push(`Auto-added Project ${inv.autoCreated.project.projectCode}`);
      if (inv.autoCreated?.engagement) extras.push(`Auto-added DM/Sub ${inv.autoCreated.engagement.engagementCode}`);
      if (inv.autoCreated?.legalRecord) extras.push(`Auto-added Legal ${inv.autoCreated.legalRecord.recordCode}`);
      toast.success(`Invoice ${inv.invoiceNo} issued (₹${Number(inv.grandTotal).toLocaleString("en-IN")})${extras.length ? ` • ${extras.join(" | ")}` : ""}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : editId ? "Failed to update invoice" : "Failed to create invoice");
    }
  };

  const onInvalid = () => {
    toast.error("Please check required invoice fields (Client, Due Date, Line Items & Splits)");
  };

  const servicesList = sources?.services ?? globalServices;
  const tasksList = sources?.deliverableTasks ?? globalTasks;

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={isEditing ? `Full Edit Invoice — ${editDetail?.invoiceNo || "Loading..."}` : "Issue GST / Non-GST Invoice (Multi-Source & Split Billing)"}
      subtitle={isEditing ? "Fully editable before any payment is recorded (Client, Tax Mode, Category, Line Items, Units, Splits & Referrals)." : "Bill Projects, Digital Marketing Subscriptions/Deliverables, Quotations, Legal Services or Custom items — with auto-delivery sync & split milestones."}
      size="full"
      footer={
        <>
          <div className="mr-auto text-xs font-bold flex flex-wrap items-center gap-2">
            <span>Subtotal: ₹{summary.sub.toFixed(2)}</span>
            {summary.disc > 0 && <span>• Discount: -₹{summary.disc.toFixed(2)}</span>}
            {billingType === "GST" &&
              (isIntraState ? (
                <span>• CGST: ₹{summary.cgst.toFixed(2)} + SGST: ₹{summary.sgst.toFixed(2)}</span>
              ) : (
                <span>• IGST: ₹{summary.igst.toFixed(2)}</span>
              ))}
            <span className="text-primary">• Grand Total: ₹{summary.grand.toLocaleString("en-IN")}</span>
            {isReferred && <Badge tone="purple">Referral: ₹{summary.refAmt.toFixed(2)}</Badge>}
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              submitSendRef.current = false;
              setValue("sendImmediately", false);
              formRef.current?.requestSubmit();
            }}
            isLoading={createMut.isPending || updateMut.isPending}
            disabled={loadingEdit}
          >
            <Save size={14} /> {isEditing ? "Save Only" : "Save Only"}
          </Button>
          <Button
            type="button"
            onClick={() => {
              submitSendRef.current = true;
              setValue("sendImmediately", true);
              formRef.current?.requestSubmit();
            }}
            isLoading={createMut.isPending || updateMut.isPending}
            disabled={loadingEdit}
          >
            <Send size={14} /> Save &amp; Send
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit, onInvalid)} className="relative space-y-4">
        <LoadOverlay visible={createMut.isPending || updateMut.isPending || loadingEdit} />

        {/* Step 1: Client & Header */}
        <SectionHeading
          title="1. Client, Billing Studio & Tax Mode"
          right={
            billingType === "GST" ? (
              <Badge tone={isIntraState ? "emerald" : "amber"}>
                {isIntraState ? "Intra-State (CGST + SGST)" : "Inter-State (IGST)"}
              </Badge>
            ) : (
              <Badge tone="slate">Non-GST Bill of Supply (0% Tax)</Badge>
            )
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label required className="mb-0">Client</Label>
              {!isEditing && <button type="button" onClick={() => setInstantMode((v) => { const next = !v; if (next) setValue("clientId", ""); return next; })} className="text-[11px] font-extrabold text-primary hover:underline cursor-pointer">{instantMode ? "Use Existing Client" : "+ Instant New Client"}</button>}
            </div>
            {instantMode ? (
              <div className="p-2 rounded-lg border border-blue-300 bg-blue-50/60 dark:bg-blue-950/30 text-[11px] font-bold text-blue-700 dark:text-blue-200">Instant Billing: Client + DOB + Portal + Greetings auto-created below.</div>
            ) : (
              <FormSearchableSelect name="clientId" control={control} options={clients.map((c) => ({ value: c.id, label: c.companyName, badge: c.clientCode, subtitle: c.state ? `${c.state} (GST ${c.stateCode || "—"})` : undefined }))} placeholder="Search client first..." />
            )}
          </div>
          <div>
            <Label required>Invoice Category (Required)</Label>
            <FormSearchableSelect
              name="primaryCategoryId"
              control={control}
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Choose category (required)..."
            />
          </div>
          <div>
            <Label required>Billing Type</Label>
            <FormSearchableSelect
              name="billingType"
              control={control}
              isClearable={false}
              options={[
                { value: "GST", label: "GST Tax Invoice" },
                { value: "NON_GST", label: "Non-GST Bill of Supply" },
              ]}
            />
          </div>
          <div>
            <Label required>Branch</Label>
            <FormSearchableSelect name="branchId" control={control} options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))} />
          </div>
          <div>
            <Label>Sub-Branch (Optional)</Label>
            <FormSearchableSelect
              name="subBranchId"
              control={control}
              options={(branches.find((b) => b.id === watch("branchId"))?.subBranches ?? []).map((sb) => ({ value: sb.id, label: sb.name, badge: sb.subBranchCode }))}
              placeholder="Entire branch..."
            />
          </div>
          <div>
            <Label required>Billing Design Profile</Label>
            <FormSearchableSelect
              name="billingProfileId"
              control={control}
              options={profiles.map((p) => ({ value: p.id, label: p.profileName, badge: `State ${p.stateCode}` }))}
            />
          </div>
        </div>
        {instantMode && !isEditing && (
          <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 space-y-2.5 text-xs">
            <p className="font-extrabold text-primary">Instant Client Details (Creates Client + DOB + Activates Portal + Sends Greetings, Password &amp; Bill)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div><Label required>Company / Client Name</Label><Input value={instantClient.companyName} onChange={(e) => setInstantClient((p) => ({ ...p, companyName: e.target.value }))} placeholder="Shree Ganesh Traders" /></div>
              <div><Label required>Contact Person</Label><Input value={instantClient.primaryContact} onChange={(e) => setInstantClient((p) => ({ ...p, primaryContact: e.target.value }))} placeholder="Subhajit Roy" /></div>
              <div><Label required>Phone / WhatsApp</Label><Input value={instantClient.phone} onChange={(e) => setInstantClient((p) => ({ ...p, phone: e.target.value }))} placeholder="+919830012345" /></div>
              <div><Label>Email (For Portal &amp; Bill)</Label><Input type="email" value={instantClient.email} onChange={(e) => setInstantClient((p) => ({ ...p, email: e.target.value }))} placeholder="client@company.com" /></div>
              <div><Label>Date of Birth (DOB)</Label><Input type="date" value={instantClient.dateOfBirth} onChange={(e) => setInstantClient((p) => ({ ...p, dateOfBirth: e.target.value }))} /></div>
              <div><Label>GSTIN (Optional)</Label><Input value={instantClient.gstin} onChange={(e) => setInstantClient((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))} placeholder="19ABCDE1234F1Z5" /></div>
              <div><Label>City</Label><Input value={instantClient.city} onChange={(e) => setInstantClient((p) => ({ ...p, city: e.target.value }))} placeholder="Kolkata" /></div>
              <div><Label>State</Label><Input value={instantClient.state} onChange={(e) => setInstantClient((p) => ({ ...p, state: e.target.value }))} placeholder="West Bengal" /></div>
            </div>
          </div>
        )}

        {/* Step 2: Multi-Source Billing Selector */}
        <SectionHeading title="2. What Are You Billing For? (Links Existing or Auto-Creates Delivery Module)" />
        <div className="p-3 border border-border rounded-sm bg-muted/25 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {INVOICE_SOURCE_TABS.map((t) => {
              const active = sourceType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setValue("sourceType", t.id);
                    if (t.id !== "PROJECT") setValue("projectId", "");
                    if (t.id !== "SUBSCRIPTION_DM") {
                      setValue("engagementId", "");
                      setValue("installmentIds", []);
                    }
                    if (t.id !== "QUOTATION") setValue("quotationId", "");
                    if (t.id !== "LEGAL_SERVICE") {
                      setValue("legalRecordId", "");
                      setValue("legalRenewalId", "");
                    }
                  }}
                  className={`px-3 py-1.5 rounded-sm text-xs font-bold border transition-all cursor-pointer ${
                    active
                      ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-600 shadow-sm"
                      : "bg-surface text-foreground border-border hover:border-blue-300"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {!isEditing && (
          <div className="space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
              <input type="checkbox" {...register("autoProvisionDelivery")} className="accent-primary" />
              <span>
                Auto-create delivery record if not already linked (Website/App/Software → <strong>Projects</strong>, Digital Marketing/Cloud → <strong>Subscriptions</strong>, ITR/GST/License → <strong>Legal Services</strong>)
              </span>
            </label>
            <div className="space-y-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setShowAssigneeBox((v) => !v)}>
                {showAssigneeBox ? "Hide Delivery Assignment (Staff / Team Pod)" : "Assign Delivery Task / Project To (Staff / Team Pod)"}
              </Button>
              {showAssigneeBox && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-2.5 rounded-xl bg-surface border border-border">
                  <div><Label>Assign Delivery Task / Project To (Staff — Shows on Their Screen)</Label><FormSearchableSelect name="deliveryAssigneeUserId" control={control} options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))} placeholder="Pick responsible staff member..." /></div>
                  <div><Label>Or Assign To Team Pod</Label><FormSearchableSelect name="deliveryAssigneeTeamId" control={control} options={teams.map((t) => ({ value: t.id, label: t.name }))} placeholder="Optional team pod..." /></div>
                  <div><Label>Service / Plan Start Date (Can Be Future)</Label><Input type="date" {...register("serviceStartDate")} /></div>
                </div>
              )}
            </div>
          </div>
          )}

          {sourceType !== "DIRECT" && !clientId && (
            <p className="text-xs text-amber-600 font-semibold">
              Select a Client above first to load their existing Projects, Subscriptions, Quotations, and Legal records.
            </p>
          )}

          {sourceType === "PROJECT" && clientId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <Label>Select Existing Client Project (or leave blank to auto-create from line items)</Label>
                <SearchableSelect
                  options={(sources?.projects ?? []).map((p) => ({
                    value: p.id,
                    label: p.title,
                    badge: p.projectCode,
                    subtitle: `${p.status} • ${p.milestones.length} milestones`,
                  }))}
                  value={projectId}
                  onChange={(val) => applyProject(val)}
                  placeholder="Pick existing project..."
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Linking a Project guarantees its team commissions automatically flip to <strong>ELIGIBLE</strong> when this invoice is 100% paid.
              </p>
            </div>
          )}

          {sourceType === "SUBSCRIPTION_DM" && clientId && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <Label>Select Existing Digital Marketing / Service Subscription</Label>
                  <SearchableSelect
                    options={(sources?.engagements ?? []).map((e) => ({
                      value: e.id,
                      label: `${e.service.name}${e.plan ? ` — ${e.plan.name}` : ""}`,
                      badge: e.engagementCode,
                      subtitle: `₹${Number(e.unitCyclePrice).toLocaleString("en-IN")}/cycle • ${e.installments.filter((i) => i.status !== "PAID").length} unpaid installments`,
                    }))}
                    value={engagementId}
                    onChange={(val) => applyEngagement(val)}
                    placeholder="Pick subscription / retainer..."
                  />
                </div>
                {selectedEngagement && (
                  <Button variant="secondary" size="sm" onClick={importCycleDeliverables}>
                    <Sparkles size={13} /> Import DM Deliverables (Reels / Posts / Ads)
                  </Button>
                )}
              </div>

              {selectedEngagement && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-muted-foreground">
                    Check Installments to Bill (Auto-Marked PAID When Receipt Clears Invoice):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEngagement.installments.map((ins) => {
                      const checked = installmentIds.includes(ins.id);
                      const disabled = Boolean(ins.invoiceId);
                      return (
                        <label
                          key={ins.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-[11px] font-semibold ${
                            disabled
                              ? "opacity-50 bg-muted border-border cursor-not-allowed"
                              : checked
                                ? "bg-blue-50 border-blue-400 text-blue-700 cursor-pointer"
                                : "bg-surface border-border hover:border-blue-300 cursor-pointer"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={checked}
                            onChange={() => toggleInstallment(ins.id)}
                            className="accent-primary"
                          />
                          <span>{ins.label} (₹{Number(ins.baseAmount).toLocaleString("en-IN")})</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {sourceType === "QUOTATION" && clientId && (
            <div className="max-w-lg">
              <Label>Import From Client Quotation / Estimate</Label>
              <SearchableSelect
                options={(sources?.quotations ?? []).map((q) => ({
                  value: q.id,
                  label: `${q.quotationNo} (${q.billingType})`,
                  badge: q.status,
                  subtitle: `₹${Number(q.grandTotal).toLocaleString("en-IN")} • ${q.items.length} items`,
                }))}
                value={quotationId}
                onChange={(val) => applyQuotation(val)}
                placeholder="Search quotation to import..."
              />
            </div>
          )}

          {sourceType === "LEGAL_SERVICE" && clientId && (
            <div className="max-w-lg">
              <Label>Bill Client Legal &amp; Compliance Service (Service Fee + 0% Govt Fee)</Label>
              <SearchableSelect
                options={(sources?.legalRecords ?? []).map((l) => ({
                  value: l.id,
                  label: l.title,
                  badge: l.recordCode,
                  subtitle: `${l.category.name} • ${l.status}`,
                }))}
                value={legalRecordId}
                onChange={(val) => applyLegalRecord(val)}
                placeholder="Pick ITR / GST / Trade License / Trademark..."
              />
            </div>
          )}
        </div>

        {/* Step 3: Line Items */}
        <SectionHeading
          title="3. Invoice Line Items (Pick Service, DM Deliverable Task, or Type Any Custom Item)"
          right={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => append({ ...emptyInvoiceItem, gstRate: billingType === "NON_GST" ? 0 : 18 })}
            >
              <Plus size={13} /> Add Line
            </Button>
          }
        />
        <div className="border border-border rounded-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="p-2 text-left">
                  {sourceType === "PROJECT"
                    ? "Project Service"
                    : sourceType === "SUBSCRIPTION_DM"
                      ? "DM Task / Subscription"
                      : sourceType === "LEGAL_SERVICE"
                        ? "Legal Service"
                        : "Catalog Item"}
                </th>
                <th className="p-2 text-left">Description *</th>
                {billingType === "GST" && <th className="p-2 text-left">HSN/SAC</th>}
                <th className="p-2 text-left">Unit</th>
                <th className="p-2 text-left">Qty</th>
                <th className="p-2 text-left">Rate (₹)</th>
                <th className="p-2 text-left">Disc (₹)</th>
                <th className="p-2 text-left">GST %</th>
                <th className="p-2 text-right">Line Total</th>
                <th className="p-2 text-center">Del</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f, idx) => (
                <InvoiceItemRow
                  key={f.id}
                  index={idx}
                  control={control}
                  register={register}
                  setValue={setValue}
                  remove={remove}
                  canRemove={fields.length > 1}
                  sourceType={sourceType}
                  billingType={billingType}
                  services={servicesList}
                  deliverableTasks={tasksList}
                  units={units}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* Header Discount & Invoice Totals Bar directly below Line Items */}
        <div className="p-3 rounded-sm border border-border bg-muted/25 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="w-36">
              <Label>Header Discount</Label>
              <FormSearchableSelect
                name="discountType"
                control={control}
                isClearable={false}
                options={[{ value: "FLAT", label: "Flat ₹" }, { value: "PERCENTAGE", label: "%" }]}
              />
            </div>
            <div className="w-32">
              <Label>Discount Val</Label>
              <Input type="number" step="0.01" min={0} {...register("discountValue", { valueAsNumber: true })} />
            </div>
          </div>
          <div className="text-xs font-mono space-y-0.5 text-right">
            <p className="text-muted-foreground">Subtotal: <strong className="text-foreground">₹{summary.sub.toFixed(2)}</strong></p>
            {summary.disc > 0 && <p className="text-rose-600 font-semibold">Discount: -₹{summary.disc.toFixed(2)}</p>}
            {billingType === "GST" && (
              <p className="text-muted-foreground">
                {isIntraState ? `CGST ₹${summary.cgst.toFixed(2)} + SGST ₹${summary.sgst.toFixed(2)}` : `IGST ₹${summary.igst.toFixed(2)}`}
              </p>
            )}
            <p className="text-sm font-black text-primary">Grand Total: ₹{summary.grand.toLocaleString("en-IN")}</p>
          </div>
        </div>

        {/* Step 4: Split Billing Schedule (Prints Directly on Invoice!) */}
        <SectionHeading
          title="4. Split Billing / Milestone Payment Schedule (Optional — Displayed on Invoice)"
          right={
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  applySplitPreset([
                    { label: "50% Advance", pct: 50, daysOffset: 0 },
                    { label: "50% On Delivery", pct: 50, daysOffset: 15 },
                  ])
                }
              >
                <SplitSquareHorizontal size={12} /> 50 / 50
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  applySplitPreset([
                    { label: "40% Kickoff Advance", pct: 40, daysOffset: 0 },
                    { label: "40% Mid-Milestone", pct: 40, daysOffset: 15 },
                    { label: "20% Final Handover", pct: 20, daysOffset: 30 },
                  ])
                }
              >
                40 / 40 / 20
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  appendSplit({
                    label: `Installment #${splitFields.length + 1}`,
                    dueDate: addDaysIso(splitFields.length * 15),
                    amount: Math.max(0, splitDelta),
                    notes: "",
                  })
                }
              >
                <Plus size={12} /> Add Split
              </Button>
            </div>
          }
        />
        {sourceType === "SUBSCRIPTION_DM" && (
          <div className="p-2.5 border border-dashed border-border rounded-sm bg-muted/15 flex flex-wrap items-end gap-2 text-xs">
            <div className="w-40">
              <Label>Advance Now (₹)</Label>
              <Input type="number" min={0} value={advSplitAmt} onChange={(e) => setAdvSplitAmt(e.target.value)} placeholder="e.g. Advance ₹" />
            </div>
            <div className="w-40">
              <Label>Remaining Months</Label>
              <Input type="number" min={1} max={36} value={remMonthsCount} onChange={(e) => setRemMonthsCount(e.target.value)} placeholder="e.g. 10" />
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                if (summary.grand <= 0) return toast.error("Enter line items first");
                const adv = Math.min(summary.grand, Math.max(0, Number(advSplitAmt) || 0));
                const rem = Math.round((summary.grand - adv) * 100) / 100;
                const n = Math.max(1, Number(remMonthsCount) || 1);
                const per = Math.floor((rem / n) * 100) / 100;
                const rows: Array<{ label: string; dueDate: string; amount: number; notes: string }> = [];
                if (adv > 0) {
                  rows.push({ label: "Advance Payment (Now)", dueDate: addDaysIso(0), amount: adv, notes: "" });
                }
                let left = rem;
                for (let k = 1; k <= n && rem > 0; k++) {
                  const amt = k === n ? Math.round(left * 100) / 100 : per;
                  left = Math.round((left - amt) * 100) / 100;
                  const d = new Date();
                  d.setMonth(d.getMonth() + k);
                  rows.push({ label: `Monthly Installment #${k} of ${n}`, dueDate: d.toISOString().slice(0, 10), amount: amt, notes: "" });
                }
                replaceSplits(rows);
                toast.success(`Generated ${rows.length} monthly installments totaling ₹${summary.grand.toLocaleString("en-IN")}`);
              }}
            >
              <SplitSquareHorizontal size={12} /> Generate Monthly Splits
            </Button>
          </div>
        )}

        {splitFields.length > 0 && (
          <div className="p-3 border border-border rounded-sm bg-muted/20 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">
                Allocated across <strong>{splitFields.length}</strong> milestone(s):{" "}
                <strong>₹{splitAllocated.toLocaleString("en-IN")}</strong> / ₹{summary.grand.toLocaleString("en-IN")}
              </span>
              <Badge tone={Math.abs(splitDelta) <= 1 ? "emerald" : "amber"}>
                {Math.abs(splitDelta) <= 1
                  ? "Exact Match with Grand Total"
                  : splitDelta > 0
                    ? `Remaining to allocate: ₹${splitDelta.toLocaleString("en-IN")}`
                    : `Exceeds Grand Total by ₹${Math.abs(splitDelta).toLocaleString("en-IN")}`}
              </Badge>
            </div>
            <div className="space-y-1.5">
              {splitFields.map((sf, sIdx) => (
                <div key={sf.id} className="grid grid-cols-1 sm:grid-cols-[1fr_140px_130px_1fr_36px] gap-2 items-center">
                  <Input {...register(`paymentSplits.${sIdx}.label`)} placeholder="e.g. 50% Advance" />
                  <Input type="date" {...register(`paymentSplits.${sIdx}.dueDate`)} />
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    {...register(`paymentSplits.${sIdx}.amount`, { valueAsNumber: true })}
                    placeholder="Amount ₹"
                  />
                  <Input {...register(`paymentSplits.${sIdx}.notes`)} placeholder="Optional note" />
                  <Button variant="ghost" size="icon" className="text-danger" onClick={() => removeSplit(sIdx)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bottom of Section 4: Schedule Due Date when Not Fully Paid / EMI / Split (#17) */}
        <div className="p-3 border border-border rounded-xl bg-muted/20 space-y-2.5 text-xs">
          <label className="inline-flex items-center gap-2 font-bold text-foreground cursor-pointer">
            <input
              type="checkbox"
              {...register("showDueDate")}
              className="accent-primary"
            />
            <span>Not Fully Paid / Schedule Due Date (Show Due Date on Invoice)</span>
            {splitFields.length > 0 && (
              <Badge tone="blue">Auto-enabled for {splitFields.length} split / EMI schedule(s)</Badge>
            )}
          </label>
          {(showDueDateChecked || splitFields.length > 0) && (
            <div className="max-w-xs pt-1">
              <Label required>Payment Due Date</Label>
              <Input type="date" {...register("dueDate")} />
            </div>
          )}
        </div>

        {/* Step 5: Referral Controls */}
        <SectionHeading title="5. Referral / Partner Commission Controls" />
        <div className="space-y-3 p-3 border border-border rounded-sm bg-muted/25">
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" {...register("isReferred")} className="accent-primary" />
            <span>This invoice was referred — track &amp; release referral commission on full payment</span>
          </label>
          {isReferred && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <Label>Referred By (Partner or Any Employee)</Label>
                <FormSearchableSelect
                  name="referredByUserId"
                  control={control}
                  options={users.map((u) => ({ value: u.id, label: u.fullName, subtitle: u.email }))}
                  placeholder="Search user / partner..."
                />
              </div>
              <div><Label>Or External Referrer Name</Label><Input {...register("externalReferrerName")} placeholder="Walk-in referrer" /></div>
              <div><Label>External Referrer Phone</Label><Input {...register("externalReferrerPhone")} /></div>
              <div>
                <Label>Commission Basis</Label>
                <FormSearchableSelect name="referralBasis" control={control} isClearable={false} options={[{ value: "GRAND_TOTAL", label: "Grand Total (Post-GST)" }, { value: "PRE_GST_BASE", label: "Pre-GST Base" }]} />
              </div>
              <div>
                <Label>Referral Scope</Label>
                <FormSearchableSelect name="referralScope" control={control} isClearable={false} options={[{ value: "FIRST_INVOICE_ONLY", label: "First Invoice Only" }, { value: "RECURRING_ALL_INVOICES", label: "Recurring (Admin Verify)" }]} />
              </div>
              <div>
                <Label>Payout Type</Label>
                <FormSearchableSelect name="referralCommissionType" control={control} isClearable={false} options={[{ value: "PERCENTAGE", label: "Percentage (%)" }, { value: "FIXED", label: "Fixed Amount (₹)" }]} />
              </div>
              <div><Label>Rate / Amount</Label><Input type="number" step="0.01" min={0} {...register("referralCommissionRate", { valueAsNumber: true })} /></div>
            </div>
          )}
        </div>

        <div>
          <Label>Invoice Notes</Label>
          <Textarea {...register("notes")} />
        </div>
      </form>
    </AppPopup>
  );
}
