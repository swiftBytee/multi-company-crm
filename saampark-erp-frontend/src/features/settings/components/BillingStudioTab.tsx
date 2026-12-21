"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, Printer, Receipt, Save, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { SectionHeading } from "@/common/components/SectionHeading";
import { Tabs } from "@/common/components/Tabs";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Card, CardContent } from "@/common/components/ui/card";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { printHtmlDocument } from "@/common/utility/printHtml";
import {
  DEFAULT_GST_THEME,
  DEFAULT_NON_GST_THEME,
  resolveBillingThemeConfig,
  type BillingProfileFull,
} from "@/features/invoices/constants/billingThemeDefaults";
import {
  buildInvoicePrintHtml,
  InvoiceDocumentView,
} from "@/features/invoices/components/InvoiceDocumentView";
import type { InvoiceRecord } from "@/features/invoices/schemas/invoice.schema";
import { BillingModeStyleEditor, type ModeFieldsDraft } from "./BillingModeStyleEditor";

interface BranchItem {
  id: string;
  name: string;
  branchCode: string;
  phone?: string | null;
  email?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  subBranches?: Array<{ id: string; name: string; subBranchCode: string }>;
}

interface ProfileDraft {
  id: string | null;
  branchId: string;
  subBranchId: string;
  profileName: string;
  billingEntityName: string;
  brandTitle: string;
  brandSubtitle: string;
  trademarkSymbol: string;
  certificationBadgeText: string;
  gstin: string;
  pan: string;
  cin: string;
  msmeUdyamNo: string;
  addressLine: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  supportPhone: string;
  supportEmail: string;
  websiteUrl: string;
  authorizedSignatory: string;
  authorizedSignatoryTitle: string;
  digitalAuthNote: string;
  isDefault: boolean;
  gst: ModeFieldsDraft;
  nonGst: ModeFieldsDraft;
}

function makeEmptyDraft(branchId = ""): ProfileDraft {
  return {
    id: null,
    branchId,
    subBranchId: "",
    profileName: "",
    billingEntityName: "",
    brandTitle: "",
    brandSubtitle: "",
    trademarkSymbol: "TM",
    certificationBadgeText: "",
    gstin: "",
    pan: "",
    cin: "",
    msmeUdyamNo: "",
    addressLine: "",
    city: "",
    state: "West Bengal",
    stateCode: "19",
    pincode: "",
    supportPhone: "",
    supportEmail: "",
    websiteUrl: "",
    authorizedSignatory: "Authorized Signatory",
    authorizedSignatoryTitle: "Branch Manager",
    digitalAuthNote: "DIGITALLY AUTHORIZED",
    isDefault: false,
    gst: {
      invoicePrefix: "INV",
      layoutStyle: "CLASSIC_GST",
      bankName: "",
      accountHolderName: "",
      accountNumber: "",
      ifscCode: "",
      bankBranchName: "",
      upiId: "",
      termsAndConditions: "1. E.& O.E.\n2. Total payment due to be paid within due date.\n3. Please include the invoice number in your payment notes.",
      theme: { ...DEFAULT_GST_THEME },
    },
    nonGst: {
      invoicePrefix: "NG",
      layoutStyle: "MINIMAL_NONGST",
      bankName: "",
      accountHolderName: "",
      accountNumber: "",
      ifscCode: "",
      bankBranchName: "",
      upiId: "",
      termsAndConditions: "1. E.& O.E.\n2. Total payment due to be paid within due date.\n3. Please include the invoice number in your payment notes.",
      theme: { ...DEFAULT_NON_GST_THEME },
    },
  };
}

