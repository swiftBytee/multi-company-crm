import Link from "next/link";
import { ArrowRight, Code2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export function ModulePendingView({
  title,
  moduleCode,
  endpointHint,
  description,
}: {
  title: string;
  moduleCode: string;
  endpointHint: string;
  description: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight">{title}</h1>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Badge tone="blue">Module: {moduleCode}</Badge>
      </div>
      <Card>
        <CardHeader>
          <div>
            <CardTitle className="inline-flex items-center gap-2">
              <Code2 size={16} className="text-primary" /> Backend API Live — Frontend UI Queued for Sprint 2
            </CardTitle>
            <CardDescription>
              This route is pre-wired in the permission-gated sidebar so SSO navigation works with zero 404s.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="p-3 rounded-sm border border-border bg-muted/50 font-mono text-[11px]">
            Live Backend Endpoint: <span className="text-primary font-semibold">{endpointHint}</span>
          </div>
          <Link href="/dashboard">
            <Button variant="secondary" size="sm">Back to Dashboard <ArrowRight size={13} /></Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
