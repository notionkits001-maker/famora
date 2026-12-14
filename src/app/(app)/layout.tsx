import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { mediaUrl } from "@/lib/storage";
import Nav from "@/components/Nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const unread = await queryOne<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read`,
    [user.id],
  );
  const queue = user.is_admin
    ? await queryOne<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM posts WHERE (needs_admin OR status IN ('pending','paused'))
                   AND status NOT IN ('rejected','removed'))::int
              + (SELECT COUNT(*) FROM users WHERE pending_avatar <> '')::int AS n`,
      )
    : null;

  return (
    <div className="min-h-dvh">
      <Nav
        username={user.username}
        avatarUrl={mediaUrl(user.avatar_url)}
        isAdmin={user.is_admin}
        unread={unread?.n ?? 0}
        adminCount={queue?.n ?? 0}
      />
      <main className="md:pl-60 pt-12 pb-14 md:pt-0 md:pb-0">{children}</main>
    </div>
  );
}
