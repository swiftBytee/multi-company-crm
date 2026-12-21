"use client";

import * as React from "react";
import { Mic, Monitor, Pause, Play, Square, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatDurationSlug(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}m${String(s).padStart(2, "0")}s`;
}

export function MediaRecorderBar({
  onRecorded,
  disabled = false,
  compact = false,
}: {
  onRecorded: (file: File, meta: { kind: "voice" | "screen"; durationSec: number }) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [mode, setMode] = React.useState<"voice" | "screen" | null>(null);
  const [isPaused, setIsPaused] = React.useState(false);
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [includeMicOnScreen, setIncludeMicOnScreen] = React.useState(true);
  const [bars, setBars] = React.useState<number[]>([20, 35, 25, 45, 30, 50, 28, 40, 22, 36]);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamsRef = React.useRef<MediaStream[]>([]);
  const chunksRef = React.useRef<Blob[]>([]);
  const discardRef = React.useRef(false);
  const elapsedRef = React.useRef(0);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const previewVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const rafRef = React.useRef<number | null>(null);

  const cleanupStreams = React.useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    for (const s of streamsRef.current) {
      s.getTracks().forEach((t) => t.stop());
    }
    streamsRef.current = [];
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      discardRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      cleanupStreams();
    };
  }, [cleanupStreams]);

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
  };

  const attachAudioMeter = (audioStream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(audioStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(freqData);
        const next: number[] = [];
        for (let i = 0; i < 10; i++) {
          const val = freqData[i] ?? 0;
          next.push(Math.max(12, Math.min(100, Math.round((val / 255) * 100))));
        }
        setBars(next);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // ignore if AudioContext unavailable
    }
  };

  const startRecording = async (kind: "voice" | "screen") => {
    if (mode !== null) return;
    discardRef.current = false;
    elapsedRef.current = 0;
    setElapsedSec(0);
    setIsPaused(false);

    try {
      let finalStream: MediaStream;
      const ownedStreams: MediaStream[] = [];

      if (kind === "voice") {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        ownedStreams.push(micStream);
        finalStream = micStream;
        attachAudioMeter(micStream);
      } else {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 24 },
          audio: true,
        });
        ownedStreams.push(displayStream);

        const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks(), ...displayStream.getAudioTracks()];
        if (includeMicOnScreen) {
          try {
            const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            ownedStreams.push(micStream);
            tracks.push(...micStream.getAudioTracks());
            attachAudioMeter(micStream);
          } catch {
            // Proceed with screen-only if mic denied
          }
        }
        finalStream = new MediaStream(tracks);

        // Stop cleanly if user clicks browser's native "Stop sharing" button
        displayStream.getVideoTracks()[0]?.addEventListener("ended", () => {
          if (recorderRef.current && recorderRef.current.state !== "inactive") {
            recorderRef.current.stop();
          }
        });
      }

      streamsRef.current = ownedStreams;

      const preferredMime =
        kind === "screen"
          ? MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
            ? "video/webm;codecs=vp9,opus"
            : MediaRecorder.isTypeSupported("video/webm")
              ? "video/webm"
              : ""
          : MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
            ? "audio/webm;codecs=opus"
            : MediaRecorder.isTypeSupported("audio/webm")
              ? "audio/webm"
              : "";

      const rec = preferredMime ? new MediaRecorder(finalStream, { mimeType: preferredMime }) : new MediaRecorder(finalStream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const dur = Math.max(1, elapsedRef.current);
        const wasDiscarded = discardRef.current;
        cleanupStreams();
        setMode(null);
        setIsPaused(false);
        setElapsedSec(0);
        elapsedRef.current = 0;

        if (wasDiscarded || chunksRef.current.length === 0) return;
        const mime = rec.mimeType || (kind === "screen" ? "video/webm" : "audio/webm");
        const blob = new Blob(chunksRef.current, { type: mime });
        const ext = kind === "screen" ? (mime.includes("mp4") ? "mp4" : "webm") : mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm";
        const baseName = kind === "screen" ? "screen-recording" : "voice-note";
        const file = new File([blob], `${baseName}-${formatDurationSlug(dur)}.${ext}`, { type: mime });
        onRecorded(file, { kind, durationSec: dur });
        toast.success(`${kind === "screen" ? "Screen recording" : "Voice note"} attached (${formatDuration(dur)})`);
      };

      recorderRef.current = rec;
      rec.start(500);
      setMode(kind);
      startTimer();

      if (kind === "screen") {
        setTimeout(() => {
          if (previewVideoRef.current && ownedStreams[0]) {
            previewVideoRef.current.srcObject = ownedStreams[0];
            void previewVideoRef.current.play().catch(() => undefined);
          }
        }, 60);
      }
    } catch {
      cleanupStreams();
      toast.error(
        kind === "screen"
          ? "Screen recording cancelled or permission denied"
          : "Microphone permission denied — you can still upload audio files"
      );
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsPaused(true);
    } else if (rec.state === "paused") {
      rec.resume();
      startTimer();
      setIsPaused(false);
    }
  };

  const stopAndSave = () => {
    discardRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const discardRecording = () => {
    discardRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupStreams();
      setMode(null);
      setIsPaused(false);
      setElapsedSec(0);
    }
    toast.info("Recording discarded");
  };

  return (
    <div className="space-y-2">
      {mode === null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => void startRecording("voice")}
          >
            <Mic size={13} className="text-rose-600" /> {compact ? "Voice Note" : "Record Voice Note"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => void startRecording("screen")}
          >
            <Monitor size={13} className="text-indigo-600" /> {compact ? "Record Screen" : "Record Screen Video"}
          </Button>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeMicOnScreen}
              onChange={(e) => setIncludeMicOnScreen(e.target.checked)}
              className="accent-primary"
            />
            <span>Mic audio on screen rec</span>
          </label>
        </div>
      ) : (
        /* Live Recording Screen Studio Panel with Duration Timer, Preview & Waveform */
        <div className="rounded-sm border-2 border-rose-500/70 bg-slate-950 text-white p-3 space-y-2.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm text-[10.5px] font-black tracking-wider ${isPaused ? "bg-amber-500 text-slate-950" : "bg-rose-600 text-white animate-pulse"}`}>
                <span className="w-2 h-2 rounded-full bg-current" />
                {isPaused ? "PAUSED" : "REC"}
              </span>
              <span className="text-xs font-bold inline-flex items-center gap-1.5">
                {mode === "screen" ? <Video size={13} className="text-indigo-400" /> : <Mic size={13} className="text-rose-400" />}
                {mode === "screen" ? "Recording Screen..." : "Recording Voice Note..."}
              </span>
            </div>

            {/* Live Duration Clock */}
            <div className="px-2.5 py-1 rounded-sm bg-white/10 border border-white/15 font-mono text-sm font-black tracking-widest text-rose-300">
              {formatDuration(elapsedSec)}
            </div>
          </div>

          {/* Live Screen Preview OR Live Voice Waveform Visualizer */}
          {mode === "screen" ? (
            <div className="relative rounded-sm overflow-hidden border border-white/15 bg-black">
              <video ref={previewVideoRef} muted autoPlay playsInline className="w-full max-h-48 object-contain" />
              <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-sm bg-black/75 font-mono text-[10.5px] font-bold text-rose-300">
                LIVE SCREEN • {formatDuration(elapsedSec)}
              </div>
            </div>
          ) : (
            <div className="h-12 px-3 rounded-sm bg-white/5 border border-white/10 flex items-center justify-center gap-1.5">
              {bars.map((h, i) => (
                <div
                  key={i}
                  style={{ height: `${isPaused ? 16 : h}%` }}
                  className="w-2 rounded-sm bg-gradient-to-t from-rose-600 to-amber-400 transition-all duration-75"
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10.5px] text-slate-300">
              {isPaused ? "Recording paused — resume or stop to attach." : "Capturing live — click Stop & Attach when finished."}
            </span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={togglePause} className="h-7 px-2.5 text-[11px]">
                {isPaused ? <><Play size={11} /> Resume</> : <><Pause size={11} /> Pause</>}
              </Button>
              <Button size="sm" variant="success" onClick={stopAndSave} className="h-7 px-2.5 text-[11px]">
                <Square size={11} /> Stop &amp; Attach ({formatDuration(elapsedSec)})
              </Button>
              <Button size="sm" variant="danger" onClick={discardRecording} title="Discard recording" className="h-7 px-2 text-[11px]">
                <Trash2 size={11} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
