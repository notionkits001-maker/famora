"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PostView } from "@/lib/feed";
import { api } from "@/lib/client";
import PostCard from "./PostCard";

export default function Feed({ initial, viewerId }: { initial: PostView[]; viewerId: number }) {
  const [posts, setPosts] = useState<PostView[]>(initial);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(async () => {
    if (loading || done) return;
    setLoading(true);
    try {
      const r = await api<{ posts: PostView[] }>("/api/feed");
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const fresh = r.posts.filter((p) => !seen.has(p.id));
        if (fresh.length === 0) setDone(true);
        return [...prev, ...fresh];
      });
    } catch {
      setDone(true);
    } finally {
      setLoading(false);
    }
  }, [loading, done]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  if (posts.length === 0) {
    return (
      <div className="flex h-[calc(100dvh-6.5rem)] md:h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <h2 className="text-2xl font-bold">Nothing here yet</h2>
        <p className="max-w-sm text-gray-600">
          Famora is just getting started in your city. Be one of the first creators — your post gets a fair chance to be seen.
        </p>
        <Link href="/upload" className="rounded-xl brand-gradient px-6 py-3 font-semibold text-white">Post your first video</Link>
      </div>
    );
  }

  return (
    <div className="feed-scroll no-scrollbar h-[calc(100dvh-6.5rem)] md:h-dvh overflow-y-scroll">
      {posts.map((p) => (
        <PostCard key={p.id} post={p} viewerId={viewerId} />
      ))}
      <div ref={sentinel} className="feed-item flex h-40 items-center justify-center text-gray-500 text-sm">
        {done ? "You're all caught up ✨" : loading ? "Loading…" : ""}
      </div>
    </div>
  );
}
