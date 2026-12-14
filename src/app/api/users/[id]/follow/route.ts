import { toggleFollow } from "@/lib/feed";
import { fail, ok, requireUser, toId } from "@/lib/http";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id || id === user.id) return fail("Can't follow that user.");
  return ok({ following: await toggleFollow(user.id, id) });
}
