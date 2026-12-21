"use client";

import { useParams } from "next/navigation";
import { ProjectDetailPage } from "@/features/projects/ProjectDetailPage";

export default function Page() {
  const params = useParams<{ id: string }>();
  return <ProjectDetailPage projectId={params.id} />;
}
