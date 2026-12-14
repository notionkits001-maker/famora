import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getLeaderboard } from "@/lib/feed";
import { CITIES } from "@/lib/config";
import { compact } from "@/lib/client";
import Avatar from "@/components/Avatar";

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const user = (await getCurrentUser())!;
  const requested = (await searchParams).city;
  const city = requested && CITIES.includes(requested) ? requested : user.city;
  const rows = await getLeaderboard(city);

  return (
    <div className="mx-auto max-w-lg px-4 py-6 md:py-10">
      <h1 className="text-2xl font-bold">Top creators in {city}</h1>
      <p className="mb-4 text-sm text-gray-600">This week · ranked by real people reached</p>

      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto">
        {CITIES.map((c) => (
          <Link
            key={c}
            href={`/leaderboard?city=${encodeURIComponent(c)}`}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold ${c === city ? "brand-gradient text-white" : "bg-gray-100"}`}
          >
            {c}
          </Link>
        ))}
      </div>

      {rows.length === 0 && (
        <p className="py-10 text-center text-gray-500">No one on the board yet this week. Post now and claim #1!</p>
      )}
      <ol className="space-y-1">
        {rows.map((r, i) => (
          <li key={r.id}>
            <Link href={`/u/${r.username}`} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-gray-50 ${r.id === user.id ? "bg-violet-50" : ""}`}>
              <span className={`w-7 text-center font-bold ${i < 3 ? "text-lg" : "text-gray-500"}`}>
                {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}
              </span>
              <Avatar url={r.avatar_url} name={r.username} size={40} />
              <div className="flex-1">
                <p className="font-semibold">{r.username}</p>
                <p className="text-xs text-gray-500">{r.display_name}</p>
              </div>
              <div className="text-right">
                <p className="font-bold">{compact(r.views)}</p>
                <p className="text-xs text-gray-500">reached</p>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
