import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getFeed } from "@/lib/feed";
import { cleanupMoments } from "@/lib/moments";
import Feed from "@/components/Feed";

export default async function HomePage() {
  const user = (await getCurrentUser())!;
  after(() => cleanupMoments().catch(() => {}));
  const posts = await getFeed(user.id, 10);
  return <Feed initial={posts} viewerId={user.id} />;
}
