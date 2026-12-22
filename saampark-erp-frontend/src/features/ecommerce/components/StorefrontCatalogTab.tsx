"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Edit3, Globe, Image as ImageIcon, Star, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient, resolveUploadUrl } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import {
  DELIVERY_TARGET_META,
  type ServiceDeliveryTarget,
  type StorefrontServiceRow,
} from "../types";

export function StorefrontCatalogTab({
  services,
  canEdit,
}: {
  services: StorefrontServiceRow[];
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<StorefrontServiceRow | null>(null);
  const [form, setForm] = useState({
    slug: "",
    deliveryTarget: "PROJECT" as ServiceDeliveryTarget,
    shortDescription: "",
    description: "",
    deliveryDays: "",
    hsnSacCode: "",
    gstRate: "18",
    isPublishedOnWeb: true,
    isFeatured: false,
  });

  const patchMut = useMutation({
    mutationFn: async ({ serviceId, body }: { serviceId: string; body: Record<string, unknown> }) =>
      apiClient.patch(`/api/ecommerce/catalog/${serviceId}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-catalog"] });
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-summary"] });
      toast.success("Storefront listing updated");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const uploadImgMut = useMutation({
    mutationFn: async ({ serviceId, file }: { serviceId: string; file: File }) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiClient.post(`/api/ecommerce/catalog/${serviceId}/thumbnail`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-ecommerce-catalog"] });
      toast.success("Service cover image uploaded");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
  });

  const openEdit = (s: StorefrontServiceRow) => {
    setEditing(s);
    setForm({
      slug: s.slug || s.resolvedSlug,
      deliveryTarget: s.resolvedDeliveryTarget,
      shortDescription: s.shortDescription || "",
      description: s.description || "",
      deliveryDays: s.deliveryDays ? String(s.deliveryDays) : "",
      hsnSacCode: s.hsnSacCode || "998314",
      gstRate: String(Number(s.gstRate ?? 18)),
      isPublishedOnWeb: s.isPublishedOnWeb,
      isFeatured: s.isFeatured,
    });
  };

  const filtered = services.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${s.name} ${s.code} ${s.resolvedSlug} ${s.category.name} ${s.resolvedDeliveryTarget}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-3 text-xs">
      <div className="surface-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-extrabold text-foreground">Storefront Services &amp; Complete-Circle Delivery Routing</p>
          <p className="text-[11px] text-muted-foreground">
            Control which services appear on <code className="font-mono text-primary">/api/v1/public/services</code> and which ERP module receives them when an order is confirmed.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search service, code, slug..." className="h-8 w-56" />
          <Link href="/services"><Button size="sm" variant="secondary">Manage Plans &amp; Prices</Button></Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {filtered.map((s) => {
          const minPrice = s.plans.length > 0 ? Math.min(...s.plans.map((p) => Number(p.basePrice))) : 0;
          const meta = DELIVERY_TARGET_META[s.resolvedDeliveryTarget];
          return (
            <div key={s.id} className={`card-3d p-4 space-y-3 flex flex-col justify-between ${!s.isPublishedOnWeb ? "opacity-70" : ""}`}>
              <div className="space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-16 h-16 rounded-sm border border-border bg-muted/50 overflow-hidden shrink-0 flex items-center justify-center">
                    {s.thumbnailUrl ? (
                      <img src={resolveUploadUrl(s.thumbnailUrl)} alt={s.name} className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={20} className="text-muted-foreground opacity-50" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10.5px] font-bold text-primary">{s.code}</span>
                      <div className="flex items-center gap-1">
                        {s.isFeatured && <Badge tone="amber">Featured</Badge>}
                        <Badge tone={s.isPublishedOnWeb ? "emerald" : "slate"}>{s.isPublishedOnWeb ? "Published" : "Hidden"}</Badge>
                      </div>
                    </div>
                    <h3 className="font-extrabold text-sm text-foreground truncate mt-0.5">{s.name}</h3>
                    <p className="text-[10.5px] text-muted-foreground truncate">
                      {s.category.name} • <span className="font-mono">/{s.resolvedSlug}</span>
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-muted-foreground line-clamp-2">
                  {s.shortDescription || s.description || "No public storefront description yet — click Edit Listing to add one."}
                </p>

                <div className="p-2 rounded-sm bg-muted/40 border border-border space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">On Order Confirm → Routes To:</span>
                    <Badge tone={meta.tone}>{meta.shortLabel}</Badge>
                  </div>
                  {canEdit && (
                    <select
                      value={s.resolvedDeliveryTarget}
                      onChange={(e) => patchMut.mutate({ serviceId: s.id, body: { deliveryTarget: e.target.value } })}
                      className="inputField h-7 text-[11px] font-semibold"
                    >
                      {(Object.keys(DELIVERY_TARGET_META) as ServiceDeliveryTarget[]).map((k) => (
                        <option key={k} value={k}>{DELIVERY_TARGET_META[k].label}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span>Plans: <strong>{s.plans.length}</strong> ({minPrice > 0 ? `From ₹${minPrice.toLocaleString("en-IN")}` : "No plan"})</span>
                  <span>GST {Number(s.gstRate)}% • {s.deliveryDays ? `${s.deliveryDays}d ETA` : "Flex ETA"}</span>
                </div>
              </div>

              {canEdit && (
                <div className="pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={s.isPublishedOnWeb ? "secondary" : "success"}
                      className="h-7 px-2 text-[11px]"
                      onClick={() => patchMut.mutate({ serviceId: s.id, body: { isPublishedOnWeb: !s.isPublishedOnWeb } })}
                    >
                      <Globe size={11} /> {s.isPublishedOnWeb ? "Hide" : "Publish"}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={`h-7 px-2 text-[11px] ${s.isFeatured ? "text-amber-600 border-amber-300" : ""}`}
                      onClick={() => patchMut.mutate({ serviceId: s.id, body: { isFeatured: !s.isFeatured } })}
                      title="Toggle Featured on Homepage"
                    >
                      <Star size={11} />
                    </Button>
                    <label className="inline-flex items-center gap-1 h-7 px-2 rounded-sm border border-border bg-surface hover:bg-muted text-[11px] font-semibold cursor-pointer">
                      <Upload size={11} /> Cover
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadImgMut.mutate({ serviceId: s.id, file: f });
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={() => openEdit(s)}>
                    <Edit3 size={11} /> Edit Listing
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <AppPopup
        visible={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Edit Public Listing — ${editing.name}` : "Edit Listing"}
        size="lg"
        footer={
          <>
            <Button
              size="sm"
              isLoading={patchMut.isPending}
              onClick={async () => {
                if (!editing) return;
                await patchMut.mutateAsync({
                  serviceId: editing.id,
                  body: {
                    slug: form.slug.trim() || null,
                    deliveryTarget: form.deliveryTarget,
                    shortDescription: form.shortDescription.trim() || null,
                    description: form.description.trim() || null,
                    deliveryDays: form.deliveryDays ? Number(form.deliveryDays) : null,
                    hsnSacCode: form.hsnSacCode.trim() || null,
                    gstRate: Number(form.gstRate || 0),
                    isPublishedOnWeb: form.isPublishedOnWeb,
                    isFeatured: form.isFeatured,
                  },
                });
                setEditing(null);
              }}
            >
              Save Storefront Settings
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div><Label>Public URL Slug</Label><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="website-development" className="font-mono" /></div>
          <div>
            <Label required>Complete-Circle Delivery Module</Label>
            <select value={form.deliveryTarget} onChange={(e) => setForm({ ...form, deliveryTarget: e.target.value as ServiceDeliveryTarget })} className="inputField">
              {(Object.keys(DELIVERY_TARGET_META) as ServiceDeliveryTarget[]).map((k) => (
                <option key={k} value={k}>{DELIVERY_TARGET_META[k].label}</option>
              ))}
            </select>
          </div>
          <div><Label>Estimated Delivery Days</Label><Input type="number" min={1} value={form.deliveryDays} onChange={(e) => setForm({ ...form, deliveryDays: e.target.value })} placeholder="e.g. 15" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>HSN / SAC Code</Label><Input value={form.hsnSacCode} onChange={(e) => setForm({ ...form, hsnSacCode: e.target.value })} className="font-mono" /></div>
            <div><Label>GST %</Label><Input type="number" min={0} max={28} value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} /></div>
          </div>
          <div className="sm:col-span-2"><Label>Short Card Description (Storefront Grid)</Label><Input value={form.shortDescription} onChange={(e) => setForm({ ...form, shortDescription: e.target.value })} placeholder="Concise 1-2 line pitch for product card..." /></div>
          <div className="sm:col-span-2"><Label>Full Landing Page Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer"><input type="checkbox" checked={form.isPublishedOnWeb} onChange={(e) => setForm({ ...form, isPublishedOnWeb: e.target.checked })} className="accent-primary" /> Published on Public Website</label>
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer"><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} className="accent-primary" /> Featured Service</label>
          </div>
        </div>
      </AppPopup>
    </div>
  );
}