function profileToDraft(p: BillingProfileFull): ProfileDraft {
  return {
    id: p.id,
    branchId: p.branchId ?? "",
    subBranchId: p.subBranchId ?? "",
    profileName: p.profileName || "",
    billingEntityName: p.billingEntityName || "",
    brandTitle: p.brandTitle ?? "",
    brandSubtitle: p.brandSubtitle ?? "",
    trademarkSymbol: p.trademarkSymbol ?? "",
    certificationBadgeText: p.certificationBadgeText ?? "",
    gstin: p.gstin ?? "",
    pan: p.pan ?? "",
    cin: p.cin ?? "",
    msmeUdyamNo: p.msmeUdyamNo ?? "",
    addressLine: p.addressLine || "",
    city: p.city ?? "",
    state: p.state ?? "",
    stateCode: p.stateCode || "19",
    pincode: p.pincode ?? "",
    supportPhone: p.supportPhone ?? "",
    supportEmail: p.supportEmail ?? "",
    websiteUrl: p.websiteUrl ?? "",
    authorizedSignatory: p.authorizedSignatory ?? "",
    authorizedSignatoryTitle: p.authorizedSignatoryTitle ?? "",
    digitalAuthNote: p.digitalAuthNote ?? "",
    isDefault: Boolean(p.isDefault),
    gst: {
      invoicePrefix: p.gstInvoicePrefix || "INV",
      layoutStyle: p.gstLayoutStyle || "CLASSIC_GST",
      bankName: p.gstBankName ?? "",
      accountHolderName: p.gstAccountHolderName ?? "",
      accountNumber: p.gstAccountNumber ?? "",
      ifscCode: p.gstIfscCode ?? "",
      bankBranchName: p.gstBankBranchName ?? "",
      upiId: p.gstUpiId ?? "",
      termsAndConditions: p.gstTermsAndConditions ?? "",
      theme: resolveBillingThemeConfig(true, p.gstThemeConfigJson),
    },
    nonGst: {
      invoicePrefix: p.nonGstInvoicePrefix || "NG",
      layoutStyle: p.nonGstLayoutStyle || "MINIMAL_NONGST",
      bankName: p.nonGstBankName ?? "",
      accountHolderName: p.nonGstAccountHolderName ?? "",
      accountNumber: p.nonGstAccountNumber ?? "",
      ifscCode: p.nonGstIfscCode ?? "",
      bankBranchName: p.nonGstBankBranchName ?? "",
      upiId: p.nonGstUpiId ?? "",
      termsAndConditions: p.nonGstTermsAndConditions ?? "",
      theme: resolveBillingThemeConfig(false, p.nonGstThemeConfigJson),
    },
  };
}

