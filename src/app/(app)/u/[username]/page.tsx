import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getProfile, getSavedPosts, getUserPosts } from "@/lib/feed";
import Avatar from "@/components/Avatar";
import PostGrid from "@/components/PostGrid";
import FollowButton from "@/components/FollowButton";
import { BookmarkIcon, GridIcon } from "@/components/Icons";

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const viewer = (await getCurrentUser())!;
  const { username } = await params;
  const { tab } = await searchParams;
  const profile = await getProfile(decodeURIComponent(username), viewer.id);
  if (!profile) notFound();

  const own = profile.id === viewer.id;
  const showSaved = own && tab === "saved";
  const posts = showSaved ? await getSavedPosts(viewer.id) : await getUserPosts(profile.id, viewer.id);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:py-10">
      <header className="flex items-start gap-5 md:gap-12 md:px-10">
        <Avatar url={profile.avatar_url} name={profile.username} size={88} ring />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold truncate">{profile.username}</h1>
            {profile.trust_level === "verified" && <span className="text-sky-500" title="Verified">✔</span>}
            {own ? (
              <Link href="/settings" className="rounded-lg bg-gray-100 px-4 py-1.5 text-sm font-semibold hover:bg-gray-200">Edit profile</Link>
            ) : (
              <FollowButton userId={profile.id} initial={profile.followed_by_me} />
            )}
          </div>
          <div className="mt-3 flex gap-6 text-sm">
            <span><b>{profile.posts}</b> moments</span>
            <span><b>{profile.followers}</b> followers</span>
            <span><b>{profile.following}</b> following</span>
          </div>
          <div className="mt-3 text-sm">
            {profile.display_name && <p className="font-semibold">{profile.display_name}</p>}
            {profile.bio && <p className="whitespace-pre-line">{profile.bio}</p>}
            <p className="text-gray-500">📍 {profile.city}</p>
            {profile.website && (
              <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-violet-700 break-all">
                {profile.website.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="mt-8 flex justify-center gap-12 border-t text-xs font-semibold uppercase tracking-wider">
        <Link href={`/u/${profile.username}`} className={`flex items-center gap-1.5 py-3 ${!showSaved ? "border-t-2 border-black -mt-px" : "text-gray-500"}`}>
          <GridIcon className="h-4 w-4" /> Moments
        </Link>
        {own && (
          <Link href={`/u/${profile.username}?tab=saved`} className={`flex items-center gap-1.5 py-3 ${showSaved ? "border-t-2 border-black -mt-px" : "text-gray-500"}`}>
            <BookmarkIcon className="h-4 w-4" /> Saved
          </Link>
        )}
      </div>

      <PostGrid
        posts={posts}
        showStats={own && !showSaved}
        empty={showSaved ? "Moments you save show up here until they end." : own ? "Share your first moment!" : "No moments right now."}
      />
    </div>
  );
}
