import { query } from "@/lib/db";
import { ok, requireUser } from "@/lib/http";

export async function POST() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  await query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read`, [user.id]);
  return ok();
}
