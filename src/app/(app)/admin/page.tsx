import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getAdminQueue } from "@/lib/feed";
import { query, queryOne } from "@/lib/db";
import { mediaUrl, storageMode } from "@/lib/storage";
import { cleanupMoments, getUsage, ACTIVE_SQL } from "@/lib/moments";
import { FREE_STORAGE_MB, FREE_TRANSFER_GB, FREE_UPLOADS_PER_MONTH } from "@/lib/config";
import AdminQueue from "@/components/AdminQueue";

export default async function AdminPage() {
  const user = (await getCurrentUser())!;
  if (!user.is_admin) notFound();

  await cleanupMoments(true);
  const posts = await getAdminQueue();
  const usage = await getUsage();
  const avatars = await query<{ id: number; username: string; pending_avatar: string; pending_avatar_note: string }>(
    `SELECT id::int, username, pending_avatar, pending_avatar_note FROM users WHERE pending_avatar <> '' ORDER BY id LIMIT 50`,
  );
  const stats = await queryOne<{ users: number; live: number; today: number; banned: number }>(
    `SELECT (SELECT COUNT(*) FROM users)::int AS users,
            (SELECT COUNT(*) FROM posts p WHERE ${ACTIVE_SQL})::int AS live,
            (SELECT COUNT(*) FROM posts WHERE created_at > NOW() - INTERVAL '1 day')::int AS today,
            (SELECT COUNT(*) FROM users WHERE banned)::int AS banned`,
  );
  const aiReady = Boolean(process.env.ANTHROPIC_API_KEY);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      <h1 className="text-2xl font-bold">Review queue</h1>
      <p className="text-sm text-gray-600">
        Moments and profile photos the AI wasn&apos;t sure about, and moments people reported.
      </p>
      {!aiReady && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          The AI check isn&apos;t set up yet, so every new post and profile photo waits here for you. Add
          ANTHROPIC_API_KEY to turn on automatic checks with Claude Haiku.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Users", stats?.users],
          ["Live moments", stats?.live],
          ["Uploads today", stats?.today],
          ["Banned", stats?.banned],
        ].map(([label, n]) => (
          <div key={label as string} className="rounded-xl bg-gray-50 p-3">
            <p className="text-xl font-bold">{n ?? 0}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      <StorageMeter usage={usage} mode={storageMode()} />

      <AdminQueue
        posts={posts}
        avatars={avatars.map((a) => ({ id: a.id, username: a.username, url: mediaUrl(a.pending_avatar), note: a.pending_avatar_note }))}
      />
    </div>
  );
}

function mb(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

function StorageMeter({ usage, mode }: { usage: Awaited<ReturnType<typeof getUsage>>; mode: string }) {
  const rows: [string, number, string][] = [
    ["Storage used", usage.storagePct, `${mb(usage.storageBytes)} of ${FREE_STORAGE_MB >= 1024 ? `${FREE_STORAGE_MB / 1024} GB` : `${FREE_STORAGE_MB} MB`}`],
    ["Uploads (30 days)", usage.uploadsPct, `${usage.uploads30d} of ${FREE_UPLOADS_PER_MONTH}`],
    ["Data sent to viewers (30 days, estimate)", usage.transferPct, `${mb(usage.transferBytes30d)} of ${FREE_TRANSFER_GB} GB`],
  ];
  return (
    <section className="mt-6 rounded-2xl border border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Free storage meter</h2>
        <span className="text-xs text-gray-500">Storage: {mode === "blob" ? "Vercel Blob (free)" : mode === "r2" ? "Cloudflare R2" : "local test"}</span>
      </div>
      <div className="mt-3 space-y-3">
        {rows.map(([label, pct, text]) => (
          <div key={label}>
            <div className="flex justify-between text-sm">
              <span>{label}</span>
              <span className="text-gray-600">{text} · {Math.round(pct * 100)}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full ${pct >= 0.9 ? "bg-red-500" : pct >= 0.7 ? "bg-amber-400" : "bg-emerald-500"}`}
                style={{ width: `${Math.min(100, Math.round(pct * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      {(usage.videosPaused || usage.photosPaused) && (
        <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">
          {usage.photosPaused ? "New moments are paused" : "Video moments are paused"} to stay inside the free limits. They
          restart by themselves as old moments disappear.
        </p>
      )}
      <p className="mt-3 text-xs text-gray-500">
        Video uploads pause at 90% and photo uploads at 97%, so Famora never goes over the free plan.
      </p>
    </section>
  );
}
