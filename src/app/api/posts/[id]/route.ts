import { query, queryOne } from "@/lib/db";
import { fail, ok, requireUser, toId } from "@/lib/http";

/** Creator deletes their own post. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  const post = await queryOne<{ user_id: number }>(`SELECT user_id::int FROM posts WHERE id = $1`, [id]);
  if (!post || post.user_id !== user.id) return fail("Post not found.", 404);
  await query(`UPDATE posts SET status = 'removed', needs_admin = FALSE WHERE id = $1`, [id]);
  return ok();
}
