"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MapPin, Navigation, Play, Plus, Square } from "lucide-react";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { Tabs } from "@/common/components/Tabs";
import { AppPopup } from "@/common/components/AppPopup";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { TableSkeleton } from "@/common/components/Skeleton";
import { LeafletRouteMap } from "./components/LeafletRouteMap";

interface SessionRow {
  id: string; shiftDate: string; startedAt: string; endedAt: string | null; status: string;
  totalDistanceKm: number | string; estimatedAllowance: number | string;
  employee: { employeeCode: string; user: { fullName: string } };
  _count: { routePings: number; visits: number };
}
interface RouteDetail {
  session: SessionRow;
  routePings: Array<{ id: string; latitude: number | string; longitude: number | string; accuracyMeters: number | null; isMockLocation: boolean; recordedAt: string }>;
  visits: Array<{ id: string; visitCode: string; status: string; outcome: string | null; distanceFromPinM: number | null; checkInLat?: number | string | null; checkInLng?: number | string | null; lead?: { businessName: string } | null; client?: { companyName: string } | null }>;
}
interface VisitRow {
  id: string; visitCode: string; visitPurpose: string; status: string; outcome: string | null; distanceFromPinM: number | null; durationMinutes: number | null;
  employee: { user: { fullName: string } };
  lead?: { businessName: string } | null;
  client?: { companyName: string } | null;
}

