import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getAdminQueue } from "@/lib/feed";
import { query, queryOne } from "@/lib/db";
import { mediaUrl } from "@/lib/storage";
import AdminQueue from "@/components/AdminQueue";

export default async function AdminPage() {
  const user = (await getCurrentUser())!;
  if (!user.is_admin) notFound();

  const posts = await getAdminQueue();
  const avatars = await query<{ id: number; username: string; pending_avatar: string; pending_avatar_note: string }>(
    `SELECT id::int, username, pending_avatar, pending_avatar_note FROM users WHERE pending_avatar <> '' ORDER BY id LIMIT 50`,
  );
  const stats = await queryOne<{ users: number; live: number; today: number; banned: number }>(
    `SELECT (SELECT COUNT(*) FROM users)::int AS users,
            (SELECT COUNT(*) FROM posts WHERE status = 'live')::int AS live,
            (SELECT COUNT(*) FROM posts WHERE created_at > NOW() - INTERVAL '1 day')::int AS today,
            (SELECT COUNT(*) FROM users WHERE banned)::int AS banned`,
  );
  const grokReady = Boolean(process.env.GROK_BOT_WEBHOOK_URL && process.env.GROK_BOT_WEBHOOK_KEY);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      <h1 className="text-2xl font-bold">Review queue</h1>
      <p className="text-sm text-gray-600">
        Posts and profile photos the AI wasn&apos;t sure about, and posts people reported.
      </p>
      {!grokReady && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Grok Bot isn&apos;t connected yet, so every new post waits here for you. Add GROK_BOT_WEBHOOK_URL and
          GROK_BOT_WEBHOOK_KEY to turn on automatic checks.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Users", stats?.users],
          ["Live posts", stats?.live],
          ["Uploads today", stats?.today],
          ["Banned", stats?.banned],
        ].map(([label, n]) => (
          <div key={label as string} className="rounded-xl bg-gray-50 p-3">
            <p className="text-xl font-bold">{n ?? 0}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </div>
        ))}
      </div>

      <AdminQueue
        posts={posts}
        avatars={avatars.map((a) => ({ id: a.id, username: a.username, url: mediaUrl(a.pending_avatar), note: a.pending_avatar_note }))}
      />
    </div>
  );
}
