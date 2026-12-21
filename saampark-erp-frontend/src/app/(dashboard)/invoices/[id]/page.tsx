"use client";

import { useParams } from "next/navigation";
import { InvoiceDetailPage } from "@/features/invoices/InvoiceDetailPage";

export default function Page() {
  const params = useParams<{ id: string }>();
  return <InvoiceDetailPage invoiceId={params.id} />;
}
