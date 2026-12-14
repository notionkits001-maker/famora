import { getFeed } from "@/lib/feed";
import { ok, requireUser } from "@/lib/http";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return ok({ posts: await getFeed(user.id, 10) });
}
