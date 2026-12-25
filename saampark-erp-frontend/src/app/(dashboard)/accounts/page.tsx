import { Suspense } from "react";
import { AccountsIndex } from "@/features/accounts";

export default function AccountsPage() {
  return <Suspense fallback={null}><AccountsIndex /></Suspense>;
}
