"use client";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PostView } from "@/lib/feed";
import { api, compact, timeAgo, timeLeft } from "@/lib/client";
import { MAX_VIDEO_SECONDS } from "@/lib/config";
import { getMomentFile, releaseMomentFile } from "@/lib/media-cache";
import Avatar from "./Avatar";
import { BookmarkIcon, CommentIcon, FlagIcon, HeartIcon, MuteIcon, PlayIcon, ShareIcon } from "./Icons";

// Remember the user's sound choice while they scroll.
let preferMuted = true;

const REPORT_REASONS = ["Sexual content", "Nudity", "Violence", "Hate or harassment", "Spam or scam", "Someone under 18", "Other"];

interface Comment {
  id: number;
  body: string;
  createdAt: string;
  username: string;
  avatarUrl: string;
}

export default function PostCard({
  post,
  viewerId,
  height = "feed",
}: {
  post: PostView;
  viewerId: number;
  height?: "feed" | "page";
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const viewSent = useRef(false);
  const completeSent = useRef(false);

  const [active, setActive] = useState(false);
  // Only load a video when it is on screen or the next one down (saves data and storage transfer).
  const [near, setNear] = useState(false);
  // Address of the moment's file: a copy kept on the phone after the first watch (free to rewatch).
  const [fileSrc, setFileSrc] = useState("");
  const wanted = near || active;
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(preferMuted);
  const [liked, setLiked] = useState(post.likedByMe);
  const [likes, setLikes] = useState(post.likes);
  const [saved, setSaved] = useState(post.savedByMe);
  const [following, setFollowing] = useState(post.followingAuthor);
  const [commentCount, setCommentCount] = useState(post.comments);
  const [sheet, setSheet] = useState<"" | "comments" | "report">("");
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [draft, setDraft] = useState("");
  const [toast, setToast] = useState("");
  const own = post.author.id === viewerId;

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  }

  function sendView(completed: boolean) {
    if (own || post.status !== "live") return;
    if (completed ? completeSent.current : viewSent.current) return;
    if (completed) completeSent.current = true;
    viewSent.current = true;
    api(`/api/posts/${post.id}/view`, { completed }).catch(() => {});
  }

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    let got = false;
    getMomentFile(post.mediaUrl).then((src) => {
      got = true;
      if (cancelled) releaseMomentFile(post.mediaUrl);
      else setFileSrc(src);
    });
    return () => {
      cancelled = true;
      setFileSrc("");
      if (got) releaseMomentFile(post.mediaUrl);
    };
  }, [wanted, post.mediaUrl]);

  // Start playing as soon as the file is ready, if the moment is on screen.
  useEffect(() => {
    const v = video.current;
    if (v && fileSrc && active && !paused) v.play().catch(() => {});
  }, [fileSrc, active, paused]);

  // Play when mostly on screen.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting && e.intersectionRatio >= 0.7), {
      threshold: [0, 0.7, 1],
    });
    io.observe(el);
    const nearIo = new IntersectionObserver(([e]) => setNear(e.isIntersecting), {
      rootMargin: "0px 0px 100% 0px",
    });
    nearIo.observe(el);
    return () => {
      io.disconnect();
      nearIo.disconnect();
    };
  }, []);

  useEffect(() => {
    const v = video.current;
    if (post.mediaType === "video" && v) {
      if (active && !paused) v.play().catch(() => {});
      else v.pause();
    }
    if (!active) return;
    // Photos: seen after 1.5s, "completed" after 3s. Videos: seen after 2s.
    const t1 = setTimeout(() => sendView(false), post.mediaType === "photo" ? 1500 : 2000);
    const t2 = post.mediaType === "photo" ? setTimeout(() => sendView(true), 3000) : undefined;
    return () => {
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, paused]);

  function onTimeUpdate() {
    const v = video.current;
    if (!v || !v.duration) return;
    const length = Math.min(v.duration, MAX_VIDEO_SECONDS);
    if (v.currentTime / length >= 0.9) sendView(true);
    // Safety net: never play past 30 seconds, even if a file couldn't be cut.
    if (v.currentTime >= MAX_VIDEO_SECONDS) v.currentTime = 0;
  }

  function togglePlay() {
    if (post.mediaType !== "video") return;
    setPaused((p) => !p);
  }

  function toggleMute() {
    const next = !muted;
    preferMuted = next;
    setMuted(next);
  }

  async function like() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    try {
      const r = await api<{ liked: boolean }>(`/api/posts/${post.id}/like`, {});
      if (r.liked !== next) {
        setLiked(r.liked);
        setLikes((n) => n + (r.liked ? 1 : -1));
      }
    } catch (e) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      flash((e as Error).message);
    }
  }

  async function save() {
    const next = !saved;
    setSaved(next);
    try {
      await api(`/api/posts/${post.id}/save`, {});
      flash(next ? "Saved" : "Removed from saved");
    } catch (e) {
      setSaved(!next);
      flash((e as Error).message);
    }
  }

  async function share() {
    const url = `${window.location.origin}/p/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ title: "Famora", text: post.caption.slice(0, 80), url });
      else {
        await navigator.clipboard.writeText(url);
        flash("Link copied");
      }
      api(`/api/posts/${post.id}/share`, {}).catch(() => {});
    } catch {
      /* user closed the share sheet */
    }
  }

  async function follow() {
    try {
      const r = await api<{ following: boolean }>(`/api/users/${post.author.id}/follow`, {});
      setFollowing(r.following);
    } catch (e) {
      flash((e as Error).message);
    }
  }

  async function openComments() {
    setSheet("comments");
    if (!comments) {
      try {
        const r = await api<{ comments: Comment[] }>(`/api/posts/${post.id}/comments`);
        setComments(r.comments);
      } catch (e) {
        flash((e as Error).message);
      }
    }
  }

  async function sendComment(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    try {
      const r = await api<{ comments: Comment[] }>(`/api/posts/${post.id}/comments`, { body: draft });
      setComments(r.comments);
      setCommentCount(r.comments.length);
      setDraft("");
    } catch (err) {
      flash((err as Error).message);
    }
  }

  async function report(reason: string) {
    try {
      const r = await api<{ already?: boolean }>(`/api/posts/${post.id}/report`, { reason });
      setSheet("");
      flash(r.already ? "You already reported this post." : "Thanks — our team will review this post.");
    } catch (e) {
      flash((e as Error).message);
    }
  }

  const heightClass = height === "feed" ? "h-[calc(100dvh-6.5rem)] md:h-dvh" : "h-[calc(100dvh-8rem)] md:h-[90dvh]";

  return (
    <div ref={box} className={`feed-item relative flex items-center justify-center ${heightClass} md:py-4`}>
      <div className="relative h-full w-full max-w-[min(100%,calc((100dvh-2rem)*9/16))] md:rounded-2xl overflow-hidden bg-black">
        {/* Media */}
        {post.mediaType === "video" ? (
          <video
            ref={video}
            src={fileSrc || undefined}
            poster={post.thumbUrl || undefined}
            className="absolute inset-0 h-full w-full object-contain"
            loop
            playsInline
            muted={muted}
            preload={fileSrc ? "auto" : "none"}
            onClick={togglePlay}
            onTimeUpdate={onTimeUpdate}
          />
        ) : (
          <img
            src={fileSrc || post.thumbUrl || undefined}
            alt={post.caption || "Photo"}
            className="absolute inset-0 h-full w-full object-contain"
          />
        )}

        {post.mediaType === "video" && paused && (
          <button onClick={togglePlay} className="absolute inset-0 flex items-center justify-center" aria-label="Play">
            <span className="rounded-full bg-black/40 p-5 text-white"><PlayIcon className="w-10 h-10" /></span>
          </button>
        )}

        {post.status !== "live" && (
          <div className="absolute top-3 left-3 rounded-full bg-amber-400 px-3 py-1 text-xs font-semibold text-amber-950">
            {post.status === "pending" ? "Under review" : post.status === "paused" ? "Paused for review" : post.status}
          </div>
        )}

        {post.mediaType === "video" && (
          <button
            onClick={toggleMute}
            className="absolute top-3 right-3 rounded-full bg-black/40 p-2 text-white"
            aria-label={muted ? "Unmute" : "Mute"}
          >
            <MuteIcon className="w-5 h-5" filled={muted} />
          </button>
        )}

        {/* Bottom: author + caption */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-4 pr-16 text-white">
          <div className="flex items-center gap-2">
            <Link href={`/u/${post.author.username}`} className="flex items-center gap-2">
              <Avatar url={post.author.avatarUrl} name={post.author.username} size={32} />
              <span className="font-semibold">{post.author.username}</span>
            </Link>
            {post.author.trustLevel === "verified" && <span className="text-sky-300 text-sm" title="Verified">✔</span>}
            {!own && (
              <button onClick={follow} className="ml-1 rounded-lg border border-white/80 px-2.5 py-0.5 text-sm font-semibold">
                {following ? "Following" : "Follow"}
              </button>
            )}
            <span className="ml-auto text-xs text-white/70">{timeLeft(post.expiresAt) || timeAgo(post.createdAt)}</span>
          </div>
          {post.caption && <p className="mt-2 text-sm whitespace-pre-line line-clamp-3">{post.caption}</p>}
          <p className="mt-1 text-xs text-white/60">📍 {post.city}</p>
        </div>

        {/* Right: actions */}
        <div className="absolute right-2 bottom-24 flex flex-col items-center gap-4 text-white">
          <button onClick={like} className="flex flex-col items-center" aria-label="Like">
            <HeartIcon className={`w-8 h-8 ${liked ? "text-pink-500" : ""}`} filled={liked} />
            <span className="text-xs font-semibold">{compact(likes)}</span>
          </button>
          <button onClick={openComments} className="flex flex-col items-center" aria-label="Comments">
            <CommentIcon className="w-8 h-8" />
            <span className="text-xs font-semibold">{compact(commentCount)}</span>
          </button>
          <button onClick={save} className="flex flex-col items-center" aria-label="Save">
            <BookmarkIcon className={`w-8 h-8 ${saved ? "text-amber-400" : ""}`} filled={saved} />
          </button>
          <button onClick={share} className="flex flex-col items-center" aria-label="Share">
            <ShareIcon className="w-8 h-8" />
          </button>
          {!own && (
            <button onClick={() => setSheet("report")} className="flex flex-col items-center" aria-label="Report">
              <FlagIcon className="w-7 h-7" />
            </button>
          )}
        </div>

        {toast && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-4 py-2 text-sm text-white">{toast}</div>
        )}

        {/* Bottom sheets */}
        {sheet && (
          <div className="absolute inset-0 bg-black/40 flex items-end" onClick={() => setSheet("")}>
            <div
              className="w-full max-h-[70%] rounded-t-2xl bg-white text-gray-900 flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h3 className="font-semibold">{sheet === "comments" ? "Comments" : "Report this post"}</h3>
                <button onClick={() => setSheet("")} className="text-gray-500" aria-label="Close">✕</button>
              </div>

              {sheet === "comments" ? (
                <>
                  <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                    {comments === null && <p className="text-sm text-gray-500">Loading…</p>}
                    {comments?.length === 0 && <p className="text-sm text-gray-500">No comments yet. Be the first!</p>}
                    {comments?.map((c) => (
                      <div key={c.id} className="flex gap-3">
                        <Avatar url={c.avatarUrl} name={c.username} size={28} />
                        <p className="text-sm">
                          <Link href={`/u/${c.username}`} className="font-semibold mr-1">{c.username}</Link>
                          {c.body}
                          <span className="ml-2 text-xs text-gray-400">{timeAgo(c.createdAt)}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={sendComment} className="flex gap-2 border-t p-3">
                    <input
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      maxLength={500}
                      placeholder="Add a comment…"
                      className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-sm outline-none focus:border-violet-500"
                    />
                    <button className="font-semibold text-violet-600 disabled:opacity-40" disabled={!draft.trim()}>Post</button>
                  </form>
                </>
              ) : (
                <div className="p-2">
                  <p className="px-2 pb-2 text-sm text-gray-500">Why are you reporting this? Your report is anonymous.</p>
                  {REPORT_REASONS.map((r) => (
                    <button key={r} onClick={() => report(r)} className="block w-full rounded-lg px-3 py-3 text-left hover:bg-gray-100">
                      {r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
