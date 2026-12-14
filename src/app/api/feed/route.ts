import { after } from "next/server";
import { getFeed } from "@/lib/feed";
import { ok, requireUser } from "@/lib/http";
import { cleanupMoments } from "@/lib/moments";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  // Delete files of ended moments in the background (runs at most once a minute).
  after(() => cleanupMoments().catch(() => {}));
  return ok({ posts: await getFeed(user.id, 10) });
}
