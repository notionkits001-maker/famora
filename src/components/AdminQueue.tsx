"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PostView } from "@/lib/feed";
import { api, timeAgo } from "@/lib/client";

type QueuePost = PostView & { reports: number; aiDecision: string; authorEmail: string; authorStrikes: number };

const REJECT_REASONS = ["Nudity or sexual content", "Minor in unsafe content", "Violence", "Hate or harassment", "Spam or scam", "Other rule violation"];

export default function AdminQueue({
  posts,
  avatars,
}: {
  posts: QueuePost[];
  avatars: { id: number; username: string; url: string; note: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  async function act(postId: number, action: "approve" | "reject" | "ban") {
    if (action === "ban" && !window.confirm("Ban this user permanently? All their moments will be removed.")) return;
    setBusy(postId);
    setError("");
    try {
      await api(`/api/admin/posts/${postId}`, { action, reason: reasons[postId] || REJECT_REASONS[0] });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function avatarAct(userId: number, action: "approve" | "reject") {
    setBusy(-userId);
    try {
      await api(`/api/admin/avatars/${userId}`, { action });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {avatars.length > 0 && (
        <section>
          <h2 className="mb-3 font-bold">Profile photos waiting for a check ({avatars.length})</h2>
          <div className="flex flex-wrap gap-4">
            {avatars.map((a) => (
              <div key={a.id} className="w-40 rounded-xl border p-3 text-center">
                <img src={a.url} alt={a.username} className="mx-auto h-28 w-28 rounded-full object-cover" />
                <p className="mt-2 truncate text-sm font-semibold">{a.username}</p>
                <p className="text-[11px] text-gray-500">{a.note || "Not checked by AI yet"}</p>
                <div className="mt-2 flex gap-2">
                  <button disabled={busy !== null} onClick={() => avatarAct(a.id, "approve")} className="flex-1 rounded-lg bg-green-600 py-1.5 text-sm font-semibold text-white">OK</button>
                  <button disabled={busy !== null} onClick={() => avatarAct(a.id, "reject")} className="flex-1 rounded-lg bg-red-600 py-1.5 text-sm font-semibold text-white">No</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-bold">Posts ({posts.length})</h2>
        {posts.length === 0 && <p className="rounded-xl bg-gray-50 p-6 text-center text-gray-500">All clear 🎉 Nothing to review.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {posts.map((p) => (
            <div key={p.id} className="flex gap-4 rounded-2xl border p-3">
              <div className="relative w-36 shrink-0 overflow-hidden rounded-xl bg-black aspect-[9/16]">
                {p.mediaType === "video" ? (
                  <video src={p.mediaUrl} className="h-full w-full object-contain" controls muted playsInline preload="metadata" />
                ) : (
                  <img src={p.mediaUrl} alt="" className="h-full w-full object-contain" />
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    p.status === "paused" ? "bg-red-100 text-red-800" : p.status === "pending" ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-800"
                  }`}>
                    {p.status}
                  </span>
                  {p.aiDecision && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">AI: {p.aiDecision}</span>}
                  {p.reports > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">{p.reports} reports</span>}
                </div>
                <p className="mt-2 font-semibold">
                  <Link href={`/u/${p.author.username}`} className="hover:underline">@{p.author.username}</Link>
                  <span className="font-normal text-gray-500"> · {p.author.trustLevel} · {p.authorStrikes} strikes</span>
                </p>
                <p className="text-xs text-gray-500">{p.authorEmail} · {p.city} · {timeAgo(p.createdAt)} ago</p>
                {p.caption && <p className="mt-2 line-clamp-3 text-gray-800">“{p.caption}”</p>}
                {p.moderationNote && <p className="mt-2 rounded-lg bg-gray-50 p-2 text-xs text-gray-700">{p.moderationNote}</p>}
                <p className="mt-1 text-xs text-gray-500">Reached {p.impressions} people</p>

                <div className="mt-auto space-y-2 pt-3">
                  <select
                    value={reasons[p.id] || REJECT_REASONS[0]}
                    onChange={(e) => setReasons((r) => ({ ...r, [p.id]: e.target.value }))}
                    className="w-full rounded-lg border px-2 py-1.5 text-xs"
                  >
                    {REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}
                  </select>
                  <div className="flex gap-2">
                    <button disabled={busy !== null} onClick={() => act(p.id, "approve")} className="flex-1 rounded-lg bg-green-600 py-2 font-semibold text-white disabled:opacity-50">Approve</button>
                    <button disabled={busy !== null} onClick={() => act(p.id, "reject")} className="flex-1 rounded-lg bg-red-600 py-2 font-semibold text-white disabled:opacity-50">Reject</button>
                    <button disabled={busy !== null} onClick={() => act(p.id, "ban")} className="rounded-lg bg-gray-900 px-3 py-2 font-semibold text-white disabled:opacity-50" title="Reject and ban user">Ban</button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