export function BillingStudioTab() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = React.useState<string>("");
  const [studioTab, setStudioTab] = React.useState("identity");
  const [previewMode, setPreviewMode] = React.useState<"GST" | "NON_GST">("GST");
  const [draft, setDraft] = React.useState<ProfileDraft>(() => makeEmptyDraft());
  const [lookingUpPin, setLookingUpPin] = React.useState(false);

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ["settings-billing"],
    queryFn: async () => (await apiClient.get<BillingProfileFull[]>("/api/org/billing-profiles")).data,
  });

  const { data: branches = [] } = useQuery({
    queryKey: ["topbar-branches"],
    queryFn: async () => (await apiClient.get<BranchItem[]>("/api/org/branches")).data,
  });

  // Select default profile on first load
  React.useEffect(() => {
    if (profiles.length > 0 && !selectedId && !draft.id) {
      const first = profiles.find((p) => p.isDefault) ?? profiles[0];
      setSelectedId(first.id);
      setDraft(profileToDraft(first));
    }
  }, [profiles, selectedId, draft.id]);

  const activeSavedProfile = profiles.find((p) => p.id === draft.id) ?? null;

  const saveMut = useMutation({
    mutationFn: async (d: ProfileDraft) => {
      const payload = {
        branchId: d.branchId || null,
        subBranchId: d.subBranchId || null,
        profileName: d.profileName.trim(),
        billingEntityName: d.billingEntityName.trim(),
        brandTitle: d.brandTitle.trim() || null,
        brandSubtitle: d.brandSubtitle.trim() || null,
        trademarkSymbol: d.trademarkSymbol.trim() || null,
        certificationBadgeText: d.certificationBadgeText.trim() || null,
        gstin: d.gstin.trim() || null,
        pan: d.pan.trim() || null,
        cin: d.cin.trim() || null,
        msmeUdyamNo: d.msmeUdyamNo.trim() || null,
        addressLine: d.addressLine.trim(),
        city: d.city.trim() || null,
        state: d.state.trim() || null,
        stateCode: d.stateCode.trim() || "19",
        pincode: d.pincode.trim() || null,
        supportPhone: d.supportPhone.trim() || null,
        supportEmail: d.supportEmail.trim() || null,
        websiteUrl: d.websiteUrl.trim() || null,
        authorizedSignatory: d.authorizedSignatory.trim() || null,
        authorizedSignatoryTitle: d.authorizedSignatoryTitle.trim() || null,
        digitalAuthNote: d.digitalAuthNote.trim() || null,
        isDefault: d.isDefault,
        gstInvoicePrefix: d.gst.invoicePrefix.trim() || "INV",
        gstLayoutStyle: d.gst.layoutStyle || "CLASSIC_GST",
        gstBankName: d.gst.bankName.trim() || null,
        gstAccountHolderName: d.gst.accountHolderName.trim() || null,
        gstAccountNumber: d.gst.accountNumber.trim() || null,
        gstIfscCode: d.gst.ifscCode.trim() || null,
        gstBankBranchName: d.gst.bankBranchName.trim() || null,
        gstUpiId: d.gst.upiId.trim() || null,
        gstThemeConfigJson: d.gst.theme,
        gstTermsAndConditions: d.gst.termsAndConditions.trim() || null,
        nonGstInvoicePrefix: d.nonGst.invoicePrefix.trim() || "NG",
        nonGstLayoutStyle: d.nonGst.layoutStyle || "MINIMAL_NONGST",
        nonGstBankName: d.nonGst.bankName.trim() || null,
        nonGstAccountHolderName: d.nonGst.accountHolderName.trim() || null,
        nonGstAccountNumber: d.nonGst.accountNumber.trim() || null,
        nonGstIfscCode: d.nonGst.ifscCode.trim() || null,
        nonGstBankBranchName: d.nonGst.bankBranchName.trim() || null,
        nonGstUpiId: d.nonGst.upiId.trim() || null,
        nonGstThemeConfigJson: d.nonGst.theme,
        nonGstTermsAndConditions: d.nonGst.termsAndConditions.trim() || null,
      };
      if (d.id) {
        return (await apiClient.patch<BillingProfileFull>(`/api/org/billing-profiles/${d.id}`, payload)).data;
      }
      return (await apiClient.post<BillingProfileFull>("/api/org/billing-profiles", payload)).data;
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["settings-billing"] });
      setSelectedId(saved.id);
      setDraft(profileToDraft(saved));
      toast.success("Billing Design Profile saved (GST & Non-GST styles updated)");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save billing profile"),
  });

  const uploadAsset = async (assetField: string, file?: File | null) => {
    if (!file || !draft.id) return toast.error("Save the billing profile first before uploading images");
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiClient.post(`/api/org/billing-profiles/${draft.id}/upload/${assetField}`, fd);
      qc.invalidateQueries({ queryKey: ["settings-billing"] });
      toast.success(`${assetField.replace("Url", "")} uploaded`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const lookupPincode = async () => {
    const clean = draft.pincode.replace(/\D/g, "");
    if (clean.length !== 6) return toast.error("Enter a valid 6-digit pincode");
    setLookingUpPin(true);
    try {
      const res = (
        await apiClient.get<{ city: string; district: string; state: string; stateCode: string }>(
          `/api/org/pincode/${clean}`
        )
      ).data;
      setDraft((d) => ({
        ...d,
        city: res.city || res.district || d.city,
        state: res.state || d.state,
        stateCode: res.stateCode || d.stateCode,
      }));
      toast.success(`Resolved ${res.district}, ${res.state} (GST ${res.stateCode})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Pincode lookup failed");
    } finally {
      setLookingUpPin(false);
    }
  };

  // Build live sample InvoiceRecord reflecting every unsaved edit in real time!
  const previewInvoice = React.useMemo<InvoiceRecord>(() => {
    const isGst = previewMode === "GST";
    const sub = 15000;
    const tax = isGst ? 2700 : 0;
    const grand = sub + tax;
    const matchedBranch = branches.find((b) => b.id === draft.branchId) ?? branches[0];
    const matchedSubBranch = matchedBranch?.subBranches?.find((sb) => sb.id === draft.subBranchId) ?? null;

    return {
      id: "preview",
      sourceType: "PROJECT",
      billingType: previewMode,
      invoiceNo: `${isGst ? draft.gst.invoicePrefix || "INV" : draft.nonGst.invoicePrefix || "NG"}-2026-27-0001`,
      invoiceDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
      subtotal: sub,
      discountAmount: 0,
      cgstAmount: isGst ? 1350 : 0,
      sgstAmount: isGst ? 1350 : 0,
      igstAmount: 0,
      roundOffAmount: 0,
      grandTotal: grand,
      amountPaid: 0,
      balanceDue: grand,
      status: "ISSUED",
      publicVerifyToken: "preview-token",
      isReferred: false,
      externalReferrerName: null,
      referralCommissionAmount: null,
      referralCommissionStatus: "NOT_APPLICABLE",
      notes: null,
      branch: matchedBranch
        ? {
            id: matchedBranch.id,
            branchCode: matchedBranch.branchCode,
            name: matchedBranch.name,
            phone: matchedBranch.phone,
            email: matchedBranch.email,
            district: matchedBranch.district,
            city: matchedBranch.city,
            state: matchedBranch.state,
          }
        : { id: "b1", branchCode: "BR-HQ", name: "Head Office", state: draft.state || "West Bengal" },
      subBranch: matchedSubBranch,
      client: {
        id: "c1",
        clientCode: "CL-0001",
        companyName: "Sample Client Pvt Ltd",
        phone: "+91 90000 00000",
        email: "accounts@sampleclient.com",
        billingAddress: "Corporate Center, Business Park",
        city: draft.city || "Kolkata",
        state: draft.state || "West Bengal",
        gstin: "19AABCS1234D1ZY",
      },
      billingProfile: {
        ...activeSavedProfile,
        profileName: draft.profileName,
        billingEntityName: draft.billingEntityName || "Your Company Legal Name",
        brandTitle: draft.brandTitle || null,
        brandSubtitle: draft.brandSubtitle || null,
        trademarkSymbol: draft.trademarkSymbol || null,
        certificationBadgeText: draft.certificationBadgeText || null,
        gstin: draft.gstin || null,
        pan: draft.pan || null,
        cin: draft.cin || null,
        msmeUdyamNo: draft.msmeUdyamNo || null,
        addressLine: draft.addressLine,
        city: draft.city || null,
        state: draft.state || null,
        stateCode: draft.stateCode,
        pincode: draft.pincode || null,
        supportPhone: draft.supportPhone || null,
        supportEmail: draft.supportEmail || null,
        websiteUrl: draft.websiteUrl || null,
        authorizedSignatory: draft.authorizedSignatory || null,
        authorizedSignatoryTitle: draft.authorizedSignatoryTitle || null,
        digitalAuthNote: draft.digitalAuthNote || null,
        gstBankName: draft.gst.bankName || null,
        gstAccountHolderName: draft.gst.accountHolderName || null,
        gstAccountNumber: draft.gst.accountNumber || null,
        gstIfscCode: draft.gst.ifscCode || null,
        gstBankBranchName: draft.gst.bankBranchName || null,
        gstUpiId: draft.gst.upiId || null,
        gstThemeConfigJson: draft.gst.theme,
        gstTermsAndConditions: draft.gst.termsAndConditions || null,
        nonGstBankName: draft.nonGst.bankName || null,
        nonGstAccountHolderName: draft.nonGst.accountHolderName || null,
        nonGstAccountNumber: draft.nonGst.accountNumber || null,
        nonGstIfscCode: draft.nonGst.ifscCode || null,
        nonGstBankBranchName: draft.nonGst.bankBranchName || null,
        nonGstUpiId: draft.nonGst.upiId || null,
        nonGstThemeConfigJson: draft.nonGst.theme,
        nonGstTermsAndConditions: draft.nonGst.termsAndConditions || null,
      },
      items: [
        {
          id: "sample-item-1",
          itemType: "PROJECT",
          description: "Sample Service / Product Package",
          hsnSacCode: "998314",
          quantity: 1,
          unitRate: sub,
          taxableAmount: sub,
          gstRate: isGst ? 18 : 0,
          cgstAmount: isGst ? 1350 : 0,
          sgstAmount: isGst ? 1350 : 0,
          igstAmount: 0,
          totalAmount: grand,
          service: { id: "s1", name: "Website Development", category: { name: "Website Development" } },
        },
      ],
    };
  }, [previewMode, draft, activeSavedProfile, branches]);

  const selectedBranchObj = branches.find((b) => b.id === draft.branchId);
  const subBranchOpts = (selectedBranchObj?.subBranches ?? []).map((sb) => ({
    value: sb.id,
    label: sb.name,
    badge: sb.subBranchCode,
  }));

  return (
    <div className="space-y-4">
      {/* Top Profile Switcher & Save Bar */}
      <div className="card-3d p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="w-72">
            <SearchableSelect
              options={profiles.map((p) => ({
                value: p.id,
                label: p.profileName,
                badge: p.isDefault ? "Default" : p.branch?.branchCode || "Custom",
                subtitle: `GST ${p.gstInvoicePrefix} • Non-GST ${p.nonGstInvoicePrefix}`,
              }))}
              value={selectedId}
              isClearable={false}
              isLoading={isLoading}
              placeholder="Select Billing Profile..."
              onChange={(val) => {
                const found = profiles.find((p) => p.id === val);
                if (found) {
                  setSelectedId(found.id);
                  setDraft(profileToDraft(found));
                }
              }}
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelectedId("");
              setDraft(makeEmptyDraft(branches[0]?.id || ""));
              setStudioTab("identity");
            }}
          >
            <Plus size={13} /> New Billing Profile
          </Button>
          {!draft.id && <Badge tone="amber">Creating New Profile</Badge>}
        </div>

        <Button
          size="sm"
          isLoading={saveMut.isPending}
          disabled={!draft.profileName.trim() || !draft.billingEntityName.trim() || !draft.addressLine.trim()}
          onClick={() => saveMut.mutate(draft)}
        >
          <Save size={13} /> {draft.id ? "Save Billing Profile" : "Create Billing Profile"}
        </Button>
      </div>

      {/* Studio Inner Sub-Tabs */}
      <Tabs
        activeTab={studioTab}
        onChange={setStudioTab}
        tabs={[
          { id: "identity", label: "1. Brand Identity, Legal & Assets" },
          { id: "gst", label: "2. GST Tax Invoice Style" },
          { id: "non-gst", label: "3. Non-GST Normal Invoice Style" },
          { id: "preview", label: "4. Live Preview (GST / Non-GST)" },
        ]}
      />

      {/* TAB 1: BRAND IDENTITY, LEGAL METADATA & ASSETS */}
      {studioTab === "identity" && (
        <Card>
          <CardContent className="pt-5 space-y-5">
            <SectionHeading title="Profile Scope & Company Brand Heading" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <Label required>Profile Name</Label>
                <Input value={draft.profileName} onChange={(e) => setDraft({ ...draft, profileName: e.target.value })} placeholder="HQ Default Billing Profile" />
              </div>
              <div>
                <Label>Linked Branch (Optional)</Label>
                <SearchableSelect
                  options={branches.map((b) => ({ value: b.id, label: b.name, badge: b.branchCode }))}
                  value={draft.branchId}
                  onChange={(val) => setDraft({ ...draft, branchId: val, subBranchId: "" })}
                  placeholder="Company-wide default..."
                />
              </div>
              <div>
                <Label>Linked Sub-Branch (Optional)</Label>
                <SearchableSelect
                  options={subBranchOpts}
                  value={draft.subBranchId}
                  isDisabled={subBranchOpts.length === 0}
                  onChange={(val) => setDraft({ ...draft, subBranchId: val })}
                  placeholder="All sub-branches..."
                />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input type="checkbox" checked={draft.isDefault} onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })} className="accent-primary" />
                  <span>Set as Default Profile</span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <Label required>Legal Billing Entity Name</Label>
                <Input value={draft.billingEntityName} onChange={(e) => setDraft({ ...draft, billingEntityName: e.target.value })} placeholder="Full Registered Company Name" />
              </div>
              <div>
                <Label>Top Spaced Brand Title</Label>
                <Input value={draft.brandTitle} onChange={(e) => setDraft({ ...draft, brandTitle: e.target.value })} placeholder="e.g. SAAMPARK" />
              </div>
              <div>
                <Label>Trademark Symbol</Label>
                <Input value={draft.trademarkSymbol} onChange={(e) => setDraft({ ...draft, trademarkSymbol: e.target.value })} placeholder="TM or ®" />
              </div>
              <div className="sm:col-span-2">
                <Label>Brand Subtitle (Under Main Title)</Label>
                <Input value={draft.brandSubtitle} onChange={(e) => setDraft({ ...draft, brandSubtitle: e.target.value })} placeholder="TECHNOLOGY & RESEARCH PRIVATE LIMITED" />
              </div>
              <div className="sm:col-span-2">
                <Label>Certification / ISO Badge Text (Blank = Hidden)</Label>
                <Input value={draft.certificationBadgeText} onChange={(e) => setDraft({ ...draft, certificationBadgeText: e.target.value })} placeholder="AN ISO 9001:2015 CERTIFIED COMPANY" />
              </div>
            </div>

            <SectionHeading title="Legal Registrations & Contact Bar" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div><Label>CIN</Label><Input value={draft.cin} onChange={(e) => setDraft({ ...draft, cin: e.target.value })} className="font-mono uppercase" placeholder="U58200..." /></div>
              <div><Label>GSTIN</Label><Input value={draft.gstin} onChange={(e) => setDraft({ ...draft, gstin: e.target.value })} className="font-mono uppercase" placeholder="19..." /></div>
              <div><Label>MSME / Udyam No.</Label><Input value={draft.msmeUdyamNo} onChange={(e) => setDraft({ ...draft, msmeUdyamNo: e.target.value })} className="font-mono uppercase" placeholder="UDYAM-..." /></div>
              <div><Label>PAN</Label><Input value={draft.pan} onChange={(e) => setDraft({ ...draft, pan: e.target.value })} className="font-mono uppercase" placeholder="AABCS..." /></div>
              <div><Label>Support / Helpline Phone(s)</Label><Input value={draft.supportPhone} onChange={(e) => setDraft({ ...draft, supportPhone: e.target.value })} placeholder="+91 ... / +91 ..." /></div>
              <div><Label>Support / Billing Email</Label><Input value={draft.supportEmail} onChange={(e) => setDraft({ ...draft, supportEmail: e.target.value })} placeholder="info@company.com" /></div>
              <div className="sm:col-span-2"><Label>Website URL(s)</Label><Input value={draft.websiteUrl} onChange={(e) => setDraft({ ...draft, websiteUrl: e.target.value })} placeholder="www.company.com" /></div>
            </div>

            <SectionHeading title="Head Office Address & Authorized Signatory" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2 lg:col-span-4">
                <Label required>Office Address Line</Label>
                <Input value={draft.addressLine} onChange={(e) => setDraft({ ...draft, addressLine: e.target.value })} placeholder="Street, Area, District, State - Pincode, India" />
              </div>
              <div>
                <Label>Pincode (Auto-Fill)</Label>
                <div className="flex gap-1.5">
                  <Input value={draft.pincode} onChange={(e) => setDraft({ ...draft, pincode: e.target.value })} className="font-mono" placeholder="721124" />
                  <Button size="icon" variant="secondary" onClick={lookupPincode} isLoading={lookingUpPin} title="Lookup India Post Pincode">
                    <Search size={13} />
                  </Button>
                </div>
              </div>
              <div><Label>City</Label><Input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} /></div>
              <div><Label>State</Label><Input value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })} /></div>
              <div><Label required>GST State Code</Label><Input value={draft.stateCode} onChange={(e) => setDraft({ ...draft, stateCode: e.target.value })} className="font-mono" placeholder="19" /></div>

              <div><Label>Authorized Signatory Name</Label><Input value={draft.authorizedSignatory} onChange={(e) => setDraft({ ...draft, authorizedSignatory: e.target.value })} /></div>
              <div><Label>Signatory Role / Title</Label><Input value={draft.authorizedSignatoryTitle} onChange={(e) => setDraft({ ...draft, authorizedSignatoryTitle: e.target.value })} placeholder="Branch Manager / Director" /></div>
              <div className="sm:col-span-2"><Label>Digital Authorization Note</Label><Input value={draft.digitalAuthNote} onChange={(e) => setDraft({ ...draft, digitalAuthNote: e.target.value })} placeholder="DIGITALLY AUTHORIZED" /></div>
            </div>

            <SectionHeading title="Brand Logo, Separate GST / Non-GST Payment QRs, Signature & Stamp" />
            {!draft.id ? (
              <p className="text-xs text-amber-600 font-semibold">
                Save the profile first using &quot;Create Billing Profile&quot; above to enable image uploads.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  { field: "invoiceLogoUrl", label: "Company Logo" },
                  { field: "gstPaymentQrUrl", label: "GST Payment QR" },
                  { field: "nonGstPaymentQrUrl", label: "Non-GST Payment QR" },
                  { field: "signatureImageUrl", label: "Authorized Signature" },
                  { field: "companyStampUrl", label: "Company Stamp Seal" },
                ].map((asset) => {
                  const url = activeSavedProfile?.[asset.field as keyof BillingProfileFull] as string | null | undefined;
                  return (
                    <div key={asset.field} className="border border-border rounded-sm p-2.5 space-y-2 bg-muted/20">
                      <p className="text-[11px] font-bold text-foreground truncate">{asset.label}</p>
                      {url ? (
                        <img src={resolveUploadUrl(url)} alt={asset.label} className="h-20 w-full object-contain bg-white border border-border rounded-sm p-1" />
                      ) : (
                        <div className="h-20 flex items-center justify-center text-[10px] text-muted-foreground bg-surface border border-dashed border-border rounded-sm">
                          Not uploaded
                        </div>
                      )}
                      <label className="inline-flex items-center justify-center gap-1 w-full h-7 text-[11px] font-semibold border border-border rounded-sm bg-surface hover:bg-surface-hover cursor-pointer">
                        <Upload size={11} /> Upload Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => uploadAsset(asset.field, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: GST TAX INVOICE STYLE */}
      {studioTab === "gst" && (
        <Card>
          <CardContent className="pt-5">
            <BillingModeStyleEditor
              modeLabel="GST"
              value={draft.gst}
              onChange={(nextGst) => setDraft({ ...draft, gst: nextGst })}
            />
          </CardContent>
        </Card>
      )}

      {/* TAB 3: NON-GST NORMAL INVOICE STYLE */}
      {studioTab === "non-gst" && (
        <Card>
          <CardContent className="pt-5">
            <BillingModeStyleEditor
              modeLabel="NON_GST"
              value={draft.nonGst}
              onChange={(nextNonGst) => setDraft({ ...draft, nonGst: nextNonGst })}
            />
          </CardContent>
        </Card>
      )}

      {/* TAB 4: LIVE INTERACTIVE PREVIEW (GST / NON-GST + TEST PRINT) */}
      {studioTab === "preview" && (
        <div className="space-y-3">
          <div className="card-3d p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={previewMode === "GST" ? "primary" : "secondary"}
                onClick={() => setPreviewMode("GST")}
              >
                <Eye size={13} /> Preview GST Tax Invoice
              </Button>
              <Button
                size="sm"
                variant={previewMode === "NON_GST" ? "primary" : "secondary"}
                onClick={() => setPreviewMode("NON_GST")}
              >
                <Receipt size={13} /> Preview Non-GST Normal Invoice
              </Button>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                printHtmlDocument(
                  buildInvoicePrintHtml(
                    previewInvoice,
                    previewMode === "GST" ? draft.gst.theme : draft.nonGst.theme
                  ),
                  `Sample-${previewMode}-Invoice`
                )
              }
            >
              <Printer size={13} /> Test Print A4 PDF
            </Button>
          </div>

          <InvoiceDocumentView
            invoice={previewInvoice}
            themeOverride={previewMode === "GST" ? draft.gst.theme : draft.nonGst.theme}
          />
        </div>
      )}
    </div>
  );
}
