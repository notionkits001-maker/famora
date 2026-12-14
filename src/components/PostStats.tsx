"use client";

import { useRouter } from "next/navigation";
import type { PostView } from "@/lib/feed";
import { api, compact, timeLeft } from "@/lib/client";

const STATUS_TEXT: Record<string, string> = {
  live: "Live",
  pending: "Under review — it goes live once it passes the safety check.",
  paused: "Paused — people reported it, so our team is reviewing it.",
  rejected: "Removed — it broke the community rules.",
};

/** Simple creator stats shown to the post's owner. */
export default function PostStats({ post }: { post: PostView }) {
  const router = useRouter();
  const watched = post.impressions ? Math.round((post.completions / post.impressions) * 100) : 0;

  async function remove() {
    if (!window.confirm("Delete this moment? This can't be undone.")) return;
    await api(`/api/posts/${post.id}`, undefined, "DELETE");
    router.push(`/u/${post.author.username}`);
    router.refresh();
  }

  return (
    <aside className="mx-4 my-4 rounded-2xl border border-gray-200 p-5 md:mx-0 md:w-72">
      <h2 className="font-bold">Your moment stats</h2>
      <p className="mt-1 text-sm text-gray-600">
        {STATUS_TEXT[post.status] || post.status}
        {post.status === "live" && post.expiresAt ? ` · ${timeLeft(post.expiresAt)}` : ""}
      </p>
      {post.status === "rejected" && post.moderationNote && (
        <p className="mt-1 text-xs text-red-600">{post.moderationNote}</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 text-center">
        {[
          ["People reached", post.impressions],
          ["Watched fully", `${watched}%`],
          ["Likes", post.likes],
          ["Comments", post.comments],
          ["Saves", post.saves],
          ["Shares", post.shares],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl bg-gray-50 p-3">
            <p className="text-lg font-bold">{typeof value === "number" ? compact(value) : value}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      {post.status === "live" && (
        <p className="mt-5 text-xs text-gray-500">Your moment is being shown to everyone on Famora until it disappears.</p>
      )}

      <button onClick={remove} className="mt-6 text-sm font-semibold text-red-600">Delete moment</button>
    </aside>
  );
}
