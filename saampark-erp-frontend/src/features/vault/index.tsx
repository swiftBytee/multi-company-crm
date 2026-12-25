"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Eye, EyeOff, KeyRound, Lock, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { AppPopup } from "@/common/components/AppPopup";
import { DataTable } from "@/common/components/DataTable";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { RowActions } from "@/common/components/RowActions";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { Textarea } from "@/common/components/ui/textarea";
import { useConfirm } from "@/common/hooks/useConfirm";
import { useTenantStore } from "@/store/useTenantStore";

interface VaultRow {
  id: string;
  title: string;
  category: string;
  platform: string | null;
  projectId: string | null;
  clientId: string | null;
  url: string | null;
  usernameOrEmail: string | null;
  secretValue: string;
  secondarySecret: string;
  tags: string | null;
  notes: string | null;
  project?: { id: string; projectCode: string; title: string } | null;
  client?: { id: string; clientCode: string; companyName: string } | null;
  updatedAt: string;
}

const VAULT_CATEGORIES = [
  "PROJECT_CREDENTIAL",
  "EMAIL_APP_PASSWORD",
  "DOMAIN_REGISTRAR",
  "CLOUD_SERVER_SSH",
  "API_KEY_TOKEN",
  "PAYMENT_GATEWAY",
  "SOCIAL_MEDIA_LOGIN",
  "OTHER_SECRET",
];

