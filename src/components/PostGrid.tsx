/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { PostView } from "@/lib/feed";
import { compact, timeLeft } from "@/lib/client";
import { EyeIcon, HeartIcon, PlayIcon } from "./Icons";

const STATUS: Record<string, string> = {
  pending: "Under review",
  paused: "Paused",
  rejected: "Removed",
};

export default function PostGrid({ posts, showStats = false, empty }: { posts: PostView[]; showStats?: boolean; empty: string }) {
  if (posts.length === 0) return <p className="py-16 text-center text-gray-500">{empty}</p>;
  return (
    <div className="grid grid-cols-3 gap-0.5 md:gap-1">
      {posts.map((p) => (
        <Link key={p.id} href={`/p/${p.id}`} className="group relative aspect-[3/4] overflow-hidden bg-gray-900">
          {p.thumbUrl || p.mediaType === "photo" ? (
            <img src={p.thumbUrl || p.mediaUrl} alt={p.caption || "Moment"} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <video src={`${p.mediaUrl}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
          )}
          {p.mediaType === "video" && <PlayIcon className="absolute right-1.5 top-1.5 h-5 w-5 text-white drop-shadow" />}
          {STATUS[p.status] && (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-semibold text-amber-950">
              {STATUS[p.status]}
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-black/70 to-transparent p-1.5 text-xs font-semibold text-white">
            {showStats && (
              <span className="flex items-center gap-1"><EyeIcon className="h-4 w-4" />{compact(p.impressions)}</span>
            )}
            <span className="flex items-center gap-1"><HeartIcon className="h-4 w-4" />{compact(p.likes)}</span>
            {p.status === "live" && p.expiresAt && (
              <span className="ml-auto text-[10px] font-medium text-white/80">{timeLeft(p.expiresAt).replace("⏳ ", "")}</span>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
