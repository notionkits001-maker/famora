import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPost, isExpiredMoment } from "@/lib/feed";
import { toId } from "@/lib/http";
import PostCard from "@/components/PostCard";
import PostStats from "@/components/PostStats";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const user = (await getCurrentUser())!;
  const id = toId((await params).id);
  if (!id) notFound();
  const post = await getPost(id, user.id, user.is_admin);
  if (!post) {
    if (await isExpiredMoment(id)) {
      return (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 p-10 text-center">
          <span className="text-5xl">⏳</span>
          <h1 className="text-2xl font-bold">This moment has ended</h1>
          <p className="text-gray-600">Moments on Famora disappear after 24 hours.</p>
          <Link href="/" className="mt-2 rounded-xl brand-gradient px-6 py-3 font-semibold text-white">See what&apos;s new</Link>
        </div>
      );
    }
    notFound();
  }

  return (
    <div className="mx-auto max-w-3xl md:flex md:items-start md:gap-6 md:p-4">
      <div className="flex-1">
        <PostCard post={post} viewerId={user.id} height="page" />
      </div>
      {post.author.id === user.id && <PostStats post={post} />}
    </div>
  );
}