export function SecretsVaultIndex() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isSuperAdmin = useTenantStore((s) => Boolean(s.user?.isSuperAdmin));

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    category: "PROJECT_CREDENTIAL",
    platform: "",
    projectId: "",
    clientId: "",
    url: "",
    usernameOrEmail: "",
    secretValue: "",
    secondarySecret: "",
    tags: "",
    notes: "",
  });

  const tbl = useServerTableState({ defaultLimit: 15, defaultSortBy: "updatedAt" });
  const { data: vaultRes, isLoading, isFetching } = usePaginatedApi<VaultRow>(["erp-secret-vault"], "/api/vault", tbl.queryParams, { enabled: isSuperAdmin });
  const records = vaultRes?.items ?? [];
  const { data: projects = [] } = useQuery({
    queryKey: ["erp-projects-mini", "all"],
    enabled: isSuperAdmin && modalOpen,
    queryFn: async () => (await apiClient.get<Array<{ id: string; projectCode: string; title: string }>>("/api/projects", { all: "true" })).data,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["erp-clients", "all"],
    enabled: isSuperAdmin && modalOpen,
    queryFn: async () => (await apiClient.get<Array<{ id: string; clientCode: string; companyName: string }>>("/api/crm/clients", { all: "true" })).data,
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        projectId: form.projectId || null,
        clientId: form.clientId || null,
        platform: form.platform || null,
        url: form.url || null,
        usernameOrEmail: form.usernameOrEmail || null,
        secretValue: form.secretValue || null,
        secondarySecret: form.secondarySecret || null,
        tags: form.tags || null,
        notes: form.notes || null,
      };
      return editId ? apiClient.patch(`/api/vault/${editId}`, payload) : apiClient.post("/api/vault", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-secret-vault"] });
      toast.success(editId ? "Vault secret updated (AES-256 encrypted)" : "Vault secret saved (AES-256 encrypted)");
      setModalOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to save record"),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/api/vault/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp-secret-vault"] });
      toast.success("Secret deleted from vault");
    },
  });

  const openNew = () => {
    setEditId(null);
    setForm({ title: "", category: "PROJECT_CREDENTIAL", platform: "", projectId: "", clientId: "", url: "", usernameOrEmail: "", secretValue: "", secondarySecret: "", tags: "", notes: "" });
    setModalOpen(true);
  };

  const openEdit = (r: VaultRow) => {
    setEditId(r.id);
    setForm({
      title: r.title,
      category: r.category,
      platform: r.platform || "",
      projectId: r.projectId || "",
      clientId: r.clientId || "",
      url: r.url || "",
      usernameOrEmail: r.usernameOrEmail || "",
      secretValue: r.secretValue || "",
      secondarySecret: r.secondarySecret || "",
      tags: r.tags || "",
      notes: r.notes || "",
    });
    setModalOpen(true);
  };

  const copyText = (val: string, label: string) => {
    if (!val) return;
    void navigator.clipboard.writeText(val);
    toast.success(`${label} copied`);
  };

  const columns = useMemo<ColumnDef<VaultRow>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Record & Platform",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-[190px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-foreground">{r.title}</span>
                {r.url && (
                  <a href={r.url.startsWith("http") ? r.url : `https://${r.url}`} target="_blank" rel="noreferrer" className="text-primary">
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                <Badge tone="purple">{r.category.replaceAll("_", " ")}</Badge>
                {r.platform && <Badge tone="blue">{r.platform}</Badge>}
              </div>
            </div>
          );
        },
      },
      {
        id: "linked",
        header: "Project / Client",
        cell: ({ row }) => (
          <div className="text-[11px]">
            {row.original.project && <p className="font-mono font-bold text-primary">{row.original.project.projectCode} — {row.original.project.title}</p>}
            {row.original.client && <p className="text-muted-foreground">{row.original.client.companyName}</p>}
            {!row.original.project && !row.original.client && <span className="text-muted-foreground">Company Internal</span>}
          </div>
        ),
      },
      {
        accessorKey: "usernameOrEmail",
        header: "Username / Mail ID",
        cell: ({ row }) =>
          row.original.usernameOrEmail ? (
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <span>{row.original.usernameOrEmail}</span>
              <button type="button" onClick={() => copyText(row.original.usernameOrEmail!, "Username / Email")} className="text-muted-foreground hover:text-primary cursor-pointer" title="Copy">
                <Copy size={11} />
              </button>
            </div>
          ) : (
            "—"
          ),
      },
      {
        id: "secret",
        header: "Password / App Secret",
        cell: ({ row }) => {
          const r = row.original;
          const shown = Boolean(revealedIds[r.id]);
          if (!r.secretValue && !r.secondarySecret) return <span className="text-muted-foreground">—</span>;
          return (
            <div className="space-y-1 font-mono text-[11px]">
              <div className="inline-flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-sm bg-muted border border-border">
                  {shown ? r.secretValue || "—" : "••••••••••••"}
                </span>
                <button type="button" onClick={() => setRevealedIds((p) => ({ ...p, [r.id]: !p[r.id] }))} className="text-muted-foreground hover:text-primary cursor-pointer" title={shown ? "Hide" : "Reveal"}>
                  {shown ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
                {r.secretValue && (
                  <button type="button" onClick={() => copyText(r.secretValue, "Secret")} className="text-muted-foreground hover:text-emerald-600 cursor-pointer" title="Copy secret">
                    <Copy size={12} />
                  </button>
                )}
              </div>
              {shown && r.secondarySecret && (
                <p className="text-[10px] text-amber-700">2nd Key/App Pass: {r.secondarySecret}</p>
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="ml-auto">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <RowActions
            onEdit={() => openEdit(row.original)}
            onDelete={async () => {
              const ok = await confirm({ title: `Permanently delete '${row.original.title}'?`, message: "Encrypted secret will be erased immediately.", confirmLabel: "Delete Secret" });
              if (ok) delMut.mutate(row.original.id);
            }}
          />
        ),
      },
    ],
    [confirm, delMut, revealedIds]
  );

  if (!isSuperAdmin) {
    return (
      <div className="card-3d max-w-lg mx-auto my-12 p-6 text-center space-y-3">
        <ShieldAlert size={36} className="text-rose-600 mx-auto" />
        <h1 className="text-base font-extrabold">Super Admin Vault Only</h1>
        <p className="text-xs text-muted-foreground">
          This encrypted Records &amp; Secrets Vault is strictly restricted to Super Admin accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2">
            <Lock size={18} className="text-rose-600" /> Records &amp; Secrets Vault (Super Admin Only)
          </h1>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-emerald-600" />
            AES-256-GCM encrypted store for project credentials, platforms, hosting panels, mail IDs, app passwords &amp; API tokens.
          </p>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus size={14} /> Add Secret Record
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={records}
        isLoading={isLoading}
        serverPagination={tbl.bindServerPagination(vaultRes?.meta, isFetching)}
        dateFieldKey="updatedAt"
        exportFilename="vault-metadata-index.csv"
        quickFilters={[
          { id: "category", label: "Categories", options: VAULT_CATEGORIES.map((c) => ({ value: c, label: c.replaceAll("_", " ") })) },
        ]}
        searchPlaceholder="Search title, platform, mail ID, project, tags..."
      />

      <AppPopup
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? "Edit Encrypted Secret Record" : "Save New Secret Record"}
        subtitle="Password, App Password & Secondary Key fields are AES-256-GCM encrypted before writing to MySQL."
        size="lg"
        footer={
          <>
            <Button size="sm" isLoading={saveMut.isPending} disabled={form.title.trim().length < 2} onClick={() => saveMut.mutate()}>
              <KeyRound size={13} /> Encrypt &amp; Save
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><Label required>Record Title</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Hostinger Production VPS / Gmail SMTP App Pass" /></div>
          <div>
            <Label required>Category</Label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="inputField">
              {VAULT_CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}
            </select>
          </div>
          <div><Label>Platform / Provider</Label><Input value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} placeholder="AWS / Hostinger / GoDaddy / GitHub / Gmail / Vercel" /></div>
          <div><Label>Console / Login URL</Label><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://hpanel.hostinger.com" /></div>
          <div>
            <Label>Linked Project (Optional)</Label>
            <SearchableSelect value={form.projectId} onChange={(v) => setForm({ ...form, projectId: v })} options={projects.map((p) => ({ value: p.id, label: `${p.projectCode} — ${p.title}` }))} placeholder="Link project..." />
          </div>
          <div>
            <Label>Linked Client (Optional)</Label>
            <SearchableSelect value={form.clientId} onChange={(v) => setForm({ ...form, clientId: v })} options={clients.map((c) => ({ value: c.id, label: `${c.clientCode} — ${c.companyName}` }))} placeholder="Link client..." />
          </div>
          <div><Label>Mail ID / Username / Client ID</Label><Input value={form.usernameOrEmail} onChange={(e) => setForm({ ...form, usernameOrEmail: e.target.value })} placeholder="admin@domain.com" className="font-mono" /></div>
          <div><Label>Password / API Key / Secret</Label><Input value={form.secretValue} onChange={(e) => setForm({ ...form, secretValue: e.target.value })} placeholder="Encrypted at rest" className="font-mono" /></div>
          <div><Label>App Password / 2FA Backup / Secondary Key</Label><Input value={form.secondarySecret} onChange={(e) => setForm({ ...form, secondarySecret: e.target.value })} placeholder="Optional secondary secret" className="font-mono" /></div>
          <div><Label>Tags</Label><Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="production, smtp, domain, ssl" /></div>
          <div className="sm:col-span-2"><Label>Notes &amp; Recovery Details</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Server IP, port, recovery phone, renewal owner..." /></div>
        </div>
      </AppPopup>
    </div>
  );
}
