"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/client";

/** Marks notifications as read a moment after the page opens. */
export default function MarkRead({ hasUnread }: { hasUnread: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!hasUnread) return;
    const t = setTimeout(() => {
      api("/api/notifications/read", {}).then(() => router.refresh()).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [hasUnread, router]);
  return null;
}
