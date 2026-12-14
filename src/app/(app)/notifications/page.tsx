import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { mediaUrl } from "@/lib/storage";
import Avatar from "@/components/Avatar";
import MarkRead from "@/components/MarkRead";
import { timeAgo } from "@/lib/client";

const ICON: Record<string, string> = {
  like: "❤️",
  comment: "💬",
  follow: "👤",
  milestone: "🚀",
  approved: "✅",
  rejected: "⚠️",
  system: "✨",
};

export default async function NotificationsPage() {
  const user = (await getCurrentUser())!;
  const items = await query<{
    id: number;
    kind: string;
    message: string;
    is_read: boolean;
    created_at: string | Date;
    post_id: number | null;
    actor_username: string | null;
    actor_avatar: string | null;
  }>(
    `SELECT n.id::int, n.kind, n.message, n.is_read, n.created_at, n.post_id::int,
            a.username AS actor_username, a.avatar_url AS actor_avatar
       FROM notifications n LEFT JOIN users a ON a.id = n.actor_id
      WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 100`,
    [user.id],
  );

  return (
    <div className="mx-auto max-w-lg px-4 py-6 md:py-10">
      <MarkRead hasUnread={items.some((i) => !i.is_read)} />
      <h1 className="mb-4 text-2xl font-bold">Notifications</h1>
      {items.length === 0 && <p className="py-10 text-center text-gray-500">Nothing yet.</p>}
      <ul className="space-y-1">
        {items.map((n) => {
          const href = n.post_id ? `/p/${n.post_id}` : n.actor_username ? `/u/${n.actor_username}` : "#";
          return (
            <li key={n.id}>
              <Link href={href} className={`flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-gray-50 ${n.is_read ? "" : "bg-violet-50"}`}>
                {n.actor_username ? (
                  <Avatar url={mediaUrl(n.actor_avatar || "")} name={n.actor_username} size={40} />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-lg">{ICON[n.kind] || "•"}</span>
                )}
                <p className="flex-1 text-sm">{n.message}</p>
                <span className="text-xs text-gray-400">{timeAgo(new Date(n.created_at).toISOString())}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
