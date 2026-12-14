import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPost } from "@/lib/feed";
import { toId } from "@/lib/http";
import PostCard from "@/components/PostCard";
import PostStats from "@/components/PostStats";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const user = (await getCurrentUser())!;
  const id = toId((await params).id);
  if (!id) notFound();
  const post = await getPost(id, user.id, user.is_admin);
  if (!post) notFound();

  return (
    <div className="mx-auto max-w-3xl md:flex md:items-start md:gap-6 md:p-4">
      <div className="flex-1">
        <PostCard post={post} viewerId={user.id} height="page" />
      </div>
      {post.author.id === user.id && <PostStats post={post} />}
    </div>
  );
}
