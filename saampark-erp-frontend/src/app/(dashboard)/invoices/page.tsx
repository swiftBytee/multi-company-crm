import { Suspense } from "react";
import { InvoicesIndex } from "@/features/invoices";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading invoices...</div>}>
      <InvoicesIndex />
    </Suspense>
  );
}
