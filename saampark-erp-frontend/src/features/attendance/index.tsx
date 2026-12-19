"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Crosshair, MapPin, Upload } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/common/utility/apiClient";
import { StatusBadge } from "@/common/components/StatusBadge";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Label } from "@/common/components/ui/label";
import { SearchableSelect } from "@/common/components/SearchableSelect";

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
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraOn, setCameraOn] = React.useState(false);
  const [selfieBlob, setSelfieBlob] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string>("");
  const [coords, setCoords] = React.useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [punchType, setPunchType] = React.useState("CHECK_IN");
  const [workContext, setWorkContext] = React.useState("OFFICE");

  const { data: daily = [], isLoading } = useQuery({
    queryKey: ["hr-attendance-daily"],
    queryFn: async () => (await apiClient.get<DailyRow[]>("/api/hr/attendance/daily")).data,
  });

  const stopCamera = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  React.useEffect(() => () => stopCamera(), [stopCamera]);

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
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Daily Attendance Register</h2>
            <Badge tone="blue">{daily.length} Records</Badge>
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
        </div>
      </div>
    </div>
  );
}
