"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, CheckCircle2, Clock, Crosshair, MapPin, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { StatusBadge } from "@/common/components/StatusBadge";
import { PaginationBar } from "@/common/components/PaginationBar";
import { useServerTableState } from "@/common/hooks/useServerTableState";
import { usePaginatedApi } from "@/common/hooks/usePaginatedApi";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Label } from "@/common/components/ui/label";
import { AppPopup } from "@/common/components/AppPopup";
import { SearchableSelect } from "@/common/components/SearchableSelect";
import { Input } from "@/common/components/ui/input";
import { Textarea } from "@/common/components/ui/textarea";
import { useTenantStore } from "@/store/useTenantStore";

interface DailyRow {
  id: string;
  attendanceDate: string;
  firstInTime: string | null;
  lastOutTime: string | null;
  status: string;
  employee: { employeeCode: string; user: { fullName: string } };
}

export function AttendanceIndex() {
  const qc = useQueryClient();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [selfieBlob, setSelfieBlob] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [coords, setCoords] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [punchType, setPunchType] = useState("CHECK_IN");
  const [workContext, setWorkContext] = useState("OFFICE");

  const { user, activeRole } = useTenantStore();
  const isAdmin = Boolean(user?.isSuperAdmin) || ["super-admin", "admin", "hr-manager"].includes(activeRole?.slug || "");
  const [regOpen, setRegOpen] = useState(false);
  const [regDate, setRegDate] = useState(new Date().toISOString().slice(0, 10));
  const [regIn, setRegIn] = useState("09:30");
  const [regOut, setRegOut] = useState("18:30");
  const [regReason, setRegReason] = useState("");

  const dailyTbl = useServerTableState({ defaultLimit: 15 });
  const regTbl = useServerTableState({ defaultLimit: 10 });
  const { data: regRes } = usePaginatedApi<{ id: string; attendanceDate: string; requestedInTime: string | null; requestedOutTime: string | null; reason: string; status: string; employee: { user: { fullName: string } } }>(["hr-regularizations"], "/api/hr/attendance/regularizations", regTbl.queryParams);
  const regularizations = regRes?.items ?? [];

  const submitRegMut = useMutation({
    mutationFn: async () => apiClient.post("/api/hr/attendance/regularize", { attendanceDate: regDate, requestedInTime: regIn, requestedOutTime: regOut, reason: regReason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["hr-regularizations"] }); toast.success("Regularization request submitted"); setRegOpen(false); setRegReason(""); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const reviewRegMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) => apiClient.post(`/api/hr/attendance/regularize/${id}/review`, { status }),
    onSuccess: (_d, vars) => { qc.invalidateQueries({ queryKey: ["hr-regularizations"] }); qc.invalidateQueries({ queryKey: ["hr-attendance-daily"] }); toast.success(`Regularization ${vars.status.toLowerCase()}`); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const { data: dailyRes, isLoading, isFetching: fetchingDaily } = usePaginatedApi<DailyRow>(["hr-attendance-daily"], "/api/hr/attendance/daily", dailyTbl.queryParams);
  const daily = dailyRes?.items ?? [];

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 480, height: 360 } });
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 80);
    } catch {
      toast.error("Camera permission denied — you can also upload a selfie photo below");
    }
  };

  const capturePhoto = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement("canvas");
    canvas.width = vid.videoWidth || 480;
    canvas.height = vid.videoHeight || 360;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `selfie-${Date.now()}.jpg`, { type: "image/jpeg" });
      setSelfieBlob(file);
      setPreviewUrl(URL.createObjectURL(blob));
      stopCamera();
      toast.success("Live selfie captured");
    }, "image/jpeg", 0.85);
  };

  const readGps = () => {
    if (!navigator.geolocation) return toast.error("Geolocation unsupported");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy) });
        toast.success(`GPS locked (±${Math.round(pos.coords.accuracy)}m)`);
      },
      (err) => toast.error(err.message || "GPS failed"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const punchMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      if (selfieBlob) fd.append("selfie", selfieBlob);
      fd.append("punchType", punchType);
      fd.append("workContext", workContext);
      fd.append("platform", "WEB");
      if (coords) {
        fd.append("latitude", String(coords.lat));
        fd.append("longitude", String(coords.lng));
        fd.append("accuracyMeters", String(coords.acc));
      }
      return apiClient.post<{ geofenceStatus: string; distanceFromOfficeM: number | null }>("/api/hr/attendance/punch", fd);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["hr-attendance-daily"] });
      toast.success(res.message || "Attendance recorded!");
      setSelfieBlob(null);
      setPreviewUrl("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Punch rejected"),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight inline-flex items-center gap-2"><Camera size={18} className="text-primary" /> Live Selfie &amp; 5m Geofence Attendance</h1>
        <p className="text-xs text-muted-foreground">Office check-in enforces live selfie + Haversine 5m office radius; biometric ADMS pushes also appear below.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-3d p-4 space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Clock In / Out Console</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Action</Label>
              <SearchableSelect isClearable={false} value={punchType} onChange={setPunchType} options={[{ value: "CHECK_IN", label: "Check In" }, { value: "CHECK_OUT", label: "Check Out" }]} />
            </div>
            <div>
              <Label>Work Context</Label>
              <SearchableSelect isClearable={false} value={workContext} onChange={setWorkContext} options={[{ value: "OFFICE", label: "Office (5m GPS)" }, { value: "REMOTE_WFH", label: "Remote WFH" }, { value: "FIELD_START", label: "Field Start" }]} />
            </div>
          </div>

          <div className="border border-border rounded-sm bg-slate-950/5 p-3 space-y-2 text-center">
            {cameraOn ? (
              <div className="space-y-2">
                <video ref={videoRef} playsInline muted className="w-full h-44 object-cover rounded-sm bg-black" />
                <div className="flex justify-center gap-2">
                  <Button size="sm" onClick={capturePhoto}><Camera size={13} /> Capture Selfie</Button>
                  <Button size="sm" variant="secondary" onClick={stopCamera}>Cancel</Button>
                </div>
              </div>
            ) : previewUrl ? (
              <div className="space-y-2">
                <img src={previewUrl} alt="Captured selfie" className="w-full h-44 object-cover rounded-sm" />
                <Button size="sm" variant="secondary" onClick={() => { setSelfieBlob(null); setPreviewUrl(""); }}>Retake</Button>
              </div>
            ) : (
              <div className="py-6 space-y-2">
                <div className="flex justify-center gap-2">
                  <Button size="sm" onClick={startCamera}><Camera size={13} /> Open Live Camera</Button>
                  <label className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold rounded-sm border border-border bg-surface hover:bg-surface-hover cursor-pointer">
                    <Upload size={13} /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) { setSelfieBlob(f); setPreviewUrl(URL.createObjectURL(f)); }
                      }}
                    />
                  </label>
                </div>
                <p className="text-[11px] text-muted-foreground">Live selfie is saved to /uploads/selfies/ (never Base64)</p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 p-2.5 rounded-sm bg-muted/50 border border-border text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <MapPin size={13} className="text-primary" />
              {coords ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)} (±${coords.acc}m)` : "GPS not locked yet"}
            </span>
            <Button size="sm" variant="secondary" onClick={readGps}><Crosshair size={12} /> Lock GPS</Button>
          </div>

          <Button className="w-full" onClick={() => punchMut.mutate()} isLoading={punchMut.isPending}>
            <CheckCircle2 size={14} /> Submit {punchType.replace("_", " ")}
          </Button>
        </div>

        <div className="card-3d lg:col-span-2 overflow-x-auto">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold">Daily Attendance Register</h2>
            <div className="flex items-center gap-2">
              <Badge tone="blue">{dailyRes?.meta.total ?? daily.length} Records</Badge>
              <Button size="sm" variant="secondary" onClick={() => setRegOpen(true)}>
                <Clock size={12} /> Request Regularization
              </Button>
            </div>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-muted border-b border-border"><tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Date</th><th className="p-2.5 text-left">First In</th><th className="p-2.5 text-left">Last Out</th><th className="p-2.5 text-center">Status</th></tr></thead>
            <tbody className="divide-y divide-border/70">
              {isLoading ? <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Loading...</td></tr> : daily.map((d) => (
                <tr key={d.id}>
                  <td className="p-2.5"><p className="font-bold">{d.employee.user.fullName}</p><p className="text-[11px] font-mono text-muted-foreground">{d.employee.employeeCode}</p></td>
                  <td className="p-2.5 font-mono">{String(d.attendanceDate).slice(0, 10)}</td>
                  <td className="p-2.5 font-mono">{d.firstInTime ? new Date(d.firstInTime).toLocaleTimeString() : "—"}</td>
                  <td className="p-2.5 font-mono">{d.lastOutTime ? new Date(d.lastOutTime).toLocaleTimeString() : "—"}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={d.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-2.5 border-t border-border">
            <PaginationBar compact page={dailyTbl.page} limit={dailyTbl.limit} total={dailyRes?.meta.total ?? daily.length} totalPages={dailyRes?.meta.totalPages} isFetching={fetchingDaily} onPageChange={dailyTbl.setPage} onLimitChange={dailyTbl.setLimit} />
          </div>
        </div>
      </div>

      {/* Attendance Regularization Queue (#14) */}
      <div className="card-3d overflow-x-auto">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="text-sm font-extrabold">Attendance Regularization Requests ({regularizations.length})</h2>
          <Badge tone="amber">{regularizations.filter((r) => r.status === "PENDING").length} Pending</Badge>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-muted border-b border-border">
            <tr><th className="p-2.5 text-left">Employee</th><th className="p-2.5 text-left">Date &amp; Times</th><th className="p-2.5 text-left">Reason</th><th className="p-2.5 text-center">Status</th><th className="p-2.5 text-right">Review</th></tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {regularizations.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No regularization requests submitted.</td></tr>
            ) : (
              regularizations.map((r) => (
                <tr key={r.id}>
                  <td className="p-2.5 font-bold">{r.employee.user.fullName}</td>
                  <td className="p-2.5 font-mono">{String(r.attendanceDate).slice(0, 10)} ({r.requestedInTime ? new Date(r.requestedInTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"} → {r.requestedOutTime ? new Date(r.requestedOutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"})</td>
                  <td className="p-2.5 text-muted-foreground">{r.reason}</td>
                  <td className="p-2.5 text-center"><StatusBadge status={r.status} /></td>
                  <td className="p-2.5 text-right">
                    {isAdmin && r.status === "PENDING" && (
                      <div className="inline-flex gap-1">
                        <Button size="sm" variant="success" onClick={() => reviewRegMut.mutate({ id: r.id, status: "APPROVED" })}><Check size={12} /> Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => reviewRegMut.mutate({ id: r.id, status: "REJECTED" })}><X size={12} /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <AppPopup visible={regOpen} onClose={() => setRegOpen(false)} title="Request Attendance Regularization" subtitle="Use when a punch was missed or GPS drifted outside office radius." size="sm" footer={<><Button size="sm" onClick={() => submitRegMut.mutate()} isLoading={submitRegMut.isPending} disabled={regReason.trim().length < 3}>Submit Request</Button><Button size="sm" variant="secondary" onClick={() => setRegOpen(false)}>Cancel</Button></>}>
        <div className="space-y-3">
          <div><Label required>Attendance Date</Label><Input type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>In Time</Label><Input type="time" value={regIn} onChange={(e) => setRegIn(e.target.value)} /></div>
            <div><Label>Out Time</Label><Input type="time" value={regOut} onChange={(e) => setRegOut(e.target.value)} /></div>
          </div>
          <div><Label required>Reason</Label><Textarea value={regReason} onChange={(e) => setRegReason(e.target.value)} placeholder="GPS drift / client site meeting / forgot biometric punch..." /></div>
        </div>
      </AppPopup>
    </div>
  );
}
