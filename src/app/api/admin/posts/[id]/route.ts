import { queryOne } from "@/lib/db";
import { adminApprove, adminReject, banUser } from "@/lib/moderation";
import { fail, ok, readJson, requireAdmin, toId } from "@/lib/http";

/** Approval-queue actions: approve | reject | ban */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (admin instanceof Response) return admin;

  const postId = toId((await ctx.params).id);
  if (!postId) return fail("Bad post id.");
  const { action, reason } = await readJson<{ action?: string; reason?: string }>(req);

  const post = await queryOne<{ user_id: number }>(`SELECT user_id::int FROM posts WHERE id = $1`, [postId]);
  if (!post) return fail("Post not found.", 404);

  if (action === "approve") {
    await adminApprove(postId);
  } else if (action === "reject") {
    await adminReject(postId, (reason || "breaks the community rules").slice(0, 200));
  } else if (action === "ban") {
    await adminReject(postId, (reason || "serious rule violation").slice(0, 200));
    await banUser(post.user_id);
  } else {
    return fail("Unknown action.");
  }
  return ok();
}
