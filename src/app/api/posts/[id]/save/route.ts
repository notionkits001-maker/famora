import { toggleSave } from "@/lib/feed";
import { fail, ok, requireUser, toId } from "@/lib/http";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const id = toId((await ctx.params).id);
  if (!id) return fail("Bad post id.");
  return ok({ saved: await toggleSave(id, user.id) });
}
