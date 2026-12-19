"use client";

import { useParams } from "next/navigation";
import { PublicProposalIndex } from "@/features/public-proposal";

export default function ProposalPage() {
  const params = useParams<{ token: string }>();
  return <PublicProposalIndex token={params.token} />;
}
