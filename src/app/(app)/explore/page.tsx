import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getExplore, searchUsers } from "@/lib/feed";
import Avatar from "@/components/Avatar";
import PostGrid from "@/components/PostGrid";
import { SearchIcon } from "@/components/Icons";

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = (await getCurrentUser())!;
  const q = ((await searchParams).q || "").trim().slice(0, 50);
  const people = q ? await searchUsers(q) : [];
  const posts = q ? [] : await getExplore(user.id);

  return (
    <div className="mx-auto max-w-4xl px-2 py-4 md:px-4 md:py-8">
      <form className="relative mx-auto mb-6 max-w-lg px-2" action="/explore">
        <SearchIcon className="absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
        <input
          name="q"
          defaultValue={q}
          placeholder="Search people"
          className="w-full rounded-xl bg-gray-100 py-2.5 pl-11 pr-4 outline-none focus:ring-2 focus:ring-violet-400"
        />
      </form>

      {q ? (
        <div className="mx-auto max-w-lg">
          {people.length === 0 && <p className="py-10 text-center text-gray-500">No one found for “{q}”.</p>}
          {people.map((p) => (
            <Link key={p.id} href={`/u/${p.username}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-gray-50">
              <Avatar url={p.avatar_url} name={p.username} size={44} />
              <div>
                <p className="font-semibold">{p.username}</p>
                <p className="text-sm text-gray-500">{p.display_name} · {p.city}</p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <PostGrid posts={posts} empty="Nothing to explore yet — be the first to post!" />
      )}
    </div>
  );
}
