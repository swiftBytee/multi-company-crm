"use client";

import { useParams } from "next/navigation";
import { EngagementDetailPage } from "@/features/engagements/EngagementDetailPage";

export default function Page() {
  const params = useParams<{ id: string }>();
  return <EngagementDetailPage engagementId={params.id} />;
}