export function FieldTrackingIndex() {
  const qc = useQueryClient();
  const [tab, setTab] = React.useState("sessions");
  const [routeId, setRouteId] = React.useState<string | null>(null);
  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [vLeadId, setVLeadId] = React.useState("");
  const [vPurpose, setVPurpose] = React.useState("NEW_PITCH");
  const [checkOutId, setCheckOutId] = React.useState<string | null>(null);
  const [vOutcome, setVOutcome] = React.useState("QUOTATION_REQUESTED");
  const [vRemarks, setVRemarks] = React.useState("");
  const { data: leads = [] } = useQuery({
    queryKey: ["erp-leads", {}],
    queryFn: async () => (await apiClient.get<Array<{ id: string; leadCode: string; businessName: string }>>("/api/crm/leads")).data,
  });
  const checkInMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      if (vLeadId) fd.append("leadId", vLeadId);
      fd.append("visitPurpose", vPurpose);
      try {
        const pos = await new Promise<GeolocationPosition>((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 6000 }));
        fd.append("latitude", String(pos.coords.latitude));
        fd.append("longitude", String(pos.coords.longitude));
      } catch { /* optional GPS */ }
      return apiClient.post("/api/field-tracking/visits/check-in", fd);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["field-visits"] }); setCheckInOpen(false); toast.success("Client visit checked in!"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Employee profile required"),
  });
  const checkOutMut = useMutation({
    mutationFn: async () => apiClient.post(`/api/field-tracking/visits/${checkOutId}/check-out`, { outcome: vOutcome, remarks: vRemarks || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["field-visits"] }); setCheckOutId(null); setVRemarks(""); toast.success("Visit checked out & Lead STORE_VISIT logged!"); },
  });

  const { data: sessions = [] } = useQuery({ queryKey: ["field-sessions"], queryFn: async () => (await apiClient.get<SessionRow[]>("/api/field-tracking/sessions")).data });
  const { data: visits = [] } = useQuery({ queryKey: ["field-visits"], queryFn: async () => (await apiClient.get<VisitRow[]>("/api/field-tracking/visits")).data });
  const { data: routeData } = useQuery({
    queryKey: ["field-route", routeId], enabled: Boolean(routeId),
    queryFn: async () => (await apiClient.get<RouteDetail>(`/api/field-tracking/sessions/${routeId}/route`)).data,
  });

  const startShiftMut = useMutation({
    mutationFn: async () => {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10000 })
      );
      const fd = new FormData();
      fd.append("latitude", String(pos.coords.latitude));
      fd.append("longitude", String(pos.coords.longitude));
      fd.append("accuracyMeters", String(Math.round(pos.coords.accuracy)));
      fd.append("startSource", "DIRECT_FIELD");
      return apiClient.post("/api/field-tracking/sessions/start", fd);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["field-sessions"] }); toast.success("Field sales shift started"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Enable GPS & SALES_FIELD employee flag"),
  });

  const endShiftMut = useMutation({
    mutationFn: async (id: string) => apiClient.post(`/api/field-tracking/sessions/${id}/end`, new FormData()),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["field-sessions"] }); toast.success("Shift ended — clean km & fuel allowance calculated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const validPoints = (routeData?.routePings ?? []).filter((p) => !p.isMockLocation);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Navigation size={18} className="text-primary" /> Field Sales Route &amp; Visit Tracking</h1>
          <p className="text-xs text-muted-foreground">Shift start/end, mock-GPS filtering, distance &amp; fuel allowance calculation, and admin route playback.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCheckInOpen(true)}><Plus size={13} /> Visit Check-In</Button>
          <Button size="sm" onClick={() => startShiftMut.mutate()} isLoading={startShiftMut.isPending}>
            <Play size={13} /> Start Field Shift (GPS)
          </Button>
        </div>
      </div>

      <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "sessions", label: `Field Shifts (${sessions.length})` }, { id: "visits", label: `Client Visits (${visits.length})` }]} />

      {tab === "sessions" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Sales Executive</th><th className="p-2.5 text-left">Started</th><th className="p-2.5 text-right">Distance / Fuel</th><th className="p-2.5 text-center">Pings / Visits</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="p-2.5"><p className="font-bold">{s.employee.user.fullName}</p><p className="text-[11px] font-mono text-muted-foreground">{s.employee.employeeCode}</p></td>
                  <td className="p-2.5 font-mono">{new Date(s.startedAt).toLocaleString()}</td>
                  <td className="p-2.5 text-right font-bold">{Number(s.totalDistanceKm).toFixed(2)} km • ₹{Number(s.estimatedAllowance).toFixed(0)}</td>
                  <td className="p-2.5 text-center"><Badge tone="blue">{s._count.routePings} pings • {s._count.visits} stops</Badge></td>
                  <td className="p-2.5 text-center"><StatusBadge status={s.status} /></td>
                  <td className="p-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setRouteId(s.id)}><MapPin size={12} /> Route</Button>
                      {s.status === "ACTIVE" && <Button size="sm" variant="danger" onClick={() => endShiftMut.mutate(s.id)}><Square size={11} /> End</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "visits" && (
        <div className="card-3d overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Visit</th><th className="p-2.5 text-left">Party</th><th className="p-2.5 text-left">Purpose / Outcome</th><th className="p-2.5 text-right">Pin Dist / Dur</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {visits.map((v) => (
                <tr key={v.id}>
                  <td className="p-2.5"><p className="font-mono font-bold">{v.visitCode}</p><p className="text-[11px] text-muted-foreground">{v.employee.user.fullName}</p></td>
                  <td className="p-2.5 font-semibold">{v.lead?.businessName || v.client?.companyName || "Walk-in"}</td>
                  <td className="p-2.5">{v.visitPurpose} {v.outcome ? `→ ${v.outcome}` : ""}</td>
                  <td className="p-2.5 text-right font-mono">{v.distanceFromPinM ?? "—"}m • {v.durationMinutes ?? "—"}m</td>
                  <td className="p-2.5 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <StatusBadge status={v.status} />
                      {v.status === "CHECKED_IN" && <Button size="sm" variant="success" onClick={() => setCheckOutId(v.id)}><CheckCircle2 size={11} /> Check-Out</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AppPopup visible={Boolean(routeId)} onClose={() => setRouteId(null)} title="Interactive Route Map & GPS Playback" size="xl">
        {!routeData ? <TableSkeleton rows={4} cols={3} /> : (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-3 p-3 bg-muted/40 border border-border rounded-sm">
              <span>Distance: <strong>{Number(routeData.session.totalDistanceKm).toFixed(2)} km</strong></span>
              <span>Allowance: <strong>₹{Number(routeData.session.estimatedAllowance).toFixed(2)}</strong></span>
              <span>Clean Pings: <strong>{validPoints.length}</strong> / {routeData.routePings.length} total</span>
              <span>Client Visits: <strong>{routeData.visits.length}</strong></span>
            </div>
            <LeafletRouteMap
              points={routeData.routePings.map((p) => ({
                lat: Number(p.latitude),
                lng: Number(p.longitude),
                time: new Date(p.recordedAt).toLocaleTimeString(),
                isMock: p.isMockLocation,
              }))}
              visits={routeData.visits
                .filter((v) => v.checkInLat && v.checkInLng)
                .map((v) => ({
                  lat: Number(v.checkInLat),
                  lng: Number(v.checkInLng),
                  label: `${v.visitCode}: ${v.lead?.businessName || v.client?.companyName || "Visit"}`,
                  outcome: v.outcome,
                }))}
            />
            <div className="border border-border rounded-sm max-h-60 overflow-y-auto divide-y divide-border/60">
              {routeData.routePings.map((p, i) => (
                <div key={p.id} className="px-3 py-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span>#{i + 1} ({Number(p.latitude).toFixed(5)}, {Number(p.longitude).toFixed(5)})</span>
                  <div className="flex items-center gap-2">
                    {p.isMockLocation && <Badge tone="rose">MOCK IGNORED</Badge>}
                    <span className="text-muted-foreground">{new Date(p.recordedAt).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </AppPopup>

      <AppPopup visible={checkInOpen} onClose={() => setCheckInOpen(false)} title="Client / Prospect Visit Check-In" size="sm" footer={<><Button onClick={() => checkInMut.mutate()} isLoading={checkInMut.isPending}>Check In</Button><Button variant="secondary" onClick={() => setCheckInOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Lead / Prospect</Label><SearchableSelect options={leads.map((l) => ({ value: l.id, label: l.businessName, badge: l.leadCode }))} value={vLeadId} onChange={setVLeadId} placeholder="Search lead..." /></div>
          <div><Label>Visit Purpose</Label><SearchableSelect isClearable={false} value={vPurpose} onChange={setVPurpose} options={["NEW_PITCH", "FOLLOW_UP", "DEMO", "QUOTATION_DISCUSSION", "PAYMENT_COLLECTION", "SUPPORT_VISIT"].map((p) => ({ value: p, label: p.replaceAll("_", " ") }))} /></div>
        </div>
      </AppPopup>

      <AppPopup visible={Boolean(checkOutId)} onClose={() => setCheckOutId(null)} title="Visit Check-Out" size="sm" footer={<><Button variant="success" onClick={() => checkOutMut.mutate()} isLoading={checkOutMut.isPending}>Complete Visit</Button><Button variant="secondary" onClick={() => setCheckOutId(null)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label>Outcome</Label><SearchableSelect isClearable={false} value={vOutcome} onChange={setVOutcome} options={["POSITIVE", "NEEDS_FOLLOW_UP", "QUOTATION_REQUESTED", "CLOSED_WON", "NOT_AVAILABLE", "LOST"].map((o) => ({ value: o, label: o.replaceAll("_", " ") }))} /></div>
          <div><Label>Meeting Remarks</Label><Input value={vRemarks} onChange={(e) => setVRemarks(e.target.value)} placeholder="Requested GST proposal for Website + DM" /></div>
        </div>
      </AppPopup>
    </div>
  );
}
