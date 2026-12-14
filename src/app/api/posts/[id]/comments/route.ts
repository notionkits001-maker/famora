import { addComment, getComments, getPost } from "@/lib/feed";
import { fail, ok, readJson, requireUser, toId } from "@/lib/http";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  return ok({ comments: await getComments(id) });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  const { body } = await readJson<{ body?: string }>(req);
  const text = (body || "").trim().slice(0, 500);
  if (!text) return fail("Write a comment first.");
  const post = await getPost(id, user.id, user.is_admin);
  if (!post || post.status !== "live") return fail("Post not found.", 404);
  await addComment(id, user.id, text);
  return ok({ comments: await getComments(id) });
}
