"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/common/components/ui/badge";
import { DeliverableProgressCard } from "./DeliverableProgressCard";
import { useMyDeliverables } from "../hooks/useEngagements";

export function MyDeliverablesTab() {
  const { data = [], isLoading } = useMyDeliverables();

  if (isLoading) {
    return <p className="text-xs text-muted-foreground py-8 text-center">Loading your assigned recurring tasks...</p>;
  }

  if (data.length === 0) {
    return (
      <div className="card-3d p-8 text-center space-y-1">
        <p className="text-sm font-bold text-foreground">No recurring tasks assigned to you yet</p>
        <p className="text-xs text-muted-foreground">
          When an Admin assigns a Digital Marketing or Subscription deliverable to you (or your Team Pod), it will appear right here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {data.map((del) => (
        <DeliverableProgressCard
          key={del.id}
          deliverable={del}
          canAssign={false}
          users={[]}
          teams={[]}
          cycleVerified={Boolean(del.cycle.commissionVerification?.isVerified)}
          contextBadge={
            <Link
              href={`/engagements/${del.cycle.engagement.id}`}
              className="inline-flex items-center gap-1"
            >
              <Badge tone="purple">
                {del.cycle.engagement.client.companyName} • {del.cycle.cycleLabel} <ArrowRight size={10} />
              </Badge>
            </Link>
          }
        />
      ))}
    </div>
  );
}
