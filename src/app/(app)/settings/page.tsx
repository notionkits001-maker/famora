import { getCurrentUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { mediaUrl } from "@/lib/storage";
import SettingsForm from "@/components/SettingsForm";

export default async function SettingsPage() {
  const user = (await getCurrentUser())!;
  const pending = await queryOne<{ pending_avatar: string }>(`SELECT pending_avatar FROM users WHERE id = $1`, [user.id]);
  return (
    <div className="mx-auto max-w-md p-4 md:p-8">
      <h1 className="mb-6 text-2xl font-bold">Edit profile</h1>
      <SettingsForm
        username={user.username}
        avatarUrl={mediaUrl(user.avatar_url)}
        avatarPending={Boolean(pending?.pending_avatar)}
        displayName={user.display_name}
        bio={user.bio}
        website={user.website}
      />
    </div>
  );
}
