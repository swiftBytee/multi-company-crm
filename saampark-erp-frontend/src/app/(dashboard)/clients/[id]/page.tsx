"use client";

import { useParams } from "next/navigation";
import { ClientProfile360 } from "@/features/clients/ClientProfile360";

export default function ClientProfilePage() {
  const params = useParams<{ id: string }>();
  return <ClientProfile360 clientId={params.id} />;
}
