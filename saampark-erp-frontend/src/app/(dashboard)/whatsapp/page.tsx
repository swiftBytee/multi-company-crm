import { Suspense } from "react";
import { WhatsappIndex } from "@/features/whatsapp";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading WhatsApp Workspace...</div>}>
      <WhatsappIndex />
    </Suspense>
  );
}
