"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BellIcon, HomeIcon, PlusIcon, SearchIcon, ShieldIcon, TrophyIcon } from "./Icons";
import Avatar from "./Avatar";
import { api } from "@/lib/client";

export default function Nav({
  username,
  avatarUrl,
  isAdmin,
  unread,
  adminCount,
}: {
  username: string;
  avatarUrl: string;
  isAdmin: boolean;
  unread: number;
  adminCount: number;
}) {
  const path = usePathname();
  const router = useRouter();
  const profilePath = `/u/${username}`;

  const items = [
    { href: "/", label: "Home", icon: <HomeIcon /> },
    { href: "/explore", label: "Explore", icon: <SearchIcon /> },
    { href: "/upload", label: "Create", icon: <PlusIcon /> },
    { href: "/leaderboard", label: "Leaderboard", icon: <TrophyIcon /> },
    { href: "/notifications", label: "Notifications", icon: <BellIcon />, badge: unread },
    ...(isAdmin ? [{ href: "/admin", label: "Review queue", icon: <ShieldIcon />, badge: adminCount }] : []),
  ];

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  async function logout() {
    await api("/api/auth/logout", {});
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-gray-200 bg-white px-3 py-6 z-30">
        <Link href="/" className="px-3 mb-8 text-2xl font-extrabold brand-text tracking-tight">
          Famora
        </Link>
        <nav className="flex flex-col gap-1">
          {items.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-gray-100 ${active(it.href) ? "font-bold" : ""}`}
            >
              <span className="relative">
                {it.icon}
                {it.badge ? (
                  <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-pink-600 text-white text-[10px] leading-4 text-center">
                    {it.badge > 99 ? "99+" : it.badge}
                  </span>
                ) : null}
              </span>
              {it.label}
            </Link>
          ))}
          <Link
            href={profilePath}
            className={`flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-gray-100 ${active(profilePath) ? "font-bold" : ""}`}
          >
            <Avatar url={avatarUrl} name={username} size={24} />
            Profile
          </Link>
        </nav>
        <div className="mt-auto flex flex-col gap-1 text-sm text-gray-600">
          <Link href="/settings" className="rounded-xl px-3 py-2 hover:bg-gray-100">Edit profile</Link>
          <Link href="/rules" className="rounded-xl px-3 py-2 hover:bg-gray-100">Community rules</Link>
          <button onClick={logout} className="text-left rounded-xl px-3 py-2 hover:bg-gray-100">Log out</button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden fixed top-0 inset-x-0 h-12 bg-white/95 backdrop-blur border-b border-gray-200 flex items-center justify-between px-4 z-30">
        <Link href="/" className="text-xl font-extrabold brand-text">Famora</Link>
        <div className="flex items-center gap-4">
          {isAdmin && (
            <Link href="/admin" className="relative" aria-label="Review queue">
              <ShieldIcon />
              {adminCount ? <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-pink-600" /> : null}
            </Link>
          )}
          <Link href="/notifications" className="relative" aria-label="Notifications">
            <BellIcon />
            {unread ? <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-pink-600" /> : null}
          </Link>
        </div>
      </header>

      {/* Mobile bottom bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 h-14 bg-white border-t border-gray-200 flex items-center justify-around z-30 pb-[env(safe-area-inset-bottom)]">
        <Link href="/" aria-label="Home" className={active("/") ? "text-black" : "text-gray-500"}><HomeIcon /></Link>
        <Link href="/explore" aria-label="Explore" className={active("/explore") ? "text-black" : "text-gray-500"}><SearchIcon /></Link>
        <Link href="/upload" aria-label="Create" className={active("/upload") ? "text-black" : "text-gray-500"}><PlusIcon /></Link>
        <Link href="/leaderboard" aria-label="Leaderboard" className={active("/leaderboard") ? "text-black" : "text-gray-500"}><TrophyIcon /></Link>
        <Link href={profilePath} aria-label="Profile"><Avatar url={avatarUrl} name={username} size={26} /></Link>
      </nav>
    </>
  );
}
