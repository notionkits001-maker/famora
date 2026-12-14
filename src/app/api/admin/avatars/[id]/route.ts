import { query } from "@/lib/db";
import { approveAvatar, rejectAvatar } from "@/lib/moderation";
import { fail, ok, readJson, requireAdmin, toId } from "@/lib/http";

/** Approve or reject a new profile photo. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;
  const userId = toId((await ctx.params).id);
  if (!userId) return fail("Bad user id.");
  const { action } = await readJson<{ action?: string }>(req);

  if (action === "approve") {
    await approveAvatar(userId);
  } else if (action === "reject") {
    await rejectAvatar(userId);
    await query(
      `INSERT INTO notifications (user_id, kind, message) VALUES ($1, 'rejected', $2)`,
      [userId, "Your new profile photo wasn't approved. Please choose a different one."],
    );
  } else {
    return fail("Unknown action.");
  }
  return ok();
}
