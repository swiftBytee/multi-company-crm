"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  CreditCard,
  IdCard as IdCardIcon,
  Image as ImageIcon,
  Palette,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { Label } from "@/common/components/ui/label";

export interface CustomIdField {
  label: string;
  value: string;
  side: "FRONT" | "BACK";
}

export interface IdCardDesignConfig {
  cardOrientation: "VERTICAL" | "HORIZONTAL";
  accentColorHex: string;
  headerTitle: string;
  headerSubtitle: string;
  footerNote: string;
  customLogoUrl: string;
  authorizedSignatory: string;
  signatureImageUrl: string;
  emergencyHelpline: string;
  backInstructions: string;
  backAddress: string;
  customFields: CustomIdField[];
  showBloodGroup: boolean;
  showDepartment: boolean;
  showValidUntil: boolean;
  showQrCode: boolean;
}

interface IdCardRecordDetail {
  id: string;
  cardNumber: string;
  versionNo: number;
  status: string;
  holderPhotoUrl: string | null;
  designationLabel: string;
  departmentLabel: string | null;
  bloodGroup: string | null;
  emergencyPhone: string | null;
  validUntil: string | null;
  qrDataUrl?: string;
  employee: {
    id: string;
    employeeCode: string;
    employmentType: string;
    user: { fullName: string; email?: string; phone?: string | null; avatarUrl: string | null };
    branch: { name: string; city: string };
  };
  issuerBrand: {
    companyName: string;
    logoUrl: string | null;
    addressLine: string | null;
    supportPhone: string | null;
    websiteUrl: string | null;
  };
  designTemplate?: {
    id: string;
    cardOrientation: "VERTICAL" | "HORIZONTAL";
    accentColorHex: string;
    frontThemeJson?: Record<string, unknown> | null;
    backThemeJson?: Record<string, unknown> | null;
  } | null;
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  employmentType: string;
  user: { fullName: string; avatarUrl?: string | null };
}

interface IdCardStudioModalProps {
  visible: boolean;
  editCardId: string | null;
  employees: EmployeeOption[];
  onClose: () => void;
  onSuccess?: (cardId: string) => void;
}

const ACCENT_PRESETS = [
  { name: "Royal Navy", hex: "#0f2347" },
  { name: "Electric Blue", hex: "#1d4ed8" },
  { name: "Emerald", hex: "#0f766e" },
  { name: "Royal Violet", hex: "#6d28d9" },
  { name: "Crimson", hex: "#be123c" },
  { name: "Obsidian", hex: "#18181b" },
];

const DEFAULT_DESIGN: IdCardDesignConfig = {
  cardOrientation: "VERTICAL",
  accentColorHex: "#0f2347",
  headerTitle: "",
  headerSubtitle: "OFFICIAL IDENTITY CARD",
  footerNote: "VERIFIED STAFF • AUTHORIZED PERSONNEL",
  customLogoUrl: "",
  authorizedSignatory: "Authorized Signatory",
  signatureImageUrl: "",
  emergencyHelpline: "",
  backInstructions:
    "This card is the property of the issuing organization. If found, please return to the nearest branch office or scan QR to verify.",
  backAddress: "",
  customFields: [],
  showBloodGroup: true,
  showDepartment: true,
  showValidUntil: true,
  showQrCode: true,
};

