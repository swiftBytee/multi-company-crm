"use client";

import { useParams } from "next/navigation";
import { UserProfile360 } from "@/features/users/UserProfile360";

export default function UserProfilePage() {
  const params = useParams<{ id: string }>();
  return <UserProfile360 userId={params.id} />;
}
