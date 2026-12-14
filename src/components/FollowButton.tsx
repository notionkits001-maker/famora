"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export default function FollowButton({ userId, initial }: { userId: number; initial: boolean }) {
  const router = useRouter();
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      const r = await api<{ following: boolean }>(`/api/users/${userId}/follow`, {});
      setFollowing(r.following);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`rounded-lg px-5 py-1.5 text-sm font-semibold ${following ? "bg-gray-100 hover:bg-gray-200" : "brand-gradient text-white"}`}
    >
      {following ? "Following" : "Follow"}
    </button>
  );
}