export function IdCardStudioModal({
  visible,
  editCardId,
  employees,
  onClose,
  onSuccess,
}: IdCardStudioModalProps) {
  const qc = useQueryClient();
  const isEdit = Boolean(editCardId);
  const [section, setSection] = useState<"identity" | "design" | "custom">("identity");

  // Identity fields
  const [empId, setEmpId] = useState("");
  const [allowOverride, setAllowOverride] = useState(false);
  const [designationLabel, setDesignationLabel] = useState("");
  const [departmentLabel, setDepartmentLabel] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [holderPhotoUrl, setHolderPhotoUrl] = useState("");

  // Design fields
  const [design, setDesign] = useState<IdCardDesignConfig>(DEFAULT_DESIGN);
  const [uploadingTarget, setUploadingTarget] = useState<"photo" | "logo" | "signature" | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  const { data: editCard, isLoading: loadingEdit } = useQuery({
    queryKey: ["doc-idcard-studio", editCardId],
    enabled: visible && Boolean(editCardId),
    queryFn: async () => (await apiClient.get<IdCardRecordDetail>(`/api/documents/id-cards/${editCardId}`)).data,
  });

  useEffect(() => {
    if (!visible) return;
    if (!editCardId) {
      setSection("identity");
      setEmpId("");
      setAllowOverride(false);
      setDesignationLabel("");
      setDepartmentLabel("");
      setBloodGroup("");
      setEmergencyPhone("");
      setValidUntil("");
      setHolderPhotoUrl("");
      setDesign(DEFAULT_DESIGN);
      return;
    }
    if (editCard) {
      setSection("identity");
      setEmpId(editCard.employee.id);
      setDesignationLabel(editCard.designationLabel || "");
      setDepartmentLabel(editCard.departmentLabel || "");
      setBloodGroup(editCard.bloodGroup || "");
      setEmergencyPhone(editCard.emergencyPhone || "");
      setValidUntil(editCard.validUntil ? String(editCard.validUntil).slice(0, 10) : "");
      setHolderPhotoUrl(editCard.holderPhotoUrl || editCard.employee.user.avatarUrl || "");

      const ft = (editCard.designTemplate?.frontThemeJson ?? {}) as Record<string, unknown>;
      const bt = (editCard.designTemplate?.backThemeJson ?? {}) as Record<string, unknown>;
      const rawCustom = Array.isArray(bt.customFields) ? (bt.customFields as CustomIdField[]) : [];

      setDesign({
        cardOrientation: editCard.designTemplate?.cardOrientation ?? "VERTICAL",
        accentColorHex: editCard.designTemplate?.accentColorHex ?? "#0f2347",
        headerTitle: typeof ft.headerTitle === "string" ? ft.headerTitle : editCard.issuerBrand.companyName,
        headerSubtitle: typeof ft.headerSubtitle === "string" ? ft.headerSubtitle : "OFFICIAL IDENTITY CARD",
        footerNote: typeof ft.footerNote === "string" ? ft.footerNote : "VERIFIED STAFF • AUTHORIZED PERSONNEL",
        customLogoUrl: typeof ft.customLogoUrl === "string" ? ft.customLogoUrl : editCard.issuerBrand.logoUrl || "",
        authorizedSignatory: typeof ft.authorizedSignatory === "string" ? ft.authorizedSignatory : "Authorized Signatory",
        signatureImageUrl: typeof ft.signatureImageUrl === "string" ? ft.signatureImageUrl : "",
        showBloodGroup: typeof ft.showBloodGroup === "boolean" ? ft.showBloodGroup : true,
        showDepartment: typeof ft.showDepartment === "boolean" ? ft.showDepartment : true,
        showValidUntil: typeof ft.showValidUntil === "boolean" ? ft.showValidUntil : true,
        showQrCode: typeof bt.showQrCode === "boolean" ? bt.showQrCode : true,
        emergencyHelpline:
          typeof bt.emergencyHelpline === "string" ? bt.emergencyHelpline : editCard.issuerBrand.supportPhone || "",
        backInstructions:
          typeof bt.backInstructions === "string"
            ? bt.backInstructions
            : DEFAULT_DESIGN.backInstructions,
        backAddress: typeof bt.backAddress === "string" ? bt.backAddress : editCard.issuerBrand.addressLine || "",
        customFields: rawCustom.map((f) => ({
          label: String(f.label ?? ""),
          value: String(f.value ?? ""),
          side: f.side === "FRONT" ? "FRONT" : "BACK",
        })),
      });
    }
  }, [visible, editCardId, editCard]);

  const handleImageUpload = async (file: File | undefined, target: "photo" | "logo" | "signature") => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (PNG, JPG, WebP).");
      return;
    }
    setUploadingTarget(target);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiClient.post<{ fileUrl: string }>("/api/collab/files/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const url = res.data.fileUrl;
      if (target === "photo") setHolderPhotoUrl(url);
      else if (target === "logo") setDesign((d) => ({ ...d, customLogoUrl: url }));
      else setDesign((d) => ({ ...d, signatureImageUrl: url }));
      toast.success("Image uploaded successfully.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Image upload failed";
      toast.error(msg);
    } finally {
      setUploadingTarget(null);
    }
  };

  const addCustomField = () => {
    setDesign((d) => ({
      ...d,
      customFields: [...d.customFields, { label: "Field Label", value: "", side: "FRONT" }],
    }));
  };

  const updateCustomField = (idx: number, patch: Partial<CustomIdField>) => {
    setDesign((d) => ({
      ...d,
      customFields: d.customFields.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const removeCustomField = (idx: number) => {
    setDesign((d) => ({
      ...d,
      customFields: d.customFields.filter((_, i) => i !== idx),
    }));
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const cleanedCustomFields = design.customFields.filter((f) => f.label.trim() && f.value.trim());
      const designConfig = {
        ...design,
        customFields: cleanedCustomFields,
        headerTitle: design.headerTitle.trim() || undefined,
        headerSubtitle: design.headerSubtitle.trim() || undefined,
        footerNote: design.footerNote.trim() || undefined,
        customLogoUrl: design.customLogoUrl.trim() || undefined,
        authorizedSignatory: design.authorizedSignatory.trim() || undefined,
        signatureImageUrl: design.signatureImageUrl.trim() || undefined,
        emergencyHelpline: design.emergencyHelpline.trim() || undefined,
        backInstructions: design.backInstructions.trim() || undefined,
        backAddress: design.backAddress.trim() || undefined,
      };

      if (isEdit && editCardId) {
        return apiClient.patch<{ id: string }>(`/api/documents/id-cards/${editCardId}`, {
          validUntil: validUntil || null,
          holderPhotoUrl: holderPhotoUrl.trim() || null,
          designationLabel: designationLabel.trim() || undefined,
          departmentLabel: departmentLabel.trim() || null,
          bloodGroup: bloodGroup.trim() || null,
          emergencyPhone: emergencyPhone.trim() || null,
          designConfig,
        });
      }

      if (!empId) throw new Error("Please select an employee first.");
      return apiClient.post<{ id: string }>("/api/documents/id-cards/issue", {
        employeeId: empId,
        allowNonFullTimeOverride: allowOverride,
        validUntil: validUntil || undefined,
        holderPhotoUrl: holderPhotoUrl.trim() || undefined,
        designationLabel: designationLabel.trim() || undefined,
        departmentLabel: departmentLabel.trim() || undefined,
        bloodGroup: bloodGroup.trim() || undefined,
        emergencyPhone: emergencyPhone.trim() || undefined,
        designConfig,
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["doc-id-cards"] });
      if (editCardId) qc.invalidateQueries({ queryKey: ["doc-idcard-detail", editCardId] });
      toast.success(isEdit ? "ID Card updated successfully!" : "Employee ID Card issued with live QR!");
      onSuccess?.(res.data.id);
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save ID Card");
    },
  });

  // Live preview computed values
  const selectedEmp = employees.find((e) => e.id === empId);
  const previewName = isEdit
    ? editCard?.employee.user.fullName ?? "Employee Name"
    : selectedEmp?.user.fullName ?? "Employee Full Name";
  const previewCode = isEdit
    ? editCard?.employee.employeeCode ?? "EMP-001"
    : selectedEmp?.employeeCode ?? "EMP-001";
  const previewEmpType = isEdit
    ? editCard?.employee.employmentType ?? "FULL_TIME"
    : selectedEmp?.employmentType ?? "FULL_TIME";
  const previewBranch = editCard?.employee.branch.name ?? "Head Office";
  const previewCardNo = editCard?.cardNumber ?? "ID-PREVIEW-001";
  const previewPhoto = holderPhotoUrl || selectedEmp?.user.avatarUrl || "";
  const previewLogo = design.customLogoUrl || editCard?.issuerBrand.logoUrl || "";
  const previewOrg = design.headerTitle.trim() || editCard?.issuerBrand.companyName || "SAAMPARK GROUP";
  const frontCustom = design.customFields.filter((f) => f.side === "FRONT" && (f.label.trim() || f.value.trim()));
  const backCustom = design.customFields.filter((f) => f.side === "BACK" && (f.label.trim() || f.value.trim()));
  const isHorizontal = design.cardOrientation === "HORIZONTAL";

  return (
    <AppPopup
      visible={visible}
      onClose={onClose}
      title={isEdit ? `Edit ID Card — ${editCard?.cardNumber ?? ""}` : "ID Card Design Studio"}
      subtitle="Customize layout, upload photos/logo/signature, place custom text fields, and preview Front & Back in real time."
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => saveMut.mutate()}
            isLoading={saveMut.isPending}
            disabled={loadingEdit || (!isEdit && !empId)}
          >
            <Sparkles size={14} />
            {isEdit ? "Save ID Card Changes" : "Issue & Generate Live QR"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Studio Controls */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted/60 border border-border">
            {[
              { id: "identity", label: "Identity & Photo", icon: User },
              { id: "design", label: "Design & Branding", icon: Palette },
              { id: "custom", label: "Custom Text & Back", icon: CreditCard },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id as typeof section)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-card text-foreground shadow-sm border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon size={13} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {section === "identity" && (
            <div className="space-y-3.5 rounded-xl border border-border bg-card/50 p-4">
              {!isEdit ? (
                <div className="space-y-2">
                  <Label required>Employee (Full-Time by default)</Label>
                  <SearchableSelect
                    options={employees.map((e) => ({
                      value: e.id,
                      label: e.user.fullName,
                      badge: e.employmentType,
                      subtitle: e.employeeCode,
                    }))}
                    value={empId}
                    onChange={setEmpId}
                    placeholder="Search employee..."
                  />
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={allowOverride}
                      onChange={(e) => setAllowOverride(e.target.checked)}
                      className="accent-primary"
                    />
                    <span>Explicit Admin Override for Non-Full-Time</span>
                  </label>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-xs">
                  <div>
                    <p className="font-bold text-foreground">{previewName}</p>
                    <p className="font-mono text-muted-foreground">
                      {previewCode} • {previewCardNo}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-semibold text-[11px]">
                    Editing Active Card
                  </span>
                </div>
              )}

              {/* Employee Photo Upload */}
              <div className="space-y-1.5">
                <Label>Employee Photo (Direct Upload or URL)</Label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-lg border border-border bg-muted flex items-center justify-center overflow-hidden shrink-0">
                    {previewPhoto ? (
                      <img src={resolveUploadUrl(previewPhoto)} alt="Photo" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={20} className="text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="flex gap-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e.target.files?.[0], "photo")}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        isLoading={uploadingTarget === "photo"}
                        onClick={() => photoInputRef.current?.click()}
                      >
                        <Upload size={12} /> Upload Photo
                      </Button>
                      {holderPhotoUrl && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => setHolderPhotoUrl("")}>
                          Clear
                        </Button>
                      )}
                    </div>
                    <Input
                      value={holderPhotoUrl}
                      onChange={(e) => setHolderPhotoUrl(e.target.value)}
                      placeholder="Or paste image URL..."
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Designation Label</Label>
                  <Input
                    value={designationLabel}
                    onChange={(e) => setDesignationLabel(e.target.value)}
                    placeholder="e.g. Senior Software Engineer"
                  />
                </div>
                <div>
                  <Label>Department Label</Label>
                  <Input
                    value={departmentLabel}
                    onChange={(e) => setDepartmentLabel(e.target.value)}
                    placeholder="e.g. Technology & Engineering"
                  />
                </div>
                <div>
                  <Label>Blood Group</Label>
                  <Input
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    placeholder="e.g. O+"
                  />
                </div>
                <div>
                  <Label>Emergency Phone</Label>
                  <Input
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                  />
                </div>
                <div>
                  <Label>Valid Until</Label>
                  <Input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {section === "design" && (
            <div className="space-y-4 rounded-xl border border-border bg-card/50 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Card Orientation</Label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {(["VERTICAL", "HORIZONTAL"] as const).map((orient) => (
                      <button
                        key={orient}
                        type="button"
                        onClick={() => setDesign((d) => ({ ...d, cardOrientation: orient }))}
                        className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                          design.cardOrientation === orient
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {orient === "VERTICAL" ? "Portrait (CR80)" : "Landscape (CR80)"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label>Theme Accent Color</Label>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {ACCENT_PRESETS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        title={p.name}
                        onClick={() => setDesign((d) => ({ ...d, accentColorHex: p.hex }))}
                        className="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                        style={{
                          backgroundColor: p.hex,
                          borderColor: design.accentColorHex === p.hex ? "#fff" : "transparent",
                          boxShadow: design.accentColorHex === p.hex ? `0 0 0 2px ${p.hex}` : undefined,
                        }}
                      >
                        {design.accentColorHex === p.hex && <Check size={12} className="text-white" />}
                      </button>
                    ))}
                    <input
                      type="color"
                      value={design.accentColorHex}
                      onChange={(e) => setDesign((d) => ({ ...d, accentColorHex: e.target.value }))}
                      className="w-7 h-7 rounded cursor-pointer border border-border bg-transparent p-0"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Header Organization Title</Label>
                  <Input
                    value={design.headerTitle}
                    onChange={(e) => setDesign((d) => ({ ...d, headerTitle: e.target.value }))}
                    placeholder="Defaults to Company Brand Name"
                  />
                </div>
                <div>
                  <Label>Header Subtitle / Badge</Label>
                  <Input
                    value={design.headerSubtitle}
                    onChange={(e) => setDesign((d) => ({ ...d, headerSubtitle: e.target.value }))}
                    placeholder="OFFICIAL IDENTITY CARD"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Front Footer Strip Text</Label>
                  <Input
                    value={design.footerNote}
                    onChange={(e) => setDesign((d) => ({ ...d, footerNote: e.target.value }))}
                    placeholder="VERIFIED STAFF • AUTHORIZED PERSONNEL"
                  />
                </div>
              </div>

              {/* Logo & Signature Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 rounded-lg border border-border p-3 bg-background/60">
                  <Label>Custom Logo Upload</Label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files?.[0], "logo")}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      isLoading={uploadingTarget === "logo"}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload size={12} /> Upload Logo
                    </Button>
                    {design.customLogoUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDesign((d) => ({ ...d, customLogoUrl: "" }))}
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-border p-3 bg-background/60">
                  <Label>Authorized Signature Image</Label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={sigInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files?.[0], "signature")}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      isLoading={uploadingTarget === "signature"}
                      onClick={() => sigInputRef.current?.click()}
                    >
                      <Upload size={12} /> Upload Signature
                    </Button>
                    {design.signatureImageUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDesign((d) => ({ ...d, signatureImageUrl: "" }))}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <Label>Authorized Signatory Caption</Label>
                <Input
                  value={design.authorizedSignatory}
                  onChange={(e) => setDesign((d) => ({ ...d, authorizedSignatory: e.target.value }))}
                  placeholder="Authorized Signatory"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                {[
                  { key: "showDepartment", label: "Show Dept" },
                  { key: "showBloodGroup", label: "Show Blood" },
                  { key: "showValidUntil", label: "Show Validity" },
                  { key: "showQrCode", label: "Show Back QR" },
                ].map((tog) => (
                  <label key={tog.key} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(design[tog.key as keyof IdCardDesignConfig])}
                      onChange={(e) =>
                        setDesign((d) => ({ ...d, [tog.key]: e.target.checked }))
                      }
                      className="accent-primary"
                    />
                    <span>{tog.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {section === "custom" && (
            <div className="space-y-4 rounded-xl border border-border bg-card/50 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Back Office Address</Label>
                  <Input
                    value={design.backAddress}
                    onChange={(e) => setDesign((d) => ({ ...d, backAddress: e.target.value }))}
                    placeholder="Defaults to Brand Address"
                  />
                </div>
                <div>
                  <Label>Back Emergency Helpline</Label>
                  <Input
                    value={design.emergencyHelpline}
                    onChange={(e) => setDesign((d) => ({ ...d, emergencyHelpline: e.target.value }))}
                    placeholder="Defaults to Brand Support Phone"
                  />
                </div>
              </div>

              <div>
                <Label>Back Side Instructions / Terms</Label>
                <Textarea
                  rows={2}
                  value={design.backInstructions}
                  onChange={(e) => setDesign((d) => ({ ...d, backInstructions: e.target.value }))}
                />
              </div>

              <div className="space-y-2.5 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Custom Text Fields (Place on Front or Back)</Label>
                    <p className="text-[11px] text-muted-foreground">
                      Add extra lines such as Aadhaar/PAN Last 4, Shift, Access Zone, Reporting Manager, etc.
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={addCustomField}>
                    <Plus size={12} /> Add Text Field
                  </Button>
                </div>

                {design.customFields.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic py-2">
                    No custom text fields added yet. Click &ldquo;Add Text Field&rdquo; to place custom text on either side.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {design.customFields.map((field, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <Input
                          className="col-span-4 h-8 text-xs"
                          value={field.label}
                          onChange={(e) => updateCustomField(idx, { label: e.target.value })}
                          placeholder="Label (e.g. Zone)"
                        />
                        <Input
                          className="col-span-5 h-8 text-xs"
                          value={field.value}
                          onChange={(e) => updateCustomField(idx, { value: e.target.value })}
                          placeholder="Value (e.g. HQ Floor 3)"
                        />
                        <select
                          value={field.side}
                          onChange={(e) =>
                            updateCustomField(idx, { side: e.target.value === "FRONT" ? "FRONT" : "BACK" })
                          }
                          className="col-span-2 h-8 rounded-md border border-border bg-background px-1.5 text-[11px] font-semibold"
                        >
                          <option value="FRONT">FRONT</option>
                          <option value="BACK">BACK</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removeCustomField(idx)}
                          className="col-span-1 flex items-center justify-center text-rose-500 hover:text-rose-600 cursor-pointer"
                          title="Remove field"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live CR80 Front + Back Preview */}
        <div className="lg:col-span-5">
          <div className="sticky top-2 rounded-xl border border-border bg-muted/35 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <IdCardIcon size={14} className="text-primary" /> Live CR80 Preview
              </span>
              <span className="text-[11px] font-mono text-muted-foreground">
                {isHorizontal ? "85.6 × 54 mm (Landscape)" : "54 × 85.6 mm (Portrait)"}
              </span>
            </div>

            <div className="flex flex-col items-center gap-4">
              {/* FRONT PREVIEW */}
              <div
                className={`rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg overflow-hidden flex flex-col justify-between transition-all ${
                  isHorizontal ? "w-[330px] min-h-[208px]" : "w-[235px] min-h-[368px]"
                }`}
              >
                <div
                  className="text-white px-3 py-2.5 text-center"
                  style={{
                    background: `linear-gradient(135deg, #0a1128 0%, ${design.accentColorHex} 100%)`,
                  }}
                >
                  <div className={`flex items-center ${isHorizontal ? "justify-between text-left gap-2" : "flex-col justify-center gap-1"}`}>
                    {previewLogo && (
                      <img
                        src={resolveUploadUrl(previewLogo)}
                        alt="Logo"
                        className="h-7 max-w-[110px] object-contain bg-white/95 px-1.5 py-0.5 rounded"
                      />
                    )}
                    <div>
                      <p className="text-[10.5px] font-black uppercase tracking-wide leading-tight">
                        {previewOrg}
                      </p>
                      {design.headerSubtitle && (
                        <p className="text-[8.5px] font-semibold tracking-widest opacity-85 uppercase">
                          {design.headerSubtitle}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className={`p-3 flex-1 flex ${isHorizontal ? "flex-row items-center gap-3 text-left" : "flex-col items-center text-center justify-center gap-1.5"}`}>
                  {previewPhoto ? (
                    <img
                      src={resolveUploadUrl(previewPhoto)}
                      alt={previewName}
                      className={`${isHorizontal ? "w-20 h-24" : "w-20 h-20"} rounded-lg object-cover shrink-0 border-2`}
                      style={{ borderColor: design.accentColorHex }}
                    />
                  ) : (
                    <div
                      className={`${isHorizontal ? "w-20 h-24" : "w-20 h-20"} rounded-lg bg-slate-100 flex items-center justify-center font-black text-xl shrink-0 border-2`}
                      style={{ borderColor: design.accentColorHex, color: design.accentColorHex }}
                    >
                      {previewName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 w-full space-y-1">
                    <p className="text-xs font-black text-slate-900 truncate">{previewName}</p>
                    <p className="text-[10px] font-extrabold uppercase truncate" style={{ color: design.accentColorHex }}>
                      {designationLabel || "EMPLOYEE DESIGNATION"}
                    </p>
                    {design.showDepartment && departmentLabel && (
                      <p className="text-[9.5px] text-slate-500 truncate">{departmentLabel}</p>
                    )}

                    <div className="pt-1.5 mt-1 border-t border-slate-200 text-[9.5px] space-y-0.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Emp ID</span>
                        <strong className="font-mono">{previewCode}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Card No</span>
                        <strong className="font-mono">{previewCardNo}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Branch</span>
                        <strong className="truncate">{previewBranch}</strong>
                      </div>
                      {design.showBloodGroup && bloodGroup && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Blood</span>
                          <strong>{bloodGroup}</strong>
                        </div>
                      )}
                      {design.showValidUntil && validUntil && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Valid Till</span>
                          <strong>{validUntil}</strong>
                        </div>
                      )}
                      {frontCustom.map((cf, i) => (
                        <div key={i} className="flex justify-between gap-2">
                          <span className="text-slate-500 truncate">{cf.label || "Field"}</span>
                          <strong className="truncate">{cf.value || "—"}</strong>
                        </div>
                      ))}
                    </div>

                    {(design.signatureImageUrl || design.authorizedSignatory) && (
                      <div className="pt-1 flex flex-col items-end">
                        {design.signatureImageUrl && (
                          <img
                            src={resolveUploadUrl(design.signatureImageUrl)}
                            alt="Signature"
                            className="h-5 object-contain"
                          />
                        )}
                        <span className="text-[8px] font-semibold text-slate-500 border-t border-slate-300 px-1">
                          {design.authorizedSignatory || "Authorized Signatory"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="text-white text-[8.5px] font-extrabold text-center py-1.5 px-2 uppercase tracking-wider"
                  style={{ backgroundColor: "#0a1128" }}
                >
                  {design.footerNote || `${previewEmpType.replaceAll("_", " ")} • VERIFIED STAFF`}
                </div>
              </div>

              {/* BACK PREVIEW */}
              <div
                className={`rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg overflow-hidden flex flex-col justify-between transition-all ${
                  isHorizontal ? "w-[330px] min-h-[208px]" : "w-[235px] min-h-[340px]"
                }`}
              >
                <div
                  className="text-white py-2 px-3 text-center text-[9.5px] font-black uppercase tracking-wider"
                  style={{
                    background: `linear-gradient(135deg, #0a1128 0%, ${design.accentColorHex} 100%)`,
                  }}
                >
                  SCAN TO VERIFY IDENTITY
                </div>

                <div className={`p-3 flex-1 flex ${isHorizontal ? "flex-row items-center gap-3" : "flex-col items-center justify-between gap-2"} text-center`}>
                  {design.showQrCode && (
                    <div className="p-1.5 border-2 border-[#0a1128] rounded bg-white shrink-0">
                      {editCard?.qrDataUrl ? (
                        <img src={editCard.qrDataUrl} alt="QR" className="w-20 h-20" />
                      ) : (
                        <div className="w-20 h-20 flex flex-col items-center justify-center bg-slate-50 text-slate-600">
                          <QrCode size={42} />
                          <span className="text-[8px] font-mono mt-0.5">LIVE QR</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex-1 space-y-1.5 text-[9.5px] text-slate-600 text-left w-full">
                    <p className="text-[9px] leading-snug">{design.backInstructions}</p>
                    {emergencyPhone && (
                      <p className="text-[9.5px]">
                        Emergency: <strong className="text-slate-900">{emergencyPhone}</strong>
                      </p>
                    )}
                    {backCustom.map((cf, i) => (
                      <div key={i} className="flex justify-between gap-2 border-t border-slate-100 pt-0.5">
                        <span className="text-slate-500 truncate">{cf.label || "Field"}</span>
                        <strong className="text-slate-900 truncate">{cf.value || "—"}</strong>
                      </div>
                    ))}
                    <div className="pt-1.5 border-t border-slate-200 text-[9px] text-slate-600">
                      <p className="font-bold text-slate-900 flex items-center gap-1">
                        <Building2 size={10} /> {design.backAddress || editCard?.issuerBrand.addressLine || previewBranch}
                      </p>
                      {(design.emergencyHelpline || editCard?.issuerBrand.supportPhone) && (
                        <p>Helpline: {design.emergencyHelpline || editCard?.issuerBrand.supportPhone}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-[#0a1128] text-white text-[8.5px] font-bold text-center py-1.5 px-2">
                  {editCard?.issuerBrand.websiteUrl || "OFFICIAL IDENTITY CARD"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppPopup>
  );
}
