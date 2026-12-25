"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { apiClient } from "@/common/utility/apiClient";
import { Button } from "@/common/components/ui/button";

const ALLOWED_TABS = new Set([
  "dashboard",
  "inbox",
  "notifications",
  "contacts",
  "pipelines",
  "broadcasts",
  "automations",
  "flows",
  "agents",
  "settings",
]);

function getCrmThemeMode(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function WhatsappIndex() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") || "inbox";
  const activeTab = ALLOWED_TABS.has(rawTab) ? rawTab : "inbox";

  const [iframeSrc, setIframeSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const didInitRef = useRef(false);
  const iframeLoadedRef = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const syncThemeToIframe = useCallback(() => {
    const mode = getCrmThemeMode();
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SAAMPARK_CRM_THEME", mode },
      window.location.origin
    );
  }, []);

  const syncNavToIframe = useCallback((tab: string) => {
    if (!iframeLoadedRef.current) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SAAMPARK_CRM_NAV", path: `/${tab}` },
      window.location.origin
    );
  }, []);

  const initSso = useCallback(async (targetTab: string) => {
    setLoading(true);
    setError(null);
    iframeLoadedRef.current = false;
    try {
      const res = await apiClient.post<{ ssoUrl: string; email: string }>("/api/whatsapp/sso", {});
      if (!res.data?.ssoUrl) {
        throw new Error("WhatsApp SSO URL was not returned");
      }
      const mode = getCrmThemeMode();
      const url = new URL(res.data.ssoUrl, window.location.origin);
      url.searchParams.set("next", `/${targetTab}`);
      url.searchParams.set("embed", "1");
      url.searchParams.set("theme", mode);
      setIframeSrc(`${url.pathname}${url.search}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect to WhatsApp Panel");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    void initSso(activeTab);
  }, [initSso, activeTab]);

  useEffect(() => {
    syncNavToIframe(activeTab);
  }, [activeTab, syncNavToIframe]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const observer = new MutationObserver(() => {
      syncThemeToIframe();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [syncThemeToIframe]);

  return (
    <div className="relative h-[calc(100vh-4.75rem)] -mx-2 -my-2 sm:-mx-4 sm:-my-3 flex flex-col bg-background">
      <div className="flex-1 min-h-0 overflow-hidden relative">
        {loading && !iframeSrc && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 size={26} className="animate-spin text-emerald-500" />
            <p className="text-xs font-semibold">Connecting to WhatsApp Workspace...</p>
          </div>
        )}

        {error && (
          <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
              <AlertCircle size={24} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">WhatsApp Access Unavailable</h2>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">{error}</p>
            </div>
            <Button size="sm" onClick={() => void initSso(activeTab)}>
              Retry Connection
            </Button>
          </div>
        )}

        {iframeSrc && !error && (
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            onLoad={() => {
              iframeLoadedRef.current = true;
              syncThemeToIframe();
              syncNavToIframe(activeTab);
            }}
            title="Saampark WhatsApp Workspace"
            className="w-full h-full border-0 bg-background"
            allow="microphone; camera; clipboard-read; clipboard-write"
          />
        )}
      </div>
    </div>
  );
}
